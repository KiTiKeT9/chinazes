import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Artwork,Timeline,TransportIcon,PlayerVolume} from './components/PlayerTools.jsx';
import avatar from './chinazes.png';
import './mini.css';

function Mini(){
  const [track,set]=useState(null);
  useEffect(()=>window.mini.listen(set),[]);
  useEffect(()=>{
    const escape=e=>{if(e.key==='Escape')window.mini.action('close');};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[]);
  const action=track?.paused?'play':'pause';
  function send(name,data) {
    window.mini.action(name,track?.token,data?.value ?? data?.time);
  }
  return <main>
    <header><b>✦ &nbsp; CHEZ PLAYER</b><span>{track?.provider}</span>
      <button aria-label="Открыть плеер" title="Открыть плеер" onClick={()=>send('restore')}>
        <svg viewBox="0 0 24 24"><path d="M5 11V5h6m2 14h6v-6m-1 5L6 6"/></svg>
      </button>
      <button aria-label="Закрыть мини-плеер" title="Закрыть мини-плеер" onClick={()=>send('close')}>
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </header>
    <section>
      <Artwork url={track?.artwork} fallback={<img src={avatar} alt=""/>}/>
      <div><strong title={track?.title}>{track?.title || 'Выбери трек'}</strong>
        <small>{track?.artist || (track?.live?'Прямой эфир':track?.provider) || 'Открой Chez Player'}</small></div>
      {['prev',action,'next'].map(name=><button key={name} className={'control '+name} disabled={!track}
        aria-label={({prev:'Предыдущий',play:'Играть',pause:'Пауза',next:'Следующий'})[name]}
        onClick={()=>send(name)}><TransportIcon name={name}/></button>)}
    </section>
    {track && <footer>
      {track.live?<b>● В эфире</b>:<Timeline key={track.token} track={track} send={send}/>}
      <PlayerVolume track={track} send={send}/>
    </footer>}
  </main>;
}
createRoot(document.getElementById('root')).render(<Mini/>);
