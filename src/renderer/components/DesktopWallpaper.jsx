import React, { useRef, useEffect, useState } from 'react';
import './desktopWallpaper.css';
import { LiveVideo, useLiveWallpaper } from './LiveWallpaper.jsx';
function sourceLabel(item) {
  return item.source === 'engine'
    ? 'Wallpaper Engine' + (item.count > 1 ? ' · ' + (item.index + 1) : '')
    : 'Windows';
}
export function useDesktopWallpaper({ prefs, update, busy, store, decode, validate, savingPower }) {
  const [item, set] = useState(null);
  const [pending, wait] = useState(true);
  const [error, report] = useState('');
  const [count, options] = useState(1);
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    let valid = true;
    mounted.current = true;
    store('read', null, 'desktop')
      .then((data) => {
        if (!valid || !(data?.blob instanceof Blob)) return;
        set({ ...data, url: URL.createObjectURL(data.blob) });
        if (data.source === 'engine') options(data.count || 1);
      })
      .catch(() => report('Не удалось прочитать сохранённые обои.'))
      .finally(() => {
        if (valid) wait(false);
      });
    return () => {
      valid = false;
      mounted.current = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (item?.url) URL.revokeObjectURL(item.url);
    },
    [item?.url],
  );
  const active = prefs.scene === 'desktop';
  const live = useLiveWallpaper(item, prefs, savingPower);
  const current = useRef();
  current.current = { scene: prefs.scene, glass: prefs.glass, busy };
  async function load(source, index = 0, auto = false) {
    if (lock.current || busy || pending) return;
    lock.current = true;
    const start = current.current;
    wait(true);
    report('');
    try {
      const request = { source, index };
      if (auto && item) request.previous = item.version;
      const read = async (onlyPreview = false) => {
        const data = await window.chinazes.center.desktopWallpaper({ ...request, onlyPreview });
        if (data.count && source === 'engine') options(data.count);
        if (data.error) throw Error(data.error);
        return data;
      };
      let result = await read();
      if (result.unchanged) {
        if (live.error) live.retry();
        return;
      }
      let blob = new Blob([result.bytes], { type: result.type });
      if (result.type.startsWith('video/')) {
        try {
          await validate(blob);
        } catch (e) {
          if (source !== 'engine') throw e;
          result = await read(true);
          if (result.unchanged) return;
          blob = new Blob([result.bytes], { type: result.type });
        }
      }
      if (blob.type.startsWith('image/')) blob = await decode(blob, true);
      const data = {
        source,
        index,
        preview: !!result.preview,
        sceneProject: !!result.sceneProject,
        video: blob.type.startsWith('video/'),
        version: result.version,
        count: result.count,
        blob,
      };
      await store('save', data, 'desktop');
      if (!mounted.current) return;
      if (data.version === item?.version && live.error) live.retry();
      set({ ...data, url: URL.createObjectURL(blob) });
      if (
        !auto &&
        current.current.scene === start.scene &&
        current.current.glass === start.glass &&
        !current.current.busy
      )
        update({ glass: true, scene: 'desktop' });
    } catch (e) {
      report(
        e instanceof DOMException
          ? 'Не удалось сохранить фон. Проверь свободное место.'
          : e.message || 'Не удалось прочитать фон рабочего стола.',
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const refresh = useRef();
  refresh.current = () => {
    if (!document.hidden && item) load(item.source, item.index, true);
  };
  useEffect(() => {
    if (!active || !prefs.glass || !item || !prefs.desktopSync) return;
    const check = () => refresh.current();
    const t = setInterval(check, 60000);
    const first = setTimeout(check, 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      clearTimeout(first);
      document.removeEventListener('visibilitychange', check);
    };
  }, [active, prefs.glass, prefs.desktopSync, item?.source, item?.index]);
  async function remove() {
    if (pending || busy || lock.current) return;
    wait(true);
    try {
      await store('remove', null, 'desktop');
      set(null);
      report('');
      if (current.current.scene === 'desktop') update({ scene: 'dusk', desktopSync: false, desktopLive: false });
    } catch {
      report('Не удалось удалить копию фона.');
    } finally {
      wait(false);
    }
  }
  const scene =
    active && item
      ? {
          id: 'desktop',
          label: sourceLabel(item),
          url: item.video ? '' : item.url,
          video: item.video ? item.url : '',
        }
      : null;
  return { active, item, scene, pending, error, count, load, remove, live };
}
export function DesktopWallpaper({ appearance: a }) {
  const { active, item, load, pending, count, error, remove, live } = a.desktop;
  const selected = active && item;
  const disabled = a.busy || pending;
  return (
    <div className="desk-wall">
      <div className="desk-wall-top">
        {item ? (
          <button
            className="desk-thumb"
            aria-label="Применить сохранённые обои"
            title="Применить сохранённые обои"
            disabled={disabled}
            onClick={() => a.update({ glass: true, scene: 'desktop' })}
          >
            {live.stream ? <LiveVideo stream={live.stream} /> : item.video ? <video muted src={item.url} /> : <img src={item.url} alt="" />}
          </button>
        ) : (
          <span className="desk-symbol">
            <svg
              width="23"
              height="23"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <rect x="2" y="4" width="20" height="13" rx="2.5" />
              <path d="M12 17v3M8 20h8M6 13l3-3 3 2 4-5 3 4" />
            </svg>
          </span>
        )}
        <div>
          <strong>Фон рабочего стола</strong>
          <small>
            {pending
              ? 'Загружаю обои…'
              : item
                ? (selected ? 'Установлен · ' : 'Сохранён · ') +
                  sourceLabel(item) +
                  (live.stream ? ' · Живая сцена' : item.preview ? ' · Обложка сцены' : item.video ? ' · Видео' : ' · Фото')
                : 'Только обои, без значков и открытых окон'}
          </small>
        </div>
        {item && (
          <button
            className="desk-remove"
            title="Удалить копию обоев из Chinazes"
            aria-label="Удалить копию обоев из Chinazes"
            disabled={disabled}
            onClick={remove}
          >
            ×
          </button>
        )}
      </div>
      <div className="desk-actions">
        <button
          data-source="windows"
          aria-pressed={!!selected && item.source === 'windows'}
          disabled={disabled}
          onClick={() => load('windows')}
        >
          Windows
        </button>
        <button
          data-source="engine"
          aria-pressed={!!selected && item.source === 'engine'}
          disabled={disabled}
          onClick={() => load('engine', item?.source === 'engine' && item.index < count ? item.index : 0)}
        >
          Wallpaper Engine
        </button>
        {count > 1 && (
          <select
            aria-label="Обои монитора"
            disabled={disabled}
            value={item?.source === 'engine' ? item.index : ''}
            onChange={(e) => load('engine', Number(e.target.value))}
          >
            {item?.source !== 'engine' && (
              <option disabled value="">
                Экран
              </option>
            )}
            {Array.from({ length: count }, (_, i) => (
              <option value={i} key={i}>
                Экран {i + 1}
              </option>
            ))}
          </select>
        )}
        {selected && (
          <button
            aria-label="Обновить фон рабочего стола"
            title="Обновить фон рабочего стола"
            disabled={disabled}
            onClick={() => load(item.source, item.index)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7" />
            </svg>
          </button>
        )}
      </div>
      {selected && (
        <label>
          Проверять обновления обоев каждую минуту
          <input
            type="checkbox"
            checked={!!a.prefs.desktopSync}
            onChange={(e) => a.update({ desktopSync: e.target.checked })}
          />
        </label>
      )}
      {selected && live.eligible ? (
        <div className="desk-live" data-state={live.stream ? 'running' : 'idle'}>
          <label>
            <span>Анимация сцены</span>
            <input type="checkbox" role="switch" className="desk-live-toggle"
              checked={a.prefs.desktopLive}
              onChange={e => a.update({ desktopLive: e.target.checked })} />
          </label>
          <small role="status">{live.text}</small>
          {a.prefs.desktopLive && (
            <div className="desk-rate">
              <span>Лимит FPS</span>
              <div role="group" aria-label="Лимит FPS">
                {[15,30,60].map(fps => (
                  <button key={fps} aria-pressed={fps === a.prefs.desktopFps}
                    onClick={() => a.update({ desktopFps: fps })}>{fps}</button>
                ))}
              </div>
            </div>
          )}
          {live.error && <button className="desk-retry" onClick={live.retry}>Повторить</button>}
          <small>При сворачивании, в игровом режиме и в режиме экономии показывается обложка.</small>
        </div>
      ) : (
        <small>Поддерживаются видео MP4 и WebM до 120 МБ. Для сцен Wallpaper Engine можно включить анимацию.</small>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
