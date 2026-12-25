import React, { useState } from 'react';
import HubPopover from './HubPopover.jsx';
import { paneSlots, serviceOf } from '../panes.js';
const shapes = [
  ['row', 1, 'Одно окно'],
  ['row', 2, 'Рядом'],
  ['column', 2, 'Друг над другом'],
  ['row', 3, 'Большое слева'],
  ['column', 3, 'Большое сверху'],
  ['row', 4, 'Сетка 2 × 2'],
];
function LayoutEditor({ services, panes, axis, apply, close }) {
  const original = paneSlots(panes);
  const [count, size] = useState(original.length);
  const [direction, orient] = useState(original.length === 4 || original.length === 1 ? 'row' : axis);
  const [ids, select] = useState(() => original.map(serviceOf));
  const [error, warn] = useState('');
  const selected = ids.slice(0, count);
  const invalid =
    selected.length !== count || selected.some((id) => !id || selected.filter((k) => k === id).length > 2);
  function choose(dir, n) {
    orient(dir);
    size(n);
    warn('');
    select((old) => Array.from({ length: Math.max(n, old.length) }, (_, i) => old[i] || ''));
  }
  function submit() {
    const slots = [];
    for (const id of selected) {
      const slot = [...original, ...panes.mounted, id, id + ':copy'].find(
        (s) => serviceOf(s) === id && !slots.includes(s),
      );
      slots.push(slot);
    }
    if (apply(slots, direction)) close();
    else warn('Сначала верни отдельное окно в Chinazes.');
  }
  return (
    <div className="layout-choice">
      <div className="shapes">
        {shapes.map(([dir, n, label], i) => (
          <button
            key={i}
            title={label}
            aria-label={label}
            data-shape={i}
            aria-pressed={direction === dir && count === n}
            onClick={() => choose(dir, n)}
          >
            <span>
              {Array.from({ length: n }, (_, k) => (
                <i key={k} />
              ))}
            </span>
          </button>
        ))}
      </div>
      {selected.map((id, i) => (
        <label key={i}>
          <span>{i + 1}</span>
          <select
            aria-label={'Панель ' + (i + 1)}
            value={id}
            onChange={(e) => {
              const next = ids.slice();
              next[i] = e.target.value;
              select(next);
              warn('');
            }}
          >
            <option value="">Выбери приложение</option>
            {services.map((s) => (
              <option
                key={s.id}
                disabled={id !== s.id && selected.filter((k) => k === s.id).length >= 2}
                value={s.id}
              >
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <small role="alert">{error}</small>}
      <button className="layout-apply" disabled={invalid} onClick={submit}>
        Применить
      </button>
    </div>
  );
}
export default function LayoutMenu(props) {
  return (
    <HubPopover icon="grid" title="Расположение окон">
      {(close) => <LayoutEditor {...props} close={close} />}
    </HubPopover>
  );
}
