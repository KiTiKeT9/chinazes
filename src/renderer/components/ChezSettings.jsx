import React, { useEffect, useState } from 'react';
import DotSettings from './DotSettings.jsx';

function shortcut(e) {
  const key = e.code.replace(/^(Key|Digit)/, '');
  if (!/^F([1-9]|1\d|2[0-4])$/.test(key) && !((e.ctrlKey || e.altKey) && /^(Space|[A-Z0-9])$/.test(key)))
    return '';
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

export default function ChezSettings({ onDone, pinned }) {
  const [values, setValues] = useState(null);
  const [record, setRecord] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    window.chinazes.chez
      .preferences()
      .then(setValues)
      .catch(() => setMessage('Не удалось открыть настройки.'));
  }, []);
  function update(patch) {
    setValues({ ...values, ...patch });
    setMessage('');
  }
  async function save() {
    setSaving(true);
    try {
      const result = await window.chinazes.chez.save({
        provider: values.provider,
        prompt: values.prompt,
        hotkey: values.hotkey,
      });
      if (result.error) {
        setMessage(result.error);
        return;
      }
      update(result);
      setMessage('Сохранено. Изменения действуют со следующей реплики.');
      onDone?.();
    } catch {
      setMessage('Не удалось сохранить настройки.');
    } finally {
      setSaving(false);
    }
  }
  if (!values) return <p>{message || 'Загрузка…'}</p>;
  return (
    <section className="chez-settings">
      <h3>Чез · настройки по умолчанию</h3>
      <div className="chez-source" role="group" aria-label="Кто отвечает">
        <button
          type="button"
          aria-pressed={values.provider !== 'dot'}
          onClick={() => {
            setPending(false);
            update({ provider: 'ai' });
          }}
        >
          Модель по умолчанию
        </button>
        <button
          type="button"
          aria-pressed={values.provider === 'dot'}
          onClick={() => update({ provider: 'dot' })}
        >
          ChatGPT Dot
        </button>
      </div>
      {values.provider === 'dot' && <DotSettings setPending={setPending} />}
      <div className="chez-row">
        <strong>Микрофон вкл / выкл</strong>
        <button
          className="ai-chip"
          type="button"
          onClick={() => setRecord(true)}
          onMouseDown={(e) => {
            if (!record || ![3, 4].includes(e.button)) return;
            e.preventDefault();
            update({ hotkey: 'Mouse' + (e.button + 1) });
            setRecord(false);
          }}
          onBlur={() => setRecord(false)}
          onKeyDown={(e) => {
            if (!record) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') return setRecord(false);
            const hotkey = shortcut(e);
            if (hotkey) {
              update({ hotkey });
              setRecord(false);
            }
          }}
        >
          {record ? 'Нажми клавишу или кнопку мыши…' : values.hotkey}
        </button>
      </div>
      <div className="chez-row">
        {['Mouse4', 'Mouse5'].map((hotkey, i) => (
          <button key={hotkey} type="button" className="ai-chip"
            aria-pressed={values.hotkey === hotkey}
            onClick={() => { setRecord(false); update({hotkey}); }}>
            {hotkey} · {i ? 'Вперёд' : 'Назад'}
          </button>
        ))}
      </div>
      <p>
        {record
          ? 'F1–F24 или Ctrl / Alt с буквой, цифрой или пробелом. Esc — отмена.'
          : 'Выбери боковую кнопку или нажми на сочетание для записи. Пока открыт чат или прогулка, кнопка работает и поверх других окон. Другие программы могут также выполнить её обычное действие.'}
      </p>
      <p>
        Первое нажатие начинает разговор, второе выключает микрофон. Чез отправляет фразы после паузы и снова
        слушает после ответа. Звук распознаётся локально на русском. Фразу активации, голос и локальную модель можно выбрать в «Профиль» в чате. Закреплённая модель имеет приоритет над Dot.
      </p>
      {(pinned || values.provider !== 'dot') && (
        <label>
          Системный промпт
          <textarea
            className="input input--dark"
            rows={6}
            maxLength={32000}
            placeholder="Вставь инструкции для Чез…"
            value={values.prompt}
            onChange={(e) => update({ prompt: e.target.value })}
          />
        </label>
      )}
      <div className="chez-row">
        <button
          className="ai-chip"
          type="button"
          onClick={() => {
            setPending(false);
            update(values.defaults);
          }}
        >
          Вернуть исходные
        </button>
        <button
          className="btn btn--primary"
          type="button"
          disabled={saving || record || pending}
          onClick={save}
        >
          Сохранить
        </button>
      </div>
      {pending && <small role="status">Нажми «Подключить» в разделе личного туннеля.</small>}
      {message && <small role="status">{message}</small>}
    </section>
  );
}
