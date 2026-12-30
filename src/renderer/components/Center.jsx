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
import GameModel from './GameModel.jsx';
import { RegionShortcut } from './RegionShortcut.jsx';
import { rhythm, rhythms } from './chezReactions.mjs';
import {relievePressure} from './GuestLife.jsx';
import {isPinned} from '../hub.js';
import './center.css';
import Remote from './Remote';

function Initiative() {
  const hub = useHub();
  const pace = rhythm(hub);
  const [error, warn] = useState(false);
  const save = patch => warn(!updateHub(patch));
  return <section className="cc-surface chez-initiative">
    <h3>Инициативность Чез</h3>
    <div role="group" aria-label="Частота реакций">
      {Object.entries(rhythms).map(([key, value]) =>
        <button key={key} data-pace={key} aria-pressed={pace === value} onClick={() => save({chezInitiative:key})}>
          {value.label}
        </button>)}
    </div>
    {pace === rhythms.off ? <p>Чез отвечает на обращения. Подсказки, реакции на музыку и вопросы на прогулке выключены.</p> :
      <p>Пауза между подсказками — {pace.hints < 60 ? pace.hints + ' с' : pace.hints / 60 + ' мин'}. Между реакциями на музыку — {pace.music < 60 ? pace.music + ' с' : pace.music / 60 + ' мин'}.</p>}
    <label className="cc-line">Подсказки Чез в чате
      <input type="checkbox" disabled={pace === rhythms.off} checked={pace !== rhythms.off && hub.chezHints !== false}
        onChange={e => save({chezHints:e.target.checked})} />
    </label>
    <small>Эмоции, музыку, вопросы на прогулке и тихие часы можно настроить для каждого персонажа в «Студии → Образ».</small>
    {error && <p role="alert">Не удалось сохранить настройку.</p>}
  </section>;
}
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
  ['remote', 'Телефон', 'M7 2h10q1 0 1 1v18q0 1-1 1H7q-1 0-1-1V3q0-1 1-1M10 5h4m-3 14h2', 'Chinazes Remote'],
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
  const [phone, setPhone] = useState({});
  useEffect(()=>window.chinazes?.remote?.onChange(setPhone),[]);
  const label = phone.phase==='pending' ? 'Сверить код телефона' :
    phone.inbox ? 'Принять с телефона' : 'Телефон подключён';
  return (
    <>
    {(phone.count>0 || phone.phase==='pending') &&
      <button className="remote-live" aria-label={label} title={label} type="button" onClick={()=>openCenter('remote')}>
        <Icon d={sections.find(s=>s[0]==='remote')[2]}/>
        <i data-attention={phone.phase==='pending' || phone.inbox}/>
      </button>}
    <button
      type="button"
      className="cc-open"
      aria-label="Управление"
      title="Управление"
      onClick={() => openCenter('desk')}
    >
      <Icon d="M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z" />
    </button>
    </>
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
  const { reminders = [], streamer } = useHub();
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
    !streamer && popup.length > 0 && (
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
const issues = {
  dns:'Не найден адрес сайта. Проверь DNS и настройки подключения.',
  proxy:'Сервер подключения недоступен. Проверь профиль соединения.',
  offline:'Нет сети. Проверь подключение компьютера.',
  timeout:'Сайт не успел ответить. Обнови вкладку или проверь сеть.',
  tls:'Ошибка защищённого соединения. Проверь дату и время на ПК.',
  limit:'Сайт ограничил частоту запросов. Повтори позже.',
  access:'Доступ ограничен. Проверь, выполнен ли вход в нужный аккаунт.',
  server:'Ошибка на стороне сайта. Повтори позже.',
  page:'Страница недоступна. Проверь адрес и подключение.',
  crash:'Процесс страницы завершился. Перезагрузи вкладку.',
  oom:'Странице не хватило памяти. Освободи фоновые вкладки.',
  slow:'Загрузка длится дольше 20 секунд. Проверь соединение.',
  hung:'Вкладка не отвечает. Подожди или перезагрузи её.',
};
function Tasks({ visit, close, overlayAvailable, services, ai }) {
  const [data, set] = useState(null),
    [error, warn] = useState('');
  const { power, autoGame = true, smartSleep = true, streamer } = useHub();
  const [filter,show] = useState('all');
  const [result,notify] = useState('');
  const [working,lock] = useState(false);
  const affected = data?.views.filter(v=>v.issue).length || 0;
  async function clean() {
    lock(true);
    try {
      const count = await relievePressure(true);
      notify(count ? 'Выгружено вкладок — '+count : 'Свободных фоновых вкладок нет. Важные процессы остались активны.');
    } finally {lock(false);}
  }
  const { active } = useGames();
  const [confirm, ask] = useState(null);
  useEffect(() => {
    let off = false;
    async function poll() {
      try {
        const info = await window.chinazes.center.metrics();
        if (off) return;
        const views = info.views.filter(row=>row.panel).map(row=>({...row,slot:row.panel,
          issue:row.issue || (row.hung?'hung':null),
          shared:info.views.some(v=>v.id!==row.id && row.pid && v.pid===row.pid)}));
        document.querySelectorAll('.pane webview').forEach((el) => {
          try {
            const row = info.views.find((v) => v.id === el.getWebContentsId());
            if (row)
              views.push({
                ...row,
                issue: row.issue || (row.hung?'hung':null),
                shared:info.views.some(v=>v.id!==row.id && row.pid && v.pid===row.pid),
                el,
                slot: el.closest('.pane').dataset.slot,
                hidden: !!el.closest('.pane--background') || el.style.display==='none',
              });
          } catch {}
        });
        warn('');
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
            Видеопамять GPU-процесса<b>{data.gpu.vram==null?'—':data.gpu.vram+' МБ'}</b>
          </section>
        </div>
      )}
      {data && <div className="cc-surface cc-health" data-warning={!!affected || data.memory?.low}>
        <div className="cc-line">
          <strong>{affected ? 'Проблемные вкладки · '+affected : data.memory?.low?'Мало свободной памяти':'Диагностика вкладок'}</strong>
          <button onClick={()=>show(filter==='issues'?'all':'issues')} aria-pressed={filter==='issues'}>
            {filter==='issues'?'Все вкладки':'Только ошибки'}</button>
        </div>
        {data.memory && <div>
          <small>Свободно на ПК · {(data.memory.free/1024).toFixed(1)} из {(data.memory.total/1024).toFixed(1)} ГБ ОЗУ</small>
          <meter min="0" max={data.memory.total} value={data.memory.total-data.memory.free} aria-label="Занято памяти на ПК" />
        </div>}
        <label className="cc-line">Выгружать фоновые вкладки раньше, если мало памяти
          <input type="checkbox" checked={smartSleep} onChange={()=>updateHub({smartSleep:!smartSleep})}/>
        </label>
        {smartSleep && <div className="cc-line">
          <small>{power==='performance' && !active ? 'В режиме производительности выгрузка отключена.' : 'Только неактивные страницы без звонков, загрузок, звука и черновиков.'}</small>
          <button className="cc-free" disabled={working || (power==='performance' && !(active && autoGame))} onClick={clean}>{working?'Проверяем…':'Освободить память'}</button>
        </div>}
        {result && <small role="status">{result}</small>}
      </div>}
      {ai && <GameModel/>}
      {error && <small>{error}</small>}
      <div className="cc-line"><h3>Открытые вкладки · {data?.views.length || 0}</h3>
        <select aria-label="Фильтр вкладок" value={filter} onChange={e=>show(e.target.value)}>
          <option value="all">Все вкладки</option><option value="issues">Только ошибки</option>
          <option value="background">В фоне</option><option value="memory">По памяти</option>
        </select>
      </div>
      {filter==='issues' && !affected && data && <small>У открытых вкладок ошибок не обнаружено.</small>}
      {data?.views.filter(row=>filter==='issues'?row.issue:filter==='background'?row.hidden:true)
        .sort((a,b)=>filter==='memory'?b.mb-a.mb:Number(!!b.issue)-Number(!!a.issue)).map(row=>(
          <div className="cc-surface cc-process" key={row.id} data-warning={!!row.issue}>
            <div className="cc-line">
              <div className="cc-truncate">
                <b>{streamer ? 'Заголовок скрыт' : row.title || serviceOf(row.slot)}</b>
                <small>{services.find(s=>s.id===serviceOf(row.slot))?.name || serviceOf(row.slot)} · {row.panel?'Отдельное окно':row.hidden?'В фоне':'На экране'}
                  {row.audible?' · Звук':''}{row.downloads?' · Загрузка файла':''}{isPinned(serviceOf(row.slot))?' · Всегда открыта':''}</small>
              </div>
              {row.panel ? <button onClick={()=>window.chinazes.panels.focus(row.panel)}>К окну</button> : <>
                <button onClick={()=>{close();visit(row.slot);row.el.dispatchEvent(new Event('cc-activate'));}}>К вкладке</button>
                <button title="Перезагрузить" onClick={()=>ask(row.id)}>↻</button>
              </>}
            </div>
            <div className="cc-process-stats"><span>CPU {row.cpu.toFixed(1)}%</span><span>ОЗУ {row.mb} МБ</span>
              <span>VRAM {row.vram==null?'—':row.vram+' МБ'}</span><span>{row.shared?'Общий ':''}PID {row.pid}</span>
            </div>
            {row.issue && <p>{issues[row.issue]}</p>}
            {confirm === row.id && <div className="cc-line">
              Несохранённый ввод может пропасть.<button onClick={() => ask(null)}>Отмена</button>
              <button onClick={()=>{try {row.el.reload();}catch {warn('Ошибка перезагрузки');}ask(null);}}>Перезагрузить</button>
            </div>}
          </div>
        ))}
      <small>CPU и память указаны для процессов. У вкладок с одним PID счётчики общие. Windows часто относит видеопамять к GPU-процессу целиком. Прочерк означает, что отдельного показания нет.</small>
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
  regionKey,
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
                <label className="cc-line stream-setting">
                  <span><strong>Режим стримера</strong>
                    <small>Скрыть мессенджеры, VK, почту, свои сайты, заметки и чат Чез. Отключить уведомления Chinazes.</small>
                  </span>
                  <input type="checkbox" aria-label="Режим стримера" checked={!!hub.streamer}
                    onChange={e=>updateHub({streamer:e.target.checked})}/>
                </label>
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
            {section === 'system' && <Tasks visit={visit} close={close} overlayAvailable={overlayAvailable} services={services} ai={features.ai}/>}
            {section === 'events' && (hub.streamer ? <p>Активность скрыта на время стрима.</p> :
              <Events go={go} seed={state.seed} features={features} />)}
            {section === 'lab' && features.ai && (
              <div className="cc-form">
              <RegionShortcut bound={regionKey}/>
              <Initiative />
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
            {section === 'remote' && <Remote ai={features.ai} streamer={hub.streamer}/>}
            {section === 'backup' && <Vault lock={lock} />}
            {section === 'updates' && <Updates />}
          </div>
        </div>
      </div>
    </div>
  );
}
