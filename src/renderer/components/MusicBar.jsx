import {useHub} from '../hub.js';
import {serviceOf} from '../panes.js';
import {mediaViews} from '../guest-media.js';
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
  const {priority, mixer}=useHub();
  const [sharing, setSharing] = useState(false);
  const [revision, rescan] = useState(0);
  const sourcesRef = useRef(new Map());
  const [tick, setTick] = useState(0); // bump to re-render on state map changes
  const [activeId, setActiveId] = useState(null);
  const [seekDraft, setSeekDraft] = useState(null);
  const [vol, setVol] = useState(1);
  const [showList, setShowList] = useState(false);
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
    announce();
    window.addEventListener('chinazes:media-request',announce);
    window.addEventListener('chinazes:player',control);
    return()=>{window.removeEventListener('chinazes:media-request',announce);window.removeEventListener('chinazes:player',control)};
  },[active?.id,active?.webview,active?.state?.paused,active?.state?.volume,active?.state?.title,active?.state?.artist]);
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
      } else if (['prev','play','pause','next'].includes(command.action)) {
        sendTo(src, command.action);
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
        const {title, artist, currentTime, duration, paused, kind, trackSerial} = state;
        return {...view, track:{title, artist, currentTime, duration, paused, kind, trackSerial}};
      }),
    });
  }, [sharing, revision, tick, activeId, mixer]);
  useEffect(()=>{setSeekDraft(null);},[activeId]);

  // Sync volume slider when active state changes (but not while user is sliding).
  useEffect(() => {
    if (active?.state && seekDraft == null) {
      setVol(active.state.volume);
    }
  }, [active?.id, active?.state?.volume, seekDraft]);

  // Close popup on outside click.
  useEffect(() => {
    if (!showList) return;
    const onDoc = (e) => {
      if (!e.target.closest('.music-bar-popup') && !e.target.closest('.music-bar')) {
        setShowList(false);
      }
    };
    document.addEventListener('mousedown', onDoc, true);
    return () => document.removeEventListener('mousedown', onDoc, true);
  }, [showList]);

  function send(action, extra) {
    if (!active?.webview) return;
    try { active.webview.send('chinazes:media-cmd', { action, ...extra }); } catch {}
  }
  function sendTo(src, action, extra) {
    if (!src?.webview) return;
    try { src.webview.send('chinazes:media-cmd', { action, ...extra }); } catch {}
  }

  if (!active || !active.state) return null;
  const s = active.state;
  const t = seekDraft != null ? seekDraft : s.currentTime;
  const dur = s.duration || 0;
  const otherSources = sources.filter((x) => x.id !== activeId && x.state);

  return (
    <div className="music-bar-wrap">
      <motion.div
        className="music-bar"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <button
          className="music-bar__art-btn"
          onClick={() => setShowList((v) => !v)}
          title={otherSources.length ? `+${otherSources.length} ещё источников` : 'Источник'}
        >
          <div className="music-bar__art">
            {s.artwork
              ? <img src={s.artwork} alt="" draggable={false} />
              : <div className="music-bar__art-fallback">♪</div>}
          </div>
          {otherSources.length > 0 && (
            <span className="music-bar__more-badge">+{otherSources.length}</span>
          )}
        </button>
        <button
          className="music-bar__meta"
          onClick={() => setShowList((v) => !v)}
          title="Переключить источник"
        >
          <span className="music-bar__title" title={s.title}>{s.title || 'Без названия'}</span>
          {s.artist && <span className="music-bar__artist" title={s.artist}>{s.artist}</span>}
        </button>
        <button className="music-bar__btn" onClick={() => send('prev')} title="Предыдущий">⏮</button>
        <button
          className="music-bar__btn music-bar__btn--play"
          onClick={() => send(s.paused ? 'play' : 'pause')}
          title={s.paused ? 'Воспроизвести' : 'Пауза'}
        >{s.paused ? '▶' : '⏸'}</button>
        <button className="music-bar__btn" onClick={() => send('next')} title="Следующий">⏭</button>
        {dur > 0 && (
          <div className="music-bar__seek">
            <span className="music-bar__time">{fmt(t)}</span>
            <input
              type="range" min={0} max={Math.max(1, dur)} step={1}
              value={Math.min(t, dur)}
              onChange={(e) => setSeekDraft(parseFloat(e.target.value))}
              onMouseUp={(e) => { send('seek', { time: parseFloat(e.target.value) }); setSeekDraft(null); }}
              onTouchEnd={(e) => { send('seek', { time: parseFloat(e.target.value) }); setSeekDraft(null); }}
            />
            <span className="music-bar__time">{fmt(dur)}</span>
          </div>
        )}
        {!s.sessionOnly && <div className="music-bar__vol">
          <span style={{ opacity: 0.6 }}>🔊</span>
          <input
            type="range" min={0} max={1} step={0.01} value={vol}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setVol(v);
              send('volume', { value: v });
            }}
          />
        </div>}
      </motion.div>

      <AnimatePresence>
        {showList && (
          <motion.div
            className="music-bar-popup"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
          >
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
                    {st.artwork
                      ? <img src={st.artwork} alt="" />
                      : <div className="music-bar__art-fallback">♪</div>}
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
                  >{st.paused ? '▶' : '⏸'}</button>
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
    </div>
  );
}

function fmt(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return `${h}:${String(mm).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${m}:${String(r).padStart(2, '0')}`;
}
