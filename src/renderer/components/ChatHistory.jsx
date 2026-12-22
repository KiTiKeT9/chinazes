import React, { useEffect, useState } from 'react';
import { createChat, editChat, listChats, loadChat, updates } from './assistantStore.js';
import { findThreads, mainThread, transcript } from './chatHistory.mjs';
import { read } from '../hub.js';
import './chat-history.css';

function SymbolIcon({ name }) {
  const shape = {
    history: 'M3 11a9 9 0 1 1 2.1 6.8M3 5v6h6M12 7v5l3 2',
    add: 'M12 5v14M5 12h14',
    pin: 'M14 3l7 7-2 1-1 4-3 3-9-9 3-3 4-1zM10 14l-7 7',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    more: 'M5 12h.4m6.4 0h.4m6.4 0h.4',
    check: 'm5 12 4 4L19 6',
  };
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={name === 'more' ? 3 : 1.7}
      aria-hidden="true"
    >
      <path d={shape[name]} />
    </svg>
  );
}
export function ChatBar({ title, disabled, onOpen, onNew }) {
  return (
    <div className="ch-bar">
      <button type="button" disabled={disabled} className="ch-history" onClick={onOpen} title="История чатов">
        <SymbolIcon name="history" />
        История
      </button>
      <span title={title}>{title}</span>
      <button
        type="button"
        disabled={disabled}
        className="ch-plus"
        onClick={onNew}
        title="Начать новый чат"
        aria-label="Новый чат"
      >
        <SymbolIcon name="add" />
        Новый чат
      </button>
    </div>
  );
}
function dateLabel(value) {
  if (!value) return 'Ранее';
  const d = new Date(value),
    today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString())
    return d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }),
  });
}
export default function ChatHistory({ profile, thread, select, close, discard, drafts }) {
  const [rows, setRows] = useState(null),
    [term, filter] = useState(''),
    [menu, setMenu] = useState(null);
  const [mode, edit] = useState(''),
    [name, rename] = useState(''),
    [error, report] = useState(''),
    [working, lock] = useState(false);
  const project = profile.project
    ? read('chinazes:workspaces', []).find((s) => s.id === profile.project)?.name || 'Архив'
    : 'Общий';
  useEffect(() => {
    let serial = 0;
    const reload = () => {
      const seq = ++serial;
      listChats(profile, drafts.has(mainThread))
        .then((list) => {
          if (seq === serial) setRows(list);
        })
        .catch(() => report('Не удалось загрузить список.'));
    };
    const changed = ({ data }) => {
      if (data.id === profile.id && data.project === profile.project) reload();
    };
    reload();
    updates.addEventListener('message', changed);
    return () => {
      serial++;
      updates.removeEventListener('message', changed);
    };
  }, [profile.id, profile.project]);
  async function run(fn) {
    if (working) return;
    lock(true);
    report('');
    try {
      await fn();
    } catch (e) {
      report(e.message || 'Не удалось изменить чат.');
    } finally {
      lock(false);
    }
  }
  function options(item) {
    setMenu(item);
    edit('');
    rename(item?.title || '');
    report('');
  }
  async function save(operation, value) {
    await editChat(profile, menu, operation, value);
    const next = await listChats(
      profile,
      drafts.has(mainThread) && !(operation === 'delete' && menu.thread === mainThread),
    );
    setRows(next);
    options(null);
    if (operation === 'delete') {
      discard(menu.thread);
      if (menu.thread === thread) select(next[0]?.thread || mainThread, true);
    }
  }
  async function download() {
    const chat = await loadChat(profile, menu.thread);
    if (!chat) throw Error('Чат удалён в другом окне.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([transcript(chat.title, profile.name, chat.messages)], { type: 'text/plain;charset=utf-8' }),
    );
    a.download = 'Chinazes - ' + chat.title.replace(/[\\/:*?"<>|]/g, '_') + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  const matches = findThreads(rows || [], term);
  return (
    <section className="ch-library" aria-label="История чатов">
      <header>
        <div>
          <h2>История чатов</h2>
          <p>
            {profile.name} · {project}
          </p>
        </div>
        <button
          className="ch-new"
          disabled={working}
          onClick={() => run(async () => select(await createChat(profile)))}
        >
          <SymbolIcon name="add" />
          Новый чат
        </button>
      </header>
      <label className="ch-filter">
        <SymbolIcon name="search" />
        <input
          aria-label="Поиск по чатам"
          placeholder="Найти название или сообщение"
          value={term}
          onChange={(e) => {
            filter(e.target.value);
            options(null);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="ch-scroll">
        {!rows ? (
          <p>Загрузка…</p>
        ) : !matches.length ? (
          <div className="ch-empty">
            <SymbolIcon name="history" />
            <b>{term ? 'Ничего не найдено' : 'Здесь появятся твои чаты'}</b>
            <p>
              {term
                ? 'Попробуй другое слово.'
                : 'После первого ответа переписка сохранится на этом устройстве.'}
            </p>
            <button className="ai-chip" onClick={term ? () => filter('') : close}>
              {term ? 'Сбросить поиск' : 'В чат'}
            </button>
          </div>
        ) : (
          matches.map((row, i) => (
            <React.Fragment key={row.thread}>
              {(!i || !!row.pinned !== !!matches[i - 1].pinned) && (
                <h3>{row.pinned ? 'Закреплённые' : 'Недавние'}</h3>
              )}
              <article data-current={row.thread === thread} className="ch-item">
                <div className="ch-line">
                  <button disabled={working} className="ch-pick" onClick={() => select(row.thread)}>
                    <span>
                      {row.pinned && <SymbolIcon name="pin" />}
                      <b>{row.title}</b>
                    </span>
                    <small>
                      {drafts.has(row.thread)
                        ? 'Черновик · ' + (drafts.get(row.thread).text || 'Изображение')
                        : row.excerpt || 'Пока нет сообщений'}
                    </small>
                    <em>
                      {dateLabel(row.updated)} · Сообщений {row.count}
                      {row.thread === thread ? ' · Открыт' : ''}
                    </em>
                  </button>
                  <button
                    disabled={working}
                    className="ch-more"
                    aria-label={'Действия · ' + row.title}
                    aria-expanded={menu?.thread === row.thread}
                    onClick={() => options(menu?.thread === row.thread ? null : row)}
                  >
                    <SymbolIcon name="more" />
                  </button>
                </div>
                {menu?.thread === row.thread && (
                  <fieldset disabled={working} className="ch-actions">
                    {mode === 'rename' ? (
                      <>
                        <input
                          autoFocus
                          aria-label="Название чата"
                          value={name}
                          maxLength={80}
                          onChange={(e) => rename(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && name.trim()) run(() => save('rename', name));
                            if (e.key === 'Escape') options(null);
                          }}
                        />
                        <button
                          className="ch-confirm"
                          disabled={!name.trim()}
                          onClick={() => run(() => save('rename', name))}
                        >
                          Сохранить
                        </button>
                      </>
                    ) : mode === 'delete' ? (
                      <>
                        <p>
                          Удалить чат вместе с перепиской и вложениями? Память ассистента сохранится. Отменить
                          удаление нельзя.
                        </p>
                        <button className="ch-danger ch-confirm" onClick={() => run(() => save('delete'))}>
                          Да, удалить
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="ch-pin" onClick={() => run(() => save('pin', !row.pinned))}>
                          {row.pinned ? 'Открепить' : 'Закрепить'}
                        </button>
                        <button className="ch-rename" onClick={() => edit('rename')}>
                          Переименовать
                        </button>
                        <button
                          className="ch-export"
                          title="Сохранить текст без изображений"
                          onClick={() => run(download)}
                        >
                          Сохранить TXT
                        </button>
                        <button className="ch-danger" onClick={() => edit('delete')}>
                          Удалить
                        </button>
                      </>
                    )}
                    {mode && <button onClick={() => options(null)}>Отмена</button>}
                  </fieldset>
                )}
              </article>
            </React.Fragment>
          ))
        )}
      </div>
      <footer>
        <SymbolIcon name="check" />
        Автосохранение на этом устройстве
      </footer>
    </section>
  );
}
