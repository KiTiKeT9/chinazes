import {useSyncExternalStore} from 'react';
import {read} from './hub.js';
import {emptyLibrary, changeLibrary} from './music.mjs';

const key = 'chinazes:music-v1';
const listeners = new Set();
function restore() {
  const saved = read(key, {});
  const rows = value => Array.isArray(value) ? value.filter(row =>
    typeof row?.title === 'string' && typeof row.key === 'string' && typeof row.url === 'string' &&
    Number.isFinite(row.at) && Math.abs(row.at) <= 8640000000000000) : [];
  return {...emptyLibrary, record:saved.record !== false, glow:saved.glow !== false,
    history:rows(saved.history), favorites:rows(saved.favorites)};
}
let library = restore();
function notify(value) {
  library = value;
  listeners.forEach(fn => fn());
}
window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) notify(restore());
});
function watch(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const getLibrary = () => library;
export const useLibrary = () => useSyncExternalStore(watch, getLibrary);
export function editMusic(type, item, value) {
  // Detached panes can finish listening to two tracks at the very same time.
  const commit = () => writeMusic(type,item,value);
  return navigator.locks ? navigator.locks.request(key,commit) : commit();
}
function writeMusic(type, item, value) {
  try {
    const next = changeLibrary(restore(), {type, item, value, at:Date.now()});
    localStorage.setItem(key, JSON.stringify(next));
    notify(next);
  } catch (error) {
    notify({...library, error:error.name === 'QuotaExceededError'
      ? 'Не хватает места для медиатеки.' : error.message});
  }
}

// User-imported files live separately from small preferences and URL lists.
export async function lyricFile(id, contents) {
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open('chinazes-lyrics', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('files', contents === undefined ? 'readonly' : 'readwrite');
      const files = tx.objectStore('files');
      const op = contents === undefined ? files.get(id) : contents === null ? files.delete(id) : files.put(contents,id);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(Error('Не удалось сохранить текст на диске.'));
    });
  } finally { db.close(); }
}
