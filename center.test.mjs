import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assistantIntent,
  reminderTime,
  moodFor,
  researchLinks,
} from './src/renderer/components/labPolicy.mjs';
import { widgetGrid } from './src/renderer/components/widgetGrid.mjs';
test('Карточки занимают свободные ячейки и перестраиваются при сужении окна', () => {
  const sizes = {
    note: { cell: { row: 1, col: 2 }, width: 2 },
    clock: { cell: { row: 1, col: 3 } },
    player: { width: 3 },
  };
  const ids = ['note', 'clock', 'player'];
  for (const width of [220, 420, 740, 900, 1100]) {
    const { layout, columns } = widgetGrid(ids, sizes, width);
    const occupied = new Set();
    for (const { row, col, span } of Object.values(layout)) {
      assert.ok(col + span <= columns);
      for (let x = col; x < col + span; x++) {
        const slot = row * columns + x;
        assert.ok(!occupied.has(slot));
        occupied.add(slot);
      }
    }
    assert.equal(layout.player.span, columns);
    if (width >= 900) assert.equal(layout.note.col, 2);
  }
});
import web from './src/main/web-search.js';
test('Чез обрабатывает фрагменты и использует один набор результатов без повторной отправки запроса', async () => {
  const search = new web.WebSearch();
  let calls = 0;
  search.fetchText = async () => {
    calls++;
    return JSON.stringify({ results: [{ title: 'Пример', url: 'https://example.org' }] });
  };
  assert.match((await search.explicitSearch('тест')).summary, /Пример/);
  assert.equal(calls, 1);
  const rows = search.parseDuckDuckGoResults(
    '<a href="https://example.org/?x=1&amp;y=2" class="result__a">Игра <b>пример</b></a><a class="result__snippet" href="#1">Описание <em>игры</em></a>',
  );
  assert.deepEqual(rows, [
    {
      title: 'Игра пример',
      url: 'https://example.org/?x=1&y=2',
      snippet: 'Описание игры',
      source: 'DuckDuckGo',
    },
  ]);
});
import archive from './src/main/archive.js';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('./src/renderer/panes.js', import.meta.url));
const { paneSlots, panesReducer, initialPanes } = await import(
  'data:text/javascript;base64,' + source.toString('base64')
);
test('Панель возвращается на своё место при двух, трёх и четырёх окнах', () => {
  for (const count of [2, 3, 4]) {
    const slots = ['vk', 'browser', 'youtube', 'vk:copy'].slice(0, count);
    const start = panesReducer(initialPanes(null), { type: 'workspace', slots });
    for (const [index, slot] of slots.entries()) {
      const detached = panesReducer(start, { type: 'detach', slot });
      assert.ok(!detached.mounted.includes(slot));
      const restored = panesReducer(detached, { type: 'return', slot, index, before: index === 0 });
      assert.deepEqual(paneSlots(restored), slots);
      assert.equal(restored.mounted.length, count);
    }
    const swapped = panesReducer(start, { type: 'exchange', first: slots[0], second: slots.at(-1) });
    assert.equal(swapped.left, slots.at(-1));
    assert.deepEqual(swapped.mounted, start.mounted);
  }
});
test('Чез показывает нужную форму и не перехватывает обычные сообщения', () => {
  assert.deepEqual(assistantIntent('Чез, напомни мне через 15 минут чай'), {
    section: 'events',
    seed: 'через 15 минут чай',
  });
  for (const [text, mode] of [
    ['Перескажи это видео', 'video'],
    ['найди обзоры игр', 'search'],
    ['попроси кодера проверить страницу', 'team'],
    ['Запусти Steam и открой Telegram', 'launch'],
  ])
    assert.equal(assistantIntent(text)?.mode, mode);
  for (const text of [
    'Заметка: напомни мне про чай',
    'запусти Steam и открой Telegram справа',
    'Что нового?',
  ])
    assert.equal(assistantIntent(text), null);
  assert.equal(moodFor('Отлично, получилось!'), 1);
  assert.equal(moodFor('Возникла ошибка'), -1);
  assert.equal(moodFor('Ответ готов'), 0);
});
test('Напоминания используют местное время, включая смену года', () => {
  const now = new Date(2026, 11, 31, 23, 40).getTime();
  assert.deepEqual(reminderTime('через 25 минут включить музыку', now), {
    date: '2027-01-01T00:05',
    text: 'включить музыку',
  });
  assert.equal(reminderTime('чай через 2 часа', now).date, '2027-01-01T01:40');
  assert.equal(reminderTime('через 0 минут тест', now).date, undefined);
});
test('Поиск оставляет только пригодные ссылки с источниками', () => {
  const links = researchLinks([
    { url: '//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2F' },
    { url: 'file:///demo' },
    { url: 'javascript:void(0)' },
    { url: 'data:,test' },
    { url: 'https://id@example.org' },
    {},
  ]);
  assert.deepEqual(links, [{ title: 'example.org', url: 'https://example.org/', snippet: '' }]);
});
test('Копия читается со своим паролем, ошибки и повреждения обнаруживаются до импорта', async () => {
  const pass = 'проверка-конвертации';
  const content = { format: 1, data: { notes: ['Тестовая заметка №1'] } };
  const blob = await archive.seal(content, pass);
  assert.equal(blob.includes(content.data.notes[0]), false);
  assert.deepEqual(await archive.unseal(blob, pass), content);
  await assert.rejects(archive.unseal(blob, 'другой пароль'), /Неверный пароль/);
  blob[blob.length - 1] ^= 1;
  await assert.rejects(archive.unseal(blob, pass), /повреждённая/);
  await assert.rejects(archive.seal(content, 'short'), /10/);
  await assert.rejects(archive.unseal(Buffer.alloc(10), pass), /Неподдерживаемый/);
});
