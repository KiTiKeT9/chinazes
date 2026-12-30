import PanelWindow from './components/PanelWindow.jsx';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { syncFilter } from './plugins.js';
import { getHub, subscribe, syncGamePower, useHub } from './hub.js';
import './styles.css';
import './twilight.css';
import './dock.css';
import './workspace.css';

import AIChatPanel from './components/AIChatPanel.jsx';
const panel = location.hash === '#panel';
const desktop = location.hash === '#chez';
syncGamePower(!desktop && !panel);
if (!desktop && !panel) {
  syncFilter();
  let last;
  const syncPrivacy = () => {
    const active = !!getHub().streamer;
    if (active !== last) window.chinazes?.setStreamer?.(active);
    last = active;
  };
  syncPrivacy();
  subscribe(syncPrivacy);
}
if (desktop) document.documentElement.classList.add('chez-desktop');
function DesktopChat() {
  const {streamer} = useHub();
  return streamer ? <div className="stream-cover"><strong>Режим стримера</strong>
    <button className="ai-chip" onClick={()=>window.close()}>Закрыть окно Чез</button></div> :
    <AIChatPanel desktop open onClose={() => window.close()} />;
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {panel ? <PanelWindow/> : desktop ? <DesktopChat/> : <App />}
  </React.StrictMode>
);
