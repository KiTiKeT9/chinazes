import test from 'node:test';
import { buildMessages } from './src/renderer/components/chezCommands.mjs';
test('Отключение зрения исключает прошлые вложения из контекста', () => {
  const history = [
    { role: 'user', content: [{ type: 'image_url', image_url: { url: 'private-photo' } }] },
    { role: 'user', content: 'текст' },
  ];
  const { request } = buildMessages('роль', history, 'ответ', [], false, false);
  assert.doesNotMatch(JSON.stringify(request), /private-photo/);
  assert.equal(request[1].content, 'текст');
});
import assert from 'node:assert/strict';
import { character, quiet, idleReaction, conversationStarter } from './src/renderer/components/character.mjs';
import {
  permission,
  allowed,
  requireSkills,
  stepSkills,
  parseRecipe,
  suggestion,
  transferFacts,
  readDocument,
} from './src/renderer/components/studioPolicy.mjs';
import { firstProfile, newProfile, saveFact, systemPrompt } from './src/renderer/components/assistants.mjs';
import { planActions } from './src/renderer/components/assistantActions.mjs';

test('Тихие часы через полночь, привычки и сон', () => {
  const cfg = character(firstProfile()),
    now = (h) => new Date(2026, 11, 1, h, 0);
  assert.equal(cfg.interval, 0);
  assert.ok(quiet(now(23), cfg));
  assert.ok(quiet(now(8), cfg));
  assert.ok(!quiet(now(9), cfg));
  assert.ok(!quiet(now(9), { quietStart: '08:00', quietEnd: '08:00' }));
  assert.equal(idleReaction(cfg, 90), 'sleep');
  assert.equal(idleReaction({ ...cfg, sleep: false, personality: 'lively' }, 120, 0), 'jump');
  assert.notEqual(conversationStarter(cfg, 0), conversationStarter(cfg, 1));
});
test('Доступы профилей независимы, запрет одного шага блокирует весь план', () => {
  const profile = firstProfile();
  assert.ok(!allowed(profile, 'scripts'));
  assert.ok(!allowed(profile, 'search'));
  const denied = permission(profile, 'notes', false);
  const required = stepSkills(planActions('Таймер на 25 минут и создай заметку: текст', [], true));
  assert.deepEqual(required, ['controls', 'notes']);
  requireSkills(profile, required);
  assert.throws(() => requireSkills(denied, required));
  assert.throws(() => requireSkills(profile, ['unknown']));
  assert.equal(permission(profile, 'memory', false).memory, false);
});
test('Формат сценариев принимает только ограниченные команды', () => {
  const input = { version: 1, name: 'Работа', steps: ['Таймер на 5 минут'] };
  assert.deepEqual(parseRecipe(JSON.stringify(input)), input);
  for (const patch of [
    { steps: [] },
    { script: 'x' },
    { steps: ['текст'] },
    { steps: Array(9).fill('таймер на час') },
    { version: 2 },
  ])
    assert.throws(() => parseRecipe(JSON.stringify({ ...input, ...patch })));
});
test('Копирование выборочное, без дубликатов и потери локальной метки', () => {
  const source = saveFact({ ...firstProfile(), provider: 'lmstudio', project: 'a' }, 'Локальный факт');
  const target = newProfile(1);
  const ids = source.facts.map((f) => f.id);
  const dest = transferFacts(source, target, ids, 'b');
  assert.ok(dest.facts[0].device);
  assert.notEqual(dest.facts[0].id, ids[0]);
  assert.doesNotMatch(systemPrompt({ ...dest, project: 'b' }, '', ''), /Локальный факт/);
  assert.throws(() => transferFacts({ ...source, project: 'b' }, target, ids, 'b'));
  assert.throws(() => transferFacts(source, dest, ids, 'b'));
  assert.equal(target.facts.length, 0);
});
test('Ограничение документов и подсказки по интересам', () => {
  assert.equal(suggestion('Я люблю джаз.'), 'Я люблю джаз');
  assert.equal(suggestion('Я люблю пароль 123456'), '');
  assert.equal(readDocument('file.md', 'запись'), 'запись');
  assert.throws(() => readDocument('file.pdf', 'данные'));
  assert.throws(() => readDocument('file.csv', 'x'.repeat(24001)));
});
