import React from 'react';
import { HubIcon } from './HubPopover.jsx';

export function SplitTools({ axis, ratio, applyLayout }) {
  const next = axis === 'column' ? 'row' : 'column';
  const label = next === 'column' ? 'Сверху и снизу' : 'Слева и справа';
  const size = Math.round(ratio * 100);
  return (
    <>
      <button
        className="hub-icon split-axis"
        title={label}
        aria-label={label}
        onClick={() => applyLayout(next, ratio)}
      >
        <HubIcon name={next === 'column' ? 'stack' : 'side'} />
      </button>
      <select
        className="split-size"
        aria-label="Пропорции панелей"
        value={size}
        onChange={(e) => applyLayout(axis, Number(e.target.value) / 100)}
      >
        {[...new Set([size, 30, 50, 70])]
          .sort((a, b) => a - b)
          .map((n) => (
            <option value={n} key={n}>
              {n} / {100 - n}
            </option>
          ))}
      </select>
    </>
  );
}

export function dropZone(rect, point) {
  if (
    !rect ||
    !point ||
    point.x < rect.left ||
    point.x > rect.right ||
    point.y < rect.top ||
    point.y > rect.bottom
  )
    return null;
  const x = (point.x - rect.left) / rect.width,
    y = (point.y - rect.top) / rect.height;
  if (y < 0.23 && x > 0.17 && x < 0.83) return 'top';
  if (y > 0.77 && x > 0.17 && x < 0.83) return 'bottom';
  return x < 0.5 ? 'left' : 'right';
}
export function DropHint({ zone }) {
  return (
    <div className="split-overlay">
      {Object.entries({ left: 'Слева', right: 'Справа', top: 'Сверху', bottom: 'Снизу' }).map(
        ([id, text]) => (
          <div className={'zone zone--' + id} data-selected={zone === id} key={id}>
            {text}
          </div>
        ),
      )}
    </div>
  );
}
