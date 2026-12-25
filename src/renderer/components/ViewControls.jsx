import React, { useEffect, useState } from 'react';
import { serviceOf } from '../panes.js';
import HubPopover, { HubIcon } from './HubPopover.jsx';

const minZoom = 50,
  maxZoom = 250;
const readZoom = (view) => {
  try {
    const value = Math.round(view?.getZoomFactor() * 100);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
};

// Chromium shares zoom for pages on the same host within a session.
function sharesZoom(guests) {
  const [a, b] = guests;
  if (!a || !b || a.getAttribute('partition') !== b.getAttribute('partition')) return false;
  try {
    const host = new URL(a.getURL()).hostname;
    return !!host && host === new URL(b.getURL()).hostname;
  } catch {
    return false;
  }
}

function ZoomControls({ pages, views }) {
  // Read the live guest for each action. A service may have changed its active browser tab.
  const measure = () => pages.map(({ slot }) => readZoom(views.current[slot]));
  const [values, setValues] = useState(measure);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const guests = pages.map(({ slot }) => views.current[slot]).filter(Boolean);
    const refresh = () => {
      setValues(measure());
      setShared(guests.length === 2 && pages.length === 2 && sharesZoom(guests));
      setError(false);
    };
    refresh();
    for (const view of guests) view.addEventListener('dom-ready', refresh);
    return () => {
      for (const view of guests) view.removeEventListener('dom-ready', refresh);
    };
  }, [pages, views]);

  function change(target, step) {
    const before = measure();
    let failed = false;
    pages.forEach(({ slot }, i) => {
      if ((target !== -1 && i !== target) || (shared && i > 0)) return;
      const value = before[i];
      if (value == null) {
        failed = true;
        return;
      }
      const next = step === 0 ? 100 : Math.min(maxZoom, Math.max(minZoom, value + step));
      try {
        views.current[slot].setZoomFactor(next / 100);
      } catch {
        failed = true;
      }
    });
    setError(failed);
    setValues(measure());
  }

  function row(label, index, items) {
    const ready = items.every((value) => value !== null);
    const value = items[0];
    const text = !ready ? '…' : items.every((item) => item === value) ? value + '%' : 'Сброс';
    return (
      <div key={index} className="zoom-line" data-zoom={index}>
        <span title={label}>{label}</span>
        <div role="group" aria-label={label}>
          <button
            aria-label="Уменьшить"
            disabled={!ready || items.some((n) => n <= minZoom)}
            onClick={() => change(index, -10)}
          >
            −
          </button>
          <button
            aria-label="Сбросить масштаб"
            title="Вернуть 100%"
            disabled={!ready}
            onClick={() => change(index, 0)}
          >
            {text}
          </button>
          <button
            aria-label="Увеличить"
            disabled={!ready || items.some((n) => n >= maxZoom)}
            onClick={() => change(index, 10)}
          >
            +
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      {pages.length === 2 && row('Обе вкладки', -1, values)}
      {pages.length > 2 && row('Все вкладки', -1, values)}
      {!shared && pages.map(({ label }, index) => row(label, index, [values[index]]))}
      <small role="status">
        {error || values.includes(null)
          ? 'Дождись загрузки страницы.'
          : shared
            ? 'У двух копий сайта общий масштаб. Нажми на процент для сброса.'
            : 'Нажми на процент, чтобы вернуть 100%.'}
      </small>
    </>
  );
}

export default function ViewControls({ expanded, toggle, slots, services, views, axis, children }) {
  const pages = slots.flatMap((slot, i) => {
    const service = services.find((item) => item.id === serviceOf(slot));
    if (!service || service.virtual) return [];
    const side = axis === 'column' ? ['Сверху', 'Снизу'] : ['Слева', 'Справа'];
    return [
      {
        slot,
        label: (slots.length > 2 ? i + 1 + ' · ' : slots.length > 1 ? side[i] + ' · ' : '') + service.name,
      },
    ];
  });
  const title = expanded
    ? 'Вернуть панель приложений · Esc'
    : slots.length > 2
      ? 'Расширить все вкладки'
      : slots.length === 2
        ? 'Расширить обе вкладки'
        : 'Расширить вкладку';
  return (
    <div className="view-controls">
      {children}
      <button
        className="expand-workspace"
        aria-pressed={expanded}
        title={title}
        aria-label={title}
        onClick={toggle}
      >
        <HubIcon name={expanded ? 'shrink' : 'enlarge'} />
        <span>{expanded ? 'Вернуть' : 'Расширить'}</span>
      </button>
      {pages.length > 0 && (
        <HubPopover title="Масштаб страниц" icon="zoom">
          {() => <ZoomControls pages={pages} views={views} />}
        </HubPopover>
      )}
    </div>
  );
}
