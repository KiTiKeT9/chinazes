import React, { useState, useEffect, useRef } from 'react';
import { serviceOf } from '../panes.js';
import { useHub } from '../hub.js';
import { BrandIcon } from './Icons.jsx';
import { aliases } from './assistantActions.mjs';
import {launchGame} from './gameSessions';

const norm = (s) =>
  (s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, '');
export default function QuickFind({
  services,
  panes,
  registry,
  views,
  open,
  visit,
  settings,
  assistant,
  restore,
  canRestore,
  features,
  close,
}) {
  const [term, input] = useState('');
  const [index, highlight] = useState(0);
  const [apps, loaded] = useState([]);
  const [error, fail] = useState('');
  const list = useRef(null);
  const selecting = useRef(false);
  useEffect(() => {
    if (!features.apps) return;
    let gone = false;
    window.chinazes?.apps
      ?.list?.()
      .then((cache) => {
        if (!gone) loaded(cache?.apps || []);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [features.apps]);
  const rows = [];
  const add = (kind, label, run, svc, extra = '') => rows.push({ kind, label, run, svc, extra });
  if (canRestore) add('Действие', 'Вернуть закрытую вкладку', restore, null, 'Ctrl Shift T');
  services.forEach((s) =>
    add(
      'Приложение',
      s.name,
      (split) => open(s.id, { split }),
      s,
      [s.id, ...Object.keys(aliases).filter((a) => aliases[a] === s.id)].join(' '),
    ),
  );
  const {streamer} = useHub();
  for (const slot of streamer ? [] : panes.mounted) {
    const s = services.find((s) => s.id === serviceOf(slot));
    if (!s || s.virtual) continue;
    const group = registry.current.get(slot);
    if (group)
      for (const tab of group.tabs)
        add(
          'Вкладка · ' + s.name,
          tab.title || s.name,
          () => {
            visit(slot);
            group.activate(tab.id);
          },
          s,
          tab.url,
        );
    else {
      let title = '',
        url = '';
      try {
        title = views.current[slot]?.getTitle();
        url = views.current[slot]?.getURL();
      } catch {}
      add('Вкладка · ' + s.name, title || s.name, () => visit(slot), s, url);
    }
  }
  for (const [key, label] of Object.entries({
    appearance: 'Оформление и фон',
    services: 'Приложения',
    connection: 'Подключение',
    plugins: 'Плагины',
    dock: 'Панель приложений',
  }))
    add('Настройки', label, () => settings(key));
  if (features.ai && !streamer) {
    add('Чез', 'Открыть чат', () => assistant(''));
    for (const prompt of [
      'Поменяй окна местами',
      'Открой YouTube слева и Telegram справа 70 на 30',
      'Таймер на 15 минут',
      'Создай заметку: ',
    ])
      add('Команда Чез', prompt, () => assistant(prompt));
    if (term.trim()) add('Спросить Чез', term.trim(), () => assistant(term.trim()));
  }
  for (const game of apps)
    add(
      'Игра или программа',
      game.name,
      async () => {
        if (!(await launchGame(game.id))) throw Error();
      },
      null,
      (game.aliases || []).join(' '),
    );
  const q = norm(term);
  const matches = rows
    .filter((r) => norm([r.kind, r.label, r.extra].join(' ')).includes(q))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 100);
  function score(r) {
    if (r.kind === 'Спросить Чез') return -1;
    if (!q) return 0;
    return norm(r.label) === q ? 3 : norm(r.label).startsWith(q) ? 2 : 1;
  }
  const current = Math.min(index, matches.length - 1);
  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current, term]);
  async function select(row, split) {
    if (!row || selecting.current) return;
    selecting.current = true;
    try {
      await row.run(split);
      close();
    } catch {
      selecting.current = false;
      fail('Не удалось открыть. Проверь доступность приложения.');
    }
  }
  return (
    <div
      className="quick-shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="quick-find"
        role="dialog"
        aria-label="Поиск в Chinazes"
        aria-modal="true"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            list.current?.previousElementSibling?.focus();
          }
          if (e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
            e.preventDefault();
            select(matches[current], e.shiftKey);
          }
          if (matches.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            highlight((current + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
          }
        }}
      >
        <input
          autoFocus
          aria-label="Поиск"
          placeholder="Вкладки, приложения, игры, настройки и Чез"
          value={term}
          onChange={(e) => {
            input(e.target.value);
            highlight(0);
            fail('');
          }}
        />
        <div ref={list}>
          {matches.map((r, i) => (
            <button key={i} tabIndex={-1} data-current={i === current} onClick={(e) => select(r, e.shiftKey)}>
              <span style={{ color: r.svc?.accent }}>
                {r.svc?.iconUrl ? (
                  <img alt="" src={r.svc.iconUrl} />
                ) : r.svc ? (
                  <BrandIcon id={r.svc.icon} />
                ) : (
                  '✦'
                )}
              </span>
              <b>{r.label}</b>
              <small>{r.kind}</small>
            </button>
          ))}
          {!matches.length && <p>Ничего не найдено</p>}
        </div>
        <footer>{error || '↑ ↓ Выбор　 Enter Открыть　 Shift + Enter Открыть рядом　 Esc Закрыть'}</footer>
      </section>
    </div>
  );
}
