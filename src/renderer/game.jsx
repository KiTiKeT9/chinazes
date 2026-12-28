import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserPane} from './components/WorkDesk.jsx';
import {BrandIcon} from './components/Icons.jsx';
import {serviceOf} from './panes.js';
import avatar from './chinazes.png';
import './game.css';
import {Hud,GameDesk} from './components/GameDesk.jsx';
import {TransportIcon, Artwork, PlayModes, QueueView, Timeline, PlayerVolume} from './components/PlayerTools.jsx';

const api = window.game;
const key = 'chinazes:overlay-draft';

function Player({windows, visible}) {
  const [queueFor, showQueue] = useState('');
  const [picked, pick] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [skip, setSkip] = useState(null);
  const sources = windows.flatMap(({owner, detached, activeId, sources}) => sources.map(s => ({
    ...s, owner, detached, primary: activeId === s.id, key: owner + '/' + s.id,
    label: s.name + (s.id.endsWith(':copy') ? ' · 2' : '') + (detached ? ' · в окне' : ''),
  })));
  const available = sources.filter(s => s.track);
  const playing = available.filter(s => !s.track.paused && !s.muted);
  const selected = available.find(s => s.key === picked);
  const source = selected || playing.find(s => !s.detached && s.primary) || playing[0] ||
    available.find(s => s.primary) || available[0];
  const track = source?.track;
  const trackKey = JSON.stringify([source?.key, track?.trackSerial, track?.title, track?.artist]);
  // Receipt of an IPC command alone doesn't mean the service changed tracks.
  useEffect(() => {
    if (!skip) return;
    if (!visible || skip.key !== trackKey) {
      setSkip(null);
      return;
    }
    const timer = setTimeout(() => setSkip(skip.failed ? null : {...skip, failed:true}), skip.failed ? 3500 : 5000);
    return () => clearTimeout(timer);
  }, [skip, trackKey, visible]);
  useEffect(() => { if (picked && !selected) pick(''); }, [picked, selected?.key]);
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => setRefreshing(false), 550);
    return () => clearTimeout(timer);
  }, [refreshing]);
  const expanded = !!(track?.queue && queueFor === source.key);
  const send = (action, extra) => command(action,source,extra);
  function command(action, item = source, extra) {
    if (action === 'prev' || action === 'next') setSkip({key:trackKey});
    else if (action !== 'queue' && action !== 'volume') setSkip(null);
    if (item?.track) api.command({...extra,action, owner:item.owner, id:item.id}).then(ok => {
      if (!ok) api.command('sync');
    });
  }
  const status = s => !s.track ? 'Нет трека' : s.track.paused ? 'Пауза' : s.muted ? 'Без звука в микшере' :
    s.track.volume === 0 ? 'Без звука' : 'Играет';
  if (!visible) return null;
  return <section className="player">
    <div className="source-list">
      <div className="source-head">
        <b>Вкладки Chinazes · {sources.length}</b>
        {selected && <button onClick={()=>{pick(''); api.command('auto');}}>Автовыбор</button>}
        <button onClick={()=>{setRefreshing(true); api.command('sync');}} disabled={refreshing}>
          {refreshing ? 'Проверяем…' : '↻ Обновить'}
        </button>
      </div>
      {sources.length > 0 && <div className="sources">
        {sources.map(s => <button key={s.key} aria-pressed={s.key === source?.key}
          disabled={!s.track} data-service={s.id} title={s.track?.title || 'В этой вкладке нет активного плеера'}
          onClick={()=>{pick(s.key); command('select', s);}}>
          <BrandIcon id={serviceOf(s.id)} width={21} height={21} aria-hidden="true"/>
          <span><b>{s.label}</b><small>{status(s)}{s.mode === 'background' ? ' · в фоне' : ''}</small></span>
        </button>)}
      </div>}
    </div>
    <div className={'now-playing' + (expanded?' expanded':'')}>
      {expanded ? <QueueView key={source.key} track={track} send={send} target="panel"/> :
        <Artwork url={track?.artwork} fallback={<div className="disc" aria-hidden="true"><img src={avatar} alt="" /></div>}/>}

      {track && <div className="playing-from" role="status">
        {source.label} · {skip?.key === trackKey
          ? (skip.failed ? 'Трек не сменился. Проверь очередь.' : 'Переключаем…')
          : (track.kind === 'video' ? 'Видео' : 'Аудио') + ' · ' + status(source)}
      </div>}
      <h1 title={track?.title}>{track ? track.title || 'Без названия' : 'Музыка не играет'}</h1>
      {track ? track.artist && <p title={track.artist}>{track.artist}</p> :
        <p>Запусти трек во вкладке Chinazes. Звук других программ здесь не отображается.</p>}
      {track && <Timeline key={trackKey} track={track} send={send}/>}
      {track && <div className="transport">
        <button aria-label="Предыдущий" onClick={()=>command('prev')}><TransportIcon name="prev"/></button>
        <button aria-label={track.paused ? 'Воспроизвести' : 'Пауза'} onClick={()=>command(track.paused?'play':'pause')}>
          <TransportIcon name={track.paused?'play':'pause'}/>
        </button>
        <button aria-label="Следующий" onClick={()=>command('next')}><TransportIcon name="next"/></button>
      </div>}
      {track && <PlayerVolume key={source.key+track.kind} track={track} send={send}/>}
      {track && <PlayModes track={track} send={send} open={expanded} toggle={()=>showQueue(expanded?'':source.key)}/>}
    </div>
  </section>;
}

