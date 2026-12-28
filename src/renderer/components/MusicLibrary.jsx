import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Artwork, Timeline, TransportIcon} from './PlayerTools.jsx';
import {HubIcon} from './HubPopover.jsx';
import {useLibrary, editMusic, lyricFile} from '../music-store.js';
import {parseLyrics, lyricIndex} from '../music.mjs';
import './music-library.css';

function Note() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="18" height="18" aria-hidden="true">
    <path d="M9 17V6l12-3v11M9 10l12-3"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="18" cy="14" rx="3" ry="2.5"/>
  </svg>;
}

export function LibraryButton({onClick}) {
  return <button className="ml-open" onClick={onClick}><Note/>Медиатека<span>История и избранное</span></button>;
}

export function Glow({url}) {
  const {glow} = useLibrary();
  return glow && url ? <span className="ml-glow" aria-hidden="true"><Artwork url={url} fallback={null}/></span> : null;
}

function Favorite({item}) {
  const {favorites} = useLibrary();
  const liked = favorites.some(row => row.key === item.key);
  const label = liked ? 'Убрать из избранного' : 'В избранное';
  return <button className="ml-heart" title={label} aria-label={label + ' · ' + item.title} aria-pressed={liked}
    onClick={()=>editMusic('favorite',item)}>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill={liked?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8">
      <path d="M12 21 3.9 13A5.8 5.8 0 0 1 12 4.7 5.8 5.8 0 0 1 20.1 13Z"/>
    </svg>
  </button>;
}

export function LibraryActions({item, open}) {
  return <div className="ml-actions">
    <button onClick={()=>open('history')}><Note/>Медиатека</button>
    {item && <><button onClick={()=>open('lyrics')}>Текст</button><Favorite item={item}/></>}
  </div>;
}

function SyncedText({active, send}) {
  const id = active.item.key;
  const [lines, setLines] = useState([]);
  const [error, fail] = useState('');
  const [index, highlight] = useState(-1);
  const input = useRef(null), scroll = useRef(null);
  const revision = useRef(0);
  useEffect(()=>{
    const request = ++revision.current;
    lyricFile(id).then(raw=>{
      if (request === revision.current && raw) setLines(parseLyrics(raw));
    }).catch(()=>fail('Не удалось открыть сохранённый текст.'));
    return ()=>{++revision.current;};
  },[id]);
  const {state, updatedAt} = active;
  useEffect(()=>{
    if (!lines.length) return;
    function follow() {
      const dt = state.paused ? 0 : Math.min(1.2, Math.max(0,Date.now()-updatedAt)/1000);
      highlight(lyricIndex(lines, state.currentTime + dt * (state.rate || 1)));
    }
    follow();
    if (state.paused) return;
    const timer = setInterval(follow,100);
    return ()=>clearInterval(timer);
  },[updatedAt, state, lines]);
  useEffect(()=>{
    const row = scroll.current?.children[index];
    if (row) row.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  },[index,lines]);
  async function save(file) {
    const request = ++revision.current;
    fail('');
    try {
      if (file && (file.size > 262144 || !/\.lrc$/i.test(file.name))) throw Error('Выбери файл LRC до 256 КБ.');
      const raw = file ? await file.text() : null;
      const parsed = file ? parseLyrics(raw) : [];
      if (request !== revision.current) return;
      await lyricFile(id,raw);
      if (request === revision.current) setLines(parsed);
    } catch (e) { fail(e.message || 'Ошибка импорта текста.'); }
  }
  return <>
    <div className="ml-options">
      <input ref={input} hidden type="file" accept=".lrc" onChange={event=>{
        const file = event.target.files[0];
        if (file) save(file);
        event.target.value='';
      }}/>
      <button onClick={()=>input.current.click()}>{lines.length?'Заменить LRC':'Выбрать LRC'}</button>
      {lines.length>0 && <button onClick={()=>save(null)}>Удалить текст</button>}
    </div>
    {error && <small role="alert">{error}</small>}
    {lines.length ? <div ref={scroll} className="ml-lyrics">
      {lines.map(({time,value},i)=><button key={i} aria-current={index===i} disabled={time>state.duration}
        onClick={()=>send('seek',{time})}>{value || '···'}</button>)}
    </div> : <div className="ml-empty"><b>Текст в такт музыке</b>
      Добавь свой файл LRC с метками времени. Он останется на компьютере и откроется при следующем прослушивании этого трека.</div>}
  </>;
}

const tabs = {history:'История',favorites:'Избранное',lyrics:'Текст'};
const when = new Intl.DateTimeFormat('ru',{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'});

export default function MusicLibrary({active, send, close, initial}) {
  const library = useLibrary();
  const [tab, select] = useState(initial);
  const [search, find] = useState('');
  const [confirm, ask] = useState(false);
  const [error, fail] = useState('');
  const ref = useRef(null);
  useEffect(()=>{
    const dialog = ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const track = active?.state;
  const rows = library[tab]?.filter(item=>[item.title,item.artist,item.source].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  async function open(item) {
    try {
      const url = new URL(item.url);
      if (url.protocol !== 'https:' || !await window.chinazes.panels.musicSite(url.href)) throw Error();
      fail('');
    } catch { fail('Не удалось открыть ссылку в браузере.'); }
  }
  return createPortal(<dialog className="ml" aria-label="Медиатека" ref={ref}
    onKeyDown={e=>e.stopPropagation()} onCancel={close} onClick={e=>{if(e.target===ref.current) close();}}>
    <div className="ml-main">
      <header><Note/><h2>Медиатека</h2>
        <label><input type="checkbox" checked={library.glow} onChange={e=>editMusic('glow',null,e.target.checked)}/> Подсветка</label>
        <button aria-label="Закрыть медиатеку" onClick={close}><HubIcon name="close"/></button>
      </header>
      {track && <section className="ml-now">
        <Glow url={track.artwork}/>
        <div className="ml-cover"><Artwork url={track.artwork} fallback={<Note/>}/></div>
        <div className="ml-info"><small>{track.paused?'На паузе':'Сейчас играет'} · {active.serviceName}</small>
          <strong title={track.title}>{track.title}</strong><span>{track.artist}</span>
        </div>
        <div className="ml-transport">
          {active.item && <Favorite item={active.item}/>}
          <button aria-label="Предыдущий" onClick={()=>send('prev')}><TransportIcon name="prev"/></button>
          <button className="ml-play" aria-label={track.paused?'Продолжить':'Пауза'} onClick={()=>send(track.paused?'play':'pause')}>
            <TransportIcon name={track.paused?'play':'pause'}/>
          </button>
          <button aria-label="Следующий" onClick={()=>send('next')}><TransportIcon name="next"/></button>
        </div>
        <Timeline key={active.id+track.trackSerial} track={track} send={send}/>
      </section>}
      <nav>{Object.entries(tabs).map(([id,title])=><button key={id} aria-pressed={id===tab}
        onClick={()=>{select(id);find('');ask(false);fail('');}}>{title}{library[id] && <small>{library[id].length}</small>}</button>)}</nav>
      {(error || library.error) && <small role="alert">{error || library.error}</small>}
      {tab==='lyrics' ? active?.item && track.duration>0
        ? <SyncedText key={active.item.key} active={active} send={send}/>
        : <div className="ml-empty">Для синхронизации включи трек с доступной перемоткой.</div>
      : <>
        <div className="ml-options">
          <input type="search" aria-label="Поиск в медиатеке" value={search} placeholder="Исполнитель, трек или сервис" onChange={e=>find(e.target.value)}/>
          {tab==='history' && <label><input type="checkbox" checked={library.record} onChange={e=>editMusic('record',null,e.target.checked)}/> Вести историю</label>}
        </div>
        <div className="ml-list" key={tab}>
          {rows.map(item=><div className="ml-row" key={item.key}>
            <div className="ml-info"><b title={item.title}>{item.title}</b><span>{[item.artist,item.source].filter(Boolean).join(' · ')}</span></div>
            <time>{when.format(item.at)}</time>
            <Favorite item={item}/>
            <button className="ml-link" title={item.url} onClick={()=>open(item)}>{item.exact?'Оригинал':'Сервис'} <HubIcon name="pop"/></button>
            {tab==='history' && <button title="Убрать из истории" onClick={()=>editMusic('remove',item)}><HubIcon name="close"/></button>}
          </div>)}
          {!rows.length && <div className="ml-empty"><Note/><b>{search.trim()?'Совпадений нет':tab==='favorites'?'Пока нет избранного':'История пуста'}</b>
            {search.trim()?'Попробуй другое название.':tab==='favorites'?'Нажми на сердечко рядом с треком.':library.record?
              'Включи музыку в VK, YouTube или другом плеере. Через 5 секунд трек появится здесь.':'Ведение истории выключено.'}</div>}
        </div>
        <footer>
          {confirm ? <>Очистить историю? Избранное сохранится.
            <button onClick={()=>ask(false)}>Отмена</button>
            <button onClick={()=>{editMusic('clear');ask(false);}}>Очистить</button>
          </> : <><span>Ссылки открываются в браузере</span>
            {tab==='history' && !!library.history.length && <button onClick={()=>ask(true)}>Очистить историю</button>}</>}
        </footer>
      </>}
    </div>
  </dialog>,document.querySelector('.app') || document.body);
}
