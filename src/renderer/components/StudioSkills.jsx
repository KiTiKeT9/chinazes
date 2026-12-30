import React, { useEffect, useRef, useState } from 'react';
import { allowed, skills, permission, requireSkills, parseRecipe, readDocument } from './studioPolicy.mjs';
import { activity, record, logKey } from './studioLog.js';
import { listProfiles } from './assistantStore.js';
import FolderSearch, { documents } from './FolderSearch.jsx';
import { read } from '../hub.js';

const example = JSON.stringify(
  {
    version: 1,
    name: 'Фокус',
    steps: ['Не беспокоить на 25 минут', 'Таймер на 25 минут', 'Создай заметку: Подвести итоги'],
  },
  null,
  2,
);
export function Journal({ profile }) {
  const [rows, set] = useState(() => activity(profile.id));
  const spaces = read('chinazes:workspaces', []);
  const [confirm, ask] = useState(false);
  useEffect(() => {
    const update = () => set(activity(profile.id));
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [profile.id]);
  return (
    <>
      <p>
        Последние 100 событий этого профиля на устройстве. Текст сообщений и содержимое документов сюда не
        попадают.
      </p>
      {!rows.length ? (
        <div className="st-card">Событий пока нет</div>
      ) : (
        <>
          <div className="as-tools">
            <button
              className="ai-chip"
              onClick={() => {
                if (confirm) {
                  localStorage.removeItem(logKey(profile.id));
                  set([]);
                } else ask(true);
              }}
            >
              {confirm ? 'Подтвердить очистку' : 'Очистить журнал'}
            </button>
            {confirm && (
              <button className="ai-chip" onClick={() => ask(false)}>
                Отмена
              </button>
            )}
          </div>
          {rows.map((r, i) => (
            <div className="st-event" key={i}>
              <div>
                <b>{r.action}</b>
                <p>
                  {new Date(r.at).toLocaleString('ru-RU')} ·{' '}
                  {r.project ? spaces.find((s) => s.id === r.project)?.name || 'Архив' : 'Общий'}
                </p>
              </div>
              <em>{r.status}</em>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export function SkillCatalog({ profile, save, run, openTool }) {
  const count = Object.keys(skills).filter((k) => allowed(profile, k)).length;
  return (
    <>
      <div className="st-metrics">
        <b>
          {count} из {Object.keys(skills).length}
        </b>
        <span>доступно · {profile.name}</span>
      </div>
      <p>
        Изменения сохраняются сразу для этого профиля. Настройки управляют встроенными функциями. Обычные
        вопросы к выбранной модели остаются доступны.
      </p>
      {Object.entries(skills).map(([k, [title, info, command]]) => {
        const on = allowed(profile, k);
        return (
          <div key={k} className="st-skill">
            <label>
              <input
                type="checkbox"
                role="switch"
                data-skill={k}
                checked={on}
                onChange={() =>
                  run(async () => {
                    await save(permission(profile, k, !on));
                    record(profile, title, on ? 'Отключено' : 'Включено');
                  })
                }
              />
              <span>
                <b>{title}</b>
                <p>{info}</p>
              </span>
            </label>
            <button className="ai-chip" data-use={k} disabled={!on} onClick={() => openTool(k, command)}>
              {command ? 'В чат' : 'Открыть'}
            </button>
          </div>
        );
      })}
    </>
  );
}
export function Material({ kind, profile, run, send, isDot, initialDocuments }) {
  const documentMode = kind === 'documents',
    search = kind === 'search';
  const [name, setName] = useState(''),
    [text, set] = useState(''),
    [target, setTarget] = useState(null);
  const [selected, pick] = useState(null);
  const fileInput = useRef(null);
  const material = useRef(null);
  function choose(hit) {
    pick(hit);
    set(hit?.fragment || '');
    setName(hit?.name || '');
    if (fileInput.current) fileInput.current.value = '';
    if (hit) requestAnimationFrame(() => material.current?.scrollIntoView({block:'center'}));
  }
  const [question, ask] = useState(
    documentMode
      ? 'Кратко перескажи документ и выдели основные выводы.'
      : 'Переведи текст на русский язык, сохраняя структуру.',
  );
  useEffect(() => {
    setTarget(null);
    if (search || isDot) return;
    let active = true;
    const ai = window.chinazes.ai;
    Promise.all([ai.getConfig(), ai.providers()])
      .then(([config, providers]) => {
        const provider = profile.provider || config.provider;
        const model = (profile.provider ? profile.model : config.model) || providers[provider]?.defaultModel;
        if (active && model) setTarget({ provider, model, label: providers[provider].label + ' · ' + model });
      })
      .catch(() => {
        if (active) setTarget(null);
      });
    return () => {
      active = false;
    };
  }, [profile.provider, profile.model, search, isDot]);
  if (!search && isDot && !documentMode)
    return <p>Для работы с текстом выбери модель AI в профиле. Dot получает только текущую реплику.</p>;
  return (
    <>
      <h3>{skills[kind][0]}</h3>
      {documentMode && <FolderSearch profile={profile} initialQuery={initialDocuments} selected={selected} choose={choose}/>}
      {documentMode && (
        <label>
          Или выбери файл · до 24 000 символов · UTF-8
          <input
            type="file"
            ref={fileInput}
            accept=".txt,.csv,.md"
            onChange={(e) => {
              const file = e.target.files?.[0];
              pick(null);
              set('');
              setName('');
              if (file)
                run(async () => {
                  if (file.size > 96000) throw Error('Файл слишком большой. Выбери отрывок.');
                  set(readDocument(file.name, await file.text()));
                  setName(file.name);
                });
            }}
          />
        </label>
      )}
      <label>
        {search ? 'Поисковый запрос' : name || 'Материал для отправки'}
        <textarea
          aria-label="Материал"
          ref={material}
          rows={search ? 3 : 7}
          value={text}
          maxLength={search ? 400 : 24000}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {documentMode && isDot ? <p>Поиск доступен локально. Чтобы отправить фрагмент, выбери модель AI в профиле.</p> : <>
      {!search && (
        <label>
          Задача
          <textarea
            aria-label="Задача"
            rows={3}
            value={question}
            maxLength={2000}
            onChange={(e) => ask(e.target.value)}
          />
        </label>
      )}
      <p>
        {search
          ? (isDot ? 'Запрос откроется в DuckDuckGo.' : 'Chinazes ищет через DuckDuckGo или SearXNG и читает публичные страницы. Модель получит вопрос и фрагменты без истории и памяти.')
          : 'Получатель · ' +
            (target?.label || 'модель недоступна') +
            '. Модель получит задачу, показанный текст и системную инструкцию. Без истории и памяти. В ответе могут быть цитаты.'}
      </p>
      {search && !isDot && (
        <button className="as-primary st-submit" disabled={!text.trim()}
          onClick={() => run(() => send(text.trim(), null, null, undefined, true))}>
          Найти и ответить в чате
        </button>
      )}
      <button
        className={search && !isDot ? 'ai-chip' : 'as-primary st-submit'}
        disabled={!text.trim() || (!search && (!target || !question.trim()))}
        onClick={() =>
          run(async () => {
            requireSkills(profile, [kind]);
            if (selected) {
              const list = await documents(profile,'list');
              if (!list.folders?.some(f => f.id === selected.folder)) {
                choose(null);
                throw Error('Папка больше недоступна. Выбери материал заново.');
              }
            }
            if (search) {
              if (
                !(await window.chinazes.chez.site(
                  'https://duckduckgo.com/?q=' + encodeURIComponent(text.trim()),
                ))
              )
                throw Error('Браузер не открылся.');
              record(profile, 'Поиск');
              set('');
            } else
              await send(
                question.trim(),
                [{ kind, label: skills[kind][0], host: 'текст', text }],
                null,
                target,
              );
          })
        }
      >
        {search ? 'Открыть в DuckDuckGo' : 'Отправить модели'}
      </button>
      </>}
    </>
  );
}

export function Recipes({ profile, save, hub, run, setRunning }) {
  const [draft, setDraft] = useState(example),
    [preview, setPreview] = useState(null),
    [progress, setProgress] = useState(''),
    [result, setResult] = useState('');
  const abort = useRef(null);
  useEffect(
    () => () => {
      abort.current?.abort();
    },
    [],
  );
  const items = profile.recipes || [];
  async function prepare(recipe) {
    setResult('');
    const groups = await hub({ type: 'scenario', text: JSON.stringify(recipe), launch: profile.launch });
    requireSkills(profile, ['scripts', ...groups.flatMap((g) => g.required)]);
    setPreview({ recipe, groups, revision: profile.revision, expires: Date.now() + 120000 });
  }
  async function play() {
    if (abort.current) return;
    const ctl = new AbortController();
    abort.current = ctl;
    const groups = preview.groups;
    let completed = 0;
    setRunning(true);
    const check = () => {
      if (ctl.signal.aborted) throw Error('Остановлено.');
    };
    try {
      if (preview.expires < Date.now()) throw Error('План устарел. Открой сценарий заново.');
      for (const group of groups) {
        setProgress('Шаг ' + (completed + 1) + ' из ' + groups.length);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 1250);
          ctl.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        check();
        const next = await hub({ type: 'plan', text: group.line, launch: profile.launch });
        if (!next || next.spec !== group.spec) throw Error('Команда изменилась.');
        const current = (await listProfiles()).find((p) => p.id === profile.id);
        if (!current || current.revision !== preview.revision) throw Error('Изменились настройки профиля.');
        requireSkills(current, ['scripts', ...next.required]);
        check();
        await hub({ type: 'apply', token: next.token, launch: current.launch });
        completed++;
        record(profile, 'Сценарий · шаг ' + completed);
      }
      setResult('Выполнено шагов · ' + completed);
      record(profile, 'Сценарий');
    } catch (e) {
      record(profile, 'Сценарий', ctl.signal.aborted ? 'Остановлен' : 'Ошибка');
      setResult(e.message + ' Завершено шагов · ' + completed + '. Выполненные действия сохранены.');
    } finally {
      abort.current = null;
      setProgress('');
      setPreview(null);
      setRunning(false);
    }
  }
  if (preview)
    return (
      <div className="st-card">
        <h3>{preview.recipe.name}</h3>
        <ol className="ctx-steps">
          {preview.groups.map((g, i) => (
            <li key={i}>{g.labels.join(' · ')}</li>
          ))}
        </ol>
        <p>Таймеры и режим уведомлений заменяют текущие настройки. Остановка отменяет следующие шаги.</p>
        {progress ? (
          <>
            <b role="status">{progress}</b>
            <button className="as-primary st-stop" onClick={() => abort.current?.abort()}>
              Остановить
            </button>
          </>
        ) : (
          <div className="as-tools">
            <button className="as-primary st-run" onClick={play}>
              Выполнить
            </button>
            <button className="ai-chip" onClick={() => setPreview(null)}>
              Отмена
            </button>
          </div>
        )}
      </div>
    );
  return (
    <>
      {result && (
        <div role="status" className="st-card">
          {result}
        </div>
      )}
      {items.map((item) => (
        <div key={item.name} className="st-card">
          <b>{item.name}</b>
          <div className="as-tools">
            <button className="ai-chip" onClick={() => run(() => prepare(item))}>
              План
            </button>
            <button className="ai-chip" onClick={() => setDraft(JSON.stringify(item, null, 2))}>
              В редактор
            </button>
            <button
              className="ai-chip"
              onClick={() =>
                run(() => save({ ...profile, recipes: items.filter((i) => i.name !== item.name) }))
              }
            >
              Убрать
            </button>
          </div>
        </div>
      ))}
      <label>
        Сценарий в формате JSON
        <textarea
          aria-label="Сценарий"
          rows={10}
          value={draft}
          maxLength={12000}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <p>
        До восьми строк с командами Chinazes. Каждая строка выполняется отдельным шагом. Сохранение заменит
        одноимённый сценарий.
      </p>
      <div className="as-tools">
        <button className="as-primary st-preview" onClick={() => run(() => prepare(parseRecipe(draft)))}>
          Проверить план
        </button>
        <button
          className="ai-chip st-store"
          onClick={() =>
            run(async () => {
              const recipe = parseRecipe(draft);
              await hub({ type: 'scenario', text: JSON.stringify(recipe), launch: profile.launch });
              const recipes = [recipe, ...items.filter((i) => i.name !== recipe.name)];
              if (recipes.length > 25) throw Error('Можно сохранить до 25 сценариев.');
              await save({ ...profile, recipes });
              setResult('Сценарий сохранён.');
            })
          }
        >
          Сохранить
        </button>
      </div>
    </>
  );
}
