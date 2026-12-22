import React, { useEffect, useState } from 'react';
import { templates, newProfile, saveFact, visibleFacts } from './assistants.mjs';
import { read } from '../hub.js';
import { HubIcon } from './HubPopover.jsx';
import ModelPicker from './ModelPicker.jsx';
import VoiceOptions from './VoiceOptions.jsx';
import { isLocalModel, normalizeSpeech } from './voicePolicy.mjs';
import './assistants.css';

export function Avatar({ profile }) {
  return (
    <span className="as-avatar" aria-hidden="true" data-chez={profile.id === 'chez'}>
      {profile.photo ? <img src={profile.photo} alt="" /> : profile.id !== 'chez' && profile.icon}
    </span>
  );
}

function ModelChoice({ draft, change }) {
  const [options, setOptions] = useState(null);
  const [local, setLocal] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const ai = window.chinazes.ai;
  useEffect(() => {
    Promise.all([ai.getConfig(), ai.providers()])
      .then(([config, providers]) =>
        setOptions(Object.entries(providers).filter(([key, info]) => info.local || key === config.provider)),
      )
      .catch(() => setOptions([]));
  }, []);
  const info = options?.find(([key]) => key === draft.provider)?.[1];
  useEffect(() => {
    let disposed = false;
    setLocal(null);
    if (info?.local)
      ai.listLocalModels(draft.provider)
        .then((result) => {
          if (!disposed) setLocal(result.ok ? { state: 'ok', models: result.models } : { state: 'error' });
        })
        .catch(() => {
          if (!disposed) setLocal({ state: 'error' });
        });
    return () => {
      disposed = true;
    };
  }, [info, draft.provider, refresh]);
  return (
    <>
      <label>
        Источник ответов
        <select
          value={draft.provider}
          onChange={(e) => {
            const provider = e.target.value;
            change({
              provider,
              model: options.find(([k]) => k === provider)?.[1].defaultModel || '',
              hybrid: false,
            });
          }}
        >
          <option value="">Как в настройках AI</option>
          {options?.map(([key, item]) => (
            <option key={key} value={key}>
              {item.label}
            </option>
          ))}
          {!info && draft.provider && <option value={draft.provider}>{draft.provider} · не подключён</option>}
        </select>
      </label>
      {info && (
        <ModelPicker
          key={draft.provider}
          info={info}
          local={local}
          model={draft.model}
          onChange={(model) => change({ model })}
        />
      )}
      {info?.local && (
        <div className="voice-options">
          <div className="as-tools">
            <b>
              {!local
                ? 'Проверяю сервер…'
                : local.state === 'ok'
                  ? 'Доступно моделей · ' + local.models.length
                  : 'Сервер недоступен'}
            </b>
            <button
              type="button"
              className="ai-chip"
              disabled={!local}
              onClick={() => setRefresh((n) => n + 1)}
            >
              Обновить
            </button>
          </div>
          <p>
            {info.label} · {info.baseUrl}
          </p>
          {local?.state === 'error' && (
            <p>
              Запусти {draft.provider === 'ollama' ? 'Ollama' : 'локальный сервер в LM Studio'} и обнови
              список. При ошибке запрос останется на компьютере.
            </p>
          )}
          {local?.state === 'ok' && !local.models.includes(draft.model) && (
            <p>Выбранной модели нет в списке сервера. Выбери установленную модель.</p>
          )}
          {local?.state === 'ok' && local.models.length > 0 && !local.models.includes(draft.model) && (
            <button type="button" className="ai-chip" onClick={() => change({ model: local.models[0] })}>
              Выбрать {local.models[0]}
            </button>
          )}
          <label className="as-toggle">
            <input
              type="checkbox"
              checked={!!draft.hybrid}
              onChange={(e) => change({ hybrid: e.target.checked })}
            />
            Предлагать разовый запрос в облако
          </label>
          <p>
            Локальная модель заменяет Dot и автоматический выбор в этом профиле.{' '}
            {draft.hybrid
              ? 'Для отправки текста в облако понадобится отдельное подтверждение.'
              : 'Chinazes обращается только к выбранному локальному серверу. Используй скачанную модель.'}
          </p>
        </div>
      )}
      {draft.provider && !info?.local && (
        <p>
          Закреплённая модель используется вместо автоматического выбора. Для облачных моделей нужен ключ в
          настройках AI.
        </p>
      )}
    </>
  );
}

