import React, { useState } from 'react';
import { gameApps } from '../game-profile.mjs';
import { getBaseHub, read, updateHub } from '../hub.js';
import { serviceOf, paneSlots } from '../panes.js';
import HubPopover, { HubIcon } from './HubPopover.jsx';

const key = 'chinazes:workspaces';
const storage = (slot, tabbed) => (tabbed ? 'chinazes:tabs:' : 'chinazes:last-url:') + slot;
const scoped = (entry, id) => entry.slot + '@' + id;
function snapshot(slot, services, index) {
  const id = serviceOf(slot);
  const svc = services.find((s) => s.id === id);
  const tabbed = !!svc.tabbed;
  const data = tabbed ? read(storage(slot, true), null) : localStorage.getItem(storage(slot, false));
  const urls = tabbed ? data?.tabs?.map((t) => t.url) : [data];
  const safe = urls?.map((u) => (/^https?:\/\//i.test(u) ? u : svc.url)) || [svc.url];
  return {
    slot: id + (index ? ':copy' : ''),
    id,
    tabbed,
    urls: safe,
    active: tabbed ? data?.activeIndex || 0 : 0,
  };
}
export function useWorkspaces({ panes, dispatch, services, ratio, axis, applyLayout, detached, setFocus }) {
  const [items, setItems] = useState(() => read(key, []));
  function write(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setItems(next);
      return true;
    } catch {
      return false;
    }
  }
  function save(name) {
    const keys = paneSlots(panes);
    if (!keys.length) return false;
    const entries = keys.map((slot, i) =>
      snapshot(
        slot,
        services,
        keys.slice(0, i).some((k) => serviceOf(slot) === serviceOf(k)),
      ),
    );
    const mixer = Object.fromEntries(
      entries.map(({ id }) => [id, getBaseHub().mixer[id] || { volume: 100, muted: false }]),
    );
    return write([
      ...items,
      {
        id: crypto.randomUUID(),
        name,
        entries,
        ratio,
        axis,
        cross: Number(localStorage.getItem('chinazes:cross')) || 0.5,
        mixer,
      },
    ]);
  }
  function openApps(ids) {
    const apps = gameApps(ids, services, detached.current);
    if (!apps.length) return;
    const available = [...paneSlots(panes), ...panes.mounted];
    const slots = apps.map(id => available.find(slot => serviceOf(slot) === id) || id);
    setFocus(null);
    dispatch({type:'workspace', slots});
    localStorage.removeItem('chinazes:space-current');
    window.dispatchEvent(new Event('chinazes:space'));
  }
  function load(item, {game = false} = {}) {
    if (item.entries.some((e) => !services.some((s) => s.id === e.id))) return false;
    const separate = item.entries.find((e) => detached.current.has(e.id));
    if (separate) {
      if (!game) window.chinazes.panels.focus(detached.current.get(separate.id));
      return false;
    }
    setFocus(null);
    const used = new Set();
    const slots = item.entries.map((entry) => {
      const target = scoped(entry, item.id);
      if (panes.mounted.includes(target)) {
        used.add(target);
        return target;
      }
      // Reuse the live page when it already has the requested tab set.
      const existing = panes.mounted.find((slot) => {
        if (serviceOf(slot) !== entry.id || used.has(slot) || slot.endsWith('@' + item.id)) return false;
        const view = snapshot(slot, services, false);
        return view.active === entry.active && JSON.stringify(view.urls) === JSON.stringify(entry.urls);
      });
      if (existing) {
        used.add(existing);
        return existing;
      }
      const data = entry.tabbed
        ? JSON.stringify({ tabs: entry.urls.map((url) => ({ url })), activeIndex: entry.active })
        : entry.urls[0];
      if (data) localStorage.setItem(storage(target, entry.tabbed), data);
      return target;
    });
    applyLayout(item.axis, item.ratio, item.cross || 0.5);
    if (!game) updateHub({ mixer: { ...getBaseHub().mixer, ...item.mixer } });
    dispatch({ type: 'workspace', slots });
    localStorage.setItem('chinazes:space-current', item.id);
    window.dispatchEvent(new Event('chinazes:space'));
    return true;
  }
  function remove(item) {
    if (!write(items.filter((v) => v.id !== item.id))) return;
    localStorage.removeItem('chinazes:space-profile:' + item.id);
    if (localStorage.getItem('chinazes:space-current') === item.id)
      localStorage.removeItem('chinazes:space-current');
    window.dispatchEvent(new Event('chinazes:space'));
    for (const e of item.entries)
      if (!panes.mounted.includes(scoped(e, item.id)))
        localStorage.removeItem(storage(scoped(e, item.id), e.tabbed));
  }
  return {
    items,
    load,
    openApps,
    remove,
    save,
    services,
    panes,
    rename: (item, name) => write(items.map((v) => (v === item ? { ...v, name } : v))),
  };
}
export function WorkspaceList({ spaces, compact = false, close }) {
  const [edit, setEdit] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const { items, load, remove, rename, save, services, panes } = spaces;
  const label = (id) => services.find((s) => s.id === id)?.name;
  function submit(e) {
    e.preventDefault();
    const title = name.trim();
    if (!title) return;
    if (items.some((s) => s !== edit && s.name.toLowerCase() === title.toLowerCase()))
      return setError('Это имя уже занято.');
    if (!(edit ? rename(edit, title) : save(title)))
      return setError('Не удалось сохранить. Проверь свободное место.');
    setName('');
    setEdit(null);
    setError('');
  }
  return (
    <div className={compact ? 'hub-start' : 'hub-spaces'}>
      {!compact && (
        <p className="hub-help">
          Сохраняются адреса вкладок, расположение панелей и громкость приложений на этом компьютере.
        </p>
      )}
      <div className="hub-list">
        {items.map((item) => {
          const disabled = item.entries.some((e) => !label(e.id));
          return (
            <div key={item.id} className="hub-item">
              <button
                type="button"
                className="hub-open"
                disabled={disabled}
                title={item.name}
                onClick={() => {
                  if (load(item)) close?.();
                  else setError('Сначала верни отдельное окно в Chinazes.');
                }}
              >
                <HubIcon name={item.axis === 'column' ? 'stack' : 'side'} />
                <span>
                  {item.name}
                  <small>
                    {disabled
                      ? 'Включи приложения в настройках'
                      : item.entries.map((e) => label(e.id)).join(' + ')}
                  </small>
                </span>
              </button>
              {!compact && (
                <>
                  <button
                    className="hub-icon"
                    title="Изменить название"
                    onClick={() => {
                      setEdit(item);
                      setName(item.name);
                      setError('');
                    }}
                  >
                    <HubIcon name="edit" />
                  </button>
                  <button
                    className="hub-icon"
                    title="Удалить пространство"
                    onClick={() => {
                      remove(item);
                      if (edit === item) {
                        setEdit(null);
                        setName('');
                      }
                    }}
                  >
                    <HubIcon name="close" />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {!compact && (panes.left || edit) && (
        <form className="hub-save" onSubmit={submit}>
          <label htmlFor="space-name">
            {edit
              ? 'Новое название'
              : 'Сохранить · ' +
                paneSlots(panes)
                  .filter(Boolean)
                  .map((slot) => label(serviceOf(slot)))
                  .join(' + ')}
          </label>
          <div>
            <input
              id="space-name"
              className="input"
              value={name}
              maxLength={44}
              placeholder="Например, Работа"
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
            />
            <button className="btn btn--primary btn--small" disabled={!name.trim()}>
              {edit ? 'Готово' : 'Сохранить'}
            </button>
          </div>
          {error && <small role="alert">{error}</small>}
        </form>
      )}
      {!compact && !panes.left && !items.length && (
        <p className="hub-help">Открой приложение или две панели, чтобы создать пространство.</p>
      )}
    </div>
  );
}
export default function Workspaces({ spaces, glass }) {
  const current = spaces.items.find((item) => item.id === localStorage.getItem('chinazes:space-current'));
  return (
    <HubPopover title="Рабочие пространства" icon="spaces" label={glass && (current?.name || 'Пространства')}>
      {(close) => <WorkspaceList spaces={spaces} close={close} />}
    </HubPopover>
  );
}
