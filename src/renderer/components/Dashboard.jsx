import React, { useEffect, useState, useRef } from 'react';
import { widgetGrid } from './widgetGrid.mjs';
import WidgetCanvas from './WidgetCanvas.jsx';
import { names } from './widgetCanvas.mjs';
import { read, useHub } from '../hub.js';
import { serviceOf } from '../panes.js';
import { BrandIcon } from './Icons.jsx';

const key = 'chinazes:widgets';
function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}
function Clock() {
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => tick(new Date()), 10000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <small>{now.toLocaleDateString('ru-RU', { weekday: 'long' })}</small>
      <strong>{now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</strong>
      <span>{now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</span>
    </>
  );
}

function Note() {
  const [text, set] = useState(() => read('chinazes:scratch', ''));
  const [status, info] = useState('');
  async function store() {
    if (!text.trim()) return;
    try {
      info('Сохраняю…');
      await window.chinazes.notes.add({ text: text.trim() });
      window.dispatchEvent(new Event('chinazes:notes-changed'));
      set('');
      save('chinazes:scratch', '');
      info('В заметках ✓');
    } catch {
      info('Не удалось сохранить');
    }
  }
  return (
    <>
      <div className="dash-row">
        <small>Блокнот</small>
        <button
          aria-label="Сохранить в заметки"
          disabled={!text.trim() || status === 'Сохраняю…'}
          onClick={store}
        >
          В заметки ↗
        </button>
      </div>
      <textarea
        placeholder="Записать мысль…"
        value={text}
        maxLength={4000}
        disabled={status === 'Сохраняю…'}
        onChange={(e) => {
          set(e.target.value);
          info(save('chinazes:scratch', e.target.value) ? '' : 'Не удалось сохранить');
        }}
      />
      {status && <span role="status">{status}</span>}
    </>
  );
}

const placeKey = 'chinazes:weather';
function Weather() {
  const [place, choose] = useState(() => read(placeKey, null));
  const [entry, edit] = useState(!place);
  const [conditions, show] = useState(null);
  const [error, fail] = useState('');
  const [town, type] = useState('');
  const [matches, list] = useState([]);
  const [loading, load] = useState(false);
  useEffect(() => {
    if (!place || entry) return;
    let controller;
    function refresh() {
      if (document.hidden) return;
      const cache = read('chinazes:weather-last', null);
      if (cache?.id === place.id && Date.now() - cache.time < 15 * 60 * 1000) {
        show(cache);
        return;
      }
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      const params = new URLSearchParams({
        latitude: place.lat,
        longitude: place.lon,
        current: 'temperature_2m,weather_code',
      });
      fetch('https://api.open-meteo.com/v1/forecast?' + params, {
        credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      })
        .then((r) => r.json())
        .then(({ current: c }) => {
          if (signal.aborted) return;
          if (!Number.isFinite(c?.temperature_2m)) throw Error();
          const code = c.weather_code;
          const data = {
            id: place.id,
            time: Date.now(),
            temp: Math.round(c.temperature_2m),
            sky:
              code === 0
                ? 'Ясно'
                : code <= 3
                  ? 'Облачно'
                  : code <= 48
                    ? 'Туман'
                    : code >= 95
                      ? 'Гроза'
                      : (code >= 71 && code <= 77) || [85, 86].includes(code)
                        ? 'Снег'
                        : 'Дождь',
          };
          show(data);
          save('chinazes:weather-last', data);
          fail('');
        })
        .catch(() => {
          if (!signal.aborted) fail('Погода недоступна');
        });
    }
    refresh();
    const timer = setInterval(refresh, 900000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [place, entry]);
  async function find(e) {
    e.preventDefault();
    if (loading || town.trim().length < 2) return;
    fail('');
    load(true);
    list([]);
    try {
      const query = new URLSearchParams({ name: town.trim(), language: 'ru', count: 4 });
      const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + query, {
        credentials: 'omit',
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw Error();
      const { results = [] } = await res.json();
      list(results);
      if (!results.length) fail('Город не найден');
    } catch {
      fail('Не удалось найти город');
    } finally {
      load(false);
    }
  }
  function select(city) {
    const p = city ? { id: city.id, name: city.name, lat: city.latitude, lon: city.longitude } : null;
    choose(p);
    save(placeKey, p);
    localStorage.removeItem('chinazes:weather-last');
    show(null);
    edit(!p);
    list([]);
    fail('');
    type('');
  }
  return (
    <>
      <div className="dash-row">
        <small>{!entry ? place.name : 'Погода'}</small>
        {place && (
          <button
            onClick={() => {
              edit(!entry);
              fail('');
              list([]);
            }}
          >
            {entry ? 'Отмена' : 'Сменить'}
          </button>
        )}
      </div>
      {entry ? (
        <>
          <form onSubmit={find}>
            <input
              aria-label="Город"
              placeholder="Введи город"
              value={town}
              onChange={(e) => {
                type(e.target.value);
                list([]);
              }}
            />
            <button disabled={loading || town.trim().length < 2} aria-label="Найти город">
              {loading ? '…' : '→'}
            </button>
          </form>
          {matches.length > 0 && (
            <div className="cities">
              {matches.map((c) => (
                <button key={c.id} onClick={() => select(c)}>
                  {[c.name, c.admin1, c.country].filter(Boolean).join(', ')}
                </button>
              ))}
            </div>
          )}
          {place && <button onClick={() => select(null)}>Удалить город</button>}
        </>
      ) : conditions ? (
        <>
          <strong>{conditions.temp}°</strong>
          <span>{conditions.sky}</span>
        </>
      ) : (
        !error && <span>Загрузка…</span>
      )}
      {error && <span role="status">{error}</span>}
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
        {entry ? 'Поиск через Open-Meteo' : 'Open-Meteo'}
      </a>
    </>
  );
}

function Player() {
  const [media, set] = useState(null);
  useEffect(() => {
    const fn = (e) => set(e.detail?.state || null);
    window.addEventListener('chinazes-selected-media', fn);
    window.dispatchEvent(new Event('chinazes:media-request'));
    return () => window.removeEventListener('chinazes-selected-media', fn);
  }, []);
  return (
    <>
      <small>Плеер</small>
      <b>{media?.title || 'Нет воспроизведения'}</b>
      {media && (
        <div className="dash-row">
          {[
            ['prev', 'Назад', '⏮'],
            [
              media.paused ? 'play' : 'pause',
              media.paused ? 'Продолжить' : 'Пауза',
              media.paused ? '▶' : 'Ⅱ',
            ],
            ['next', 'Далее', '⏭'],
          ].map(([action, label, icon]) => (
            <button
              aria-label={label}
              key={action}
              onClick={() => window.dispatchEvent(new CustomEvent('chinazes:player', { detail: action }))}
            >
              {icon}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function rememberTabs(slots) {
  const recent = read('chinazes:recent', []);
  if (slots.length)
    save('chinazes:recent', [...new Set([...slots, ...(Array.isArray(recent) ? recent : [])])].slice(0, 16));
}
function Recent({ services, visit }) {
  const recent = read('chinazes:recent', []);
  const rows = (Array.isArray(recent) ? recent : [])
    .filter((slot) => typeof slot === 'string')
    .flatMap((slot) => {
      const s = services.find((s) => s.id === serviceOf(slot));
      if (!s) return [];
      const tabs = read('chinazes:tabs:' + slot, null);
      const label = tabs?.tabs?.[tabs?.activeIndex]?.title || s.name;
      return [
        <button className="dash-recent" key={slot} title={label} onClick={() => visit(slot)}>
          <span style={{ color: s.accent }}>
            <BrandIcon id={s.icon} />
          </span>
          {label}
        </button>,
      ];
    })
    .slice(0, 3);
  return (
    <>
      <small>Недавние</small>
      {rows.length ? rows : <span>Здесь появятся открытые вкладки</span>}
    </>
  );
}
const widgets = { clock: Clock, note: Note, weather: Weather, player: Player, recent: Recent };
export default function Dashboard({ services, visit, search, features }) {
  const [edit, configure] = useState(false);
  const [items, set] = useState(() => {
    const stored = read(key, null);
    return Array.isArray(stored)
      ? [...new Set(stored.filter((k) => Object.hasOwn(names, k)))]
      : ['clock', 'note', 'recent'];
  });
  const [sizes, resize] = useState(() => read('chinazes:widget-size', {}));
  const board = useRef(null);
  const [pixels, measure] = useState(800);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);
  function store(next) {
    resize(next);
    save('chinazes:widget-size', next);
  }
  function size(id, props) {
    store({ ...sizes, [id]: { ...sizes[id], ...props } });
  }
  const canvas = sizes.canvas === true;
  const free = !canvas && sizes.grid === true;
  const { streamer } = useHub();
  const allowed = id => (id !== 'note' || features.notes) && !(streamer && ['note','recent'].includes(id));
  const shown = items.filter(allowed);
  const { layout, columns, empty } = widgetGrid(shown, sizes, pixels);
  function position(source, cell, target) {
    if (!layout[source] || source === target) return;
    const next = { ...sizes };
    for (const id of shown) next[id] = { ...sizes[id], cell: layout[id] };
    next[source].cell = cell;
    if (target) next[target].cell = layout[source];
    // Give the dragged widget priority, and let the layout resolve size conflicts.
    const result = widgetGrid([source, ...shown.filter((k) => k !== source)], next, pixels);
    for (const id of shown) next[id].cell = result.layout[id];
    store(next);
  }
  function apply(next) {
    set(next);
    save(key, next);
  }
  function move(source, target) {
    if (!items.includes(source) || !items.includes(target) || source === target) return;
    if (free) {
      position(source, layout[target], target);
      return;
    }
    const next = items.filter((a) => a !== source);
    next.splice(items.indexOf(target), 0, source);
    apply(next);
  }
  return (
    <section ref={board} className="dashboard">
      <div className="dash-row dash-top">
        <button onClick={search}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          Поиск <kbd>Ctrl K</kbd>
        </button>
        <button aria-pressed={edit} onClick={() => configure(!edit)}>
          {edit ? 'Готово' : 'Настроить главную'}
        </button>
      </div>
      {edit && (
        <div className="dash-edit">
          {Object.entries(names)
            .filter(([id]) => allowed(id))
            .map(([id, label]) => (
              <button
                key={id}
                data-widget-toggle={id}
                aria-pressed={shown.includes(id)}
                onClick={() => apply(items.includes(id) ? items.filter((i) => i !== id) : [...items, id])}
              >
                {shown.includes(id) ? '✓' : '+'} {label}
              </button>
            ))}
          <button aria-pressed={free} onClick={() => store({ ...sizes, canvas:false, grid: !free })}>
            Свободная сетка
          </button>
          <button aria-pressed={canvas} onClick={() => store({ ...sizes, canvas:!canvas })}>
            Без сетки
          </button>
          {free && <button onClick={() => store({ grid:true, boxes:sizes.boxes, priority:sizes.priority })}>Сбросить сетку</button>}
          <small>
            {canvas ? 'Перетаскивай за заголовок, меняй размер за угол. Стрелки сдвигают на 10 пикселей, с Shift — на один.' : free
              ? 'Перетащи карточку в свободную ячейку или на другую карточку.'
              : 'Перетаскивай карточки или меняй их порядок стрелками.'}
          </small>
        </div>
      )}
      {canvas && <WidgetCanvas ids={shown} widgets={widgets} pixels={pixels} sizes={sizes} store={store}
        apply={apply} edit={edit} services={services} visit={visit}/>}
      {!canvas && shown.length > 0 && (
        <div
          className="dash-cards"
          style={
            free
              ? {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))',
                  gridAutoRows: 'minmax(144px,auto)',
                }
              : undefined
          }
        >
          {free &&
            edit &&
            empty.map((cell) => (
              <div
                key={cell.row + '-' + cell.col}
                className="dash-empty"
                style={{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.add('over');
                }}
                onDragLeave={(e) => e.currentTarget.classList.remove('over')}
                onDrop={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.remove('over');
                  position(e.dataTransfer.getData('application/x-hub-card'), cell);
                }}
              >
                ＋
              </div>
            ))}
          {shown.map((id, i) => {
            const Widget = widgets[id];
            const { row, col, span } = layout[id];
            return (
              <article
                key={id}
                data-widget={id}
                style={
                  free
                    ? {
                        gridRow: row + 1,
                        gridColumn: col + 1 + ' / span ' + span,
                        minHeight: sizes[id]?.tall ? 224 : undefined,
                        maxWidth: '100%',
                        margin: 0,
                      }
                    : {
                        flexBasis: { 2: '380px', 3: '100%' }[sizes[id]?.width],
                        minHeight: sizes[id]?.tall ? 224 : undefined,
                        marginLeft: sizes[id]?.indent ? '10%' : undefined,
                      }
                }
                draggable={edit}
                onDragStart={(e) => e.dataTransfer.setData('application/x-hub-card', id)}
                onDragOver={(e) => {
                  if (edit) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (edit) {
                    e.preventDefault();
                    move(e.dataTransfer.getData('application/x-hub-card'), id);
                  }
                }}
              >
                {edit ? (
                  <>
                    <b>{names[id]}</b>
                    <div className="cc-size">
                      <select
                        aria-label="Ширина карточки"
                        value={sizes[id]?.width || 1}
                        onChange={(e) => size(id, { width: Number(e.target.value) })}
                      >
                        <option value={1}>Обычная</option>
                        <option value={2}>Широкая</option>
                        <option value={3}>На весь ряд</option>
                      </select>
                      <button
                        title="Изменить высоту"
                        aria-pressed={!!sizes[id]?.tall}
                        onClick={() => size(id, { tall: !sizes[id]?.tall })}
                      >
                        ↕
                      </button>
                      {!free && (
                        <button
                          title="Отступ слева"
                          aria-pressed={!!sizes[id]?.indent}
                          onClick={() => size(id, { indent: !sizes[id]?.indent })}
                        >
                          ⇥
                        </button>
                      )}
                    </div>
                    <div className="dash-row">
                      <button
                        aria-label="Сдвинуть влево"
                        disabled={i === 0}
                        onClick={() => move(id, shown[i - 1])}
                      >
                        ←
                      </button>
                      <span>⠿</span>
                      <button
                        aria-label="Сдвинуть вправо"
                        disabled={i === shown.length - 1}
                        onClick={() => move(id, shown[i + 1])}
                      >
                        →
                      </button>
                    </div>
                  </>
                ) : (
                  <Widget services={services} visit={visit} />
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
