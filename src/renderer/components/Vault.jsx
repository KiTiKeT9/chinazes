import React, { useState, useEffect } from 'react';
import { database } from './assistantStore';
import { newProfile } from './assistants.mjs';
import { wallpaperStore } from './Appearance';
import { getBaseHub, updateHub, profiles as modes } from '../hub';
function hubSettings(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  if (modes.some(([key]) => key === input.power)) out.power = input.power;
  for (const k of ['autoGame', 'mediaKeys', 'resume', 'ducking', 'blockPreviews', 'tiktokAutoplay', 'dnd','smartSleep'])
    if (typeof input[k] === 'boolean') out[k] = input[k];
  for (const k of ['alerts', 'pinned', 'mixer']) {
    const values = input[k];
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    out[k] = Object.fromEntries(
      Object.entries(values)
        .filter(([id, v]) => {
          if (!/^[\w.:-]{1,160}$/.test(id)) return false;
          if (k === 'alerts') return ['all', 'quiet', 'off'].includes(v);
          if (k === 'pinned') return typeof v === 'boolean';
          return (
            typeof v?.muted === 'boolean' && Number.isFinite(v.volume) && v.volume >= 0 && v.volume <= 100
          );
        })
        .map(([id, v]) => [id, k === 'mixer' ? { muted: v.muted, volume: v.volume } : v]),
    );
  }
  return out;
}
const keys = {
  look: ['appearance:v1', 'widgets', 'widget-size', 'palette'],
  work: [
    'workspaces',
    'sidebar-order',
    'hidden-services',
    'ui-prefs:v1',
    'axis',
    'cross',
    'split-ratio',
    'playbook',
    'launch-screen',
  ],
  notes: ['scratch'],
  profiles: [],
  chats: [],
};
const groups = {
  look: 'Оформление и обои',
  work: 'Пространства и приложения',
  notes: 'Заметки и файлы',
  profiles: 'Ассистенты и память',
  chats: 'История чатов',
};
const req = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
async function encode(blob) {
  if (!blob) return null;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
function decode(value) {
  if (!value) return null;
  if (!/^data:(image\/(png|webp|jpeg|avif)|video\/(mp4|webm));base64,/.test(value))
    throw Error('Неподдерживаемые обои.');
  const [meta, payload] = value.split(',');
  const parts = [];
  for (let i = 0; i < payload.length; i += 65536) {
    const bin = atob(payload.slice(i, i + 65536));
    parts.push(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  return new Blob(parts, { type: meta.slice(5, -7) });
}
export async function collect(selection = Object.keys(groups)) {
  const data = { prefs: {} };
  for (const k of selection) {
    data[k] = true;
    for (const id of keys[k]) {
      const v = localStorage.getItem('chinazes:' + id);
      if (v !== null) data.prefs[id] = v;
    }
  }
  if (data.work) data.hub = hubSettings(getBaseHub());
  if (data.look)
    data.images = await Promise.all(
      ['custom', 'movie'].map(async (k) => encode(await wallpaperStore('read', null, k))),
    );
  if (data.profiles) {
    const db = await database();
    const tx = db.transaction(['profiles', 'chats']);
    const chats = tx.objectStore('chats');
    const [profiles, ids, rows] = await Promise.all([
      req(tx.objectStore('profiles').getAll()),
      data.chats ? req(chats.getAllKeys()) : [],
      data.chats ? req(chats.getAll()) : [],
    ]);
    data.profiles = profiles.map(({ apiKey, token, password, ...rest }) => rest);
    if (data.chats) data.chats = ids.map((id, i) => [id, rows[i]]);
  }
  return data;
}
function safePref(k, raw) {
  if (['axis', 'cross', 'split-ratio', 'launch-screen'].includes(k))
    return /^(?:0(?:\.\d+)?|1|column|row)$/.test(raw);
  const v = JSON.parse(raw);
  if (k === 'workspaces')
    return (
      Array.isArray(v) &&
      v.every(
        (x) =>
          typeof x?.name === 'string' &&
          typeof x?.id === 'string' &&
          Array.isArray(x.entries) &&
          x.entries.length <= 4 &&
          x.entries.every(
            (e) =>
              typeof e.id === 'string' &&
              typeof e.slot === 'string' &&
              Array.isArray(e.urls) &&
              e.urls.every((u) => u == null || /^https?:\/\//i.test(u)),
          ),
      )
    );
  if (k === 'scratch') return typeof v === 'string';
  if (['sidebar-order', 'widgets', 'hidden-services'].includes(k))
    return Array.isArray(v) && v.every((x) => typeof x === 'string');
  return v && typeof v === 'object' && !Array.isArray(v);
}
export async function importRecords(data, selection) {
  const chosen = (k) => selection.includes(k) && !!data[k];
  const settings = [];
  for (const k of selection)
    if (chosen(k))
      for (const id of keys[k]) {
        const raw = data.prefs?.[id];
        if (typeof raw === 'string' && safePref(id, raw)) settings.push(['chinazes:' + id, raw]);
      }
  const images = chosen('look') ? (data.images || []).map(decode) : [];
  if (
    chosen('profiles') &&
    (!Array.isArray(data.profiles) ||
      data.profiles.some(
        (p) =>
          typeof p?.name !== 'string' ||
          !Array.isArray(p.facts) ||
          typeof p.id !== 'string' ||
          typeof p.prompt !== 'string',
      ))
  )
    throw Error('Повреждены профили.');
  const old = settings.map(([k]) => [k, localStorage.getItem(k)]);
  try {
    for (const [k, v] of settings) localStorage.setItem(k, v);
    if (images[0]) await wallpaperStore('save', images[0], 'custom');
    if (images[1]) await wallpaperStore('save', images[1], 'movie');
    if (chosen('profiles')) {
      const db = await database();
      const tx = db.transaction(['profiles', 'chats'], 'readwrite');
      const done = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(Error('Ошибка импорта профилей.'));
      });
      const ids = new Map();
      try {
        for (const profile of data.profiles) {
          const id = crypto.randomUUID();
          ids.set(profile.id, id);
          tx.objectStore('profiles').add({
            ...newProfile(),
            ...profile,
            id,
            name: profile.name + ' · копия',
            created: Date.now(),
            revision: 1,
            launch: false,
            skills: { ...profile.skills, search: false, scripts: false },
          });
        }
        if (chosen('chats'))
          for (const [key, row] of data.chats) {
            if (!Array.isArray(key) || !ids.has(key[0])) continue;
            tx.objectStore('chats').add(row, [ids.get(key[0]), ...key.slice(1)]);
          }
      } catch {
        tx.abort();
      }
      await done;
    }
    if (chosen('notes')) await window.chinazes.center.merge(data.notes);
    if (chosen('work') && data.hub && !updateHub(hubSettings(data.hub)))
      throw Error('Недостаточно места для настроек.');
  } catch (e) {
    for (const [k, v] of old) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    throw e;
  }
}
export default function Vault({ lock }) {
  const [pass, type] = useState(''),
    [again, repeat] = useState('');
  const [mode, choose] = useState('save'),
    [selected, set] = useState(Object.keys(groups));
  const [copy, load] = useState(null),
    [busy, wait] = useState(false),
    [message, say] = useState(''),
    [success, finish] = useState(false);
  const api = window.chinazes.center;
  const [copies, list] = useState([]);
  useEffect(()=>{
    api.copies?.().then(list).catch(()=>{});
  },[api]);
  async function local(id) {
    wait(true);
    lock(true);
    say('');
    try {
      const result = await api.openCopy(id);
      load(result);
      choose('load');
      set(Object.keys(groups).filter(k=>result[k]));
      type('');
      repeat('');
      say('Выбери разделы для восстановления из локальной копии.');
    } catch { say('Не удалось открыть копию. Проверь профиль Windows и целостность файла.'); }
    finally {wait(false);lock(false);}
  }
  useEffect(
    () => () => {
      api.forget().catch(() => {});
    },
    [],
  );
  const save = mode === 'save';
  const ready = pass.length >= 10 && (!save || pass === again);
  async function run() {
    wait(true);
    lock(true);
    say('');
    try {
      if (save) {
        if (await api.backup(await collect(selected), pass)) {
          say('Зашифрованная копия сохранена.');
          type('');
          repeat('');
        }
      } else if (!copy) {
        const result = await api.restore(pass);
        if (result) {
          load(result);
          type('');
          set(Object.keys(groups).filter((k) => result[k]));
        }
      } else {
        await importRecords(copy, selected);
        finish(true);
        load(null);
        say('Готово. Перезапусти приложение после сохранения открытых черновиков.');
      }
    } catch (e) {
      say(/EEXIST/.test(e.message) ? 'Выбери новое имя файла.' : e.message.split('Error: ').at(-1));
    } finally {
      wait(false);
      lock(false);
    }
  }
  return (
    <div className="cc-form">
      <div className="cc-banner">
        <h2>Твои данные под защитой</h2>
        <p>
          Один файл .chz с паролем. Ключи подключений, входы на сайты и плагины остаются на этом компьютере.
        </p>
      </div>
      {!success && (
        <>
          {!copy && <section className="cc-surface">
            <strong>Перед обновлением</strong>
            <small>Здесь хранятся три последние автоматические копии. Открыть их можно в этом профиле Windows. Для переноса на другой ПК создай копию с паролем.</small>
            {copies.map(item=><div className="cc-line" key={item.id}>
              <b>Chinazes {item.version}</b><small>{new Date(item.at).toLocaleString('ru-RU')}</small>
              <button disabled={busy} onClick={()=>local(item.id)}>Выбрать разделы</button>
            </div>)}
          </section>}
          <div className="cc-chips">
            {[
              ['save', 'Создать копию'],
              ['load', 'Восстановить'],
            ].map(([k, label]) => (
              <button
                key={k}
                disabled={busy}
                aria-pressed={mode === k}
                onClick={() => {
                  choose(k);
                  set(Object.keys(groups));
                  type('');
                  repeat('');
                  load(null);
                  say('');
                  api.forget();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {(save || copy) && (
            <div className="cc-surface">
              {Object.entries(groups)
                .filter(([k]) => save || copy[k])
                .map(([k, label]) => (
                  <label className="cc-line" key={k}>
                    {label}
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={selected.includes(k)}
                      onChange={(e) =>
                        set(
                          e.target.checked
                            ? [...new Set([...selected, k, ...(k === 'chats' ? ['profiles'] : [])])]
                            : selected.filter((v) => v !== k && (k !== 'profiles' || v !== 'chats')),
                        )
                      }
                    />
                  </label>
                ))}
            </div>
          )}
          {!copy && (
            <>
              <input
                type="password"
                autoComplete="new-password"
                aria-label="Пароль копии"
                disabled={busy}
                value={pass}
                placeholder="Пароль от 10 символов"
                maxLength={512}
                onChange={(e) => type(e.target.value)}
              />
              {save && (
                <input
                  type="password"
                  autoComplete="new-password"
                  aria-label="Повтор пароля"
                  disabled={busy}
                  value={again}
                  placeholder="Повтори пароль"
                  onChange={(e) => repeat(e.target.value)}
                />
              )}
            </>
          )}
          <small>
            {save
              ? 'До 256 МБ на копию. Пароль восстановить нельзя. Пространства могут содержать адреса вкладок.'
              : 'Открывай только свои копии. Выбранные настройки и обои заменят текущие. Заметки добавятся, профили и их диалоги появятся отдельно. Разрешения на запуск и поиск нужно выдать заново.'}
          </small>
          <button
            className="cc-primary"
            disabled={busy || (!copy && !ready) || !selected.length}
            onClick={run}
          >
            {busy
              ? 'Обработка…'
              : save
                ? 'Зашифровать и сохранить'
                : copy
                  ? 'Применить выбранные данные'
                  : 'Выбрать и проверить файл'}
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
