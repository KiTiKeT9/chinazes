import AudioMixer from './AudioMixer.jsx';
import React, { useEffect } from 'react';
import { resolveServices } from '../service-prefs.js';
import { initialPanes, serviceOf } from '../panes.js';
import ServicePane from './ServicePane.jsx';
import MusicBar from './MusicBar.jsx';
import { applyTheme, getStoredTheme } from '../themes.js';
import { HubIcon } from './HubPopover.jsx';

export default function PanelWindow() {
  const slot = new URLSearchParams(location.search).get('panel');
  const service = resolveServices().find((s) => s.id === serviceOf(slot));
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
        <AudioMixer services={[service]} />
        <MusicBar activeServiceId={slot} />
        <button className="hub-choice return-panel" onClick={() => window.close()}>
          <HubIcon name="side" />
          Вернуть
        </button>
      </div>
      <ServicePane service={service} slot={slot} panes={initialPanes(slot)} views={views} />
    </div>
  );
}
