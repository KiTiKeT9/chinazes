import React,{useEffect,useRef,useState} from 'react';
import {clipQuery,rankClips,readClipResults} from '../clip-search.mjs';

// Separate from playback. Destroy the results guest at completion, on
// cancellation, or as soon as the track/account changes.
function ResultsPage({partition,query,finish}) {
  const ref=useRef(null);
  useEffect(()=>{
    const view=ref.current;
    let done=false,busy=false,timer,reason='timeout',firstHit=0,latest;
    function mute(){try{view.setAudioMuted(true);}catch{}}
    function end(phase,results=[]){
      if(done)return;
      done=true;
      finish({phase,results});
    }
    async function poll(){
      if(done || busy)return;
      busy=true;
      try{
        mute();
        if (!view.getURL().startsWith('https://'))return;
        const result=await view.executeJavaScript('('+readClipResults.toString()+')('+JSON.stringify(query)+')');
        if(result.phase==='pending'){
          if(result.cards)reason='format';
          return;
        }
        if(result.phase==='ready' && result.results.length){
          latest=result.results;
          firstHit ||= performance.now();
          // YouTube renders the first items before the rest of the list.
          if(latest.length<6 && performance.now()-firstHit<1200)return;
        }
        end(result.phase,result.results);
      }catch{if(reason==='timeout')reason='read';}finally{busy=false;}
    }
    function failed(event){
      if(event.isMainFrame!==false && event.errorCode!==-3)end('network');
    }
    const events=['did-attach','dom-ready','media-started-playing'];
    events.forEach(name=>view.addEventListener(name,mute));
    view.addEventListener('did-fail-load',failed);
    mute();
    const limit=setTimeout(()=>latest?end('ready',latest):end(reason),16000);
    // Give hydrated results a moment to populate channel and duration.
    timer=setInterval(poll,700);
    return ()=>{
      done=true;clearTimeout(limit);clearInterval(timer);
      events.forEach(name=>view.removeEventListener(name,mute));
      view.removeEventListener('did-fail-load',failed);
    };
  },[partition,query]);
  return <webview ref={ref} className="cp-clip-finder" tabIndex={-1} aria-hidden="true"
    partition={partition} src={'https://www.youtube.com/results?search_query='+encodeURIComponent(query)}
    webpreferences="autoplayPolicy=document-user-activation-required"/>;
}

export function useClipSearch({open,track,account,yt,manual,visible}) {
  const [enabled,enable]=useState('');
  const [once,ask]=useState('');
  const [answer,accept]=useState(null);
  const [lookup,start]=useState('');
  const query=clipQuery(track);
  const scope=account+'|'+yt.id;
  const token=JSON.stringify([scope,track?.title,track?.artist]);
  const auto=enabled===scope;
  const current=answer?.token===token?answer:null;
  const wanted=open && query && !current && ((auto && !manual) || (visible && once===token));
  useEffect(()=>{
    if(!open){enable('');ask('');accept(null);}
  },[open]);
  useEffect(()=>{ask('');accept(null);},[token]);
  useEffect(()=>{
    if(!wanted)return;
    const timer=setTimeout(()=>start(token),once===token?0:950);
    return ()=>{clearTimeout(timer);start('');};
  },[wanted,token,once]);
  const choices=current?rankClips(current.results,track):[];
  const best=choices[0]?.strong?choices[0]:null;
  return {
    auto,query,choices,best,phase:wanted?'loading':current?.phase,
    toggle:value=>{enable(value?scope:'');ask('');},
    search:()=>{accept(null);ask(token);},
    reader:wanted && lookup===token && <ResultsPage key={token} query={query} partition={yt.partition}
      finish={result=>accept({...result,token})}/>,
  };
}

const searchErrors={
  login:'YouTube перенаправил на вход. Проверь выбранный аккаунт YouTube.',
  confirm:'Открой YouTube в Chinazes и заверши проверку или подтверди настройки.',
  redirect:'YouTube перенаправил поиск на другую страницу. Попробуй ещё раз.',
  network:'Не удалось загрузить страницу поиска YouTube. Проверь соединение.',
  timeout:'YouTube не показал результаты за 16 секунд. Попробуй ещё раз.',
  format:'YouTube показал видео, но прочитать их названия или длительность не удалось.',
  read:'Не удалось прочитать страницу поиска YouTube. Попробуй ещё раз.',
};
export function ClipSearch({finder,save,selected}) {
  const {auto,query,choices,best,phase,toggle,search}=finder;
  return <div className="cp-find-video">
    <div className="cp-clip-tools">
      <button type="button" className="cp-find-now" onClick={search} disabled={!query || phase==='loading'}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="8" cy="8" r="6"/><path d="m12.5 12.5 5 5"/></svg>
        {phase==='loading'?'Ищу клип…':phase?'Искать ещё раз':'Найти на YouTube'}</button>
      <button type="button" role="switch" aria-checked={auto} aria-label="Автопоиск клипов" onClick={()=>toggle(!auto)}>
        <i/>Автопоиск</button>
    </div>
    <small>{!query?'Для поиска нужны название трека и исполнитель.':
      auto?'До закрытия плеера отправляем в YouTube название и исполнителя каждого трека этого аккаунта.':
      'В YouTube передаются название и исполнитель. Автопоиск работает до закрытия плеера.'}</small>
    {searchErrors[phase] && <small role="status">{searchErrors[phase]}</small>}
    {phase==='ready' && <small role="status">{!choices.length?'Подходящего клипа не нашлось.':
      best && best.id===selected?'Клип подобран. Можно сохранить другой вариант.':'Выбери клип, чтобы сохранить его для трека.'}</small>}
    {choices.map(choice=><button type="button" key={choice.id} className="cp-clip-row"
      aria-pressed={choice.id===selected} title={choice.title} onClick={()=>save(choice.id,true)}>
      <span><strong>{choice.title}</strong><small>{choice.channel || 'YouTube'} · {Math.floor(choice.duration/60)}:{String(choice.duration%60).padStart(2,'0')}</small></span>
      <span>{choice.id===selected?'✓':'Выбрать'}</span>
    </button>)}
  </div>;
}
