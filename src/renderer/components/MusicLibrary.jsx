import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Artwork, Timeline, TransportIcon} from './PlayerTools.jsx';
import {HubIcon} from './HubPopover.jsx';
import {useLibrary, editMusic, lyricFile} from '../music-store.js';
import {parseLyrics, lyricIndex} from '../music.mjs';
import {Highlight,KaraokeHeader,lyricClock,useLyricDelay} from './Karaoke.jsx';
import {watchLyrics} from '../service-lyrics.mjs';
import {searchLyrics} from '../lyrics-search.mjs';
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

export function Favorite({item}) {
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

function LyricsLookup({track,choose,automatic}) {
  const [busy,setBusy]=useState(false),[message,tell]=useState('');
  const [options,list]=useState([]);
  const request=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if (!automatic || !track.artist || !track.title) return;
    // Debounce rapid track changes. Cancel only the request we started.
    let controller;
    const timer=setTimeout(()=>{
      if (request.current) return;
      search();
      controller=request.current;
    },350);
    return ()=>{
      clearTimeout(timer);
      if (controller && request.current===controller) {
        controller.abort();
        request.current=null;
        setBusy(false);
      }
    };
  },[automatic,track.title,track.artist]);
  async function search() {
    if (request.current) return;
    const controller=request.current=new AbortController();
    setBusy(true);tell('');list([]);
    try {
      const version=await window.chinazes.app.getVersion();
      if (controller.signal.aborted) return;
      const results=await searchLyrics(track,version,controller.signal);
      if (controller.signal.aborted) return;
      if (results[0]?.exact) choose(results[0].lines);
      else if (results.length) {list(results);tell('Выбери версию трека');}
      else tell('Совпадений в LRCLIB нет. Можно добавить свой TXT или LRC.');
    } catch (e) {
      if (!controller.signal.aborted) tell(e.name==='Error'?e.message:'Не удалось подключиться к LRCLIB. Проверь сеть.');
    } finally {
      if (request.current===controller) request.current=null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="cp-lookup">
    <button className="cp-action" onClick={search} disabled={busy}>{busy?'Ищем текст…':'Найти в LRCLIB'}</button>
    <small>В LRCLIB передаются только название трека и исполнитель.</small>
    {message && <small role="status">{message}</small>}
    {options.map(({artist,title,duration,lines,synced},i)=>
      <button key={i} className="cp-match" onClick={()=>choose(lines)}>
        <span>{artist} · {title}</span>
        <small>{Math.floor(duration/60)}:{String(Math.floor(duration%60)).padStart(2,'0')} · {synced?'В такт':'Текст'}</small>
      </button>)}
  </div>;
}

export function SyncedText({active,send,provider,embedded,onPreview,minimize,sing,karaoke,cover,autoLookup,setAutoLookup,openSite}) {
  const id = active.item.key;
  const [fileLines, setLines] = useState([]);
  const [found,setFound]=useState([]);
  const [error, fail] = useState('');
  const [index, highlight] = useState(-1);
  const input = useRef(null), scroll = useRef(null);
  const revision = useRef(0);
  const [source,select]=useState('loading');
  const [delay,change]=useLyricDelay(id);
  const [status,report]=useState('loading');
  const [reason,explain]=useState('');
  const [retry,reload]=useState(0);
  const {view,state,updatedAt}=active;
  const base=provider?.id;
  const external=useRef(minimize);
  external.current=minimize;
  useEffect(()=>{
    const request = ++revision.current;
    lyricFile(id).then(raw=>{
      if (request!==revision.current) return;
      if (raw) setLines(parseLyrics(raw));
      select(raw || !embedded?'file':'service');
    }).catch(()=>{
      if (request!==revision.current) return;
      fail('Не удалось открыть сохранённый текст.');
      select(embedded?'service':'file');
    });
    return ()=>{++revision.current;};
  },[id,embedded]);
  useEffect(()=>{
    if (!base || source!=='service') return;
    report('loading');
    const stop=watchLyrics(view,{base,title:state.title,artist:state.artist,publicId:state.publicId},embedded,(phase,reason)=>{
      explain(reason || '');
      report(phase);
      if (embedded) onPreview(phase==='ready' || phase==='preparing'?{view,key:id}:null);
      else if (phase==='ready') external.current?.();
    });
    return ()=>{stop();onPreview(null);};
  },[source,retry,view,id,base,embedded,state.title,state.artist,state.publicId,onPreview]);
  const local=source==='file' && fileLines.length>0;
  const lines=source==='search'?found:fileLines;
  const display=local || source==='search';
  const native=embedded && !display && source==='service' && status==='ready';
  const available=!!karaoke && (native || (display && lines.length>0));
  const stage=sing && available;
  const timed=display && lines[0]?.time!=null;
  const vk=base==='vk' && embedded;
  const lookupSetting=vk && setAutoLookup && <label className="cp-auto-lookup">
    <input type="checkbox" checked={!!autoLookup} onChange={e=>setAutoLookup(e.target.checked)}/>
    <span>Искать в LRCLIB, если VK не открыл текст
      <small>Только во вкладке «Текст» до закрытия плеера</small></span>
  </label>;
  useEffect(()=>{
    if (!display) return;
    function follow() {
      highlight(lyricIndex(lines,lyricClock(active,delay)));
    }
    follow();
    if (state.paused) return;
    const timer = setInterval(follow,100);
    return ()=>clearInterval(timer);
  },[updatedAt,state,lines,display,delay]);
  useEffect(()=>{
    const row = scroll.current?.children[index];
    if (row) row.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  },[index,lines,display,stage]);
  async function save(file) {
    const request = ++revision.current;
    fail('');
    try {
      if (file && (file.size > 262144 || !/\.(lrc|txt)$/i.test(file.name))) throw Error('Выбери файл LRC или TXT до 256 КБ.');
      const raw = file ? await file.text() : null;
      const parsed = file ? parseLyrics(raw, /\.txt$/i.test(file.name)) : [];
      if (request !== revision.current) return;
      await lyricFile(id,file && /\.txt$/i.test(file.name) ? {plain:raw} : raw);
      if (request === revision.current) {
        setLines(parsed);
        select(file || !embedded?'file':'service');
      }
    } catch (e) { fail(e.message || 'Ошибка импорта текста.'); }
  }
  return <>
    {stage && <KaraokeHeader {...{active,native,timed,delay,change,cover}} close={()=>karaoke(false)}/>}
    <div className="ml-options">
      {available && <button className="cs-sing" onClick={()=>karaoke(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8">
          <circle cx="15" cy="8" r="5.5"/><path d="M10 10 3 19l2 2 9-8M12 4l7 7"/></svg>Караоке</button>}
      <input ref={input} hidden type="file" accept=".lrc,.txt" onChange={event=>{
        const file = event.target.files[0];
        if (file) save(file);
        event.target.value='';
      }}/>
      {provider && <button className="cp-lyrics" disabled={source==='loading' || (source==='service' && (status==='loading' || status==='preparing'))}
        onClick={()=>{report('loading');select('service');reload(i=>i+1);}}>
        {source==='service'?'↻ Обновить':embedded?'Текст из сервиса':'Открыть в сервисе ↗'}</button>}
      {fileLines.length>0 && !local && <button onClick={()=>select('file')}>Мой текст</button>}
      <button onClick={()=>input.current.click()}>{fileLines.length?'Заменить текст':'Выбрать LRC или TXT'}</button>
      {local && <button onClick={()=>save(null)}>Удалить текст</button>}
    </div>
    {error && <small role="alert">{error}</small>}
    {source==='search' && <small className="cp-source">LRCLIB · {found[0].time===null?'Текст':'Текст с синхронизацией'}</small>}
    {source==='search' && !stage && lookupSetting}
    {provider && !display ? (status==='ready' || status==='preparing') && embedded ?
      <div className="cp-words-slot" aria-label={'Текст · '+provider.name}/> :
      <div className="cp-empty cp-words-empty">
        {status==='missing' || source==='file'?<>
          <b>{source==='file'?'Трек играет во вкладке '+provider.name:reason==='no-button'?'В меню VK нет кнопки «Текст»':
            reason==='no-lyrics'?'В VK у этого трека пока нет текста':
            reason==='timeout'?'VK не открыл текст':'Текст недоступен'}</b>
          {vk && openSite ? <button className="cp-open-vk" onClick={openSite}>Проверить в VK ↗</button> :
            <small>{source==='file'?'Открой текст во вкладке или найди его здесь.':
              'Не удалось открыть слова трека в «'+provider.name+'».'}</small>}
          <LyricsLookup track={state} automatic={vk && autoLookup && source==='service'}
            choose={rows=>{setFound(rows);select('search');}}/>
          {lookupSetting}
        </>:<><i className="cp-spinner"/><b role="status">Проверяем текст · {provider.name}</b></>}
      </div> : lines.length ? <div ref={scroll} className="ml-lyrics">
      {lines.map(({time,value},i)=>time==null ? <p key={i}>{value}</p> : <button key={i} aria-current={index===i} disabled={time+delay>state.duration}
        onClick={()=>send('seek',{time:Math.max(0,time+delay)})}>
        {stage && index===i?<Highlight active={active} line={lines[i]} next={lines[i+1]?.time} delay={delay}/>:value || '···'}
      </button>)}
    </div> : <div className="ml-empty"><b>Текст в такт музыке</b>
      Добавь текст TXT или файл LRC с метками времени. Он сохранится на этом компьютере для следующего прослушивания.</div>}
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
