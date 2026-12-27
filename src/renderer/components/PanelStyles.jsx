import React, { useState } from 'react';
import { serviceOf } from '../panes';
import './panelStyles.css';

export default function PanelStyles({ services, slots, palette, appearance, colors }) {
  const options = [...new Set([...slots, ...services.map(s => s.id)])];
  const [picked, pick] = useState(options[0]);
  if (!options.length) return null;
  const slot = options.includes(picked) ? picked : options[0];
  const id = serviceOf(slot);
  const panels = palette.prefs.panels || {};
  const name = key => (services.find(s => s.id === serviceOf(key))?.name || key) +
    (key === serviceOf(key) ? '' : ' · копия');
  const current = panels[slot] || panels[id] || {
    color: palette.color || colors[0], radius: appearance.prefs.radius, opacity: appearance.prefs.opacity,
  };
  function change(patch) {
    const next = {...panels};
    if (patch) next[slot] = {...current, ...patch};
    else delete next[slot];
    palette.update({panels:next});
  }
  return <details className="cc-surface frame-editor">
    <summary>Оформление панелей</summary>
    <div className="cc-form">
      <label className="cc-line">Приложение
        <select value={slot} onChange={e => pick(e.target.value)}>
          {options.map(key => <option key={key} value={key}>{name(key)}</option>)}
        </select>
      </label>
      <div className="frame-demo" style={{'--frame':current.color,'--rad':current.radius+'px','--glass-opacity':current.opacity/100}}>
        <div><b>{name(slot)}</b><i /></div>
      </div>
      <div className="cc-chips">
        {colors.map(color => <button key={color} className="cc-swatch" aria-label={'Цвет рамки ' + color}
          aria-pressed={current.color === color} style={{background:color}} onClick={() => change({color})} />)}
        <input type="color" aria-label="Свой цвет рамки" value={current.color} onChange={e => change({color:e.target.value})} />
      </div>
      {[['opacity','Плотность рамки',28,95,'%'],['radius','Скругление',8,36,' px']].map(([key,title,min,max,unit]) =>
        <label className="frame-range" key={key}>{title}
          <input type="range" min={min} max={max} value={current[key]} onChange={e=> change({[key]:Number(e.target.value)})} />
          <span>{current[key]}{unit}</span>
        </label>)}
      <div className="cc-line">
        <small>Цвет и прозрачность меняются у рамки. Содержимое сайта остаётся читаемым.</small>
        <button disabled={!panels[slot]} onClick={() => change(null)}>Сбросить рамку</button>
      </div>
    </div>
  </details>;
}