function Editor({ initial, rows, save, remove, back, close, run }) {
  const [draft, set] = useState(initial);
  const [confirm, ask] = useState(false);
  const change = (patch) => set((old) => ({ ...old, ...patch }));
  const chez = draft.id === 'chez';
  async function photo(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 ** 2)
      throw new Error('Выбери PNG, JPEG или WebP до 5 МБ.');
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const edge = Math.min(bitmap.width, bitmap.height);
    canvas
      .getContext('2d')
      .drawImage(bitmap, (bitmap.width - edge) / 2, (bitmap.height - edge) / 2, edge, edge, 0, 0, 192, 192);
    bitmap.close();
    change({ photo: canvas.toDataURL('image/webp', 0.9) });
  }
  async function submit() {
    const name = draft.name.trim();
    if (!name) throw new Error('Укажи имя.');
    if (rows.some((p) => p.id !== draft.id && p.name.toLowerCase() === name.toLowerCase()))
      throw new Error('Это имя уже занято.');
    if (draft.wake != null && (!/^[а-яё ]+$/i.test(draft.wake) || normalizeSpeech(draft.wake).length < 3))
      throw new Error('Введи фразу активации русскими буквами, минимум три символа.');
    if (isLocalModel(draft.provider) && /[:\-]cloud$/i.test(draft.model))
      throw new Error('Выбери скачанную модель без пометки cloud.');
    await save({ ...draft, name, wake: draft.wake == null ? null : normalizeSpeech(draft.wake) }, true);
    close();
  }
  return (
    <>
      <h3>{draft.revision || chez ? 'Профиль · ' + initial.name : 'Новый ассистент'}</h3>
      {!chez && (
        <>
          {!draft.revision && (
            <div className="as-tools">
              {templates.map(([name, icon, prompt]) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={icon === draft.icon}
                  className="ai-chip"
                  onClick={() => change({ name: name === 'Свой' ? '' : name, icon, prompt })}
                >
                  {icon} {name}
                </button>
              ))}
            </div>
          )}
          <div className="as-tools">
            <Avatar profile={draft} />
            <label className="ai-chip">
              Загрузить фото
              <input
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => run(() => photo(e.target.files[0]))}
              />
            </label>
            {draft.photo && (
              <button className="ai-chip" onClick={() => change({ photo: '' })}>
                Убрать
              </button>
            )}
          </div>
          <label>
            Имя
            <input
              value={draft.name}
              maxLength={32}
              placeholder="Например, Лира"
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          <label>
            Характер и системный промпт
            <textarea
              value={draft.prompt}
              rows={5}
              maxLength={32000}
              onChange={(e) => change({ prompt: e.target.value })}
            />
          </label>
        </>
      )}
      {chez && (
        <p>
          Системный промпт Чез, горячая клавиша и Dot доступны в настройках чата. Закреплённая локальная
          модель имеет приоритет над Dot.
        </p>
      )}
      <ModelChoice draft={draft} change={change} />
      <VoiceOptions draft={draft} change={change} />
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={draft.launch}
          onChange={(e) => change({ launch: e.target.checked })}
        />
        Разрешить открывать сайты и приложения по команде
      </label>
      <div className="as-tools">
        <button className="as-primary" onClick={() => run(submit)}>
          Сохранить и открыть
        </button>
        <button className="ai-chip" onClick={back}>
          Назад
        </button>
      </div>
      {!chez &&
        !!draft.revision &&
        (confirm ? (
          <>
            <p>
              Удалить профиль «{initial.name}», все его диалоги и воспоминания? Восстановить их не получится.
            </p>
            <div className="as-tools">
              <button
                className="ai-chip"
                onClick={() =>
                  run(async () => {
                    await remove(initial);
                    back();
                  })
                }
              >
                Да, удалить
              </button>
              <button className="ai-chip" onClick={() => ask(false)}>
                Отмена
              </button>
            </div>
          </>
        ) : (
          <button className="as-danger" onClick={() => ask(true)}>
            Удалить ассистента
          </button>
        ))}
    </>
  );
}

