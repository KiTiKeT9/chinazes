import React, { useEffect, useState } from 'react';
import { useHub, updateHub } from '../hub.js';

const game = window.chinazes?.game;
export function useGamePanel(features, enabled) {
  const {overlayKey = '', mediaKeys = false} = useHub();
  const [keyState, setKeyState] = useState('idle');
  const [available, setAvailable] = useState(true);
  useEffect(() => {
    if (!game) return;
    let active = true;
    game.configure(enabled ? overlayKey : '', {ai:features.ai,notes:features.notes,mediaKeys:enabled && mediaKeys})
      .then(ok => { if (active) setAvailable(ok); })
      .catch(() => { if (active) setAvailable(false); });
    return () => {active = false;};
  }, [overlayKey, features.ai, features.notes, enabled, mediaKeys]);
  useEffect(() => {
    if (!game) return;
    return game.onControl(action => {
      if (action?.mediaKeys) setKeyState(action.mediaKeys);
      if (action === 'notes') window.dispatchEvent(new Event('chinazes:notes-changed'));
    });
  }, []);
  return {shortcut:available, keyState};
}

export function GameControls({ available }) {
  const {overlayKey = '', mediaKeys = false} = useHub();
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
    {!!overlayKey && !available?.shortcut && <small role="alert">Не удалось назначить сочетание. Выбери другое.</small>}
    <label className="cc-line">Мультимедийные клавиши
      <input type="checkbox" checked={mediaKeys} onChange={e=>updateHub({mediaKeys:e.target.checked})}/>
    </label>
    <small>{mediaKeys && available?.keyState === 'busy' ? 'Часть клавиш занята другой программой. Освободи их и включи настройку снова.' :
      'Пауза, предыдущий и следующий трек работают и в фоне, пока у Chinazes есть трек.'}</small>
    {error && <small role="alert">{error}</small>}
    <small>Поверх игры в оконном или безрамочном режиме. Повторное нажатие или Esc закроет панель.</small>
  </div>;
}
