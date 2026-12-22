import React, { useState } from 'react';
import { visibleFacts } from './assistants.mjs';
import { read } from '../hub.js';
import { record } from './studioLog.js';
import { transferFacts } from './studioPolicy.mjs';

export const bindingKey = (id) => 'chinazes:space-profile:' + id;
export const activeSpace = 'chinazes:space-current';
export default function Connections({ manager, run }) {
  const { profile, rows, save } = manager;
  const spaces = read('chinazes:workspaces', []);
  const [space, choose] = useState(spaces[0]?.id || '');
  const [binding, bind] = useState(() => localStorage.getItem(bindingKey(space)) || '');
  const [targetId, pick] = useState(rows.find((p) => p.id !== profile.id)?.id || profile.id);
  const [project, scope] = useState(''),
    [ids, set] = useState([]),
    [confirm, preview] = useState(null);
  const [result, report] = useState('');
  const target = rows.find((p) => p.id === targetId);
  const facts = visibleFacts(profile);
  const options = spaces.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ));
  if (confirm)
    return (
      <div className="st-card">
        <b>
          Копировать в «{target?.name}» · {spaces.find((s) => s.id === project)?.name || 'Все проекты'}
        </b>
        {confirm.facts.map((f) => (
          <div key={f.id}>
            {f.text}
            {f.device && <p>Только локально</p>}
          </div>
        ))}
        <p>
          Оригиналы останутся у отправителя. Обычные факты могут попасть в запросы модели получателя. История,
          промпт, ключи и разрешения не копируются.
        </p>
        <div className="as-tools">
          <button
            className="as-primary st-copy"
            disabled={!target}
            onClick={() =>
              run(async () => {
                if (profile.revision !== confirm.from || target.revision !== confirm.to)
                  throw Error('Профиль изменился. Проверь выбор заново.');
                await save(transferFacts(profile, target, ids, project));
                record(profile, 'Копирование фактов');
                if (target !== profile) record(target, 'Получены факты');
                preview(null);
                set([]);
                report('Скопировано фактов · ' + ids.length);
              })
            }
          >
            Копировать
          </button>
          <button className="ai-chip" onClick={() => preview(null)}>
            Назад
          </button>
        </div>
      </div>
    );
  return (
    <>
      {result && (
        <div className="st-card" role="status">
          {result}
        </div>
      )}
      <div className="st-card">
        <h3>Рабочее пространство</h3>
        {spaces.length ? (
          <>
            <label>
              Пространство
              <select
                value={space}
                onChange={(e) => {
                  choose(e.target.value);
                  bind(localStorage.getItem(bindingKey(e.target.value)) || '');
                }}
              >
                {options}
              </select>
            </label>
            <label>
              Помощник
              <select
                aria-label="Помощник пространства"
                value={binding}
                onChange={(e) => bind(e.target.value)}
              >
                <option value="">Без привязки</option>
                {rows.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              После загрузки пространства чат предложит открыть его помощника и диалог этого проекта.
              Переключение по нажатию.
            </p>
            <button
              className="ai-chip st-bind"
              onClick={() =>
                run(async () => {
                  if (binding) localStorage.setItem(bindingKey(space), binding);
                  else localStorage.removeItem(bindingKey(space));
                  report('Привязка сохранена.');
                  record(profile, 'Привязка пространства');
                })
              }
            >
              Применить
            </button>
          </>
        ) : (
          <p>Сначала сохрани рабочее пространство в главном окне.</p>
        )}
      </div>
      <div className="st-card">
        <h3>Передать воспоминания</h3>
        <label>
          Получатель
          <select aria-label="Получатель" value={targetId} onChange={(e) => pick(e.target.value)}>
            {rows.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Доступность
          <select value={project} onChange={(e) => scope(e.target.value)}>
            <option value="">Во всех проектах</option>
            {options}
          </select>
        </label>
        {!facts.length && <p>В этом проекте пока нет доступных фактов.</p>}
        {facts.map((f) => (
          <label key={f.id} className="st-row">
            <input
              type="checkbox"
              className="st-fact"
              checked={ids.includes(f.id)}
              onChange={() => set(ids.includes(f.id) ? ids.filter((id) => id !== f.id) : [...ids, f.id])}
            />
            <span>
              {f.text}
              {f.device && ' · только локально'}
            </span>
          </label>
        ))}
        <button
          className="as-primary st-review"
          disabled={!ids.length || !target}
          onClick={() =>
            run(async () => {
              transferFacts(profile, target, ids, project);
              preview({
                from: profile.revision,
                to: target.revision,
                facts: facts.filter((f) => ids.includes(f.id)),
              });
            })
          }
        >
          Проверить выбор · {ids.length}
        </button>
      </div>
      <label className="st-row">
        <input
          type="checkbox"
          checked={!!profile.suggest}
          onChange={() => run(() => save({ ...profile, suggest: !profile.suggest }))}
        />
        Предлагать запомнить мои интересы
      </label>
      <p>
        Локальная подсказка по фразам «Я люблю…» и «Я изучаю…». Новые факты сохраняются после подтверждения.
      </p>
    </>
  );
}