function GamePanel() {
  const [players, setPlayers] = useState([]);
  const [features, setFeatures] = useState({});
  const [page, change] = useState('music');
  const [saved, show] = useState([]);
  const [text, edit] = useState(() => localStorage.getItem(key) || '');
  const [status, report] = useState('');
  const [busy, lock] = useState(false);
  const refresh = () => api.notes().then(show).catch(() => report('Не удалось открыть список заметок.'));
  useEffect(() => {
    const offTrack = api.onTrack(setPlayers);
    const offFeatures = api.onFeatures(setFeatures);
    api.command('features').then(setFeatures);
    api.command('sync');
    const onKey = e => { if (e.key === 'Escape') api.command('close'); };
    document.addEventListener('keydown', onKey);
    return () => { offTrack(); offFeatures(); document.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => {
    if (page === 'notes' && features.notes) refresh();
    else if (page === 'notes') change('music');
  }, [page,features.notes]);
  async function save() {
    if (!text.trim() || busy) return;
    lock(true);
    try {
      await api.save(text.trim());
      edit('');
      localStorage.removeItem(key);
      report('Заметка сохранена');
      api.command('notes');
      await refresh();
    } catch { report('Не удалось сохранить заметку. Повтори попытку.'); }
    finally { lock(false); }
  }
  return <main className="game">
    <header><span>✦</span> CHINAZES <button aria-label="Закрыть панель" onClick={()=>api.command('close')}>×</button></header>
    <nav>
      <button aria-pressed={page === 'music'} onClick={()=>change('music')}>Музыка</button>
      {features.notes && <button aria-pressed={page === 'notes'} onClick={()=>change('notes')}>Заметки</button>}
      <button aria-pressed={page === 'web'} onClick={()=>change('web')}>Браузер</button>
      <button aria-pressed={page === 'game'} onClick={()=>change('game')}>Игра</button>
      {features.ai && <button onClick={()=>api.command('chez')}><img src={avatar} alt=""/>Чез</button>}
    </nav>
    <Player windows={players} visible={page === 'music'} />
    {features.notes && page === 'notes' && <section className="memo">
      <textarea aria-label="Текст заметки" autoFocus maxLength={12000} disabled={busy} placeholder="Запиши мысль или ссылку…" value={text}
        onKeyDown={e=>{ if (e.ctrlKey && e.key === 'Enter') save(); }}
        onChange={e=>{edit(e.target.value);report('');localStorage.setItem(key,e.target.value)}}/>
      <div><small role="status">{status || 'Ctrl + Enter'}</small><button disabled={busy || !text.trim()} onClick={save}>Сохранить</button></div>
      <h2>Последние записи</h2>
      {saved.length ? saved.map(n=><p key={n.id}>{n.text}</p>) : <small>Здесь появятся текстовые заметки.</small>}
    </section>}
    {page === 'web' && <BrowserPane visible game />}
    {page === 'game' && <GameDesk notes={features.notes}/>}
    <footer>Esc · Вернуться к игре</footer>
  </main>;
}
createRoot(document.getElementById('root')).render(location.hash==='#hud'?<Hud/>:<GamePanel/>);
