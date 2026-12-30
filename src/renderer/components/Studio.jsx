import React, { useLayoutEffect, useRef, useState } from 'react';
import { useAvatar, modelKey } from './Chez.jsx';
import { character } from './character.mjs';
import './studio.css';
import { SkillCatalog, Material, Recipes, Journal } from './StudioSkills.jsx';
import Connections from './Connections.jsx';
import { allowed } from './studioPolicy.mjs';

function Character({ profile, commit }) {
  const [draft, set] = useState(() => character(profile));
  const [failed, fail] = useState(false);
  const [reaction, animate] = useState(null);
  const canvas = useAvatar(true, { character: draft, reaction, onFail: () => fail(true) });
  const change = (patch) => set((prev) => ({ ...prev, ...patch }));
  const choices = (key, title, options) => (
    <div>
      <h4>{title}</h4>
      <div className="st-options">
        {Object.entries(options).map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-option={k}
            aria-pressed={draft[key] === k}
            onClick={() => {
              fail(false);
              change({ [key]: k });
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
  const toggle = (key, label) => (
    <label className="st-row">
      <input type="checkbox" data-trait={key} checked={draft[key]} onChange={(e) => change({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <>
      <div className="st-looks">
        <div className="st-stage">
          <canvas ref={canvas} aria-label="Пример персонажа" />
          {failed ? (
            <p>3D недоступно. Проверь аппаратное ускорение.</p>
          ) : (
            <div>
              {Object.entries({ joy: 'Радость', dance: 'Танец', sleep: 'Сон' }).map(([name, label]) => (
                <button
                  className="ai-chip"
                  key={name}
                  onClick={() => animate({ name, duration: 3.2, start: performance.now() / 1000 })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        {choices('model', 'Модель', { chez: 'Чез', orbit: 'Орби' })}
        {choices('outfit', 'Одежда', { classic: 'Классика', night: 'Индиго', mint: 'Мята' })}
        {choices('accessory', 'Аксессуар', { none: 'Без украшений', ears: 'Ушки', halo: 'Ореол' })}
        {choices('personality', 'Характер на прогулке', { calm: 'Спокойный', lively: 'Энергичный' })}
        <div className="st-card">
          {toggle('emotions', 'Выражать эмоции в диалоге')}
          {toggle('music', 'Реагировать на музыку в чате и на прогулке')}
          {toggle('apps', 'Радоваться смене приложений')}
          {toggle('sleep', 'Дремать без внимания')}
          {toggle('ledge', 'Гулять по верхнему краю окна Chinazes')}
          {draft.ledge && <p>Над окном нужно 400 пикселей. Перетаскивание вернёт свободное движение.</p>}
        </div>
        <div className="st-card">
          <label>
            Начинать разговор
            <select
              aria-label="Частота реплик"
              value={draft.interval}
              onChange={(e) => change({ interval: Number(e.target.value) })}
            >
              <option value={0}>Только по запросу</option>
              {[5, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  Раз в {n} мин
                </option>
              ))}
            </select>
          </label>
          <p>
            На прогулке персонаж может сам задать вопрос в облачке. Микрофон остаётся выключенным. Ответить
            можно в чате или голосом.
          </p>
          <div className="voice-pair">
            {['quietStart', 'quietEnd'].map((k, i) => (
              <label key={k}>
                {i ? 'До' : 'Тихие часы с'}
                <input
                  type="time"
                  value={draft[k]}
                  onChange={(e) => {
                    if (e.target.value) change({ [k]: e.target.value });
                  }}
                />
              </label>
            ))}
          </div>
          <p>
            В это время и в режиме «Не беспокоить» автоматические реакции отключены. Одинаковое время отменяет
            тихие часы. Частоту подсказок и реакций можно изменить в разделе «Управление → Чез».
          </p>
        </div>
      </div>
      <button className="as-primary st-save" onClick={() => commit({ ...profile, character: draft })}>
        Сохранить образ
      </button>
    </>
  );
}
export default function Studio({ manager, close, hub, send, isDot, route, initialTab = 'character', initialDocuments = null }) {
  const { profile, save } = manager;
  const scroll = useRef(null);
  const [tab, select] = useState(initialTab),
    [tool, pick] = useState(initialDocuments === null ? '' : 'documents'),
    [running, setRunning] = useState(false);
  const [pending, lock] = useState(false),
    [error, report] = useState('');
  async function run(fn) {
    if (pending) return;
    lock(true);
    report('');
    try {
      await fn();
    } catch (e) {
      report(e.message);
    } finally {
      lock(false);
    }
  }
  useLayoutEffect(() => {
    scroll.current.scrollTop = 0;
  }, [tab, tool, running]);
  const commit = (updated) =>
    run(async () => {
      await save(updated);
      if (['model', 'outfit', 'accessory'].some(key => character(profile)[key] !== updated.character[key]))
        localStorage.setItem(modelKey(profile.id), 'yes');
      close();
    });
  const openTool = (key, command) => {
    if (command || ['memory', 'vision'].includes(key)) route(key, command);
    else {
      report('');
      pick(key);
    }
  };
  return (
    <section className="as-manager studio" ref={scroll}>
      <header>
        <b>Студия</b>
        <span>{profile.name}</span>
      </header>
      <nav className="st-options">
        {Object.entries({ character: 'Образ', skills: 'Навыки', links: 'Связи', journal: 'Журнал' }).map(
          ([key, label]) => (
            <button
              key={key}
              disabled={pending || running}
              data-tab={key}
              aria-pressed={tab === key}
              onClick={() => {
                select(key);
                pick('');
                report('');
              }}
            >
              {label}
            </button>
          ),
        )}
      </nav>
      {error && <small role="alert">{error}</small>}
      <fieldset disabled={pending} className={'as-form ' + (tab === 'character' ? 'st-editor' : '')}>
        {tab === 'character' ? (
          <Character profile={profile} commit={commit} />
        ) : tab === 'links' ? (
          <Connections manager={manager} run={run} />
        ) : tab === 'journal' ? (
          <Journal profile={profile} />
        ) : (
          <>
            {tool && (
              <button
                className="ai-chip"
                disabled={running}
                onClick={() => {
                  report('');
                  pick('');
                }}
              >
                ← Все навыки
              </button>
            )}
            {!tool ? (
              <SkillCatalog {...{ profile, save, run, openTool }} />
            ) : !allowed(profile, tool) ? (
              <p>Навык отключён.</p>
            ) : tool === 'scripts' ? (
              <Recipes {...{ profile, save, hub, run, setRunning }} />
            ) : (
              <Material key={JSON.stringify([profile.id, profile.project, tool])} kind={tool}
                initialDocuments={initialDocuments} {...{ profile, run, send, isDot }} />
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