function Memory({ profile, save, run, isDot }) {
  const [edit, setEdit] = useState(null);
  const [text, setText] = useState('');
  const [filter, search] = useState('');
  const facts = visibleFacts(profile);
  function begin(fact) {
    setEdit(fact);
    setText(fact?.text || '');
  }
  return (
    <>
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={profile.memory}
          onChange={(e) => run(() => save({ ...profile, memory: e.target.checked }))}
        />
        Учитывать память в ответах
      </label>
      <p>
        {isDot
          ? 'Dot получает только текущий вопрос. Воспоминания ему не передаются.'
          : 'Факты хранятся на этом устройстве. Если опция включена, до 8 фактов попадут в запрос выбранной модели. История чата хранится отдельно.'}
      </p>
      <textarea
        aria-label="Воспоминание"
        rows={3}
        maxLength={500}
        value={text}
        placeholder="Например, я люблю слушать фонк"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="as-tools">
        <button
          className="as-primary"
          disabled={!text.trim()}
          onClick={() =>
            run(async () => {
              await save(saveFact(profile, text, edit?.id, edit?.project ?? profile.project));
              begin(null);
            })
          }
        >
          {edit ? 'Сохранить изменения' : 'Запомнить'}
        </button>
        {edit && (
          <button className="ai-chip" onClick={() => begin(null)}>
            Отмена
          </button>
        )}
      </div>
      <h3>Воспоминания · {facts.length}</h3>
      {facts.length > 4 && (
        <input placeholder="Поиск по памяти" value={filter} onChange={(e) => search(e.target.value)} />
      )}
      {!facts.length && (
        <p>
          Скажи или напиши в чате «Запомни, что я изучаю Python». Команда «Что ты помнишь?» покажет
          сохранённые факты.
        </p>
      )}
      {facts
        .filter((f) => f.text.toLowerCase().includes(filter.toLowerCase()))
        .map((f) => (
          <div key={f.id} className="as-fact">
            <p>
              {f.project ? 'В этом проекте' : 'Во всех проектах'}
              {f.device && ' · только для локальных моделей'}
            </p>
            <div>{f.text}</div>
            <div className="as-tools">
              <button className="ai-chip" onClick={() => begin(f)}>
                Изменить
              </button>
              <button
                className="ai-chip"
                onClick={() =>
                  run(async () => {
                    await save({ ...profile, facts: profile.facts.filter((v) => v.id !== f.id) });
                    if (edit?.id === f.id) begin(null);
                  })
                }
              >
                Забыть
              </button>
            </div>
          </div>
        ))}
    </>
  );
}

export default function AssistantManager({ manager, isDot, chezUsesDot, page, close, navigate }) {
  const { profile, rows, select, save } = manager;
  const [draft, edit] = useState(page === 'edit' ? profile : null);
  const [error, report] = useState('');
  const [pending, setPending] = useState(false);
  async function run(fn) {
    if (pending) return;
    setPending(true);
    report('');
    try {
      await fn();
    } catch (e) {
      report(e.message);
    } finally {
      setPending(false);
    }
  }
  const spaces = read('chinazes:workspaces', []);
  const ids = new Set([profile.project, ...profile.facts.map((f) => f.project), ...(profile.projects || [])]);
  const archived = [...ids].filter((id) => id && !spaces.some((s) => s.id === id));
  return (
    <section className="as-manager">
      {error && <small role="alert">{error}</small>}
      <fieldset disabled={pending} className="as-form">
        {draft ? (
          <Editor
            initial={draft}
            {...manager}
            run={run}
            back={() => {
              edit(null);
              report('');
              navigate('profiles');
            }}
            close={close}
          />
        ) : (
          <>
            <div className="chez-source">
              <button aria-pressed={page === 'profiles'} onClick={() => navigate('profiles')}>
                Ассистенты
              </button>
              <button aria-pressed={page === 'memory'} onClick={() => navigate('memory')}>
                Память · {visibleFacts(profile).length}
              </button>
            </div>
            {page === 'profiles' ? (
              <>
                <h3>Мои ассистенты</h3>
                {rows.map((p) => (
                  <div key={p.id} className="as-card" data-active={p.id === profile.id}>
                    <button
                      className="as-pick"
                      onClick={() => {
                        select(p.id);
                        close();
                      }}
                    >
                      <Avatar profile={p} />
                      <span>
                        <b>{p.name}</b>
                        <em>
                          {p.id === 'chez' && chezUsesDot && !isLocalModel(p.provider)
                            ? 'ChatGPT Dot'
                            : p.model || 'Модель из AI'}
                        </em>
                      </span>
                      {p.id === profile.id && <strong>✓</strong>}
                    </button>
                    <button
                      className="as-edit"
                      aria-label={'Изменить профиль ' + p.name}
                      onClick={() => edit(p)}
                    >
                      <HubIcon name="edit" />
                    </button>
                  </div>
                ))}
                <button className="as-primary" onClick={() => edit(newProfile())}>
                  + Создать ассистента
                </button>
                <p>У каждого свой характер, история и память. Нажми на профиль, чтобы перейти в чат.</p>
              </>
            ) : (
              <>
                <h3>Память · {profile.name}</h3>
                <label>
                  Диалог и память проекта
                  <select
                    value={profile.project}
                    onChange={(e) => {
                      const project = e.target.value;
                      run(async () => {
                        await save({
                          ...profile,
                          project,
                          projects: [...new Set([...(profile.projects || []), project])].filter(Boolean),
                        });
                      });
                    }}
                  >
                    <option value="">Общий чат</option>
                    {spaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    {archived.map((id) => (
                      <option key={id} value={id}>
                        Архив · {id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {profile.project
                    ? 'У проекта отдельный чат. Новые факты видны только здесь.'
                    : 'Общие факты доступны во всех проектах этого ассистента. Для отдельного чата выбери сохранённое рабочее пространство.'}
                </p>
                <Memory {...{ profile, save, run, isDot }} />
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
