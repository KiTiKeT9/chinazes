import { useEffect, useState, useRef } from 'react';
import { read, setGameProfile } from '../hub.js';
import { gameMix } from '../game-profile.mjs';
const key = 'chinazes:playbook';
let live = null;
export function book() {
  return read(key, {});
}
export function running() {
  return live;
}
const subscribers = new Set();
function announce() {
  for (const f of subscribers) f();
}
export function useGames() {
  const [, refresh] = useState(0);
  useEffect(() => {
    const f = () => refresh((n) => n + 1);
    subscribers.add(f);
    return () => subscribers.delete(f);
  }, []);
  return { games: book(), active: live };
}
function applySession(settings) {
  const levels = gameMix(settings, live.workspaceMix);
  setGameProfile({
    session:live.session || live.start, name:live.name,
    quiet:!!settings.quiet, levels, edits:{}, temporary:Object.keys(levels).length > 0,
  });
}
export function changeGame(id, data) {
  const items = book();
  try {
    localStorage.setItem(key, JSON.stringify({ ...items, [id]: { ...items[id], ...data } }));
  } catch {
    return false;
  }
  if (live?.id === id && ('quiet' in data || 'volumes' in data)) applySession({...items[id], ...data});
  announce();
  return true;
}
export function endGame() {
  if (!live) return;
  const { id, start } = live;
  live = null;
  setGameProfile(null);
  changeGame(id, { played: (book()[id]?.played || 0) + Math.max(0, Date.now() - start) });
  announce();
}
function startGame({ id, steam, name, automatic, session }, spaces) {
  if (live?.id === id) return;
  const prefs = book()[id] || {};
  const game = prefs.track ?? steam;
  if (game) endGame();
  const start = Date.now();
  changeGame(id, { last: start });
  if (game) {
    live = { id, name, start, automatic, session };
    const target = spaces.items.find(s => s.id === prefs.space);
    if (target && spaces.load(target, {game:true})) live.workspaceMix = target.mixer;
    else if (!prefs.space) spaces.openApps(prefs.apps);
    applySession(prefs);
    announce();
  }
  if (prefs.hide) window.dispatchEvent(new Event('cc-hide-library'));
}
export function useLaunchEvents(spaces) {
  const latest = useRef(spaces);
  latest.current = spaces;
  useEffect(() => {
    const unsub = window.chinazes?.center?.onEvent((event) => {
      if (event.kind === 'start') startGame(event, latest.current);
      if (event.kind === 'exit' && event.id === live?.id && live?.session === event.session) endGame();
      if (event.kind === 'download')
        activity(
          'download',
          'Загрузки',
          event.name,
          event.state === 'completed' ? 'Загрузка завершена' : 'Загрузка прервана',
        );
    });
    window.addEventListener('pagehide', endGame);
    return () => {
      unsub?.();
      window.removeEventListener('pagehide', endGame);
    };
  }, []);
}
export function activity(kind, name, title, body) {
  window.dispatchEvent(
    new CustomEvent('chinazes-notification', {
      detail: {
        serviceId: 'cc-' + kind,
        serviceName: name,
        payload: { title, body, tag: crypto.randomUUID() },
      },
    }),
  );
}
export function formatTime(ms = 0) {
  const sec = Math.floor(ms / 1000);
  return sec < 60
    ? sec + ' с'
    : sec < 3600
      ? Math.floor(sec / 60) + ' мин'
      : Math.floor(sec / 3600) + ' ч ' + (Math.floor(sec / 60) % 60) + ' мин';
}
