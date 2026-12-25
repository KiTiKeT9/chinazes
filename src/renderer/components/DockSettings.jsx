import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandIcon } from './Icons.jsx';
import { SIDEBAR_SIZES } from '../ui-prefs.js';

const edges = { bottom: 'Снизу', top: 'Сверху', left: 'Слева', right: 'Справа' };
function nearestEdge(x, y) {
  const distance = { left: x, right: window.innerWidth - x, top: y, bottom: window.innerHeight - y };
  const next = Object.keys(edges).sort((a, b) => distance[a] - distance[b])[0];
  return distance[next] < Math.min(180, window.innerWidth * 0.21, window.innerHeight * 0.21) ? next : '';
}

export function DockHandle({ moveDock, onSettings }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [preview, show] = useState(null);
  const cancel = () => {
    const id = drag.current?.id;
    drag.current = null;
    show(null);
    if (id !== undefined && ref.current?.hasPointerCapture(id)) ref.current.releasePointerCapture(id);
  };
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape' && drag.current) {
        e.preventDefault();
        cancel();
      }
    }
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="dock-handle"
        aria-label="Переместить панель"
        title="Потяни к краю окна или нажми для настройки панели"
        onClick={(e) => {
          if (e.detail === 0) onSettings();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
          d.moved = true;
          show(nearestEdge(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const edge = nearestEdge(e.clientX, e.clientY);
          cancel();
          if (!d.moved) onSettings();
          else if (edge) moveDock(edge);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor" aria-hidden="true">
          {[4, 10, 16].flatMap((y) => [3, 9].map((x) => <circle key={x + '-' + y} cx={x} cy={y} r="1.45" />))}
        </svg>
      </button>
      {preview !== null &&
        createPortal(
          <div className="dock-guide">
            {Object.entries(edges).map(([edge, label]) => (
              <div key={edge} data-edge={edge} data-current={edge === preview}>
                {label}
              </div>
            ))}
            <span>
              {preview ? 'Отпусти, чтобы закрепить' : 'Перетащи панель к краю окна'} · Esc для отмены
            </span>
          </div>,
          document.body,
        )}
    </>
  );
}

export default function DockSettings({ uiPrefs, updateUI, services, onManage, pin }) {
  const removed = new Set(uiPrefs.unpinned);
  return (
    <>
      {services && (
        <div className="dock-pref">
          <h3>Положение панели</h3>
          <div className="dock-positions" role="group" aria-label="Положение панели">
            {Object.entries(edges).map(([edge, label]) => (
              <button
                key={edge}
                data-edge={edge}
                aria-pressed={uiPrefs.dockEdge === edge}
                onClick={() => updateUI({ dockEdge: edge })}
              >
                <span aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <p>Панель также можно перетащить за шесть точек у кнопки «Главная».</p>
          <label className="feature-toggle">
            <span className="feature-toggle__meta">
              <span className="feature-toggle__name">Автоматически скрывать панель</span>
              <span className="feature-toggle__desc">Подведи мышь к полоске у края окна. На главной панель останется видимой.</span>
            </span>
            <span className="switch">
              <input type="checkbox" checked={uiPrefs.autoHide} onChange={e=>updateUI({autoHide:e.target.checked})}/>
              <span className="switch__slider"/>
            </span>
          </label>
          <div className="dock-pref-head">
            <h3>
              На панели · {services.filter((s) => !removed.has(s.id)).length} из {services.length}
            </h3>
            <button
              disabled={!services.some((s) => removed.has(s.id))}
              onClick={() =>
                pin(
                  services.map((s) => s.id),
                  true,
                )
              }
            >
              Выбрать все
            </button>
            <button
              disabled={!services.some((s) => !removed.has(s.id))}
              onClick={() =>
                pin(
                  services.map((s) => s.id),
                  false,
                )
              }
            >
              Снять все
            </button>
          </div>
          <p>
            Откреплённые приложения остаются на главной.{' '}
            <button onClick={onManage}>Управлять приложениями</button>
          </p>
          <div className="dock-pins">
            {services.map((s) => (
              <button
                key={s.id}
                data-pin={s.id}
                aria-pressed={!removed.has(s.id)}
                onClick={() => pin([s.id], removed.has(s.id))}
                title={(removed.has(s.id) ? 'Закрепить ' : 'Открепить ') + s.name}
              >
                <span style={{ color: s.accent }}>
                  {s.iconUrl ? <img src={s.iconUrl} alt="" /> : <BrandIcon id={s.icon} />}
                </span>
                <b>{s.name}</b>
                <i aria-hidden="true">{removed.has(s.id) ? '+' : '✓'}</i>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="settings-section">
        <h4 className="settings-section__title">Размер значков приложений</h4>
        <div className="size-grid">
          {Object.keys(SIDEBAR_SIZES).map((id) => {
            const s = SIDEBAR_SIZES[id];
            const label = id === 'small' ? 'Компактный' : id === 'large' ? 'Крупный' : 'Стандартный';
            const active = uiPrefs.sidebarSize === id;
            return (
              <button
                key={id}
                className={`size-card ${active ? 'size-card--active' : ''}`}
                onClick={() => updateUI({ sidebarSize: id })}
              >
                <span
                  className="size-card__preview"
                  style={{
                    width: s.tab,
                    height: s.tab,
                    borderRadius: s.radius,
                  }}
                >
                  <span style={{ width: s.icon, height: s.icon }} />
                </span>
                <span className="size-card__name">{label}</span>
                {active && <span className="theme-card__check">✓</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="settings-section">
        <h4 className="settings-section__title">Кнопки панели приложений</h4>
        <p className="modal__hint muted">Скрой ненужные кнопки на панели приложений и в заголовке.</p>
        <div className="feature-toggles">
          {[
            { id: 'cobrowse', label: 'Совместный просмотр', desc: 'Двойная сессия одного сайта' },
            { id: 'apps', label: 'Приложения и игры', desc: 'Игры и web-приложения' },
            { id: 'ai', label: 'AI чат', desc: 'Чат-ассистент в боковой панели' },
            { id: 'notes', label: 'Заметки', desc: 'Локальные заметки' },
            { id: 'airi', label: 'AIri Companion', desc: 'Виртуальный AI-компаньон с музыкой и танцами' },
          ].map((f) => (
            <label key={f.id} className="feature-toggle">
              <span className="feature-toggle__meta">
                <span className="feature-toggle__name">{f.label}</span>
                <span className="feature-toggle__desc">{f.desc}</span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={!!uiPrefs.features[f.id]}
                  onChange={(e) => updateUI({ features: { [f.id]: e.target.checked } })}
                />
                <span className="switch__slider" />
              </span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}
