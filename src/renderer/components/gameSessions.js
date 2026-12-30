import { useEffect, useState, useRef } from 'react';
import { read, setGameProfile, useHub } from '../hub.js';
import { gameMix } from '../game-profile.mjs';
import {relievePressure} from './GuestLife.jsx';
const key = 'chinazes:playbook';
let live = null;
export function book() {
  return read(key, {});
}
export function running() {
  return live;
}
const pending = new Map();
export function launchGame(id,signal) {
  if (pending.has(id)) return pending.get(id);
  const task = (async()=>{
    const prefs=book()[id];
    if (prefs?.freeVideo && (prefs.track ?? id.startsWith('steam:'))) {
      await relievePressure(true).catch(()=>{});
      try {
        const ai=window.chinazes.ai;
        const state=await ai.listLocalModels('strata');
        if (state.external===false && state.loaded?.length===1 && !state.busyAction) {
          await ai.localServer('strata','unload',state.loaded[0]);
          window.dispatchEvent(new CustomEvent('model-state',{detail:{provider:'strata'}}));
        }
      } catch {
        activity('game','Игры','Модель осталась в памяти','Чез занята или сервер недоступен. Продолжаю запуск.');
      }
    }
    if (signal?.aborted) return false;
    return window.chinazes.apps.launch(id);
  })().finally(()=>pending.delete(id));
  pending.set(id,task);
  return task;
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
  const { id, start, session = start } = live;
  live = null;
  setGameProfile(null);
  const prefs=book()[id] || {};
  const duration=Math.max(0,Date.now()-start);
  const {average,peak,shots=0,clips=0}=latestMetrics?.session===session ? latestMetrics : {};
  changeGame(id, { played:(prefs.played || 0)+duration, sessions:(prefs.sessions || 0)+1,
    longest:Math.max(prefs.longest||0,duration),
    recent:[{start,duration,average,peak,shots,clips},...(prefs.recent||[])].slice(0,12) });
  announce();
}
let latestMetrics;
function startGame({ id, steam, name, automatic, session, external }, spaces) {
  if (live?.id === id) return;
  if (external && live) return;
  const prefs = book()[id] || {};
  const game = prefs.track ?? steam;
  if (game) endGame();
  const start = Date.now();
  changeGame(id, { last: start });
  if (game) {
    live = { id, name, start, automatic, session, external };
    const target = spaces.items.find(s => s.id === prefs.space);
    if (target && spaces.load(target, {game:true})) live.workspaceMix = target.mixer;
    else if (!prefs.space) spaces.openApps(prefs.apps);
    applySession(prefs);
    announce();
  }
  if (prefs.hide) window.dispatchEvent(new Event('cc-hide-library'));
}
export function useLaunchEvents(spaces,enabled=true) {
  const latest = useRef(spaces);
  latest.current = spaces;
  const {games,active}=useGames();
  const {externalGames=false,gameHud=false,replayLength=60}=useHub();
  const tracked=JSON.stringify(Object.fromEntries(Object.entries(games)
    .filter(([,prefs])=>typeof prefs?.track==='boolean').map(([id,prefs])=>[id,prefs.track])));
  useEffect(()=>{
    window.chinazes?.game?.session?.({active:active && {
      id:active.id,name:active.name,session:active.session ?? active.start,start:active.start,external:active.external,
    },tracked:JSON.parse(tracked),external:enabled && externalGames,hud:gameHud,seconds:replayLength});
  },[active,tracked,externalGames,gameHud,replayLength,enabled]);
  useEffect(() => {
    const off=window.chinazes?.game?.performance?.(state=>{latestMetrics=state;});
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
      off?.();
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
