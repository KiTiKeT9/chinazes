import { firstProfile } from './assistants.mjs';
import { mainThread, chatKey, indexKey, describe, findThreads } from './chatHistory.mjs';

const legacy = 'chinazes:ai-history';
export const selectionKey = 'chinazes:assistant';
export const updates = new BroadcastChannel('chinazes:assistants:v1');
let connection;

export function database() {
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
export async function loadChat(profile, thread = mainThread) {
  const db = await database();
  const chats = db.transaction('chats').objectStore('chats');
  const [item, meta] = await Promise.all([
    read(chats.get(chatKey(profile, thread))),
    read(chats.get(indexKey(profile, thread))),
  ]);
  if (!item && thread !== mainThread) return null;
  const chat = item || { messages: [], revision: 0 };
  return { ...chat, title: meta?.title || describe(thread, chat).title };
}
export async function listChats(profile, includeBlank = false) {
  const db = await database();
  const store = db.transaction('chats').objectStore('chats');
  const prefix = [profile.id, profile.project, 0];
  const rows = await read(store.getAll(IDBKeyRange.bound(prefix, [...prefix, []])));
  if (!rows.some((r) => r.thread === mainThread)) {
    const original = await read(store.get(chatKey(profile, mainThread)));
    if (original?.messages.length || includeBlank)
      rows.push(describe(mainThread, original || { messages: [], revision: 0 }));
  }
  return findThreads(rows);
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
  const thread = chat?.thread;
  if (action === 'chat' || action === 'thread') {
    const key = chatKey(profile, thread);
    const index = indexKey(profile, thread);
    const previous = await read(chats.get(key));
    const meta = await read(chats.get(index));
    const latest = previous?.revision || 0;
    // Two simultaneous replies may both finish. Append the second exchange
    // to the latest chat, but never append across a concurrent clear.
    const clear = chat.messages?.length === 0;
    const op = chat.operation;
    if (
      !current ||
      (op === 'create' ? !!previous : !previous && thread !== mainThread) ||
      ((clear || op === 'delete') && latest !== chat.revision) ||
      (previous?.clearedAt || 0) > chat.revision
    ) {
      conflict = 'Чат изменился в другом окне. Открой его заново.';
      tx.abort();
    } else if (op === 'delete') {
      if (thread === mainThread)
        chats.put({ revision: latest + 1, clearedAt: latest + 1, messages: [] }, key);
      else chats.delete(key);
      chats.delete(index);
    } else if (op) {
      const row = previous || { messages: [], revision: 0 };
      if (!previous) chats.put(row, key);
      const next = meta || describe(thread, row, { updated: Date.now() });
      if (op === 'pin') next.pinned = chat.value;
      if (op === 'rename') next.name = next.title = chat.value;
      chats.put(next, index);
      result = thread;
    } else {
      result = latest + 1;
      const messages =
        latest === chat.revision ? chat.messages : [...previous.messages, ...chat.messages.slice(-2)];
      const row = { revision: result, messages, clearedAt: clear ? result : previous?.clearedAt || 0 };
      chats.put(row, key);
      chats.put(describe(thread, row, { ...meta, updated: Date.now() }), index);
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
  updates.postMessage({ id, project, action, thread, operation: chat?.operation });
  return result;
}
export const storeProfile = (profile) => write(profile, 'save');
export const storeChat = (profile, messages, revision, thread = mainThread) =>
  write(profile, 'chat', { messages, revision, thread });
export const createChat = (profile) =>
  write(profile, 'thread', { operation: 'create', thread: crypto.randomUUID() });
export function editChat(profile, row, operation, value) {
  if (operation === 'rename') {
    value = value.trim();
    if (!value || value.length > 80) throw Error('Название должно содержать от 1 до 80 символов.');
  }
  if (!['pin', 'rename', 'delete'].includes(operation)) throw Error('Неизвестная операция.');
  return write(profile, 'thread', { operation, thread: row.thread, revision: row.revision, value });
}
export function removeProfile(profile) {
  if (profile.id === 'chez') throw new Error('Основной профиль нельзя удалить.');
  return write(profile, 'remove');
}
