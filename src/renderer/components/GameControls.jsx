import React, { useEffect, useState } from 'react';
import { useHub, updateHub } from '../hub.js';

const game = window.chinazes?.game;
export function useGamePanel(features, enabled) {
  const {overlayKey = ''} = useHub();
  const [available, setAvailable] = useState(true);
  useEffect(() => {
    if (!game) return;
    let active = true;
    game.configure(enabled ? overlayKey : '', {ai:features.ai,notes:features.notes})
      .then(ok => { if (active) setAvailable(ok); })
      .catch(() => { if (active) setAvailable(false); });
    return () => {active = false;};
  }, [overlayKey, features.ai, features.notes, enabled]);
  useEffect(() => {
    if (!game) return;
    return game.onControl(action => {
      if (action === 'notes') window.dispatchEvent(new Event('chinazes:notes-changed'));
    });
  }, []);
  return available;
}

export function GameControls({ available }) {
  const {overlayKey = ''} = useHub();
  const [error, report] = useState('');
  return <div className="cc-surface game-controls">
    <div className="cc-line">
      <h3>Игровая панель</h3>
      <button onClick={async () => {
        report('');
        if (!await game?.toggle().catch(() => false)) report('Не удалось открыть игровую панель.');
      }}>Открыть панель</button>
    </div>
    <label className="cc-line">Горячая клавиша
      <select value={overlayKey} onChange={e => updateHub({overlayKey:e.target.value})}>
        <option value="">Не назначена</option>
        {['Ctrl+Shift+F10','Ctrl+Shift+F11','Alt+Shift+O'].map(key => <option key={key}>{key}</option>)}
      </select>
    </label>
    {!!overlayKey && !available && <small role="alert">Не удалось назначить сочетание. Выбери другое.</small>}
    {error && <small role="alert">{error}</small>}
    <small>Поверх игры в оконном или безрамочном режиме. Повторное нажатие или Esc закроет панель.</small>
  </div>;
}
