import React, { useState } from 'react';
import { ServiceIcon } from './Icons.jsx';
import './service-picker.css';

export default function ServicePicker({ services, initial, onSave, onCancel }) {
  const [picked, setPicked] = useState(() => new Set(initial));
  const [error, setError] = useState(false);
  const all = picked.size === services.length;
  function toggle(id) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  }

  return (
    <main className="service-picker" aria-labelledby="pick-title">
      <section>
        <header>
          <span className="pick-kicker">Chinazes</span>
          <h1 id="pick-title">{onCancel ? 'Твои приложения' : 'Какие приложения добавить?'}</h1>
          <p>Выбранные приложения появятся на главной. Изменить выбор можно в настройках.</p>
        </header>
        <div className="pick-tools">
          <strong aria-live="polite">Выбрано {picked.size} из {services.length}</strong>
          <button type="button" onClick={() => setPicked(new Set(all ? [] : services.map(s => s.id)))}>
            {all ? 'Снять выделение' : 'Выбрать все'}
          </button>
        </div>
        <div className="pick-grid">
          {services.map(s => (
            <button key={s.id} type="button" data-service={s.id} aria-pressed={picked.has(s.id)}
              style={{'--pick-color':s.accent}} onClick={() => toggle(s.id)}>
              {s.iconUrl ? <img src={s.iconUrl} alt="" width="34" height="34"/> :
                <ServiceIcon id={s.icon} accent={s.accent} size={36} />}
              <span>{s.name}</span>
              <i aria-hidden="true">{picked.has(s.id) ? '✓' : '+'}</i>
            </button>
          ))}
        </div>
        <footer>
          {error ? <p role="alert">Не удалось сохранить выбор. Попробуй ещё раз.</p> :
            <p>{onCancel ? 'Изменить набор можно в разделе «Настройки → Приложения».' :
              'Дальше откроется «Управление». Там можно выбрать тему и настроить рабочее пространство.'}</p>}
          {onCancel && <button type="button" onClick={onCancel}>Отмена</button>}
          <button className="pick-save" type="button" disabled={!picked.size}
            onClick={()=>setError(!onSave(picked))}>{onCancel ? 'Сохранить' : 'Продолжить'} <span aria-hidden="true">→</span></button>
        </footer>
      </section>
    </main>
  );
}
