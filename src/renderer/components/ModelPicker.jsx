import React, { useEffect, useState } from 'react';
import LocalServer from './LocalServer.jsx';

export function ProviderLink({ href, children }) {
  if (!href) return null;
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        window.chinazes.chez.site(href);
      }}
    >
      {children} ↗
    </a>
  );
}

export default function ModelPicker({ info, model, control, onChange, autoSelect = true }) {
  const local = control?.local;
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState('');
  const selected = model || (info.local ? '' : info.defaultModel) || '';
  const installed = info.local && local?.state === 'ok' ? local.models : [];
  const models = info.local ? installed : info.models || [];
  const other = selected && !models.includes(selected);
  useEffect(() => {
    if (autoSelect && info.local && installed.length === 1 && (!selected || selected === 'local-model') && installed[0] !== selected) {
      onChange(installed[0]);
    }
  }, [autoSelect, selected, installed, info.local, onChange]);
  const valid = /^[a-z0-9][a-z0-9._:+/@-]{0,199}$/i.test(draft.trim());
  function apply() {
    if (!valid) return;
    onChange(draft.trim());
    setCustom(false);
  }
  return (
    <div className="model-picker">
      <select
        className="input"
        aria-label="Модель"
        disabled={info.local && (!models.length || !!local?.busy || !!local?.busyAction)}
        value={custom ? '__custom' : selected}
        onChange={(e) => {
          const id = e.target.value;
          setCustom(id === '__custom');
          if (id === '__custom') setDraft(other ? selected : '');
          else onChange(id);
        }}
      >
        {!selected && (
          <option value="" disabled>
            {info.local && !models.length ? (!local || local.busy ? 'Поиск моделей…' : 'Нет доступных моделей') : 'Выбери скачанную модель'}
          </option>
        )}
        {other && (
          <option value={selected}>
            {info.local ? (local?.busy ? 'Поиск моделей…' : 'Выбери скачанную модель') : selected + ' · сохранённая'}
          </option>
        )}
        {models.map((id) => (
          <option key={id} value={id}>
            {local?.details?.[id]?.name || id}{local?.loaded?.includes(id) && models.length > 1 ? ' · в памяти' : ''}
          </option>
        ))}
        {!info.local && <option value="__custom">Ввести ID модели…</option>}
      </select>
      {info.local && <LocalServer control={control} model={selected} name={info.label} />}
      {custom && !info.local && (
        <div className="model-picker__edit">
          <input
            className="input input--dark"
            placeholder="ID из каталога"
            aria-label="ID модели"
            autoFocus
            value={draft}
            maxLength={200}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                apply();
              }
            }}
          />
          <button type="button" className="btn btn--ghost btn--small" disabled={!valid} onClick={apply}>
            Применить
          </button>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setCustom(false)}>
            Отмена
          </button>
        </div>
      )}
      <div className="modal__hint model-picker__links">
        <ProviderLink href={info.modelsUrl}>
          {info.local ? 'Документация и модели' : 'Каталог моделей'}
        </ProviderLink>
        <ProviderLink href={info.apiKeyUrl}>
          {info.label === 'GigaChat' ? 'Получить токен' : 'Получить API-ключ'}
        </ProviderLink>
      </div>
    </div>
  );
}
