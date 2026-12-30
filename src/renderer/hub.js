import { useSyncExternalStore } from 'react';

import {applyProfile} from './game-profile.mjs';
import {originalService} from './accounts.mjs';

const key = 'chinazes:hub-v1';
export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
let prefs = {
  power: 'balanced',
  pinned: {},
  mixer: {},
  outputs: {},
  discordDucking: true,
  duckLevel: 25,
  ducking: true,
  blockPreviews: true,
  tiktokAutoplay: true,
  priority: '',
  dnd: false,
  streamer: false,
  alerts: {},
  ...read(key, {}),
};
const subscribers = new Set();
export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
let profile = null;
// Stream privacy wins over game overrides, without changing the saved DND timer.
const privacy = value => value.streamer ? { ...value, dnd: true } : value;
let effective = privacy(prefs);
function refresh() {
  effective = privacy(applyProfile(prefs, profile));
  subscribers.forEach(fn => fn());
}
export const getBaseHub = () => prefs;
export const getHub = () => effective;
export const useHub = () => useSyncExternalStore(subscribe, getHub);
export function updateHub(changes) {
  const next = { ...prefs, ...changes };
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    return false;
  }
  prefs = next;
  refresh();
  return true;
}
export function updateService(group, id, value) {
  if (group === 'mixer' && profile?.temporary) {
    const edit = {session:profile.session, id, value};
    if (primaryWindow) editLevel(edit);
    else powerChannel?.postMessage({edit});
    return true;
  }
  return updateHub({ [group]: { ...prefs[group], [id]: value } });
}
export const profiles = [
  ['performance', 'Производительность', 'Без выгрузки'],
  ['balanced', 'Баланс', 'Через 15 минут'],
  ['game', 'Игровой', 'Через 1 минуту'],
  ['eco','Экономия','Через 3 минуты · минимум эффектов'],
];
const voiceChats = new Set(['discord', 'lolka', 'telegram']);
const messengers = new Set([...voiceChats, 'vk', 'gmail', 'instagram', 'x']);
export const privateService = s => s.custom || s.virtual === 'organizer' || messengers.has(originalService(s.account || s.id));
export function isPinned(id) {
  return prefs.pinned[id] ?? messengers.has(originalService(id));
}
export function powerMode(){return window.chinazesGame&&prefs.autoGame!==false?'game':prefs.power}
export function lowPower() {
  const mode = powerMode();
  return mode === 'game' || mode === 'eco';
}
// Only the primary renderer owns game sessions. Overrides never enter the
// persistent hub, even when a detached panel changes the mixer mid-game.
let powerChannel, primaryWindow = false;
function publishProfile() {
  powerChannel?.postMessage({profile});
  refresh();
}
export function setGameProfile(next) {
  profile = next;
  window.chinazesGame = !!profile;
  publishProfile();
}
function editLevel({session, id, value}) {
  if (!profile?.temporary || profile.session !== session || typeof id !== 'string' ||
      !Number.isFinite(value?.volume) || value.volume < 0 || value.volume > 100) return;
  profile.edits[id] = {volume:value.volume, muted:!!value.muted};
  publishProfile();
}
export function syncGamePower(primary) {
  const channel = powerChannel = new BroadcastChannel('chinazes:game-power');
  primaryWindow = primary;
  if (primary) {
    channel.onmessage = e => {
      if (e.data === 'query') channel.postMessage({profile});
      else if (e.data?.edit) editLevel(e.data.edit);
    };
    publishProfile();
  } else {
    channel.onmessage = e => {
      if (!Object.hasOwn(e.data || {}, 'profile')) return;
      profile = e.data.profile;
      window.chinazesGame = !!profile;
      refresh();
    };
    channel.postMessage('query');
  }
}
export function idleDelay(id) {
  if (isPinned(id) || powerMode() === 'performance') return 0;
  return powerMode() === 'game' ? 60000 : powerMode()==='eco'?180000:900000;
}
export function keepAudio(id) {
  const saved = localStorage.getItem('chinazes:keep-audio-bg:' + id);
  if (saved != null) return saved === '1';
  return voiceChats.has(originalService(id)) || ['twitch', 'spotify', 'yamusic', 'vk', 'youtube'].includes(originalService(id));
}

window.addEventListener('storage', (event) => {
  if (event.key === key) {
    prefs = { ...prefs, ...read(key, {}) };
    refresh();
  }
});
export const mixFor = (id) => effective.mixer[id] || { volume: 100, muted: false };
export const alertsFor = (id) => prefs.alerts[id] || 'all';
