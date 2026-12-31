import React, {useLayoutEffect,useRef,useState} from 'react';
import {bindMedia,setMediaMode} from '../guest-media.js';
import {watchPlugins} from '../plugins.js';
import {clipTime,youtubeId} from '../chez-player.mjs';

export function command(source,action,extra={}) {
  try { source?.view.send('chinazes:media-cmd',{action,...extra}); } catch {}
}

// A recommendation may contain its own preview video. Only the main video
// and its ancestors get opacity back. No changes to the site's DOM.
const film='#movie_player video.html5-main-video,ytmusic-player video.html5-main-video';
const cinema = `
  html,body {background:#100c14!important;overflow:hidden!important}
  body * {visibility:hidden!important;opacity:0!important;pointer-events:none!important}
  body :has(:is(${film})),body:not(:has(:is(${film}))) :has(video) {
    display:block!important;content-visibility:visible!important;
    transform:none!important;translate:none!important;contain:none!important;will-change:auto!important;
    overflow:visible!important;clip-path:none!important;filter:none!important;opacity:1!important;
    perspective:none!important;backdrop-filter:none!important;container-type:normal!important;
  }
  body :is(${film}),body:not(:has(:is(${film}))) video {
    display:block!important;
    position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;
    max-width:none!important;max-height:none!important;object-fit:cover!important;opacity:1!important;
    visibility:visible!important;z-index:2147483646!important;transform:none!important;
  }
`;

// Keep the same guest mounted when switching between its website and
// the stage. Remove the presentation stylesheet even on fast tab changes.
function useCinema(ref,enabled) {
  useLayoutEffect(()=>{
    if (!enabled) return;
    const view=ref.current;
    let key, revision=0;
    function reset() {
      revision++;
      if (key) {
        try { view.removeInsertedCSS(key).catch(()=>{}); } catch {}
        key=null;
      }
    }
    async function style() {
      reset();
      const token=revision;
      try {
        if (!/^(music|www)\.youtube\.com$/.test(new URL(view.getURL()).hostname)) return;
        const id=await view.insertCSS(cinema,{cssOrigin:'user'});
        if (token===revision) key=id;
        else await view.removeInsertedCSS(id);
      } catch {}
    }
    view.addEventListener('dom-ready',style);
    style();
    return ()=>{view.removeEventListener('dom-ready',style);reset();};
  },[enabled,ref]);
}

export function PlayerGuest({service,request,visible,stage,words,views}) {
  const ref=useRef(null), initial=useRef(request), used=useRef(false);
  const [error,fail]=useState('');
  const [loading,wait]=useState(true);
  const id=service.id;
  useLayoutEffect(()=>{
    const view=ref.current;
    views.current.set(request.token,view);
    const detach=bindMedia(view,{...service,name:service.name+' · Chez'},id+'@'+request.token+'@chez-player');
    const stop=watchPlugins(view,service.account || id);
    function start(){wait(true);fail('');}
    function done(){wait(false);}
    function failed(e){
      if (e.isMainFrame!==false && e.errorCode!==-3) {
        done(); fail('Не удалось открыть сервис. Проверь подключение и попробуй ещё раз.');
      }
    }
    view.addEventListener('did-start-loading',start);
    view.addEventListener('did-stop-loading',done);
    view.addEventListener('did-fail-load',failed);
    view.addEventListener('render-process-gone',failed);
    return ()=>{
      views.current.delete(request.token);
      view.removeEventListener('did-start-loading',start);
      view.removeEventListener('did-stop-loading',done);
      view.removeEventListener('did-fail-load',failed);
      view.removeEventListener('render-process-gone',failed);
      stop();detach();
    };
  },[id,service.account,service.name,views,request.token]);
  useLayoutEffect(()=>{
    if (visible || stage || words) used.current=true;
    setMediaMode(ref.current,visible || stage || words,used.current);
  },[visible,stage,words,service.name]);
  useCinema(ref,stage);
  return <div className={'cp-guest'+(words?' cp-native':stage?' cp-onstage':visible?' cp-visible':'')} aria-hidden={!visible && !words}>
    <webview ref={ref} tabIndex={visible || words?0:-1} src={initial.current.url} data-player={id} data-kind={request.kind} partition={service.partition} allowpopups="true"
      webpreferences="autoplayPolicy=document-user-activation-required"/>
    {words && (service.account || id)==='vk' && <div className="cp-words-cover" role="status">
      <i className="cp-spinner"/>Загружаем текст…
    </div>}
    {loading && <div className="cp-load"/>}
    {error && <div className="cp-failed">{error}<button onClick={()=>ref.current.reload()}>Повторить</button></div>}
  </div>;
}


