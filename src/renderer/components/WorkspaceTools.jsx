import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { paneSlots, serviceOf, initialPanes, panesReducer } from '../panes.js';
import { read, getHub, useHub } from '../hub.js';
const sessionKey = 'chinazes:session-v2';
const crashKey = 'chinazes:active-panes';
const recover = new URLSearchParams(location.search).get('recover');
const checkpoint = recover && read(crashKey,null);
function validSlots(data,services) {
  return Array.isArray(data?.slots) ? data.slots.filter(id =>
    typeof id==='string' && /^[\w.@:-]{1,160}$/.test(id) &&
    services.some(s=>s.id===serviceOf(id))).slice(0,4) : [];
}
export function RecoveryNotice({services,restore,diagnostics}) {
  const [shown,show]=useState(!!recover);
  const slots=validSlots(checkpoint,services);
  if(!shown)return null;
  const manual = recover==='safe' || (recover==='offer' && !getHub().resume);
  return <section className="recovery-notice" role="status">
    <span>{recover==='safe'?'После повторного сбоя открыто пустое окно.':
      recover==='offer'?'Прошлый сеанс завершился неожиданно.':'Окно восстановлено после сбоя.'}</span>
    {manual && slots.length>0 && <button onClick={()=>{restore(slots);show(false);}}>Вернуть панели</button>}
    <button onClick={()=>{diagnostics();show(false);}}>Диагностика</button>
    <button aria-label="Скрыть сообщение" onClick={()=>show(false)}>×</button>
  </section>;
}
export function startup(services, picker, normal) {
  if (recover==='safe') return initialPanes(null);
  if (!picker && (getHub().resume || recover==='restore')) {
    const slots = validSlots(recover==='restore' && checkpoint ? checkpoint : read(sessionKey,null),services);
    if (slots.length) return panesReducer(initialPanes(null), { type: 'workspace', slots });
  }
  return initialPanes(normal);
}
export function initialFocus(panes) {
  const slot = recover==='restore' ? checkpoint?.focus : getHub().resume && read(sessionKey, null)?.focus;
  return paneSlots(panes).includes(slot) ? slot : null;
}
export function useSession(panes, enabled, focus) {
  const { resume } = useHub();
  useEffect(()=>{
    const clean=()=>{try{localStorage.removeItem(crashKey);}catch{}};
    window.addEventListener('pagehide',clean);
    return ()=>window.removeEventListener('pagehide',clean);
  },[]);
  useEffect(() => {
    if (!enabled) return;
    try {
      // A crash checkpoint contains slot identifiers only. Clear it on normal exit.
      if (panes.left || !recover) localStorage.setItem(crashKey,JSON.stringify({slots:paneSlots(panes),focus}));
      if (recover==='safe' && !panes.left) return;
      if (!resume) localStorage.removeItem(sessionKey);
      else localStorage.setItem(sessionKey, JSON.stringify({ slots: paneSlots(panes), focus }));
    } catch {}
  }, [resume, panes, enabled, focus]);
}
export function paneDrag(e, slot, dispatch) {
  if (e.button !== 0) return;
  e.preventDefault();
  const el = e.currentTarget;
  const root = el.closest('main');
  const candidates = [...root.querySelectorAll('.pane:not(.pane--background)')];
  let target = null;
  function reset() {
    target?.classList.remove('swap-target');
    target = null;
  }
  function move(ev) {
    const other = candidates.find((n) => {
      const r = n.getBoundingClientRect();
      return (
        n.dataset.slot !== slot &&
        ev.clientX >= r.left &&
        ev.clientX <= r.right &&
        ev.clientY >= r.top &&
        ev.clientY <= r.bottom
      );
    });
    reset();
    target = other;
    target?.classList.add('swap-target');
  }
  function done(ev) {
    if (ev.type === 'pointerup' && target)
      dispatch({ type: 'exchange', first: slot, second: target.dataset.slot });
    reset();
    root.classList.remove('pane-moving');
    for (const key of ['pointerup', 'pointercancel', 'blur', 'keydown'])
      window.removeEventListener(key, done);
    window.removeEventListener('pointermove', move);
  }
  el.setPointerCapture(e.pointerId);
  root.classList.add('pane-moving');
  for (const key of ['pointerup', 'pointercancel', 'blur', 'keydown']) window.addEventListener(key, done);
  window.addEventListener('pointermove', move);
}
export const groupColors = ['#c7abff', '#7fe6d2', '#ffaca1', '#f5d788', '#8bbcff'];
export function useTabGroups({ tabs, patch, select, move }) {
  const [id, choose] = useState(null);
  const [name, set] = useState(''),
    [color, paint] = useState(groupColors[0]);
  useEffect(() => {
    if (id == null) return;
    const esc = (e) => {
      if (e.key === 'Escape') choose(null);
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [id]);
  function edit(tab) {
    choose(tab.id);
    set(tab.group?.name || '');
    paint(tab.group?.color || groupColors[0]);
  }
  const groups = Array.from(
    new Map(tabs.filter((t) => t.group).map((t) => [t.group.name, t.group])).values(),
  );
  const current = tabs.find((t) => t.id === id);
  return {
    edit,
    modal:
      current &&
      createPortal(
        <div
          className="cc-shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) choose(null);
          }}
        >
          <form
            className="cc-card cc-form group-edit"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              for (const t of tabs)
                if (t.id === id || t.group?.name === name.trim())
                  patch(t.id, { group: { color, name: name.trim() } });
              choose(null);
            }}
          >
            <div className="cc-line">
              <h2>Группа вкладок</h2>
              <button type="button" onClick={() => choose(null)}>
                ×
              </button>
            </div>
            <small>{current.title}</small>
              <div className="cc-chips">
                <button type="button" aria-pressed={!!current.pinned} onClick={() => {
                  patch(id, {pinned:!current.pinned}); choose(null);
                }}>{current.pinned ? 'Открепить вкладку' : 'Закрепить вкладку'}</button>
                {[-1,1].map(delta => {
                  const other = tabs[tabs.indexOf(current) + delta];
                  return <button type="button" key={delta} disabled={!other || !!other.pinned !== !!current.pinned}
                    onClick={() => move(id,other.id)}>{delta < 0 ? 'Раньше' : 'Позже'}</button>;
                })}
              </div>
            <input
              autoFocus
              aria-label="Имя группы"
              value={name}
              onChange={(e) => set(e.target.value)}
              maxLength={24}
              placeholder="Например, Учёба"
            />
            <div className="cc-chips">
              {groupColors.map((v, i) => (
                <button
                  key={v}
                  type="button"
                  aria-label={'Цвет ' + (i + 1)}
                  aria-pressed={v === color}
                  style={{ color: v }}
                  onClick={() => paint(v)}
                >
                  ●
                </button>
              ))}
            </div>
            {!!groups.length && (
              <div className="cc-chips">
                {groups.map((g) => (
                  <button
                    type="button"
                    key={g.name}
                    style={{ color: g.color }}
                    onClick={() => {
                      set(g.name);
                      paint(g.color);
                    }}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}
            {current.group &&
              tabs
                .filter((t) => t.group?.name === current.group.name)
                .map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => {
                      select(t.id);
                      choose(null);
                    }}
                  >
                    {t.title}
                  </button>
                ))}
            <div className="cc-line">
              {current.group && (
                <button
                  type="button"
                  onClick={() => {
                    patch(id, { group: null });
                    choose(null);
                  }}
                >
                  Убрать из группы
                </button>
              )}
              <button className="cc-primary" disabled={!name.trim()}>
                Сохранить
              </button>
            </div>
          </form>
        </div>,
        document.body,
      ),
  };
}
