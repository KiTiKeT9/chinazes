import React,{useEffect,useRef,useState} from 'react';
import {lyricDelay,lyricProgress} from '../music.mjs';
import {read} from '../hub.js';
import {Artwork} from './PlayerTools.jsx';
import avatar from '../chinazes.png';
import './karaoke.css';

const delaysKey='chinazes:lyric-shift-v1';
export function useLyricDelay(id){
  const [delay,set]=useState(()=>lyricDelay(read(delaysKey,null)?.[id]));
  function change(value){
    const next=lyricDelay(value);
    set(next);
    try{
      const entries=Object.entries(read(delaysKey,{})).filter(([key])=>key!==id).slice(-99);
      if(next)entries.push([id,next]);
      localStorage.setItem(delaysKey,JSON.stringify(Object.fromEntries(entries)));
    }catch{}
  }
  return [delay,change];
}

export function lyricClock({state,updatedAt},delay){
  const dt=state.paused?0:Math.min(1.2,Math.max(0,Date.now()-updatedAt)/1000);
  return state.currentTime+dt*(state.rate || 1)-delay;
}

export function Highlight({active,line,next,delay}){
  const ref=useRef(null);
  useEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const parts=line.parts || [line];
    function update(){
      const time=lyricClock(active,delay);
      const end=next ?? active.state.duration;
      for(let i=0;i<parts.length;i++){
        const fraction=lyricProgress(parts[i].time,parts[i+1]?.time ?? end,time);
        ref.current.children[i].style.setProperty('--filled',(fraction*100).toFixed(1)+'%');
      }
    }
    update();
    if(active.state.paused)return;
    const timer=setInterval(update,50);
    return ()=>clearInterval(timer);
  },[active,line,next,delay]);
  return <span className="cs-sung" ref={ref}>{(line.parts || [line]).map((p,i)=>
    <span key={i}>{p.value || (line.value?'':'···')}</span>)}</span>;
}

// Native words stay in the service view. Only its own timing and highlighted
// lines are shown, with larger type for the stage.
const largeText=[
  'html,body{background:radial-gradient(85% 95% at 12% 8%,#3c2331,transparent),linear-gradient(145deg,#241723,#151322)!important;color-scheme:dark!important}',
  'body [data-chez-words][data-chez-words]{font-size:clamp(22px,min(3.15vw,6.1vh),54px)!important;padding:12vh max(6vw,calc(50vw - 21em)) 16vh!important;text-align:center!important;background:transparent!important;overflow-wrap:anywhere!important;scrollbar-color:#ffb19d4d transparent!important;scrollbar-width:thin!important}',
  'body [data-chez-words] :is(p,[aria-current],[data-active]){font-size:inherit!important;line-height:1.45!important}',
  'body [data-chez-words] :is([aria-current=true],[data-active=true]){color:#ffac9d!important;font-weight:750!important}',
].join(' ');

export function KaraokeHeader({active,native,timed,delay,change,close,cover}){
  const {view,state}=active;
  useEffect(()=>{
    if(!native)return;
    const inserted=view.insertCSS(largeText,{cssOrigin:'user'});
    inserted.catch(()=>{});
    return ()=>{inserted.then(key=>view.removeInsertedCSS(key)).catch(()=>{});};
  },[native,view]);
  const exit=useRef(null);
  useEffect(()=>{exit.current?.focus({preventScroll:true});},[]);
  return <div className="cs-karaoke">
    {cover && state.artwork && <img className="cs-haze" src={state.artwork} alt="" referrerPolicy="no-referrer" onError={e=>e.target.hidden=true}/>}
    <Artwork url={state.artwork} fallback={<img src={avatar} alt=""/>}/>
    <div>
      <span className="cs-label"><svg viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M2 9v2M6 5v10M10 2v16M14 6v8M18 8v4"/></svg>Караоке</span>
      <div className="cs-title"><strong title={state.title}>{state.title}</strong>{state.artist && <small>{state.artist}</small>}</div>
    </div>
    {timed?<div className="cs-sync" aria-label="Сдвиг текста">
      <button disabled={delay<=-10} title="Раньше на 0,25 с" aria-label="Текст раньше" onClick={()=>change(delay-.25)}>−</button>
      <button title="Сбросить сдвиг" aria-label="Сбросить сдвиг" onClick={()=>change(0)}>
        {delay>0?'+':''}{delay.toFixed(2).replace('.',',')} с</button>
      <button disabled={delay>=10} title="Позже на 0,25 с" aria-label="Текст позже" onClick={()=>change(delay+.25)}>+</button>
    </div>:<small>{native?'Текст из сервиса':'Ручная прокрутка'}</small>}
    <button ref={exit} className="cs-exit" onClick={close}>Выйти из караоке <kbd>Esc</kbd></button>
  </div>;
}
