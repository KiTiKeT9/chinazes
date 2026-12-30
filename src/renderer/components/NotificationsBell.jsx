import { getHub, useHub, alertsFor, updateHub, updateService } from '../hub.js';
import React, { useEffect, useRef, useState } from 'react';

const STORE_KEY = 'chinazes:notif-history';
const MAX_KEEP = 50;

function loadHistory() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(arr) ? arr.slice(0, MAX_KEEP) : [];
  } catch {
    return [];
  }
}
function saveHistory(arr) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(arr.slice(0, MAX_KEEP)));
  } catch {}
}
function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}с`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}м`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}ч`;
  return `${Math.floor(h / 24)}д`;
}

export default function NotificationsBell({ onOpenService, services }) {
  const { gameQuiet, dnd, dndUntil, timerAt, streamer } = useHub();
  const [settings, setSettings] = useState(false);
  const [filter, setFilter] = useState('');
  const [items, setItems] = useState(loadHistory);
  const [unread, setUnread] = useState(() => {
    const stored = parseInt(localStorage.getItem('chinazes:notif-unread') || '0', 10);
    return Number.isFinite(stored) ? Math.max(0, Math.min(items.length, stored)) : 0;
  });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (streamer) setOpen(false); }, [streamer]);
  const wrapRef = useRef(null);
  const filtered = filter ? items.filter((n) => n.serviceId === filter) : items;
  useEffect(() => {
    if (!open) {
      setFilter('');
      setSettings(false);
    }
  }, [open]);
  useEffect(() => {
    if (dnd) audioRef.current?.pause();
  }, [dnd]);

  useEffect(() => {
    saveHistory(items);
  }, [items]);
  useEffect(() => {
    localStorage.setItem('chinazes:notif-unread', String(unread));
  }, [unread]);

  const audioRef = useRef(null);
  const recent = useRef([]);
  useEffect(() => () => audioRef.current?.pause(), []);
  useEffect(() => {
    function onNotif({ detail }) {
      if (getHub().streamer) return;
      const { serviceId, serviceName, payload: p } = detail || {};
      if (!serviceId || (!p?.title && !p?.body)) return;
      const policy = alertsFor(serviceId);
      if (policy === 'off') return;
      const now = Date.now();
      // A service may run in two panes, and the title counter may arrive
      // either before or after the full message.
      const rows = recent.current.filter((row) => now - row.ts < 5000);
      const same = rows.filter((row) => row.serviceId === serviceId);
      if (same.some((row) => row.title === p.title && row.body === p.body && row.tag === p.tag)) return;
      if (p.fallback && same.some((row) => !row.fallback)) return;
      const previous = !p.fallback && same.find((row) => row.fallback);
      const item = {
        id: previous?.id || now + '_' + Math.random().toString(36).slice(2),
        serviceId,
        serviceName,
        title: p.title,
        body: p.body,
        tag: p.tag,
        icon: p.icon,
        ts: now,
        fallback: !!p.fallback,
      };
      const prepend = (list) => [item, ...list.filter((row) => row.id !== item.id)].slice(0, MAX_KEEP);
      recent.current = prepend(rows);
      setItems(prepend);
      if (open || previous) return;
      setUnread((n) => Math.min(MAX_KEEP, n + 1));
      if (
        p.silent ||
        getHub().dnd ||
        policy === 'quiet' ||
        localStorage.getItem('chinazes:notif-sound') === '0'
      )
        return;
      try {
        const a = (audioRef.current ||= new Audio());
        const volume = Number(localStorage.getItem('chinazes:notif-sound-volume') ?? 50);
        a.volume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume / 100)) : 0.5;
        const url = localStorage.getItem('chinazes:notif-sound-url') || 'notif.mp3';
        if (a.getAttribute('src') !== url) a.src = url;
        if (a.paused && a.volume > 0) {
          a.currentTime = 0;
          a.play().catch(() => {});
        }
      } catch {}
    }
    window.addEventListener('chinazes-notification', onNotif);
    return () => window.removeEventListener('chinazes-notification', onNotif);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setUnread(0);
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc, true);
    const esc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', onDoc, true);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  function clearAll() {
    const keep = (n) => filter && n.serviceId !== filter;
    recent.current = recent.current.filter(keep);
    setItems(items.filter(keep));
    setFilter('');
    setUnread(0);
  }

  if(streamer) return <button className="stream-badge" title="Отключить режим стримера"
    aria-label="Отключить режим стримера" onClick={()=>updateHub({streamer:false})}>
    <span aria-hidden="true">●</span> Стрим
  </button>;
  return (
    <div className="notif-bell" ref={wrapRef}>
      <button
        className="notif-bell__btn"
        aria-label="Уведомления"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={unread > 0 ? `${unread} новых уведомлений` : 'Уведомления'}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {dnd && <span className="quiet-mark" />}
        {unread > 0 && <span className="notif-bell__badge">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <div className="notif-popup">
          <div className="notif-popup__head">
            <button className="notif-popup__title cc-link" title="Центр активности" onClick={()=>{setOpen(false);window.dispatchEvent(new CustomEvent('cc-open',{detail:{section:'events'}}))}}>Активность ↗</button>
            <button
              className="hub-choice alert-config"
              aria-pressed={settings}
              onClick={() => setSettings(!settings)}
            >
              {settings ? 'История' : 'Настроить'}
            </button>
            {!settings && filtered.length > 0 && (
              <button className="btn btn--ghost btn--small" onClick={clearAll}>
                Очистить
              </button>
            )}
          </div>
          <label className="hub-setting alert-dnd">
            Не беспокоить {gameQuiet ? '· игровой профиль' : dnd && dndUntil > 0 ? 'до ' + new Date(dndUntil).toLocaleTimeString('ru') : ''}
            <input
              type="checkbox"
              checked={dnd}
              disabled={gameQuiet}
              onChange={(e) => updateHub({ dnd: e.target.checked, dndUntil: 0 })}
            />
          </label>
          {timerAt > 0 && (
            <div className="hub-setting">
              Таймер до {new Date(timerAt).toLocaleTimeString('ru')}
              <button className="ai-chip" onClick={() => updateHub({ timerAt: 0 })}>
                Остановить таймер
              </button>
            </div>
          )}
          {settings ? (
            <div className="notif-popup__list alert-sources">
              <p className="hub-help">
                В режиме «Не беспокоить» сообщения остаются в истории без звука и всплывающих окон. История
                хранит 50 последних уведомлений.
              </p>
              {services
                .filter((s) => !s.virtual)
                .map((s) => (
                  <label key={s.id} className="hub-setting">
                    {s.name}
                    <select
                      className="input"
                      aria-label={'Уведомления · ' + s.name}
                      data-alert={s.id}
                      value={alertsFor(s.id)}
                      onChange={(e) => updateService('alerts', s.id, e.target.value)}
                    >
                      <option value="all">Все</option>
                      <option value="quiet">Без звука</option>
                      <option value="off">Выключены</option>
                    </select>
                  </label>
                ))}
            </div>
          ) : (
            <>
              {items.length > 0 && (
                <div className="alert-filter">
                  <select
                    className="input"
                    aria-label="Фильтр уведомлений"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Все приложения</option>
                    {[...new Map(items.map((n) => [n.serviceId, n.serviceName])).entries()].map(
                      ([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              )}
              <div className="notif-popup__list">
                {items.length === 0 && <div className="notif-empty">Пока нет уведомлений с сайтов.</div>}
                {filtered.map((n) => (
                  <button
                    key={n.id}
                    className="notif-row"
                    disabled={!services.some((s) => s.id === n.serviceId)}
                    onClick={() => {
                      onOpenService(n.serviceId);
                      setOpen(false);
                    }}
                  >
                    {n.icon && (
                      <img className="notif-row__icon" referrerPolicy="no-referrer" src={n.icon} alt="" />
                    )}
                    <div className="notif-row__content">
                      <div className="notif-row__title">{n.title || '(без заголовка)'}</div>
                      {n.body && <div className="notif-row__body">{n.body}</div>}
                      <div className="notif-row__meta">
                        {n.serviceName || n.serviceId} · {timeAgo(n.ts)} назад
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
