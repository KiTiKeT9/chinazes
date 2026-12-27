import PanelWindow from './components/PanelWindow.jsx';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { syncFilter } from './plugins.js';
import { syncGamePower } from './hub.js';
import './styles.css';
import './twilight.css';
import './dock.css';
import './workspace.css';

import AIChatPanel from './components/AIChatPanel.jsx';
const panel = location.hash === '#panel';
const desktop = location.hash === '#chez';
syncGamePower(!desktop && !panel);
if (!desktop && !panel) syncFilter();
if (desktop) document.documentElement.classList.add('chez-desktop');
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {panel ? <PanelWindow/> : desktop ? <AIChatPanel desktop open onClose={() => window.close()} /> : <App />}
  </React.StrictMode>
);
