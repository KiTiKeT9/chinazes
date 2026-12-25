import { useEffect, useState } from 'react';
import { read } from '../hub.js';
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
export function changeGame(id, data) {
  const items = book();
  try {
    localStorage.setItem(key, JSON.stringify({ ...items, [id]: { ...items[id], ...data } }));
  } catch {
    return false;
  }
  announce();
  return true;
}
export function endGame() {
  if (!live) return;
  const { id, start } = live;
  live = null;
  window.chinazesGame = false;
  changeGame(id, { played: (book()[id]?.played || 0) + Math.max(0, Date.now() - start) });
  window.dispatchEvent(new Event('cc-power'));
  announce();
}
function startGame({ id, steam, name, automatic, session }) {
  if (live?.id === id) return;
  const prefs = book()[id] || {};
  const game = prefs.track ?? steam;
  if (game) endGame();
  const start = Date.now();
  changeGame(id, { last: start });
  if (game) {
    live = { id, name, start, automatic, session };
    window.chinazesGame = true;
    if (prefs.space) window.dispatchEvent(new CustomEvent('cc-workspace', { detail: prefs.space }));
    window.dispatchEvent(new Event('cc-power'));
    announce();
  }
  if (prefs.hide) window.dispatchEvent(new Event('cc-hide-library'));
}
export function useLaunchEvents(spaces) {
  useEffect(() => {
    const onSpace = (e) => {
      const target = spaces.items.find((s) => s.id === e.detail);
      if (target) spaces.load(target);
    };
    window.addEventListener('cc-workspace', onSpace);
    return () => window.removeEventListener('cc-workspace', onSpace);
  }, [spaces]);
  useEffect(() => {
    const unsub = window.chinazes?.center?.onEvent((event) => {
      if (event.kind === 'start') startGame(event);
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
