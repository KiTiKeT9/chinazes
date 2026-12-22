import React, { useEffect, useState } from 'react';
import './tab-context.css';

const tasks = [
  ['Пересказ', 'Кратко перескажи основное. Выдели ключевые выводы.'],
  ['Перевод', 'Переведи содержимое на русский язык, сохрани структуру.'],
  ['Разбор ошибки', 'Объясни ошибку, её вероятную причину и предложи шаги по исправлению.'],
  ['Сравнение', 'Сравни две страницы. Укажи сходства и различия, приведи аргументы из каждой.'],
];

export default function TabContext({ hub, send, model, initial, close, translate = true }) {
  const [tabs, setTabs] = useState([]);
  const [selected, choose] = useState([]);
  const [mode, setMode] = useState('text');
  const [preview, setPreview] = useState([]);
  const [loading, wait] = useState(true);
  const [error, report] = useState('');
  const [question, ask] = useState(initial || tasks[0][1]);
  function reset() {
    setPreview([]);
    report('');
  }
  async function refresh() {
    reset();
    wait(true);
    try {
      const list = await hub({ type: 'list' });
      setTabs(list);
      choose(list.slice(0, 1));
    } catch {
      report('Нет связи с главным окном. Открой вкладку в Chinazes.');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  function toggle(tab) {
    reset();
    choose(
      selected.includes(tab)
        ? selected.filter((v) => v !== tab)
        : tabs.filter((v) => v === tab || selected.includes(v)),
    );
  }
  async function capture() {
    reset();
    wait(true);
    try {
      setPreview(await hub({ type: 'capture', mode, items: selected }));
    } catch (e) {
      report(e.message);
    } finally {
      wait(false);
    }
  }
  const valid = preview.length > 0 && preview.every((p) => p.image || p.text?.trim());
  return (
    <section className="as-manager ctx">
      <div className="ctx-head">
        <h3>Вкладки</h3>
        <button className="ai-chip" disabled={loading} onClick={refresh}>
          Обновить список
        </button>
      </div>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className="ctx-source"
          aria-pressed={selected.includes(tab)}
          disabled={loading}
          onClick={() => toggle(tab)}
        >
          <span>{selected.includes(tab) ? '✓' : ''}</span>
          <span>
            <b>{tab.label}</b>
            <em>{tab.host}</em>
          </span>
        </button>
      ))}
      {!loading && !tabs.length && !error && (
        <p>Открой сайт в главном окне. Для сравнения открой два сайта рядом.</p>
      )}
      {!!tabs.length && (
        <>
          <div className="chez-source">
            {Object.entries({ text: 'Текст', selection: 'Выделение', image: 'Снимок' }).map(
              ([key, label]) => (
                <button
                  key={key}
                  aria-pressed={mode === key}
                  disabled={loading}
                  onClick={() => {
                    reset();
                    setMode(key);
                  }}
                >
                  {label}
                </button>
              ),
            )}
          </div>
          <p>
            {mode === 'image'
              ? 'На снимок попадёт всё видимое содержимое выбранной вкладки. Используй модель с поддержкой изображений.'
              : 'До 12 000 символов на вкладку. Перед отправкой можно убрать лишнее.'}
          </p>
          <button className="ai-chip ctx-read" onClick={capture} disabled={loading || !selected.length}>
            Предпросмотр на компьютере
          </button>
        </>
      )}
      {loading && <p role="status">Загрузка…</p>}
      {error && <small role="alert">{error}</small>}
      {preview.map((p, i) => (
        <label key={i}>
          {p.label}
          {p.truncated ? ' · начало текста' : ''}
          {p.image ? (
            <img alt={'Снимок · ' + p.label} src={p.image} />
          ) : (
            <textarea
              rows={4}
              maxLength={12000}
              aria-label={'Текст · ' + p.label}
              value={p.text}
              onChange={(e) =>
                setPreview(preview.map((item, j) => (j === i ? { ...item, text: e.target.value } : item)))
              }
            />
          )}
        </label>
      ))}
      <div className="as-tools">
        {tasks.map(
          ([label, prompt], i) =>
            (i !== 1 || translate) && (
              <button
                key={label}
                className="ai-chip"
                aria-pressed={question === prompt}
                onClick={() => {
                  ask(prompt);
                  if (i === 3 && selected.length !== 2) {
                    reset();
                    choose(tabs);
                  }
                }}
                disabled={loading || (i === 3 && tabs.length < 2)}
              >
                {label}
              </button>
            ),
        )}
      </div>
      <textarea
        aria-label="Вопрос по вкладкам"
        rows={3}
        value={question}
        maxLength={4000}
        onChange={(e) => ask(e.target.value)}
      />
      <p>
        Получатель · {model}. Один запрос с вопросом, промптом ассистента и выбранными материалами, без памяти
        и истории. В чате останутся вопрос и ответ, который может содержать цитаты.
      </p>
      <div className="as-tools">
        <button
          className="as-primary ctx-send"
          disabled={
            loading || !valid || !question.trim() || (question === tasks[3][1] && preview.length !== 2)
          }
          onClick={() => send(question.trim(), preview)}
        >
          Отправить модели
        </button>
        <button className="ai-chip" onClick={close}>
          Отмена
        </button>
      </div>
    </section>
  );
}

export function ActionPlan({ plan, confirm, cancel, busy }) {
  return (
    <section className="as-manager ctx">
      <h3>План действий</h3>
      <p>Команда обработана на этом компьютере. Проверь действия перед запуском.</p>
      <ol className="ctx-steps">
        {plan.labels.map((label, i) => (
          <li key={i}>{label}</li>
        ))}
      </ol>
      <div className="as-tools">
        <button className="as-primary ctx-confirm" disabled={busy} onClick={confirm}>
          Выполнить
        </button>
        <button className="ai-chip" disabled={busy} onClick={cancel}>
          Отмена
        </button>
      </div>
    </section>
  );
}
