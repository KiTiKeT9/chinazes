import React, { useEffect, useState } from 'react';
import { templates, newProfile, saveFact, visibleFacts, usesDot } from './assistants.mjs';
import { kinds, kindOf, changeFact, matchFacts, isDone } from './longMemory.mjs';
import './memory.css';
import { providerCatalog } from './providerCatalog.js';
import { read } from '../hub.js';
import { HubIcon } from './HubPopover.jsx';
import { useLocalServer } from './LocalServer.jsx';
import ModelPicker from './ModelPicker.jsx';
import ChezSettings from './ChezSettings.jsx';
import VoiceOptions from './VoiceOptions.jsx';
import { isLocalModel, normalizeSpeech } from './voicePolicy.mjs';
import './assistants.css';
import chezAvatar from '../chinazes.png';

export function Avatar({ profile }) {
  const photo = profile.photo || (profile.id === 'chez' && chezAvatar);
  return (
    <span className="as-avatar" aria-hidden="true" data-chez={profile.id === 'chez'}>
      {photo ? <img src={photo} alt="" /> : profile.icon}
    </span>
  );
}

function ModelChoice({ draft, change, options, secret, setSecret, chezUsesDot }) {
  const info = options?.[draft.provider];
  const control = useLocalServer(info?.local ? draft.provider : null);
  const entries = Object.entries(options || {});
  const current = !draft.provider ? 'default' : info?.local ? 'device' : 'cloud';
  function pick(provider) {
    if (draft.provider === provider) return;
    const item = options?.[provider];
    const model = item?.local ? '' : item?.selectedModel || item?.defaultModel || '';
    setSecret('');
    change({ provider, model, hybrid: false, imageModel: undefined });
  }
  const groups = [
    ['device', 'Локально'],
    ['cloud', 'Облако'],
  ];
  const inGroup = (group) => entries.filter(([, item]) => !!item.local === (group === 'device'));
  const defaultText = draft.id === 'chez' && chezUsesDot ? 'ChatGPT Dot' : 'Общая модель и правила';
  return (
    <section className="as-source">
      <strong>Источник ответов</strong>
      <div className="as-source__modes" role="group" aria-label="Тип подключения">
        <button type="button" aria-pressed={current === 'default'} onClick={() => pick('')}>
          По умолчанию
        </button>
        {groups.map(([group, label]) => {
          const items = inGroup(group);
          const first = items.find(([, item]) => item.detected || item.hasKey) || items.find(([id]) => id === 'ollama') || items[0];
          return (
            <button
              type="button"
              key={group}
              disabled={!first}
              aria-pressed={current === group}
              onClick={() => {
                if (current !== group) pick(first[0]);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <select
        aria-label="Провайдер ассистента"
        disabled={!options}
        value={draft.provider}
        onChange={(e) => pick(e.target.value)}
      >
        <option value="">{options ? defaultText : 'Загружаю подключения…'}</option>
        {groups.map(([group, label]) => (
          <optgroup key={group} label={label}>
            {inGroup(group).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
                {item.local ? '' : item.hasKey ? ' · ключ сохранён' : ' · нужен ключ'}
              </option>
            ))}
          </optgroup>
        ))}
        {!info && draft.provider && <option value={draft.provider}>{draft.provider} · недоступен</option>}
      </select>
      {!draft.provider && (
        <p>
          {draft.id === 'chez' && chezUsesDot
            ? 'Сейчас отвечает Dot. Выбери локальную или облачную модель, чтобы закрепить её за Чез.'
            : 'Сейчас действуют общие настройки AI и правила выбора модели.'}
        </p>
      )}
      {options && !entries.length && (
        <p role="alert">Не удалось получить список подключений. Открой профиль снова.</p>
      )}
      {info && (
        <ModelPicker
          key={draft.provider}
          info={info}
          control={control}
          model={draft.model}
          onChange={(model) => change({ model, imageModel: control.local?.details?.[model]?.vision })}
        />
      )}
      {info?.local && (
        <div className="voice-options">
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
              : draft.engine==='speechkit'?'Ответ создаётся локально. При озвучке текст ответа получит Яндекс.':'Запросы к модели остаются на компьютере.'}
          </p>
        </div>
      )}
      {info &&
        !info.local &&
        (info.hasKey ? (
          <p>Ключ {info.label} сохранён. Выбор модели действует только для этого ассистента.</p>
        ) : (
          <label>
            {draft.provider === 'gigachat' ? 'Токен доступа' : 'API-ключ'} · {info.label}
            <input
              className="input input--dark"
              type="password"
              autoComplete="off"
              value={secret}
              placeholder="Вставь ключ для подключения"
              onChange={(e) => setSecret(e.target.value.trim())}
            />
            <small>
              При сохранении ключ станет доступен другим ассистентам для этого провайдера. Основная модель AI
              не изменится.
            </small>
          </label>
        ))}
    </section>
  );
}

function Editor({ initial, rows, save, remove, back, close, run, options, chezUsesDot }) {
  const [preferences, showPreferences] = useState(false);
  const [secret, setSecret] = useState('');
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
    if (['piper','silero','speechkit'].includes(draft.engine)){
      const catalog=await window.chinazes.chez.voiceCatalog();
      if(draft.engine==='piper'&&!catalog.packs.some(p=>p.id===(draft.piperVoice||'irina')&&p.installed))
        throw Error('Сначала скачай выбранный голос Piper.');
      if(draft.engine==='silero'&&(!catalog.silero?.installed||!catalog.silero.speakers.some(v=>v.id===(draft.sileroVoice||'baya'))))
        throw Error('Сначала установи пакет Silero и выбери голос.');
      if(draft.engine==='speechkit'&&!catalog.speechkit)throw Error('Сначала сохрани ключ SpeechKit.');
    }
    const name = draft.name.trim();
    if (!name) throw new Error('Укажи имя.');
    if (rows.some((p) => p.id !== draft.id && p.name.toLowerCase() === name.toLowerCase()))
      throw new Error('Это имя уже занято.');
    if (draft.wake != null && (!/^[а-яё ]+$/i.test(draft.wake) || normalizeSpeech(draft.wake).length < 3))
      throw new Error('Введи фразу активации русскими буквами, минимум три символа.');
    if (isLocalModel(draft.provider) && /[:\-]cloud$/i.test(draft.model))
      throw new Error('Выбери скачанную модель без пометки cloud.');
    if (draft.provider) {
      if (!options?.[draft.provider]) throw Error('Выбери доступного провайдера.');
      if (!draft.model?.trim()) throw Error('Выбери модель из списка.');
      if (!isLocalModel(draft.provider)) {
        const current = (await providerCatalog())[draft.provider];
        if (!current?.hasKey) {
          if (!secret) throw Error('Добавь ключ для ' + current.label + ' в разделе «Источник ответов».');
          await window.chinazes.ai.setConnection(draft.provider, secret);
        } else if (secret) throw Error('Подключение уже обновлено. Открой профиль заново.');
      }
    }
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
        <details
          className="chez-details"
          onToggle={(e) => {
            if (e.currentTarget.open) showPreferences(true);
          }}
        >
          <summary>Промпт Чез, Dot и кнопка микрофона</summary>
          {preferences && <ChezSettings pinned={!!draft.provider} />}
        </details>
      )}
      <ModelChoice {...{ draft, change, options, secret, setSecret, chezUsesDot }} />
      {chez ? (
        <label className="as-toggle">
          <input
            type="checkbox"
            checked={draft.delegate !== false}
            onChange={(e) => change({ delegate: e.target.checked })}
          />
          Предлагать помощников для кода и изображений
        </label>
      ) : (
        <label>
          Специализация для Чез
          <select
            value={draft.specialty ?? (draft.icon === '⌘' ? 'code' : '')}
            onChange={(e) => change({ specialty: e.target.value })}
          >
            <option value="">Без передачи задач</option>
            <option value="code">Код и отладка</option>
            <option value="vision">Изображения и экран</option>
            <option value="both">Код и изображения</option>
          </select>
        </label>
      )}
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={draft.imageModel ?? !!options?.[draft.provider]?.vision}
          onChange={(e) => change({ imageModel: e.target.checked })}
        />
        Модель принимает изображения
      </label>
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
  const [kind, choose] = useState('');
  const [local, restrict] = useState(false);
  const [filter, search] = useState('');
  const [tab, select] = useState('all');
  const facts = visibleFacts(profile);
  const result = matchFacts(facts, tab, filter);
  const locked = isLocalModel(profile.provider) || !!edit?.device;
  function begin(fact) {
    setEdit(fact);
    setText(fact?.text || '');
    choose(fact?.id ? kindOf(fact) : (Object.hasOwn(kinds, tab) ? tab : ''));
    restrict(!!fact?.device);
  }
  function change(f, patch) {
    run(() => save(changeFact(profile, f.id, patch)));
  }
  return (
    <>
      <label className="as-toggle">
        <input type="checkbox" checked={profile.memory}
          onChange={(e) => run(() => save({ ...profile, memory: e.target.checked }))}/>
        Учитывать память в ответах
      </label>
      <p>{isDot ? 'Dot получает только текущий вопрос. Воспоминания ему не передаются.' :
        'До 8 подходящих записей попадут в запрос модели. Закреплённые получают приоритет. Выполненные дела исключены.'}</p>
      <section className="memo">
        <div className="memo-tools">
          <input type="search" aria-label="Поиск по памяти" placeholder="Поиск по памяти" value={filter}
            onChange={e => search(e.target.value)}/>
          <button className="as-primary memo-add" onClick={() => begin({})}>+ Запись</button>
        </div>
        <div className="memo-tabs" role="group" aria-label="Категории памяти">
          {Object.entries({all:'Активные',...kinds, done:'Готово'}).map(([key,label]) =>
            <button className="ai-chip" key={key} data-category={key} aria-pressed={tab === key}
              onClick={() => select(key)}>{label} <b>{matchFacts(facts,key).length}</b></button>)}
        </div>
        {edit && <div className="memo-editor">
          <select aria-label="Категория записи" value={kind} onChange={e => choose(e.target.value)}>
            <option value="">Определить по тексту</option>
            {Object.entries(kinds).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <textarea autoFocus aria-label="Воспоминание" rows={3} maxLength={500} value={text}
            placeholder="Например, я предпочитаю короткие ответы" onChange={e => setText(e.target.value)} />
          <label className="as-toggle">
            <input type="checkbox" checked={locked || local} disabled={locked} onChange={e => restrict(e.target.checked)}/>
            Только для локальных моделей
          </label>
          <div className="as-tools">
            <button className="as-primary" disabled={!text.trim()} onClick={() => run(async () => {
              const updated = saveFact(profile, text, edit.id, edit.project ?? profile.project, { kind, device:local });
              await save(updated);
              select(isDone(updated.facts[0]) ? 'done' : 'all');
              search('');
              begin(null);
            })}>{edit.id ? 'Сохранить изменения' : 'Запомнить'}</button>
            <button className="ai-chip" onClick={() => begin(null)}>Отмена</button>
          </div>
        </div>}
        {!result.length && <p className="memo-empty">{filter ? 'Совпадений нет. Попробуй другие слова.' :
          tab === 'done' ? 'Здесь появятся выполненные дела.' :
          tab === 'task' ? 'Напиши «Добавь дело купить корм для кота».' :
          'Добавь запись или скажи «Запомни, что я изучаю Python».'}</p>}
        {result.map(f => (
          <article key={f.id} className="as-fact" data-kind={kindOf(f)} data-done={isDone(f)}>
            <div className="memo-heading">
              <strong>{isDone(f) ? 'Выполнено' : kinds[kindOf(f)]}</strong>
              {f.pinned && !isDone(f) && <small>Закреплено</small>}
              {f.updated && <time>{new Date(f.updated).toLocaleDateString('ru-RU')}</time>}
            </div>
            <div className="memo-entry">{f.text}</div>
            <p>{f.project ? 'В этом проекте' : 'Во всех проектах'}{f.device && ' · только локально'}</p>
            <div className="as-tools">
              <button className="ai-chip" onClick={() => begin(f)}>Изменить</button>
              {kindOf(f) === 'task' && <button className="ai-chip memo-complete"
                onClick={() => change(f,{done:!f.done})}>{f.done ? 'Вернуть' : '✓ Готово'}</button>}
              {!isDone(f) && <button className="ai-chip memo-pin" aria-pressed={!!f.pinned}
                onClick={() => change(f,{pinned:!f.pinned})}>{f.pinned ? 'Открепить' : 'Закрепить'}</button>}
              <button className="ai-chip" onClick={() => run(async () => {
                await save({ ...profile, facts: profile.facts.filter(v => v.id !== f.id) });
                if (edit?.id === f.id) begin(null);
              })}>Забыть</button>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

export default function AssistantManager({ manager, isDot, chezUsesDot, page, close, navigate }) {
  const { profile, rows, select, save } = manager;
  const [draft, edit] = useState(page === 'edit' ? profile : null);
  const [options, setOptions] = useState(null);
  useEffect(() => {
    let current = true;
    providerCatalog()
      .then((items) => {
        if (current) setOptions(items);
      })
      .catch(() => {
        if (current) setOptions({});
      });
    return () => {
      current = false;
    };
  }, [draft?.id]);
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
            options={options}
            chezUsesDot={chezUsesDot}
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
                <div className="as-tools">
                  <button className="ai-chip open-connections" onClick={() => navigate('connections')}>
                    Подключения и правила
                  </button>
                  <button className="ai-chip" onClick={() => navigate('skills')}>
                    Навыки · {profile.name}
                  </button>
                </div>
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
                          {usesDot(p, chezUsesDot)
                            ? 'ChatGPT Dot'
                            : p.provider
                              ? (options?.[p.provider]?.label || p.provider) + ' · ' + p.model
                              : 'Общая модель'}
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
                <Memory key={profile.project} {...{ profile, save, run, isDot }} />
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
