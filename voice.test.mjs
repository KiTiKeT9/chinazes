import test from 'node:test';
import assert from 'node:assert/strict';
import { wakeInput, isStop, voiceStatus, cloudRequest, phraseTone } from './src/renderer/components/voicePolicy.mjs';
import { firstProfile, saveFact, systemPrompt, targetFor } from './src/renderer/components/assistants.mjs';
import { buildMessages } from './src/renderer/components/chezCommands.mjs';

test('У вопроса есть пауза, сообщение об ошибке звучит спокойнее', () => {
  assert.ok(phraseTone('Включить?').pause > phraseTone('Готово.').pause);
  assert.ok(phraseTone('Не удалось!').pace < phraseTone('Отлично!').pace);
  assert.equal(phraseTone('Обычная фраза.').pitch, 1);
});

test('Активация только в начале фразы и по целым словам', () => {
  assert.equal(wakeInput('слушайте', 'слушай'), null);
  assert.equal(wakeInput('просто слушай музыку', 'слушай'), null);
  assert.equal(wakeInput('ЭЙ, Алёна!', 'эй алена'), '');
  assert.equal(wakeInput('Эй Алёна, который час?', 'эй алена'), 'который час');
  assert.equal(wakeInput('как дела', 'эй алена', true), 'как дела');
  assert.equal(wakeInput('как дела', ''), 'как дела');
});
test('Команда прерывания и индикация микрофона', () => {
  for (const line of ['стоп', 'замолчи', 'хватит', 'слушай стоп']) assert.ok(isStop(line, 'слушай'));
  for (const line of ['стопка', 'поставь на стоп', 'хватит времени']) assert.ok(!isStop(line, 'слушай'));
  const mic = { enabled: true, listening: true, wake: 'слушай' };
  assert.equal(voiceStatus(mic, false), 'Жду «слушай»');
  assert.equal(voiceStatus({ ...mic, armed: true }, false), 'Говори, я слушаю…');
  assert.equal(voiceStatus({ ...mic, speaking: true }, false), 'Отвечаю…');
});
test('Локальные воспоминания и переписка остаются локальными при смене модели', () => {
  const local = saveFact({ ...firstProfile(), provider: 'lmstudio', model: 'qwen' }, 'секрет');
  assert.deepEqual(targetFor(local, { provider: 'groq' }), { provider: 'lmstudio', model: 'qwen' });
  assert.match(systemPrompt(local, '', 'проверка'), /секрет/);
  const remote = saveFact({ ...local, provider: '' }, 'секрет 2', local.facts[0].id);
  assert.doesNotMatch(systemPrompt(remote, '', 'проверка'), /секрет/);
  const history = [
    { role: 'user', content: 'локальное', device: true },
    { role: 'assistant', content: 'разовое', local: true },
  ];
  assert.equal(buildMessages('', history, 'вопрос', []).request.length, 2);
  assert.deepEqual(buildMessages('', history, 'вопрос', [], true).request.slice(1, -1), [
    { role: 'user', content: 'локальное' },
  ]);
});
test('Разовый запрос содержит только подтверждённый текст', () => {
  assert.throws(() => cloudRequest('текст', { provider: 'ollama', model: 'local' }));
  assert.throws(() => cloudRequest(' ', { provider: 'groq', model: 'example' }));
  assert.deepEqual(
    cloudRequest(' вопрос ', { provider: 'groq', model: 'example', apiKey: 'unused', history: ['private'] }),
    {
      provider: 'groq',
      model: 'example',
      skipCompression: true,
      messages: [{ role: 'user', content: 'вопрос' }],
    },
  );
});
