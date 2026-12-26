import { useSyncExternalStore } from 'react';
import { getHub, mixFor, alertsFor, subscribe } from './hub.js';

const guests = new Map(),
  listeners = new Set();
let current = { playing: [], calls: [] };
// Each renderer renews its own short lease so a crashed companion cannot
// permanently lower the volume. Mixer settings are never overwritten.
const sessions = new Map();
const channel = new BroadcastChannel('chinazes:voice-duck');
function setSession({ id, on }) {
  const had = sessions.size > 0;
  clearTimeout(sessions.get(id));
  if (on)
    sessions.set(
      id,
      setTimeout(() => setSession({ id, on: false }), 7000),
    );
  else sessions.delete(id);
  if (had !== sessions.size > 0) update(true);
}
channel.onmessage = (event) => setSession(event.data);
export function duckForAssistant() {
  const id = crypto.randomUUID();
  const send = (on) => {
    setSession({ id, on });
    channel.postMessage({ id, on });
  };
  send(true);
  const pulse = setInterval(() => send(true), 2000);
  const end = () => {
    window.removeEventListener('pagehide', end);
    clearInterval(pulse);
    send(false);
  };
  window.addEventListener('pagehide', end);
  return end;
}
export function useAudio() {
  return useSyncExternalStore(watch, () => current);
}
function watch(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function apply(view, g) {
  const { id, mode, call } = g;
  const prefs = getHub(),
    mix = mixFor(id);
  const duck =
    (sessions.size > 0 || (prefs.ducking && current.calls.length > 0)) && !current.calls.includes(id);
  const muted = (mode === 'off' && !call) || mix.muted || mix.volume === 0;
  const settings = {
    gain: Math.max(0, Math.min(1, mix.volume / 100)) * (duck ? 0.25 : 1),
    previews: prefs.blockPreviews,
    tiktok: id === 'tiktok',
    tiktokAutoplay: prefs.tiktokAutoplay !== false,
    mode,
    notifications: !prefs.dnd && alertsFor(id) !== 'off',
  };
  try {
    view.send('chinazes:policy', settings);
  } catch {}
  try {
    if (view.isAudioMuted() !== muted) view.setAudioMuted(muted);
  } catch {} // Reapplied at dom-ready.
}
function update(force = false) {
  const playing = new Set(),
    calls = new Set();
  for (const g of guests.values()) {
    if (g.call) calls.add(g.id);
    const mix = mixFor(g.id);
    if (g.playing && (g.mode !== 'off' || g.call) && !mix.muted && mix.volume > 0) playing.add(g.id);
  }
  const next = { playing: [...playing], calls: [...calls] };
  if (force || JSON.stringify(next) !== JSON.stringify(current)) {
    current = next;
    guests.forEach((g, view) => apply(view, g));
    listeners.forEach((fn) => fn());
  }
}
subscribe(() => update(true));
export function attachAudio(view, id) {
  const g = { id, mode: 'off', call: false, playing: false };
  guests.set(view, g);
  function onIpc(e) {
    if (e.channel === 'chinazes:audio-activity') g.playing = !!e.args[0];
    else if (e.channel === 'chinazes:call') g.call = !!e.args[0];
    else return;
    update();
  }
  function reset(e) {
    if (e.isInPlace || e.isMainFrame === false) return;
    g.call = false;
    g.playing = false;
    update();
  }
  view.addEventListener('ipc-message', onIpc);
  view.addEventListener('did-start-navigation', reset);
  view.addEventListener('render-process-gone', reset);
  return {
    apply(mode) {
      g.mode = mode;
      apply(view, g);
      update();
    },
    dispose() {
      view.removeEventListener('ipc-message', onIpc);
      view.removeEventListener('did-start-navigation', reset);
      view.removeEventListener('render-process-gone', reset);
      guests.delete(view);
      update();
    },
  };
}
