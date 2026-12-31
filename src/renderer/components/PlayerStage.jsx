import React,{useEffect,useMemo,useRef,useState} from 'react';
import {read} from '../hub.js';
import './player-stage.css';

const prefsKey='chinazes:player-stage-v1';
export function useStage(){
  const [style,update]=useState(()=>{
    const s=read(prefsKey,null);
    return {cover:s?.cover!==false,spectrum:['bars','wave'].includes(s?.spectrum)?s.spectrum:'off'};
  });
  function save(key,value){
    const next={...style,[key]:value};
    update(next);
    try {localStorage.setItem(prefsKey,JSON.stringify(next));}catch{}
  }
  return {...style,save};
}

export function CoverLight({url}) {
  const [loaded,show]=useState('');
  return url?<div aria-hidden="true" className="cs-light">
    <img key={url} src={url} referrerPolicy="no-referrer" alt="" draggable={false}
      onLoad={()=>show(url)} onError={()=>show('')} className={loaded===url?'ready':''}/>
  </div>:null;
}

export function StageControls({style,Icon}){
  const {cover,spectrum,save}=style;
  const next={off:'bars',bars:'wave',wave:'off'}[spectrum];
  const label='Визуализатор · '+({bars:'Спектр',wave:'Волна',off:'Выключить'})[next];
  return <div className="cs-tools">
    <button aria-label="Фон по обложке" aria-pressed={cover} title="Фон по обложке"
      onClick={()=>save('cover',!cover)}><Icon name="palette" size={17}/></button>
    <button aria-label={label} title={label} data-spectrum={spectrum} aria-pressed={spectrum!=='off'}
      onClick={()=>save('spectrum',next)}><Icon name={spectrum==='wave'?'signal':'bars'} size={18}/></button>
  </div>;
}

export function Spectrum({active,mode,saving}){
  const canvas=useRef(null);
  const [status,report]=useState('');
  const view=active.view,paused=active.state.paused;
  useEffect(()=>{
    const el=canvas.current;
    const ctx=el.getContext('2d');
    report('');
    if(saving || paused){
      ctx.clearRect(0,0,el.width,el.height);
      return;
    }
    let wait,lastFrame=0;
    const send=enabled=>{try{view.send('chinazes:spectrum',enabled);}catch{}};
    const reset=()=>{
      clearInterval(wait);
      report('');
      lastFrame=performance.now();
      send(!document.hidden);
      ctx.clearRect(0,0,el.width,el.height);
      if(!document.hidden)wait=setInterval(()=>{
        if(lastFrame && performance.now()-lastFrame>2100){
          lastFrame=0;
          ctx.clearRect(0,0,el.width,el.height);
          report('Сервис не передаёт спектр');
        }
      },750);
    };
    const draw=event=>{
      if(event.channel!=='chinazes:spectrum-frame'||document.hidden)return;
      const bins=event.args?.[0];
      if(!Array.isArray(bins)||bins.length!==48)return;
      if(!lastFrame)report('');
      lastFrame=performance.now();
      const w=el.width,h=el.height,step=w/bins.length;
      ctx.clearRect(0,0,w,h);
      const color=ctx.createLinearGradient(0,0,w,0);
      color.addColorStop(0,'#ff7c9955');color.addColorStop(.28,'#ffaca0');
      color.addColorStop(.68,'#ffe5bf');color.addColorStop(1,'#ff847c66');
      ctx.strokeStyle=color;ctx.lineCap='round';ctx.lineWidth=mode==='wave'?4:step*.56;
      ctx.beginPath();
      for(let i=0;i<bins.length;i++){
        const x=(i+.5)*step,a=bins[i]/255*(h-16)*.5;
        if(mode==='bars'){ctx.moveTo(x,h*.5-a);ctx.lineTo(x,h*.5+a+.1);}
        else {
          const y=h*.5+(i%2?1:-1)*a;
          if(!i)ctx.moveTo(x,y);
          else ctx.bezierCurveTo(x-step*.5,h*.5,x-step*.5,y,x,y);
        }
      }
      ctx.stroke();
    };
    view.addEventListener('ipc-message',draw);
    view.addEventListener('dom-ready',reset);
    document.addEventListener('visibilitychange',reset);
    reset();
    return ()=>{
      clearInterval(wait);
      view.removeEventListener('ipc-message',draw);
      view.removeEventListener('dom-ready',reset);
      document.removeEventListener('visibilitychange',reset);
      send(false);
    };
  },[view,mode,paused,saving,active.state.trackSerial]);
  const hint=saving?'Визуализатор приостановлен в настройках эффектов':paused?'':status;
  return <figure className="cs-spectrum">
    <canvas aria-hidden="true" ref={canvas} width="864" height="108"/>
    {hint && <figcaption>{hint}</figcaption>}
  </figure>;
}

// The mini window mirrors the current source. Reject late transport events
// after a song, webview or account switch, including stale volume drags.
export function useMiniPlayer({active,provider,open,streamer,minimize,restore,notify,send}){
  const bridge=window.chinazes?.window;
  const [mini,toggle]=useState(false);
  const track=active?.state;
  const token=useMemo(()=>crypto.randomUUID(),[active?.view,track?.trackSerial,track?.title,track?.artist]);
  const latest=useRef();
  latest.current={send,restore,minimize,notify,token,streamer};
  const state=useMemo(()=>{
    if(!track)return null;
    const {title,artist,artwork,paused,currentTime,duration,volume,restoreVolume,live}=track;
    return {token,title,artist,artwork,paused,currentTime,duration,volume,restoreVolume,live,provider:provider.name};
  },[track,token,provider]);
  useEffect(()=>{
    const off=bridge?.onPlayerMini?.(event=>{
      const now=latest.current;
      if(event.action==='closed')return toggle(false);
      if(now.streamer){bridge.playerMini('close');return;}
      if(event.action==='opened'){now.minimize();toggle(true);return;}
      if(event.action==='restore'){now.restore();return;}
      if(event.action==='failed'){now.restore();now.notify('Не удалось открыть мини-плеер.');return;}
      if(event.token!==now.token)return;
      now.send(event.action,event.action==='seek'?{time:event.value}:{value:event.value});
    });
    return ()=>{off?.();bridge?.playerMini?.('close');};
  },[bridge]);
  useEffect(()=>{
    if(!mini)return;
    if(streamer || open)bridge.playerMini('close');
    else bridge.playerMini('state',state);
  },[mini,open,streamer,state,bridge]);
  return ()=>{if(!streamer && state)bridge?.playerMini?.('open',state);};
}
