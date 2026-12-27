import { useSyncExternalStore } from 'react';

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
  ducking: true,
  blockPreviews: true,
  tiktokAutoplay: true,
  priority: '',
  dnd: false,
  alerts: {},
  ...read(key, {}),
};
const subscribers = new Set();
export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
export const getHub = () => prefs;
export const useHub = () => useSyncExternalStore(subscribe, getHub);
export function updateHub(changes) {
  const next = { ...prefs, ...changes };
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    return false;
  }
  prefs = next;
  subscribers.forEach((fn) => fn());
  return true;
}
export function updateService(group, id, value) {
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
export function isPinned(id) {
  return prefs.pinned[id] ?? messengers.has(id);
}
export function powerMode(){return window.chinazesGame&&prefs.autoGame!==false?'game':prefs.power}
export function lowPower() {
  const mode = powerMode();
  return mode === 'game' || mode === 'eco';
}
// Only the primary renderer owns game sessions. Share their active flag with
// existing and newly opened detached panels and the desktop companion.
export function syncGamePower(primary) {
  const channel = new BroadcastChannel('chinazes:game-power');
  if (primary) {
    const announce = () => {
      channel.postMessage(!!window.chinazesGame);
      prefs = {...prefs};
      subscribers.forEach(fn => fn());
    };
    channel.onmessage = e => { if (e.data === 'query') announce(); };
    window.addEventListener('cc-power', announce);
    announce();
  } else {
    channel.onmessage = e => {
      if (typeof e.data !== 'boolean') return;
      window.chinazesGame = e.data;
      prefs = {...prefs};
      subscribers.forEach(fn => fn());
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
  return voiceChats.has(id) || ['twitch', 'spotify', 'yamusic', 'vk', 'youtube'].includes(id);
}

window.addEventListener('storage', (event) => {
  if (event.key === key) {
    prefs = { ...prefs, ...read(key, {}) };
    subscribers.forEach((fn) => fn());
  }
});
export const mixFor = (id) => prefs.mixer[id] || { volume: 100, muted: false };
export const alertsFor = (id) => prefs.alerts[id] || 'all';
