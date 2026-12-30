import React, { useEffect, useRef, useState } from 'react';
import dusk from '../backgrounds/dusk.png';
import polar from '../backgrounds/polar.png';
import dawn from '../backgrounds/dawn.png';
import city from '../backgrounds/chez-city.png';
import Snowfall from './Snowfall.jsx';
import { LiveVideo } from './LiveWallpaper.jsx';
import { useDesktopWallpaper, DesktopWallpaper } from './DesktopWallpaper.jsx';
import { snowActive } from './snow.mjs';

export const scenes = [
  { id: 'dusk', label: 'Сумерки', url: dusk },
  { id: 'polar', label: 'Сияние', url: polar },
  { id: 'dawn', label: 'Рассвет', url: dawn },
  { id: 'plain', label: 'Без фото', url: '' },
  { id: 'city', label: 'Город Чез', url: city },
];
const key = 'chinazes:appearance:v1';
const snowModes = { auto: 'По сезону', on: 'Всегда', off: 'Выкл.' };
const defaults = {
  glass: true,
  scene: 'dusk',
  desktopSync: false,
  desktopLive: false,
  desktopFps: 30,
  shade: 14,
  opacity: 48,
  blur: 0,
  snow: 'auto',
  snowDensity: 60,
  radius: 22,
  spacing: 18,
};

function readAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!saved) return defaults;
    const value = (k, max, min = 0) =>
      Number.isFinite(saved[k]) ? Math.min(max, Math.max(min, saved[k])) : defaults[k];
    return {
      glass: saved.glass !== false,
      desktopSync: saved.desktopSync === true,
      desktopLive: saved.desktopLive === true,
      desktopFps: [15, 30, 60].includes(saved.desktopFps) ? saved.desktopFps : 30,
      scene:
        scenes.some((s) => s.id === saved.scene) || ['custom', 'movie', 'desktop'].includes(saved.scene)
          ? saved.scene
          : defaults.scene,
      shade: value('shade', 85),
      opacity: value('opacity', 95, 28),
      blur: value('blur', 28),
      snow: Object.hasOwn(snowModes, saved.snow) ? saved.snow : defaults.snow,
      snowDensity: value('snowDensity', 100, 10),
      radius: value('radius', 36, 8),
      spacing: value('spacing', 36, 6),
    };
  } catch {
    return defaults;
  }
}

// User image, video and independent desktop snapshot. Never put a file path or binary payload in preferences.
export async function wallpaperStore(action, image, slot = 'custom') {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('chinazes-wallpaper', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('images');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('images', action === 'read' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('images');
      const req =
        action === 'read'
          ? store.get(slot)
          : action === 'remove'
            ? store.delete(slot)
            : store.put(image, slot);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function decodeWallpaper(file, desktop = false) {
  if (
    !['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) &&
    !(desktop && ['image/bmp', 'image/gif'].includes(file.type))
  )
    throw Error('Выбери изображение PNG, JPG, AVIF или WebP.');
  if (!desktop && file.size > 24 * 1024 * 1024) throw Error('Размер изображения не должен превышать 24 МБ.');
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw Error('Не удалось прочитать изображение. Выбери другое.');
  try {
    if (img.width * img.height > 80000000)
      throw Error('Слишком большое разрешение. Выбери изображение до 80 Мп.');
    const scale = Math.min(1, 3840 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.94));
    if (!photo) throw Error('Не удалось подготовить фон.');
    return photo;
  } finally {
    img.close();
  }
}

async function validateVideo(file) {
  if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 120 * 1024 * 1024)
    throw Error('Выбери MP4 или WebM до 120 МБ.');
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Не удалось прочитать видео.')), 12000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(Error('Этот видеофайл не поддерживается. Попробуй WebM.'));
      };
      video.src = url;
    });
    if (!video.videoWidth || !video.videoHeight || video.videoWidth * video.videoHeight > 3840 * 2160)
      throw Error('Нужно видео с разрешением до 4K.');
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export function SceneArt({ appearance, active }) {
  const ref = useRef(null);
  const url = appearance.scene.id === 'movie' ? appearance.movie : appearance.scene.video || '';
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    function sync() {
      if (!active || document.hidden || media.matches) video.pause();
      else video.play().catch(() => {});
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    media.addEventListener('change', sync);
    return () => {
      video.pause();
      document.removeEventListener('visibilitychange', sync);
      media.removeEventListener('change', sync);
    };
  }, [url, active]);
  return (
    <div className="scene-art" aria-hidden="true">
      {appearance.desktop.live.stream && <LiveVideo className="scene-video scene-live" stream={appearance.desktop.live.stream} />}
      {url && (
        <video className="scene-video" ref={ref} src={url} muted loop playsInline disablePictureInPicture />
      )}
    </div>
  );
}

