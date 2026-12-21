import { firstProfile } from './assistants.mjs';

const legacy = 'chinazes:ai-history';
export const selectionKey = 'chinazes:assistant';
export const updates = new BroadcastChannel('chinazes:assistants:v1');
let connection;

function database() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const open = indexedDB.open('chinazes-assistants', 1);
    const migrated = [];
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('profiles', { keyPath: 'id' }).add(firstProfile());
      const chats = db.createObjectStore('chats');
      // Retain both old histories if the desktop used a separate key.
      for (const key of [legacy, legacy + ':desktop']) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        try {
          const messages = JSON.parse(raw);
          if (!Array.isArray(messages)) continue;
          migrated.push({ key, raw, messages });
        } catch {
          /* Leave unreadable data untouched. */
        }
      }
      const primary = migrated[0]?.messages || [];
      const other = migrated[1];
      const messages = other && other.raw !== migrated[0].raw ? [...other.messages, ...primary] : primary;
      chats.put({ messages, revision: 0 }, ['chez', '']);
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      for (const { key, raw } of migrated)
        if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
      resolve(open.result);
    };
  });
  return connection;
}

function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function listProfiles() {
  const db = await database();
  const rows = await read(db.transaction('profiles').objectStore('profiles').getAll());
  return rows.sort((a, b) => a.created - b.created);
}
export async function loadChat({ id, project }) {
  const db = await database();
  return (
    (await read(db.transaction('chats').objectStore('chats').get([id, project]))) || {
      messages: [],
      revision: 0,
    }
  );
}

// Serialize writes across the main panel and the desktop window. A stale editor
// must never resurrect a deleted profile or overwrite newer messages.
async function write(profile, action, chat) {
  const db = await database();
  const tx = db.transaction(['profiles', 'chats'], 'readwrite');
  const profiles = tx.objectStore('profiles');
  const chats = tx.objectStore('chats');
  const { id, project, revision } = profile;
  let result, conflict;
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error(conflict || 'Ошибка записи. Проверь свободное место на диске.'));
  });
  const current = await read(profiles.get(id));
  if (action === 'chat') {
    const key = [id, project];
    const previous = await read(chats.get(key));
    const latest = previous?.revision || 0;
    // Two simultaneous replies may both finish. Append the second exchange
    // to the latest chat, but never append across a concurrent clear.
    const clear = chat.messages.length === 0;
    if (!current || (clear && latest !== chat.revision) || (previous?.clearedAt || 0) > chat.revision) {
      conflict = 'Чат изменился в другом окне. Открой его заново.';
      tx.abort();
    } else {
      result = latest + 1;
      const messages =
        latest === chat.revision ? chat.messages : [...previous.messages, ...chat.messages.slice(-2)];
      chats.put(
        {
          revision: result,
          messages: messages.slice(-200),
          clearedAt: clear ? result : previous?.clearedAt || 0,
        },
        key,
      );
    }
  } else if ((current ? current.revision : 0) !== revision || (!current && action === 'remove')) {
    conflict = 'Профиль изменился в другом окне. Открой редактор заново.';
    tx.abort();
  } else if (action === 'remove') {
    profiles.delete(id);
    chats.delete(IDBKeyRange.bound([id], [id, []]));
  } else {
    result = { ...profile, revision: revision + 1 };
    profiles.put(result);
  }
  await done;
  updates.postMessage({ id, project, action });
  return result;
}
export const storeProfile = (profile) => write(profile, 'save');
export const storeChat = (profile, messages, revision) => write(profile, 'chat', { messages, revision });
export function removeProfile(profile) {
  if (profile.id === 'chez') throw new Error('Основной профиль нельзя удалить.');
  return write(profile, 'remove');
}
