import {TransportIcon, Artwork, Timeline, PlayerVolume, PlayModes, QueueView} from './PlayerTools.jsx';
import {controlTrack} from './playIntent.mjs';
import {useHub} from '../hub.js';
import {serviceOf} from '../panes.js';
import {originalService} from '../accounts.mjs';
import {providers} from '../chez-player.mjs';
import {mediaViews} from '../guest-media.js';
import MusicLibrary, {Glow, LibraryActions} from './MusicLibrary.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// Aggregates `chinazes-media-state` events from all webviews and renders a
// compact transport. Source priority:
//   1. User explicit pick (sticks until source dies after 12s stale)
//   2. Active (visible) service's source if playing
//   3. Current source if still playing
//   4. Any playing source
//   5. Current or most recently updated paused source
//
// Click on the bar opens a list of all live sources so the user can swap.

export default function MusicBar({ activeServiceId }) {
  // serviceId -> { state, webview, updatedAt, lastPlayingAt }
  const {priority, mixer, streamer}=useHub();
  const [sharing, setSharing] = useState(false);
  const [revision, rescan] = useState(0);
  const sourcesRef = useRef(new Map());
  const [tick, setTick] = useState(0); // bump to re-render on state map changes
  const [activeId, setActiveId] = useState(null);
  const [queueOpen, showQueue] = useState(false);
  const [showList, setShowList] = useState(false);
  const [library, openLibrary] = useState(null);
  useEffect(()=>{
    const show = () => {setShowList(false); openLibrary('history');};
    window.addEventListener('chinazes:music-library', show);
    return ()=>window.removeEventListener('chinazes:music-library', show);
  },[]);
  const userPickedRef = useRef(false); // sticks the user's choice
  const activeServiceIdRef = useRef(activeServiceId);
  activeServiceIdRef.current = activeServiceId;

  // Map -> array helper
  const sources = useMemo(() => {
    return [...sourcesRef.current.entries()].map(([id, v]) => ({ id, ...v }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const active = sources.find((s) => s.id === activeId) || null;

  useEffect(() => {
    function reconcile() {
      const all = [...sourcesRef.current.entries()].filter(([, v]) => v.state);
      if (!all.length) {
        setActiveId(null);
        userPickedRef.current = false;
        return;
      }
      const cur = activeId ? sourcesRef.current.get(activeId) : null;
      const curPlaying = cur && cur.state && !cur.state.paused;

      // A manual selection lets the user resume a recently paused source.
      if (userPickedRef.current && cur?.state) return;

      const preferred = priority && all.find(([id,v])=>serviceOf(id)===priority && !v.state.paused);
      if(preferred){setActiveId(preferred[0]);return;}

      // Prefer the currently visible service's source if it's playing.
      const activeIdNow = activeServiceIdRef.current;
      if (activeIdNow) {
        const activeSource = sourcesRef.current.get(activeIdNow);
        if (activeSource && activeSource.state && !activeSource.state.paused) {
          setActiveId(activeIdNow);
          return;
        }
      }

      // Keep current if it's playing.
      if (curPlaying) return;

      // Look for any playing source.
      const playing = all.find(([, v]) => v.state && !v.state.paused);
      if (playing) {
        setActiveId(playing[0]);
        return;
      }
      // No one playing: keep current paused source if any, otherwise pick most-recent.
      if (cur && cur.state) return;
      all.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
      setActiveId(all[0][0]);
    }

    function onMediaState(ev) {
      const { serviceId, serviceName, state, sender } = ev.detail || {};
      if (!serviceId) return;
      if (!state) {
        if (sourcesRef.current.get(serviceId)?.webview !== sender) return;
        sourcesRef.current.delete(serviceId);
        if (activeId === serviceId) userPickedRef.current=false;
      } else {
        const prev = sourcesRef.current.get(serviceId);
        sourcesRef.current.set(serviceId, {
          state,
          item: ev.detail.item,
          serviceName,
          webview: sender || prev?.webview,
          updatedAt: Date.now(),
          lastPlayingAt: !state.paused ? Date.now() : (prev?.lastPlayingAt || 0),
        });
      }
      setTick((x) => x + 1);
      reconcile();
    }

    window.addEventListener('chinazes-media-state', onMediaState);
    // Run reconcile immediately to pick up tab switch / activeId change.
    reconcile();
    // Periodic GC: drop stale (>12s no updates) and forget stale user-pick.
    const gc = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, v] of sourcesRef.current) {
        if (!v.webview?.isConnected || now - v.updatedAt > 12_000) {
          sourcesRef.current.delete(id);
          if (id === activeId) userPickedRef.current = false;
          changed = true;
        }
      }
      if (changed) {
        setTick((x) => x + 1);
        reconcile();
      }
    }, 5_000);
    return () => {
      window.removeEventListener('chinazes-media-state', onMediaState);
      clearInterval(gc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeServiceId,priority]);

  useEffect(()=>{
    const announce=()=>window.dispatchEvent(new CustomEvent('chinazes-selected-media',{
      detail:{serviceId:active?.id, state:active?.state},
    }));
    const control=e=>{if(['play','pause','next','prev'].includes(e.detail) && active?.webview?.isConnected)send(e.detail)};
    const voice = ({detail})=>{
      if (active?.webview?.isConnected) detail.answer = controlTrack(detail.intent, active.state, send);
    };
    window.addEventListener('chinazes:music-command',voice);
    announce();
    window.addEventListener('chinazes:media-request',announce);
    window.addEventListener('chinazes:player',control);
    return()=>{window.removeEventListener('chinazes:music-command',voice);window.removeEventListener('chinazes:media-request',announce);window.removeEventListener('chinazes:player',control)};
  },[active?.id,active?.webview,active?.state]);
  // An overlay command is addressed to the exact window and service the user
  // saw. A change of focus must never pause a different player.
  useEffect(() => {
    const game = window.chinazes?.game;
    if (!game) return;
    const off = game.onControl(command => {
      if (command === 'idle') return setSharing(false);
      if (command === 'auto') {
        userPickedRef.current = false;
        setActiveId(null);
        return;
      }
      if (command === 'sync') {
        mediaViews(true);
        setSharing(true);
        rescan(n => n + 1);
        return;
      }
      const src = sourcesRef.current.get(command?.id);
      if (!src?.webview?.isConnected) return;
      if (command.action === 'select') {
        userPickedRef.current = true;
        setActiveId(command.id);
      } else if (['prev','play','pause','next','seek','volume','repeat','shuffle','queue','choose'].includes(command.action)) {
        sendTo(src, command.action, command);
      }
    });
    game.track(null);
    return off;
  }, []);
  useEffect(() => {
    if (!sharing) return;
    const update = () => rescan(n => n + 1);
    window.addEventListener('chinazes:media-views', update);
    return () => window.removeEventListener('chinazes:media-views', update);
  }, [sharing]);
  useEffect(() => {
    if (!sharing) return;
    window.chinazes.game.track({
      activeId,
      sources: mediaViews().map(view => {
        const state = sourcesRef.current.get(view.id)?.state;
        if (!state) return view;
        const {title, artist, currentTime, duration, paused, kind, trackSerial, volume, restoreVolume} = state;
        return {...view, track:{title, artist, currentTime, duration, paused, kind, trackSerial, volume, restoreVolume,
          artwork:state.artwork, repeat:state.repeat,
          queue:state.queue && {...state.queue,pages:{panel:state.queue.pages.panel}},
        }};
      }),
    });
  }, [sharing, revision, tick, activeId, mixer]);
  useEffect(()=>{showQueue(false);},[activeId, showList]);

  // Close popup on outside click.
  useEffect(() => {
    if (!showList) return;
    const onDoc = (e) => {
      if (!e.target.closest('.music-bar-popup') && !e.target.closest('.music-bar')) {
        setShowList(false);
      }
    };
    const escape=e=>{if(e.key==='Escape')setShowList(false);};
    document.addEventListener('mousedown', onDoc, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', onDoc, true);
      document.removeEventListener('keydown',escape);
    };
  }, [showList]);

  function send(action, extra) {
    if (!active?.webview) return;
    try { active.webview.send('chinazes:media-cmd', { action, ...extra }); } catch {}
  }
  function sendTo(src, action, extra) {
    if (!src?.webview) return;
    try { src.webview.send('chinazes:media-cmd', { action, ...extra }); } catch {}
  }

  const s = active?.state;
  const otherSources = sources.filter((x) => x.id !== activeId && x.state);

  return <>
    {library && <MusicLibrary initial={library} active={active} send={send} close={()=>openLibrary(null)}/>}
    {s && <div className="music-bar-wrap">
      <motion.div
        className="music-bar"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <Glow url={s.artwork}/>
        <button
          className="music-bar__art-btn"
          onClick={() => setShowList((v) => !v)}
          title={otherSources.length ? `+${otherSources.length} ещё источников` : 'Источник'}
        >
          <div className="music-bar__art">
            <Artwork url={s.artwork} fallback={<div className="music-bar__art-fallback">♪</div>}/>
          </div>
          {otherSources.length > 0 && (
            <span className="music-bar__more-badge">+{otherSources.length}</span>
          )}
        </button>
        <button
          className="music-bar__meta"
          onClick={() => setShowList((v) => !v)}
          title="Плеер и источники" aria-expanded={showList}
        >
          <span className="music-bar__title" title={s.title}>{s.title || 'Без названия'}</span>
          {s.artist && <span className="music-bar__artist" title={s.artist}>{s.artist}</span>}
        </button>
        <button className="music-bar__btn" onClick={() => send('prev')} title="Предыдущий"><TransportIcon name="prev"/></button>
        <button
          className="music-bar__btn music-bar__btn--play"
          onClick={() => send(s.paused ? 'play' : 'pause')}
          title={s.paused ? 'Воспроизвести' : 'Пауза'}
        ><TransportIcon name={s.paused?'play':'pause'}/></button>
        <button className="music-bar__btn" onClick={() => send('next')} title="Следующий"><TransportIcon name="next"/></button>
        <Timeline key={activeId+s.trackSerial} track={s} send={send} compact/>
        <PlayerVolume key={activeId+s.kind} track={s} send={send} compact/>
      </motion.div>

      <AnimatePresence>
        {showList && (
          <motion.div
            className="music-bar-popup"
            initial={{ opacity: 1, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
          >
            <PlayModes track={s} send={send} open={queueOpen} toggle={()=>showQueue(!queueOpen)}/>
            {queueOpen && s.queue && <QueueView key={activeId} track={s} send={send} target="bar"/>}
            {!streamer && providers.some(p=>p.id===originalService(serviceOf(activeId))) &&
              <button className="btn btn--ghost btn--small" onClick={()=>{
                setShowList(false);
                window.dispatchEvent(new CustomEvent('chinazes:open-player',{detail:{id:serviceOf(activeId)}}));
              }}>Открыть Chez Player ↗</button>}
            <LibraryActions item={active.item} open={tab=>{setShowList(false);openLibrary(tab);}}/>
            <div className="music-bar-popup__title">Все источники</div>
            {sources.map((src) => {
              const st = src.state;
              if (!st) return null;
              const isActive = src.id === activeId;
              return (
                <div
                  key={src.id}
                  className={`mbp-row ${isActive ? 'mbp-row--active' : ''}`}
                >
                  <div className="mbp-row__art">
                    <Artwork url={st.artwork} fallback={<div className="music-bar__art-fallback">♪</div>}/>
                  </div>
                  <div className="mbp-row__meta">
                    <div className="mbp-row__title" title={st.title}>{st.title || src.id}</div>
                    <div className="mbp-row__sub">
                      <span className={`mbp-row__dot ${st.paused ? 'mbp-row__dot--paused' : 'mbp-row__dot--playing'}`} />
                      {st.paused ? 'Пауза' : 'Играет'} · {src.serviceName || src.id}
                    </div>
                  </div>
                  <button
                    className="music-bar__btn"
                    onClick={() => sendTo(src, st.paused ? 'play' : 'pause')}
                    title={st.paused ? 'Play' : 'Pause'}
                  ><TransportIcon name={st.paused?'play':'pause'}/></button>
                  {!isActive && (
                    <button
                      className="btn btn--ghost btn--small"
                      onClick={() => {
                        setActiveId(src.id);
                        userPickedRef.current = true;
                        setShowList(false);
                      }}
                      title="Сделать активным"
                    >→</button>
                  )}
                </div>
              );
            })}
            {userPickedRef.current && (
              <button
                className="btn btn--ghost btn--small mbp-auto"
                onClick={() => { userPickedRef.current = false; setActiveId(null); setShowList(false); }}
              >Авто-выбор</button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>}
  </>;
}
