import AudioMixer from './AudioMixer.jsx';
import React, { useEffect } from 'react';
import { resolveServices } from '../service-prefs.js';
import { initialPanes, serviceOf } from '../panes.js';
import ServicePane from './ServicePane.jsx';
import MusicBar from './MusicBar.jsx';
import { applyTheme, getStoredTheme } from '../themes.js';
import { HubIcon } from './HubPopover.jsx';
import { read } from '../hub.js';

export default function PanelWindow() {
  const slot = new URLSearchParams(location.search).get('panel');
  const service = resolveServices().find((s) => s.id === serviceOf(slot));
  const [float, change] = React.useState({ pinned: false, opacity: 1 });
  const [error, report] = React.useState('');
  const [themes, paint] = React.useState(() => read('chinazes:palette', {}).panels);
  useEffect(() => {
    const sync = () => paint(read('chinazes:palette', {}).panels);
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const current = React.useRef(float);
  async function apply(patch) {
    const previous = current.current;
    const value = { ...previous, ...patch };
    current.current = value;
    change(value);
    report('');
    try {
      const write = () => window.chinazes.panels.float(value);
      let applied = await write();
      if (applied && applied.pinned !== value.pinned) {
        // A native window can still be completing its first show operation.
        await new Promise((resolve) => setTimeout(resolve, 120));
        if (current.current !== value) return;
        applied = await write();
      }
      if (!applied) throw Error();
      if (current.current !== value) return;
      current.current = applied;
      change(applied);
      if (applied.pinned !== value.pinned) report('Windows не изменила порядок окон. Попробуй ещё раз.');
    } catch {
      if (current.current !== value) return;
      current.current = previous;
      change(previous);
      report('Не удалось изменить параметры окна.');
    }
  }
  const views = React.useRef({});
  useEffect(() => {
    document.title = 'Chinazes · ' + (service?.name || 'Панель');
    applyTheme(getStoredTheme());
    const forward = (e) => window.chinazes.panels.notify(e.detail);
    window.addEventListener('chinazes-notification', forward);
    return () => window.removeEventListener('chinazes-notification', forward);
  }, []);
  if (!service) return null;
  return (
    <div className="app detached" style={{ '--accent': service.accent }}>
      <div className="titlebar">
        <strong>{service.name}</strong>
        {error && (
          <button className="panel-notice" role="alert" title="Скрыть" onClick={() => report('')}>
            {error}　×
          </button>
        )}
        <button
          className="hub-choice"
          aria-pressed={float.pinned}
          title="Поверх всех окон"
          onClick={() => apply({ pinned: !current.current.pinned })}
        >
          {float.pinned ? '◆ Закреплено' : '◇ Поверх'}
        </button>
        <input
          style={{ width: 68 }}
          type="range"
          aria-label="Непрозрачность окна"
          min=".45"
          max="1"
          step=".05"
          value={float.opacity}
          onChange={(e) => apply({ opacity: Number(e.target.value) })}
        />
        <AudioMixer services={[service]} />
        <MusicBar activeServiceId={slot} />
        <button className="hub-choice return-panel" onClick={() => window.close()}>
          <HubIcon name="side" />
          Вернуть
        </button>
      </div>
      <ServicePane service={service} theme={themes?.[slot] ?? themes?.[service.id]} slot={slot} panes={initialPanes(slot)} views={views} />
    </div>
  );
}
