import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mainThread,
  chatKey,
  indexKey,
  describe,
  findThreads,
  transcript,
} from './src/renderer/components/chatHistory.mjs';
import { ZapretEngine } from './src/main/engines/zapret.js';

test('Первый диалог сохраняет старый ключ, остальные изолированы по проекту и профилю', () => {
  const profile = { id: 'p', project: 'a' };
  assert.deepEqual(chatKey(profile, mainThread), ['p', 'a']);
  assert.notDeepEqual(indexKey(profile, 'x'), chatKey(profile, 'x'));
  for (const other of [
    { ...profile, id: 'q' },
    { ...profile, project: 'b' },
  ])
    assert.notDeepEqual(chatKey(profile, 'x'), chatKey(other, 'x'));
});
test('Поиск в старых сообщениях, сортировка и экспорт без двоичных данных', () => {
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: 'Тема' },
        { type: 'image_url', image_url: { url: 'private-binary' } },
      ],
    },
    ...Array.from({ length: 210 }, (_, i) => ({ role: 'assistant', content: 'Реплика ' + i })),
  ];
  const first = describe('a', { messages, revision: 1 }, { updated: 1, pinned: true });
  const second = describe('b', { messages: [], revision: 0 }, { updated: 100 });
  assert.equal(first.count, 211);
  assert.deepEqual(
    findThreads([second, first]).map((r) => r.thread),
    ['a', 'b'],
  );
  assert.deepEqual(
    findThreads([second, first], 'РЕПЛИКА 2').map((r) => r.thread),
    ['a'],
  );
  assert.doesNotMatch(JSON.stringify(first) + transcript(first.title, 'Чез', messages), /private-binary/);
  assert.match(transcript(first.title, 'Чез', messages), /Реплика 209/);
});
test('Окно Zapret само по себе не означает подключение', async () => {
  const engine = new ZapretEngine({});
  engine.detect = async () => ({ running: [{ name: 'Zapret.exe' }] });
  await assert.rejects(engine.start(), /рабочий процесс/);
  engine.detect = async () => ({ running: [{ name: 'winws2.exe' }] });
  assert.equal((await engine.start()).external, true);
  engine.detect = async () => ({ running: [] });
  await assert.rejects(engine.start(), /не обнаружил/);
});
