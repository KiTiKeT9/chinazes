import React from 'react';
import { profiles, useHub, isPinned, updateHub, updateService } from '../hub.js';
import './hub.css';

export default function ResourceSettings({ services }) {
  const { power } = useHub();
  return (
    <details className="hub-power">
      <summary>
        Экономия ресурсов <span>{profiles.find(([id]) => id === power)?.[1]}</span>
      </summary>
      <div className="hub-profiles">
        {profiles.map(([id, name, info]) => (
          <button
            key={id}
            type="button"
            aria-pressed={power === id}
            data-profile={id}
            onClick={() => updateHub({ power: id })}
          >
            {name}
            <small>{info}</small>
          </button>
        ))}
      </div>
      <p>
        Неактивные вкладки освобождают память и при возврате загружаются по сохранённому адресу. В спящем
        режиме сайт не присылает уведомления. Вкладки с музыкой, звонком или изменённой формой остаются
        открытыми.
      </p>
      <strong>Всегда держать открытыми</strong>
      <div className="hub-pins">
        {services
          .filter((s) => !s.virtual)
          .map((s) => (
            <button
              type="button"
              aria-pressed={isPinned(s.id)}
              key={s.id}
              onClick={() => updateService('pinned', s.id, !isPinned(s.id))}
            >
              {s.name}
            </button>
          ))}
      </div>
    </details>
  );
}
