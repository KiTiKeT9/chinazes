import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import NoteCard, { IconButton, Glyph, NotebookArt } from './NoteCard.jsx';
import './notes.css';

const gridKey = 'chinazes:notes-grid';
const api = window.chinazes?.notes;
function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.readAsDataURL(file);
  });
}

export default function NotesPanel({ open, onClose, allowAI = true }) {
  const [notes, setNotes] = useState(null);
  const [cats, setCats] = useState([]);
  const [activeCat, select] = useState(null);
  const [manager, manage] = useState(false);
  const [grid, view] = useState(() => localStorage.getItem(gridKey) === '1');
  const [search, find] = useState('');
  const [text, write] = useState('');
  const [hover, highlight] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [message, notify] = useState('');
  const file = useRef(null),
    list = useRef(null),
    panel = useRef(null);
  const drag = useRef(0),
    locked = useRef(false),
    scroll = useRef(null);
  const filter = search.trim().toLowerCase();
  const shown = (notes || []).filter(
    (n) =>
      (!activeCat || activeCat === n.category) &&
      (!filter || [n.label, n.text].some((v) => v?.toLowerCase().includes(filter))),
  );
  const reload = useCallback(async () => {
    try {
      const [items, categories] = await Promise.all([api.list(), api.getCategories()]);
      setNotes(items);
      setCats(categories);
      select((c) => (categories.includes(c) ? c : null));
    } catch {
      warn('Не удалось загрузить заметки.');
    }
  }, []);
  const perform = useCallback(async (fn, success) => {
    warn('');
    notify('');
    try {
      await fn();
      if (success) notify(success);
      return true;
    } catch {
      warn('Не удалось выполнить действие. Попробуй ещё раз.');
      return false;
    }
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => notify(''), 2000);
    return () => clearTimeout(t);
  }, [message]);
  useEffect(() => {
    if (!open) {
      drag.current = 0;
      highlight(false);
      manage(false);
      return;
    }
    reload();
    function onProgress(p) {
      if (p.phase === 'done') reload();
    }
    const off = api?.onDownloadProgress?.(onProgress);
    window.addEventListener('chinazes:notes-changed', reload);
    return () => {
      off?.();
      window.removeEventListener('chinazes:notes-changed', reload);
    };
  }, [open, reload]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (panel.current && !panel.current.contains(e.target)) onClose();
    };
    document.addEventListener('mousedown', outside, true);
    return () => document.removeEventListener('mousedown', outside, true);
  }, [open, onClose]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [search, activeCat]);
  const add = useCallback(
    async (files, value, clearDraft = false) => {
      if (locked.current || (!files.length && !value?.trim())) return;
      locked.current = true;
      wait(true);
      warn('');
      notify('');
      const category = (kind) => activeCat || (cats.includes(kind) ? kind : undefined);
      let added = 0;
      try {
        if (files.length) {
          for (const f of files) {
            const kind = f.type.startsWith('image/')
              ? 'Фото'
              : f.type.startsWith('video/')
                ? 'Видео'
                : 'Разное';
            await api.add({
              name: f.name,
              mime: f.type,
              dataBase64: await fileData(f),
              category: category(kind),
            });
            added++;
          }
        } else {
          await api.add({
            text: value.trim(),
            category: category(/https?:\/\//i.test(value) ? 'Ссылки' : 'Разное'),
          });
          if (clearDraft) write('');
          added++;
        }
      } catch {
        warn(
          files.length
            ? 'Не удалось добавить файл. Проверь, доступен ли он.'
            : 'Не удалось сохранить заметку. Текст остался в поле ввода.',
        );
      } finally {
        if (added) {
          await reload();
          find('');
          if (list.current) list.current.scrollTop = 0;
        }
        wait(false);
        locked.current = false;
      }
    },
    [activeCat, cats, reload],
  );
  useEffect(() => {
    if (!open) return;
    function paste(e) {
      if (e.defaultPrevented || panel.current?.querySelector('dialog[open]')) return;
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) {
        e.preventDefault();
        add(files);
        return;
      }
      // Native paste in a draft, search or editor must not also create a second note.
      if (e.target.closest?.('textarea,input,[contenteditable=true]')) return;
      const value = e.clipboardData?.getData('text/plain');
      if (value?.trim() && !locked.current) {
        e.preventDefault();
        add([], value);
      }
    }
    function escape(e) {
      if (e.key !== 'Escape' || e.defaultPrevented || panel.current?.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (manager) manage(false);
      else if (search) find('');
      else onClose();
    }
    document.addEventListener('paste', paste);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('paste', paste);
      document.removeEventListener('keydown', escape);
    };
  }, [open, add, manager, search, onClose]);
  function save() {
    add([], text, true);
  }
  function switchView(next) {
    view(next);
    try {
      localStorage.setItem(gridKey, next ? '1' : '0');
    } catch {}
  }
  function reset() {
    select(null);
    find('');
  }
  function startScroll(e) {
    if (e.button !== 1 || e.target.closest('button,input,video,audio')) return;
    scroll.current = { y: e.clientY, top: e.currentTarget.scrollTop };
    e.preventDefault();
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="notes-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.17 }}
        >
          <motion.aside
            className="notes-panel"
            ref={panel}
            aria-label="Заметки"
            initial={{ x: '105%' }}
            animate={{ x: 0 }}
            exit={{ x: '105%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            onDragEnter={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                drag.current++;
                highlight(true);
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) e.preventDefault();
            }}
            onDragLeave={() => {
              drag.current = Math.max(0, drag.current - 1);
              if (!drag.current) highlight(false);
            }}
            onDrop={(e) => {
              const files = [...e.dataTransfer.files];
              highlight(false);
              drag.current = 0;
              if (files.length) {
                e.preventDefault();
                add(files);
              }
            }}
          >
            <header className="nt-head">
              <span className="nt-logo">
                <Glyph name="note" size={21} />
              </span>
              <h2>Заметки</h2>
              {notes && <span className="nt-count">{notes.length}</span>}
              <span className="nt-spacer" />
              <div className="nt-views">
                <IconButton
                  name="list"
                  label="Список"
                  aria-pressed={!grid}
                  onClick={() => switchView(false)}
                />
                <IconButton name="grid" label="Сетка" aria-pressed={grid} onClick={() => switchView(true)} />
              </div>
              <IconButton name="close" label="Закрыть заметки" onClick={onClose} />
            </header>
            <div className="nt-controls">
              <div className="nt-compose">
                <textarea
                  rows={2}
                  aria-label="Новая заметка"
                  value={text}
                  placeholder="Запиши мысль или вставь ссылку…"
                  readOnly={busy}
                  onChange={(e) => write(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      save();
                    }
                  }}
                />
                <div className="nt-bar">
                  <input
                    hidden
                    type="file"
                    ref={file}
                    multiple
                    accept="image/*,video/*,audio/*"
                    onChange={(e) => {
                      const files = [...e.target.files];
                      e.target.value = '';
                      add(files);
                    }}
                  />
                  <button
                    className="nt-attach"
                    title="Выбрать фото, видео или аудио"
                    disabled={busy}
                    onClick={() => file.current.click()}
                  >
                    <Glyph name="clip" />
                    Прикрепить
                  </button>
                  <span className="nt-spacer" />
                  <button
                    className="nt-save"
                    disabled={!text.trim() || busy}
                    onClick={save}
                    title="Enter сохраняет, Shift + Enter переносит строку"
                  >
                    {busy ? 'Сохраняю…' : 'Сохранить'}
                    <Glyph name="enter" size={15} />
                  </button>
                </div>
              </div>
              <div className="nt-search">
                <Glyph name="search" size={18} />
                <input
                  aria-label="Поиск по заметкам"
                  placeholder="Поиск по заметкам"
                  value={search}
                  onChange={(e) => find(e.target.value)}
                />
                {search && <IconButton label="Очистить поиск" name="close" onClick={() => find('')} />}
              </div>
              <div className="nt-filters">
                <nav
                  className="nt-tabs"
                  aria-label="Категории заметок"
                  onWheel={(e) => {
                    if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
                  }}
                >
                  {[null, ...cats].map((c) => (
                    <button
                      key={c || ''}
                      aria-pressed={activeCat === c}
                      title={c || 'Все заметки'}
                      onClick={(e) => {
                        select(c);
                        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                      }}
                    >
                      {c || 'Все'}
                    </button>
                  ))}
                </nav>
                <IconButton
                  label="Управление категориями"
                  name="sliders"
                  aria-expanded={manager}
                  onClick={() => manage(!manager)}
                />
              </div>
              {manager && (
                <Categories cats={cats} perform={perform} reload={reload} done={() => manage(false)} />
              )}
            </div>
            {error && (
              <div className="nt-error" role="alert">
                {error}
                <IconButton name="close" label="Скрыть ошибку" onClick={() => warn('')} />
              </div>
            )}
            <div
              className="notes-list"
              ref={list}
              data-grid={grid && shown.length > 0}
              onMouseDown={startScroll}
              onMouseMove={(e) => {
                if (scroll.current)
                  e.currentTarget.scrollTop = scroll.current.top + scroll.current.y - e.clientY;
              }}
              onMouseLeave={() => (scroll.current = null)}
              onMouseUp={() => (scroll.current = null)}
            >
              {!notes ? (
                <div className="nt-empty">{!error && 'Загружаю заметки…'}</div>
              ) : !shown.length ? (
                <div className="nt-empty">
                  <NotebookArt />
                  <strong>
                    {filter
                      ? 'Ничего не найдено'
                      : activeCat
                        ? 'В категории пока пусто'
                        : 'Здесь будут твои заметки'}
                  </strong>
                  {filter || activeCat ? (
                    <button onClick={reset}>Показать все заметки</button>
                  ) : (
                    <p>
                      Перетащи сюда файл или вставь его
                      <br />
                      из буфера с помощью <kbd>Ctrl</kbd> + <kbd>V</kbd>
                    </p>
                  )}
                </div>
              ) : (
                shown.map((n) => (
                  <NoteCard
                    key={n.id}
                    grid={grid}
                    note={n}
                    categories={cats}
                    perform={perform}
                    reload={reload}
                    allowAI={allowAI}
                  />
                ))
              )}
            </div>
            {message && (
              <div className="nt-toast" role="status">
                <Glyph name="check" />
                {message}
              </div>
            )}
            {hover && (
              <div className="nt-drop">
                <Glyph name="clip" size={30} />
                Отпусти файл, чтобы сохранить
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
function Categories({ cats, perform, reload, done }) {
  const [name, write] = useState(''),
    [selected, choose] = useState('');
  const clean = name.trim();
  const exists = cats.some((c) => c.toLowerCase() === clean.toLowerCase());
  function update(fn) {
    perform(async () => {
      if (!(await fn())) throw Error();
      await reload();
      write('');
      choose('');
    });
  }
  return (
    <section className="nt-manager">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (clean && !exists) update(() => api.addCategory(clean));
        }}
      >
        <input
          aria-label="Новая категория"
          value={name}
          placeholder="Новая категория"
          onChange={(e) => write(e.target.value)}
          maxLength={60}
        />
        <IconButton
          name="plus"
          label="Добавить категорию"
          disabled={!clean || exists}
          onClick={() => update(() => api.addCategory(clean))}
        />
        <button type="button" onClick={done}>
          Готово
        </button>
      </form>
      {exists && <small>Такая категория уже есть</small>}
      {selected ? (
        <div className="nt-subrow">
          <span>Убрать «{selected}»? Заметки останутся.</span>
          <button onClick={() => choose('')}>Отмена</button>
          <button className="nt-danger" onClick={() => update(() => api.removeCategory(selected))}>
            Убрать
          </button>
        </div>
      ) : (
        <div className="nt-subrow">
          {cats.map((c) => (
            <button key={c} onClick={() => choose(c)} title={'Убрать категорию «' + c + '»'}>
              {c}
              <Glyph name="close" size={14} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