export function useAppearance(savingPower) {
  const [prefs, setPrefs] = useState(readAppearance);
  const [season, setSeason] = useState(() => snowActive('auto'));
  useEffect(() => {
    if (!prefs.glass || prefs.snow !== 'auto') return;
    let timer;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      setSeason(snowActive('auto', now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight - now);
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [prefs.glass, prefs.snow]);
  const snow = prefs.glass && (prefs.snow === 'auto' ? season : snowActive(prefs.snow));
  const [custom, setCustom] = useState('');
  const [movie, setMovie] = useState('');
  useEffect(
    () => () => {
      if (movie) URL.revokeObjectURL(movie);
    },
    [movie],
  );
  const [busy, setBusy] = useState(true);
  const [error, report] = useState('');
  const [notice, announce] = useState('');
  const [search, setSearch] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    const current = ++revision.current;
    Promise.all([wallpaperStore('read'), wallpaperStore('read', null, 'movie')])
      .then(([image, video]) => {
        if (current === revision.current && image instanceof Blob) setCustom(URL.createObjectURL(image));
        if (current === revision.current && video instanceof Blob) setMovie(URL.createObjectURL(video));
      })
      .catch(() => {
        if (current === revision.current) report('Не удалось загрузить свой фон.');
      })
      .finally(() => {
        if (current === revision.current) setBusy(false);
      });
    return () => {
      revision.current++;
    };
  }, []);
  useEffect(
    () => () => {
      if (custom) URL.revokeObjectURL(custom);
    },
    [custom],
  );
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      report('Не удалось сохранить оформление. Проверь свободное место.');
    }
  }, [prefs]);
  function update(patch) {
    report('');
    setPrefs((prev) => ({ ...prev, ...patch }));
  }
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => announce(''), 5500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(
    () =>
      window.chinazes?.onWallpaper?.((picture) => {
        if (picture.loading) return announce('Загружаю изображение…');
        if (picture.error) return announce(picture.error);
        if (busy) return announce('Подожди, пока сохранится текущий фон.');
        upload(new Blob([picture.bytes], { type: picture.type }), true);
      }),
    [busy],
  );
  async function changeMovie(file) {
    if (busy) return;
    setBusy(true);
    report('');
    try {
      if (file) {
        await validateVideo(file);
        const blob = file.slice(0, file.size, file.type);
        await wallpaperStore('save', blob, 'movie');
        setMovie(URL.createObjectURL(blob));
        update({ scene: 'movie' });
      } else {
        await wallpaperStore('remove', null, 'movie');
        setMovie('');
        if (prefs.scene === 'movie') update({ scene: defaults.scene });
      }
    } catch (e) {
      report(e instanceof DOMException ? 'Не удалось сохранить видео. Проверь свободное место.' : e.message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file, fromWeb = false) {
    if (busy || !file) return;
    setBusy(true);
    report('');
    try {
      const blob = await decodeWallpaper(file);
      await wallpaperStore('save', blob);
      setCustom(URL.createObjectURL(blob));
      update({ scene: 'custom', glass: true });
      if (fromWeb) {
        setSearch(false);
        announce('Фон Chinazes обновлён');
      }
    } catch (e) {
      const message =
        e instanceof DOMException ? 'Не удалось сохранить фон. Проверь свободное место.' : e.message;
      report(message);
      if (fromWeb) announce(message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (busy || !custom) return;
    setBusy(true);
    try {
      await wallpaperStore('remove');
      setCustom('');
      setPrefs((p) => (p.scene === 'custom' ? { ...p, scene: defaults.scene } : p));
      report('');
    } catch {
      report('Не удалось удалить фон.');
    } finally {
      setBusy(false);
    }
  }
  const desktop = useDesktopWallpaper({
    prefs,
    update,
    busy,
    store: wallpaperStore,
    decode: decodeWallpaper,
    validate: validateVideo,
    savingPower,
  });
  const scene =
    desktop.scene ||
    (prefs.scene === 'movie' && movie
      ? { id: 'movie', url: '', label: 'Видеофон' }
      : prefs.scene === 'custom' && custom
        ? { id: 'custom', url: custom, label: 'Мой фон' }
        : scenes.find((s) => s.id === prefs.scene) || scenes[0]);
  const style = {
    '--scene-image': scene.url ? 'url("' + scene.url + '")' : 'none',
    '--shade': prefs.shade / 100,
    '--glass-opacity': prefs.opacity / 100,
    '--scene-blur': prefs.blur + 'px',
    '--panel-radius': prefs.radius + 'px',
    '--panel-space': prefs.spacing + 'px',
  };
  return {
    prefs,
    update,
    style,
    desktop,
    scene,
    snow,
    custom,
    movie,
    changeMovie,
    upload,
    remove,
    busy,
    error,
    notice,
    search,
    setSearch,
  };
}

export default function Appearance({ appearance }) {
  const { prefs, update, scene, custom, upload, remove, busy, error, search, setSearch } = appearance;
  const input = useRef(null);
  const fileVideo = useRef(null);
  const [query, setQuery] = useState('');
  const [address, navigate] = useState('https://www.google.com/imghp');
  const browser = useRef(null);
  useEffect(() => {
    function paste(e) {
      const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      upload(file, true);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [busy]);
  useEffect(() => () => setSearch(false), []);
  return (
    <div className="look">
      <div className="look-row">
        <h3>Стиль окна</h3>
        <div className="look-mode">
          <button aria-pressed={prefs.glass} onClick={() => update({ glass: true })}>
            Сумерки
          </button>
          <button aria-pressed={!prefs.glass} onClick={() => update({ glass: false })}>
            Классика
          </button>
        </div>
      </div>
      {prefs.glass && (
        <>
          <div className="look-row">
            <h3>Фон</h3>
            <button className="look-reset" disabled={busy} onClick={() => update(defaults)}>
              Вернуть исходный вид
            </button>
          </div>
          <div className="look-scenes">
            {[...scenes, ...(custom ? [{ id: 'custom', url: custom, label: 'Мой фон' }] : [])].map((s) => (
              <button
                key={s.id}
                className="look-swatch"
                data-scene={s.id}
                aria-pressed={scene.id === s.id}
                disabled={busy}
                style={{ backgroundImage: s.url ? 'url("' + s.url + '")' : undefined }}
                onClick={() => update({ scene: s.id })}
              >
                <span>{s.label}</span>
                {scene.id === s.id && <i aria-hidden="true">✓</i>}
              </button>
            ))}
            {!custom && (
              <button className="look-upload" disabled={busy} onClick={() => input.current.click()}>
                <b>＋</b>Свой фон
              </button>
            )}
          </div>
          <DesktopWallpaper appearance={appearance} />
          <input
            ref={input}
            type="file"
            hidden
            aria-label="Выбрать свой фон"
            accept="image/png,image/jpeg,image/webp,image/avif"
            onChange={(e) => {
              const file = e.target.files[0];
              e.target.value = '';
              upload(file);
            }}
          />
          <div className="look-row">
            <small>
              {busy ? 'Загрузка…' : 'JPG, PNG, AVIF или WebP до 24 МБ. Копия хранится на этом компьютере.'}
            </small>
            {custom && (
              <div>
                <button disabled={busy} onClick={() => input.current.click()}>
                  Заменить
                </button>
                <button disabled={busy} onClick={remove}>
                  Удалить фон
                </button>
              </div>
            )}
          </div>
          <div className="look-row video-choose">
            <input
              type="file"
              hidden
              accept="video/mp4,video/webm"
              aria-label="Выбрать видеофон"
              ref={fileVideo}
              onChange={(e) => {
                if (e.target.files[0]) appearance.changeMovie(e.target.files[0]);
                e.target.value = '';
              }}
            />
            <div>
              {appearance.movie && (
                <button
                  disabled={busy}
                  aria-pressed={scene.id === 'movie'}
                  onClick={() => update({ scene: 'movie' })}
                >
                  ▶ Видеофон
                </button>
              )}
              <button disabled={busy} onClick={() => fileVideo.current.click()}>
                {appearance.movie ? 'Заменить видео' : '＋ Видеофон'}
              </button>
              {appearance.movie && (
                <button disabled={busy} onClick={() => appearance.changeMovie(null)}>
                  Удалить видео
                </button>
              )}
            </div>
            <small>MP4 и WebM до 120 МБ, без звука. При открытии сайта видео встаёт на паузу.</small>
          </div>
          <div className="look-web">
            <button onClick={() => setSearch(!search)} aria-expanded={search}>
              {search ? 'Закрыть поиск' : 'Найти фон в Google'}
            </button>
            <small>Или скопируй картинку в браузере и нажми здесь Ctrl+V.</small>
          </div>
          {search && (
            <div className="look-browser">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim())
                    navigate('https://www.google.com/search?udm=2&q=' + encodeURIComponent(query.trim()));
                }}
              >
                <button type="button" aria-label="Назад" onClick={() => browser.current?.goBack()}>
                  ←
                </button>
                <input
                  autoFocus
                  placeholder="Например, горы на закате"
                  aria-label="Искать картинки"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button>Найти</button>
              </form>
              <small>
                Открой картинку в полном размере. Нажми правой кнопкой и выбери «Установить как фон Chinazes».
              </small>
              <webview
                ref={browser}
                partition="assistant-browser"
                src={address}
                webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
              />
            </div>
          )}
          {error && <div role="alert">{error}</div>}
          <div className="look-row snow-settings">
            <div>
              <h3>Эффект фона</h3>
              {prefs.snow === 'auto' && <small>С 1 декабря по 14 января</small>}
            </div>
            <div className="look-mode" role="group" aria-label="Снег">
              {Object.entries(snowModes).map(([id, label]) => (
                <button
                  key={id}
                  data-snow={id}
                  aria-pressed={prefs.snow === id}
                  onClick={() => {
                    appearance.resetEffect?.(id);
                    update({ snow: id });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="look-preview" aria-label="Предпросмотр оформления">
            <SceneArt appearance={appearance} active={!search} />
            {appearance.snow && <Snowfall effect={appearance.fx} speed={appearance.speed} density={prefs.snowDensity} />}
            <div className="look-sample">
              <span>✦</span>
              <b>{scene.label}</b>
            </div>
          </div>
          {[
            ...(prefs.snow !== 'off' ? [['snowDensity', 'Густота эффекта', 10, 100]] : []),
            ['shade', 'Затемнение фона', 0, 85],
            ['blur', 'Размытие фона', 0, 28],
            ['opacity', 'Плотность панелей', 28, 95],
            ['radius', 'Скругление углов', 8, 36],
            ['spacing', 'Отступы', 6, 36],
          ].map(([k, label, min, max]) => (
            <label className="look-slider" key={k}>
              {label}
              <input
                type="range"
                aria-label={label}
                min={min}
                max={max}
                value={prefs[k]}
                onChange={(e) => update({ [k]: +e.target.value })}
              />
              <output>
                {prefs[k]}
                {['blur', 'radius', 'spacing'].includes(k) ? ' px' : '%'}
              </output>
            </label>
          ))}
        </>
      )}
    </div>
  );
}
