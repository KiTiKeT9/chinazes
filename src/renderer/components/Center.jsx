import React, { useState, useEffect, useRef } from 'react';
import { read, getHub, useHub, updateHub, profiles } from '../hub';
import { paneSlots, serviceOf } from '../panes';
import { reminderTime } from './labPolicy.mjs';
import { Gallery } from './Palette';
import { activity, useGames, endGame, formatTime } from './gameSessions';
import Vault from './Vault';
import Lab from './Lab';
import Updates from './Updates.jsx';
import { GameControls } from './GameControls.jsx';
import './center.css';
const sections = [
  ['desk', 'Пространство', 'M3 5h18v14H3zM11 5v14M11 12h10', 'Сеанс и окна'],
  [
    'style',
    'Оформление',
    'M12 21a9 9 0 1 1 9-9c0 4-6 1-7 3s3 6-2 6M7 12h.1M9 8h.1M14 7h.1M17 10h.1',
    'Коллекция тем',
  ],
  ['system', 'Ресурсы', 'M3 12h4l3-8 4 16 3-8h4', 'Диспетчер задач'],
  ['events', 'Активность', 'M12 4c-8 0-5 10-9 13h18c-4-3-1-13-9-13M10 20h4', 'Центр активности'],
  ['lab', 'Чез', 'M10 3l2.5 6L19 12l-6.5 2.5L10 21l-2.5-6.5L2 12l5.5-3zM19 2v5m-2.5-2.5h5', 'Помощники Чез'],
  ['backup', 'Копия', 'M3 5h18v4H3zM5 9v11h14V9m-9 4h4', 'Перенос данных'],
  ['updates', 'Обновления', 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', 'Центр обновлений'],
];
function Icon({ d }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
export function CenterButton() {
  return (
    <button
      type="button"
      className="cc-open"
      aria-label="Управление"
      title="Управление"
      onClick={() => openCenter('desk')}
    >
      <Icon d="M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z" />
    </button>
  );
}
export function openCenter(section, extra = {}) {
  window.dispatchEvent(new CustomEvent('cc-open', { detail: { section, ...extra } }));
}
export function useCenterEvents(visible) {
  const [center, open] = useState(null);
  useEffect(() => {
    const show = (e) => {
      if (visible) open(e.detail);
    };
    window.addEventListener('cc-open', show);
    return () => window.removeEventListener('cc-open', show);
  }, [visible]);
  return [center, open];
}
export function Schedule() {
  const { reminders = [] } = useHub();
  const [popup, present] = useState([]);
  useEffect(() => {
    if (!reminders.length) return;
    function tick() {
      const { reminders = [], dnd } = getHub();
      const due = reminders.filter((r) => r.at <= Date.now());
      if (!due.length || !updateHub({ reminders: reminders.filter((r) => !due.includes(r)) })) return;
      for (const r of due) activity('reminder', 'Чез', 'Напоминание', r.text);
      if (!dnd) present((p) => p.concat(due));
    }
    const t = setInterval(tick, 2000);
    tick();
    return () => clearInterval(t);
  }, [reminders]);
  return (
    popup.length > 0 && (
      <div className="as-alarm" role="alert">
        ✦　{popup[0].text}
        <button className="ai-chip" onClick={() => present((p) => p.slice(1))}>
          Готово
        </button>
      </div>
    )
  );
}
function Events({ go, seed, features }) {
  const [rows, set] = useState(() => read('chinazes:notif-history', []));
  const [term, filter] = useState(''),
    [kind, select] = useState('Все');
  const [text, write] = useState(() => reminderTime(seed || '').text),
    [date, time] = useState(() => reminderTime(seed || '').date || ''),
    [error, warn] = useState('');
  const { reminders = [], timerAt, dnd } = useHub();
  useEffect(() => {
    const t = setInterval(() => set(read('chinazes:notif-history', [])), 1800);
    return () => clearInterval(t);
  }, []);
  const type = (id) =>
    ({ 'cc-reminder': 'Планы', 'assistant-timer': 'Планы', 'cc-download': 'Загрузки', 'cc-agent': 'Чез' })[
      id
    ] || 'Сайты';
  const visible = rows.filter(
    (r) =>
      (kind === 'Все' || type(r.serviceId) === kind) &&
      [r.serviceName, r.title, r.body].join(' ').toLowerCase().includes(term.toLowerCase()),
  );
  function add(e) {
    e.preventDefault();
    const at = new Date(date).getTime();
    if (!text.trim() || !Number.isFinite(at) || at <= Date.now()) {
      warn('Укажи текст и время в будущем.');
      return;
    }
    if (
      !updateHub({
        reminders: [...reminders, { at, id: crypto.randomUUID(), text: text.trim() }].sort(
          (a, b) => a.at - b.at,
        ),
      })
    ) {
      warn('Не удалось сохранить');
      return;
    }
    write('');
    time('');
    warn('');
  }
  const stamp = (ts) =>
    new Date(ts).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="cc-form">
      <form className="cc-surface cc-plan" onSubmit={add}>
        <strong>Напоминание Чез</strong>
        <small>
          Сработает в открытом приложении или при следующем запуске.
          {dnd ? ' Сейчас включён режим «Не беспокоить».' : ''}
        </small>
        <div className="cc-line">
          <input
            required
            aria-label="Текст напоминания"
            maxLength={230}
            value={text}
            onChange={(e) => write(e.target.value)}
            placeholder="Что напомнить?"
          />
          <input
            required
            aria-label="Дата и время"
            type="datetime-local"
            value={date}
            onChange={(e) => time(e.target.value)}
          />
          <button className="cc-primary">Добавить</button>
        </div>
        {error && <small>{error}</small>}
        {timerAt > Date.now() && (
          <div className="cc-line">
            Таймер до {stamp(timerAt)}
            <button type="button" onClick={() => updateHub({ timerAt: 0 })}>
              Остановить
            </button>
          </div>
        )}
        {reminders.map((r) => (
          <div className="cc-line" key={r.id}>
            <small>{stamp(r.at)}</small>
            <b>{r.text}</b>
            <button
              aria-label="Удалить напоминание"
              type="button"
              onClick={() => updateHub({ reminders: reminders.filter((i) => i.id !== r.id) })}
            >
              ×
            </button>
          </div>
        ))}
      </form>
      <div className="cc-line">
        <input
          placeholder="Поиск по истории"
          aria-label="Поиск по истории"
          value={term}
          onChange={(e) => filter(e.target.value)}
        />
        {features.ai && (
          <button
            disabled={!visible.length}
            onClick={() =>
              go('lab', {
                mode: 'digest',
                context: visible
                  .slice(0, 30)
                  .map((r) => [stamp(r.ts), r.serviceName, r.title, r.body].join(' · '))
                  .join('\n')
                  .slice(0, 12000),
              })
            }
          >
            ✦ Сделать сводку
          </button>
        )}
      </div>
      <div className="cc-chips">
        {['Все', 'Сайты', 'Планы', 'Загрузки', 'Чез'].map((k) => (
          <button key={k} aria-pressed={kind === k} onClick={() => select(k)}>
            {k}
          </button>
        ))}
      </div>
      {!visible.length && <div className="cc-empty">Здесь появятся новые события</div>}
      {visible.map((r) => (
        <div key={r.id} className="cc-surface">
          <div className="cc-line">
            <small>{r.serviceName}</small>
            <small>{stamp(r.ts)}</small>
          </div>
          <b>{r.title}</b>
          <p>{r.body}</p>
        </div>
      ))}
    </div>
  );
}
function Tasks({ visit, close, overlayAvailable }) {
  const [data, set] = useState(null),
    [error, warn] = useState('');
  const { power, autoGame = true } = useHub();
  const { active } = useGames();
  const [confirm, ask] = useState(null);
  useEffect(() => {
    let off = false;
    async function poll() {
      try {
        const info = await window.chinazes.center.metrics();
        if (off) return;
        const views = [];
        document.querySelectorAll('.pane webview').forEach((el) => {
          try {
            const row = info.views.find((v) => v.id === el.getWebContentsId());
            if (row)
              views.push({
                ...row,
                el,
                slot: el.closest('.pane').dataset.slot,
                hidden: !!el.closest('.pane--background'),
              });
          } catch {}
        });
        set({ ...info, views });
      } catch {
        if (!off) warn('Счётчики недоступны. Перезапусти Chinazes.');
      }
    }
    poll();
    const t = setInterval(poll, 2200);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, []);
  return (
    <div className="cc-form">
      {data && (
        <div className="cc-stats">
          <section>
            Память<b>{data.total.mb} МБ</b>
          </section>
          <section>
            Процессор<b>{data.total.cpu.toFixed(1)} %</b>
          </section>
          <section>
            GPU-процесс<b>{data.gpu.mb} МБ</b>
          </section>
        </div>
      )}
      <div className="cc-surface">
        <div className="cc-chips">
          {profiles.map(([id, title]) => (
            <button key={id} aria-pressed={power === id} onClick={() => updateHub({ power: id })}>
              {title}
            </button>
          ))}
        </div>
        <label className="cc-line">
          Игровой режим при запуске из библиотеки
          <input type="checkbox" checked={autoGame} onChange={() => updateHub({ autoGame: !autoGame })} />
        </label>
        {active && (
          <div className="cc-line">
            ● {active.name} · {formatTime(Date.now() - active.start)}
            <button onClick={endGame}>Завершить сеанс</button>
          </div>
        )}
        <small>
          {active && autoGame
            ? 'Игра запущена. Неактивные вкладки выгружаются через минуту.'
            : profiles.find(([id]) => id === power)?.[2] + '.'}{' '}
          {(active && autoGame || power === 'game' || power === 'eco') &&
            'Анимация Чез ограничена до 20 кадров в секунду, визуализатор музыки приостановлен. '}
          Закреплённые вкладки и вкладки со звуком, звонками и незавершённым вводом остаются в памяти.
        </small>
      </div>
      <GameControls available={overlayAvailable} />
      {error && <small>{error}</small>}
      <h3>Открытые вкладки</h3>
      {data?.views.map((row) => (
        <div className="cc-surface" key={row.id}>
          <div className="cc-line">
            <div className="cc-truncate">
              <b>{row.title || serviceOf(row.slot)}</b>
              <small>
                {row.hung ? 'Не отвечает' : row.hidden ? 'В фоне' : serviceOf(row.slot)} · PID {row.pid}
              </small>
            </div>
            <small>
              {row.cpu.toFixed(1)}%　 {row.mb} МБ
            </small>
            <button
              onClick={() => {
                close();
                visit(row.slot);
                row.el.dispatchEvent(new Event('cc-activate'));
              }}
            >
              К вкладке
            </button>
            <button title="Перезагрузить" onClick={() => ask(row.id)}>
              ↻
            </button>
          </div>
          {confirm === row.id && (
            <div className="cc-line">
              Несохранённый ввод может пропасть.<button onClick={() => ask(null)}>Отмена</button>
              <button
                onClick={() => {
                  try {
                    row.el.reload();
                  } catch {
                    warn('Ошибка перезагрузки');
                  }
                  ask(null);
                }}
              >
                Перезагрузить
              </button>
            </div>
          )}
        </div>
      ))}
      <small>
        Память и CPU указаны для процессов Chinazes. У вкладок с одинаковым PID общие показатели. GPU
        показывает оперативную память графического процесса, загрузка видеокарты по вкладкам недоступна.
      </small>
    </div>
  );
}
export default function Center({
  state,
  open,
  appearance,
  palette,
  panes,
  services,
  visit,
  features,
  apps,
  chat,
  views,
  overlayAvailable,
}) {
  const [busy, lock] = useState(false);
  const hub = useHub();
  const { active } = useGames();
  const { section } = state;
  const nav = sections.filter(([k]) => features.ai || k !== 'lab');
  const opts = nav.find(([k]) => k === section) || nav[0];
  const ref = useRef();
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const el = dialog.current;
    el.focus({ preventScroll: true });
    function cycle(event) {
      if (event.key !== 'Tab') return;
      const controls = [...el.querySelectorAll('button, input, select, textarea, a[href], summary')].filter(
        (node) => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length,
      );
      const pos = controls.indexOf(document.activeElement);
      if (pos < 0 || (event.shiftKey ? pos === 0 : pos === controls.length - 1)) {
        event.preventDefault();
        (controls.at(event.shiftKey ? -1 : 0) || el).focus();
      }
    }
    window.addEventListener('keydown', cycle, true);
    return () => {
      window.removeEventListener('keydown', cycle, true);
      if (previous?.isConnected && (!document.activeElement || document.activeElement === document.body))
        previous.focus({ preventScroll: true });
    };
  }, []);
  function go(section, extra) {
    if (!busy) open({ section, ...extra });
  }
  function close() {
    if (!busy) open(null);
  }
  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [busy]);
  useEffect(() => {
    ref.current.scrollTop = 0;
  }, [section]);
  const slots = paneSlots(panes);
  return (
    <div
      className="cc-shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        className="cc-shell"
        role="dialog"
        aria-modal="true"
        aria-label="Управление"
      >
        <aside>
          <div className="cc-brand">
            <i>✦</i> CHINAZES
          </div>
          {nav.map(([k, n, d]) => (
            <button
              disabled={busy}
              key={k}
              aria-label={n}
              aria-pressed={section === k}
              data-section={k}
              onClick={() => {
                if (section !== k) go(k);
              }}
            >
              <Icon d={d} />
              <span>{n}</span>
            </button>
          ))}
          <small>{active ? '● Игра' : hub.power === 'eco' ? '◉ Экономия' : '● На компьютере'}</small>
        </aside>
        <div className="cc-main">
          <header>
            <h2>{opts[3]}</h2>
            <button aria-label="Закрыть управление" disabled={busy} onClick={close}>
              ×
            </button>
          </header>
          <div className="cc-scroll" ref={ref}>
            {section === 'desk' && (
              <div className="cc-form">
                <div className="cc-banner cc-intro">
                  <div>
                    <small>РАБОЧАЯ ОБЛАСТЬ</small>
                    <h2>Продолжить с того же места</h2>
                    <p>
                      При следующем запуске откроются последние панели, их вкладки и пропорции. Страницы
                      загрузятся заново.
                    </p>
                    <button
                      className="cc-primary"
                      aria-pressed={!!hub.resume}
                      onClick={() => updateHub({ resume: !hub.resume })}
                    >
                      {hub.resume ? '✓ Сеанс сохраняется' : 'Включить восстановление'}
                    </button>
                  </div>
                  <div className="cc-mini">
                    {Array.from({ length: 4 }, (_, i) => (
                      <span key={i} data-on={!!slots[i]}>
                        {services.find((s) => s.id === serviceOf(slots[i]))?.name || '＋'}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="cc-shortcuts">
                  {[
                    ['style', 'Подобрать тему', 'Цвета и эффекты'],
                    ['system', 'Ресурсы', 'Память и нагрузка'],
                    ['events', 'Активность', 'Планы и загрузки'],
                    ...(features.apps ? [['games', 'Библиотека', 'Игры и сеансы']] : []),
                  ].map(([k, n, t]) => (
                    <button
                      key={k}
                      onClick={() => {
                        if (k === 'games') {
                          close();
                          apps();
                        } else go(k);
                      }}
                    >
                      <Icon d={sections.find((a) => a[0] === k)?.[2] || 'M5 5h14v14H5zM8 12h8M12 8v8'} />
                      <div>
                        <b>{n}</b>
                        <small>{t}</small>
                      </div>
                    </button>
                  ))}
                </div>
                <div className="cc-surface">
                  <h3>Управление окнами</h3>
                  <p>
                    Перетащи панель за ⠿ в её заголовке. Правый клик по вкладке открывает группы. В
                    откреплённом окне можно настроить прозрачность и закрепить его поверх других.
                  </p>
                </div>
              </div>
            )}
            {section === 'style' && <Gallery appearance={appearance} palette={palette} services={services} slots={slots} />}
            {section === 'system' && <Tasks visit={visit} close={close} overlayAvailable={overlayAvailable} />}
            {section === 'events' && <Events go={go} seed={state.seed} features={features} />}
            {section === 'lab' && features.ai && (
              <div className="cc-form">
              <label className="cc-line">Подсказки Чез в чате
                <input type="checkbox" checked={hub.chezHints !== false} onChange={e => updateHub({chezHints:e.target.checked})} />
              </label>
              <Lab
                state={state}
                slots={slots}
                views={views}
                services={services}
                openApp={(id) => visit(id)}
                chat={chat}
                close={close}
                lock={lock}
              />
              </div>
            )}
            {section === 'backup' && <Vault lock={lock} />}
            {section === 'updates' && <Updates />}
          </div>
        </div>
      </div>
    </div>
  );
}
