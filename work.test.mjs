import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  intent,
  selectExecutor,
  browserRequest,
  webAddress,
  lineChanges,
  extractCode,
} from './src/renderer/components/workPolicy.mjs';
const profile = { id: 'chez', name: 'Чез', provider: 'ollama', model: 'light' };
const coder = { id: 'code', name: 'Кодер', icon: '⌘', provider: 'lmstudio', model: 'coder' };
const observer = { id: 'artist', specialty: 'vision', provider: 'openai', model: 'eyes' };
const setup = {
  profile,
  rows: [profile, coder, observer],
  catalog: { ollama: { local: true }, lmstudio: { local: true }, openai: { vision: true, hasKey: true } },
  config: {},
};
test('Разделение обычного диалога, программирования и просмотра экрана', () => {
  assert.equal(intent('Привет, как дела?'), '');
  assert.equal(intent('Напиши функцию сортировки'), 'code');
  assert.equal(intent('Посмотри со мной демо экрана и опиши что видишь'), 'screen');
  assert.equal(intent('Что на экране?'), 'screen');
  assert.equal(intent('Что это?', true), 'vision');
  assert.equal(selectExecutor({ ...setup, task: 'code' })[0].id, 'code');
  assert.equal(selectExecutor({ ...setup, task: 'screen' })[0].id, 'artist');
  assert.equal(
    selectExecutor({ ...setup, task: 'code', profile: { ...profile, delegate: false } })[0].id,
    'chez',
  );
});
test('Зрение требует навыка, совместимой модели и настроенного провайдера', () => {
  const s = { ...setup, task: 'screen' };
  assert.equal(
    selectExecutor({ ...s, profile: { ...profile, imageModel: true }, rows: [coder] })[0].id,
    'chez',
  );
  assert.deepEqual(selectExecutor({ ...s, rows: [{ ...observer, imageModel: false }] }), []);
  assert.deepEqual(selectExecutor({ ...s, rows: [{ ...observer, skills: { vision: false } }] }), []);
  assert.deepEqual(
    selectExecutor({ ...s, catalog: { ...s.catalog, openai: { vision: true, hasKey: false } } }),
    [],
  );
  assert.throws(() => selectExecutor({ ...s, profile: { ...profile, skills: { vision: false } } }));
  assert.deepEqual(selectExecutor({ ...s, dot: true, rows: [] }), []);
});
test('Прежние правила моделей применяются для профиля по умолчанию', () => {
  const options = selectExecutor({
    ...setup,
    profile: { id: 'chez' },
    rows: [],
    task: 'screen',
    routing: { enabled: true, rules: { vision: { provider: 'openai', model: 'saved' } } },
  });
  assert.equal(options[0].model, 'saved');
  assert.equal(options[0].local, false);
});
test('Браузер принимает явные команды и проверяет адрес', () => {
  assert.equal(browserRequest('Обсудим браузер'), null);
  assert.equal(browserRequest('Открой в браузере example.org').address, 'example.org');
  assert.ok(browserRequest('Найди в интернете стандарт').search);
  assert.equal(webAddress('example.org'), 'https://example.org/');
  assert.throws(() => webAddress('file:///test'));
  assert.throws(() => webAddress('javascript:alert(1)'));
  assert.throws(() => webAddress('https://user:secret@example.org'));
});
test('Незавершённый блок кода, выбранный язык и разница версий', () => {
  const block = '\x60\x60\x60js\nlet a=1;';
  assert.equal(extractCode(block).name, 'example.js');
  assert.equal(extractCode(block).text, 'let a=1;');
  assert.equal(extractCode(block + '\n\x60\x60\x60\nГотово').text, 'let a=1;');
  assert.deepEqual(lineChanges('a\nb\nc', 'a\nd\nc'), ['- b', '+ d']);
  assert.deepEqual(lineChanges('a', 'a'), []);
});
