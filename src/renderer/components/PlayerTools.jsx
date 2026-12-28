import React, {useEffect, useRef, useState} from 'react';
import {HubIcon} from './HubPopover.jsx';
import './player-tools.css';

function clock(seconds) {
  const t = Math.max(0, Math.floor(seconds || 0));
  const pad = n => String(n).padStart(2, '0');
  return (t >= 3600 ? Math.floor(t/3600) + ':' : '') +
    (t >= 3600 ? pad(Math.floor(t/60)%60) : Math.floor(t/60)) + ':' + pad(t%60);
}

export function Artwork({url, fallback}) {
  const [failed, setFailed] = useState('');
  return url && failed !== url
    ? <img className="track-art" src={url} alt="" draggable={false} referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>
    : fallback;
}

export function Timeline({track, send, compact}) {
  const [draft, setDraft] = useState(null);
  const dragging = useRef(false);
  const duration = track.duration;
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const time = Math.min(draft ?? track.currentTime ?? 0, duration);
  function commit(element) {
    dragging.current = false;
    send('seek', {time: element.valueAsNumber});
    setDraft(null);
  }
  return <div className={compact ? 'music-bar__seek' : 'timeline'}>
    <span className="music-bar__time">{clock(time)}</span>
    <input type="range" min="0" max={duration} step="0.1" value={time}
      aria-label="Перемотка" aria-valuetext={clock(time) + ' из ' + clock(duration)}
      style={{'--progress':100*time/duration+'%'}}
      onPointerDown={e=>{dragging.current=true; e.currentTarget.setPointerCapture(e.pointerId);}}
      onChange={e=>dragging.current ? setDraft(e.target.valueAsNumber) : commit(e.target)}
      onPointerUp={e=>commit(e.currentTarget)}
      onLostPointerCapture={()=>{dragging.current=false;setDraft(null);}}/>
    <span className="music-bar__time">{clock(duration)}</span>
  </div>;
}

export function PlayerVolume({track, send, compact = false}) {
  const [draft, setDraft] = useState(null);
  const level = Math.round((track.volume ?? 1)*100);
  const percent = draft ?? level;
  const restore = useRef(100);
  // Echoes from the other window can lag behind a drag. Use the local value
  // until the guest acknowledges it, or resync if playback has gone away.
  useEffect(() => {
    if (draft === null) return;
    if (level === draft) { setDraft(null); return; }
    const timer = setTimeout(()=>setDraft(null), 800);
    return () => clearTimeout(timer);
  }, [level, draft]);
  function change(value) {
    if (percent > 0) restore.current = percent;
    setDraft(value);
    send('volume', {value:value/100});
  }
  const previous = draft === null && track.restoreVolume > 0
    ? Math.max(1, Math.round(track.restoreVolume*100)) : restore.current;
  const label = percent ? 'Выключить звук плеера' : 'Включить звук плеера';
  return <div className={compact ? 'music-bar__vol' : 'player-volume'}>
    <button className="volume-toggle" type="button" aria-label={label} title={label}
      onClick={()=>change(percent ? 0 : previous)}>
      <HubIcon name={percent ? 'sound' : 'silent'}/>
    </button>
    <input type="range" min="0" max="1" step="0.01" value={percent/100}
      aria-label="Громкость плеера" aria-valuetext={percent+'%'} title={'Громкость · '+percent+'%'}
      style={{'--progress':percent+'%'}} onChange={e=>change(Math.round(e.target.valueAsNumber*100))}/>
    {!compact && <output aria-hidden="true">{percent}%</output>}
  </div>;
}

export function TransportIcon({name}) {
  const shape={
    play:'M7 4v16l13-8z', pause:'M6 4h4v16H6zM14 4h4v16h-4z',
    next:'M5 5v14l11-7zM17 5h2v14h-2z', prev:'M19 5v14L8 12zM5 5h2v14H5z',
  };
  return <svg viewBox="0 0 24 24" fill="currentColor" width="1.2em" height="1.2em" aria-hidden="true">
    <path d={shape[name]}/>
  </svg>;
}

const paths = {
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-3.5M14 9c1-2 2-3 4-3h3m-3-3 3 3-3 3',
  repeat:'M3 11V9a3 3 0 0 1 3-3h14m-3-3 3 3-3 3m4 4v2a3 3 0 0 1-3 3H4m3-3-3 3 3 3',
  queue:'M3 5h17M3 11h10M3 17h8m5-5 5 4-5 4z',
};
function Mode({name, active, onClick, label, badge}) {
  return <button type="button" className={'pm-'+name} onClick={onClick} aria-pressed={active} aria-label={label} title={label}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]}/>
    </svg>{badge && <span>{badge}</span>}
  </button>;
}

export function PlayModes({track, send, open, toggle}) {
  const {queue, repeat} = track;
  if (!queue && repeat == null) return null;
  return <div className="play-modes">
    {queue?.shuffled != null && <Mode name="shuffle" label="Перемешать" active={queue.shuffled} onClick={()=>send('shuffle')}/>}
    {queue?.count > 0 && <Mode name="queue" label={open ? 'Скрыть очередь' : 'Показать очередь'}
      active={open} badge={'Очередь · ' + queue.count} onClick={toggle}/>}
    {repeat != null && <Mode name="repeat" active={!!repeat} onClick={()=>send('repeat')}
      badge={repeat===2 ? '1' : null} label={['Повтор выключен','Повтор очереди','Повтор трека'][repeat]}/>}
  </div>;
}

export function QueueView({track, send, target}) {
  const [query, search] = useState('');
  const [page, go] = useState(-1);
  const callback = useRef(send);
  callback.current = send;
  const {queue} = track;
  useEffect(()=>{
    const request = () => callback.current('queue', {query, page, target});
    const timer = setTimeout(request, query ? 180 : 0);
    const refresh = setInterval(request, 7000);
    return ()=>{clearTimeout(timer); clearInterval(refresh);};
  }, [target, page, query, track.trackSerial, track.title, queue.shuffled, queue.count]);
  const data = queue.pages[target];
  const ready = data && data.query === query;
  return <div className="pq">
    <div className="pq-head">
      <input type="search" maxLength="80" aria-label="Поиск в очереди" placeholder="Трек или исполнитель"
        value={query} onChange={e=>{search(e.target.value);go(0);}}/>
      <button onClick={()=>{search('');go(-1);}}>К текущему</button>
    </div>
    <div className="pq-list">
      {!ready ? <small>Загружаем очередь…</small> : !data.count ? <small>Ничего не найдено</small> :
        data.rows.map(row=><button key={row.index} aria-current={row.current} disabled={!queue.canChoose || row.current}
          onClick={()=>callback.current('choose',{index:row.index,title:row.title,artist:row.artist})}>
          <span>{row.current ? '▸' : row.index+1}</span><b>{row.title}</b><span>{row.artist}</span>
          <time>{row.duration > 0 ? clock(row.duration) : ''}</time>
        </button>)}
    </div>
    {ready && data.pages>1 && <div className="pq-pages">
      <button aria-label="Назад по очереди" disabled={!data.page} onClick={()=>go(data.page-1)}>‹</button>
      {data.page+1} / {data.pages}
      <button aria-label="Дальше по очереди" disabled={data.page+1>=data.pages} onClick={()=>go(data.page+1)}>›</button>
    </div>}
  </div>;
}