// Standalone video is opt-in. No audio or media-state binding here.
// The original service remains the transport and the only sound source.
export function CompanionVideo({id,partition,active,stop}) {
  const ref=useRef(null), latest=useRef(active);
  latest.current=active;
  const [error,fail]=useState('');
  const [retry,restart]=useState(0);
  useLayoutEffect(()=>{
    const view=ref.current;
    let busy=false, ticks=0, closed=false, last=-1;
    const stalled=()=>{if (++ticks>=15) fail('Клип не воспроизводится. Попробуй ещё раз или выбери другую ссылку.');};
    function mute(){try{view.setAudioMuted(true);}catch{}}
    function failed(e){if(e.isMainFrame!==false && e.errorCode!==-3)fail('Клип недоступен');}
    async function sync(){
      if (busy || closed) return;
      busy=true;
      try {
        if (!view.isAudioMuted()) mute();
        if (!view.isAudioMuted()) return stalled();
        const url=new URL(view.getURL());
        if (url.protocol==='about:') return stalled();
        if (url.hostname!=='www.youtube.com' || youtubeId(url.href)!==id) {
          fail('Открой YouTube и проверь доступ к видео');return;
        }
        const {state,updatedAt}=latest.current;
        const time=clipTime(state,updatedAt);
        if (!Number.isFinite(time)) return;
        const rate=Number.isFinite(state.rate) && state.rate>=0.25 && state.rate<=4 ? state.rate : 1;
        const status=await view.executeJavaScript('('+ (async function(position,paused,speed) {
          if (document.querySelector('.ad-showing,.ad-interrupting')) return 'ad';
          const video=document.querySelector('#movie_player video.html5-main-video,ytmusic-player video.html5-main-video') ||
            document.querySelector('video.html5-main-video') || document.querySelector('video');
          if (!video) return 'pending';
          if (video.error) return 'blocked';
          if (!video.muted) video.muted=true;
          if (video.readyState>=1 && video.playbackRate!==speed) video.playbackRate=speed;
          // Seek before resuming, including after the clip has ended and
          // the user has moved the source track back to an earlier point.
          if (Number.isFinite(video.duration) && position<video.duration && !video.seeking &&
              Math.abs(video.currentTime-position)>1.6) video.currentTime=position;
          if (paused) { if (!video.paused) video.pause(); }
          else if (video.ended) return 'ended';
          else if (video.paused) {
            // Some players load metadata only on play. Never wait indefinitely
            // for a buffering stream or lose subsequent pause commands.
            if (!video.readyState && !video.currentSrc && !video.src) {
              document.querySelector('#movie_player .ytp-large-play-button')?.click();
              return 'pending';
            }
            try {
              await Promise.race([video.play(),new Promise(resolve=>setTimeout(resolve,400))]);
            } catch (e) {return e.name==='AbortError'?'pending':'blocked';}
          }
          return paused?'paused':video.readyState>=2 && !video.paused && !video.seeking ? video.currentTime : 'pending';
        }).toString()+')('+time+','+Boolean(state.paused)+','+rate+')');
        if (closed) return;
        if (status==='paused' || status==='ad' || (typeof status==='number' && status!==last)) {
          ticks=0;last=typeof status==='number'?status:-1;fail('');
        } else if (status==='ended') fail('Клип закончился раньше трека');
        else if (status==='blocked') fail('YouTube не запустил клип');
        else stalled();
      } catch {if(!closed)stalled();} finally {busy=false;}
    }
    const events=['did-attach','did-start-loading','dom-ready','media-started-playing'];
    events.forEach(name=>view.addEventListener(name,mute));
    view.addEventListener('did-fail-load',failed);
    mute();
    const timer=setInterval(sync,650);
    return ()=>{
      closed=true;clearInterval(timer);
      events.forEach(name=>view.removeEventListener(name,mute));
      view.removeEventListener('did-fail-load',failed);
    };
  },[id,retry]);
  useCinema(ref,true);
  return <div className="cp-guest cp-onstage">
    <webview ref={ref} partition={partition} src={'https://www.youtube.com/watch?v='+id}
      webpreferences="autoplayPolicy=document-user-activation-required"/>
    {error && <div className="cp-failed">{error}<button onClick={()=>{
      fail('');restart(n=>n+1);ref.current.reload();
    }}>Повторить</button><button onClick={stop}>К обложке</button></div>}
  </div>;
}
