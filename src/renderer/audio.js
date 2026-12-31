import { useSyncExternalStore } from 'react';
import { getHub, mixFor, alertsFor, subscribe } from './hub.js';
import {originalService} from './accounts.mjs';

const guests = new Map(),
  listeners = new Set();
let current = { playing: [], calls: [], speaking: false, quiet: [], failedOutputs: [] };
const discordVoices = new Map();
const discordChannel = new BroadcastChannel('chinazes:discord-voice');
function voice({token, on}) {
  const before = discordVoices.size;
  clearTimeout(discordVoices.get(token));
  if (on) discordVoices.set(token, setTimeout(()=>voice({token,on:false}), 2400));
  else discordVoices.delete(token);
  if (before !== discordVoices.size) update();
}
discordChannel.onmessage = event => voice(event.data);
function speak(g, on) {
  if (!on && !discordVoices.has(g.token)) return;
  const message = {token:g.token, on};
  voice(message);
  discordChannel.postMessage(message);
}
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
  const quiet = current.quiet.includes(id);
  const level = Math.max(0, Math.min(100, prefs.duckLevel ?? 25)) / 100;
  let output;
  try {
    const saved = prefs.outputs?.[id];
    if (saved && saved.origin === new URL(view.getURL()).origin) output = {origin:saved.origin,deviceId:saved.deviceId};
  } catch {}
  const muted = (mode === 'off' && !call && !g.connected) || mix.muted || mix.volume === 0;
  const settings = {
    gain: Math.max(0, Math.min(1, mix.volume / 100)) * (quiet ? sessions.size ? 0.25 : level : 1),
    output,
    previews: prefs.blockPreviews,
    tiktok: originalService(id) === 'tiktok',
    tiktokAutoplay: prefs.tiktokAutoplay !== false,
    mode,
    musicPlayer: g.musicPlayer,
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
    if (g.call || g.connected) calls.add(g.id);
    const mix = mixFor(g.id);
    if (g.playing && (g.mode !== 'off' || g.call) && !mix.muted && mix.volume > 0) playing.add(g.id);
  }
  const prefs = getHub();
  const speaking = discordVoices.size > 0;
  const conversation = prefs.ducking && ([...calls].some(id=>originalService(id)!=='discord') ||
    (prefs.discordDucking && speaking));
  const quiet = new Set(), failedOutputs = new Set();
  for (const g of guests.values()) {
    if (g.failed) failedOutputs.add(g.id);
    if (!calls.has(g.id) && (sessions.size || (conversation && originalService(g.id)!=='discord'))) quiet.add(g.id);
  }
  const next = { playing: [...playing], calls: [...calls], speaking, quiet:[...quiet], failedOutputs:[...failedOutputs] };
  if (force || JSON.stringify(next) !== JSON.stringify(current)) {
    current = next;
    guests.forEach((g, view) => apply(view, g));
    listeners.forEach((fn) => fn());
  }
}
subscribe(() => update(true));
export async function outputDevices(id) {
  const entries = [...guests].filter(([view,g])=>g.id===id && view.isConnected && g.mode!=='off');
  const [view] = entries.find(([,g])=>g.mode==='visible') || entries[0] || [];
  if (!view) throw Error('Открой приложение, чтобы выбрать устройство.');
  const origin = new URL(view.getURL()).origin;
  const result = await view.executeJavaScript(`(async()=>{
    if (!navigator.mediaDevices?.enumerateDevices || !HTMLMediaElement.prototype.setSinkId) return null;
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter(d=>d.kind==='audiooutput' && d.deviceId && d.deviceId!=='default')
      .map(d=>({deviceId:d.deviceId, label:d.label}));
  })()`);
  if (!Array.isArray(result) || !view.isConnected || new URL(view.getURL()).origin !== origin)
    throw Error('Вкладка не поддерживает выбор устройства.');
  const devices = result.filter(d=>typeof d?.deviceId==='string' && d.deviceId.length<=256).slice(0,64)
    .map((d,i)=>({deviceId:d.deviceId, label:String(d.label || 'Выход '+(i+1)).slice(0,100)}));
  return {origin, devices};
}

export function attachAudio(view, id, musicPlayer=false) {
  const g = { id, mode: 'off', musicPlayer, call: false, playing: false, token:crypto.randomUUID() };
  guests.set(view, g);
  function onIpc(e) {
    if (e.channel === 'chinazes:audio-activity') g.playing = !!e.args[0];
    else if (e.channel === 'chinazes:call') g.call = !!e.args[0];
    else if (e.channel === 'chinazes:output-error') g.failed = !!e.args[0];
    else if (e.channel === 'chinazes:discord' && originalService(id)==='discord') {
      g.connected = e.args[0] === true;
      speak(g, g.connected && e.args[1] === true);
    }
    else return;
    update();
  }
  function reset(e) {
    if (e.isInPlace || e.isMainFrame === false) return;
    g.call = false;
    g.failed = g.connected = false;
    speak(g, false);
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
      speak(g, false);
      update();
    },
  };
}
export function activeMedia(view) {
  const guest = guests.get(view);
  return !!(guest?.call || guest?.connected || guest?.playing);
}
