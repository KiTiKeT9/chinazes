import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor, planActions } from './src/renderer/components/assistantActions.mjs';
const services = ['VK', 'YouTube', 'Spotify'].map((name) => ({ name, id: name.toLowerCase() }));
const plan = (text, launch = true) => planActions(text, services, launch);
test('Чез понимает численные и голосовые пропорции и не меняет текст заметки', () => {
  for (const ratio of ['70 на 30', 'семьдесят на тридцать', '70/30', '70:30']) {
    assert.equal(plan('Открой ВК слева и YouTube справа ' + ratio)[1].ratio, 0.7);
  }
  assert.throws(() => plan('Открой ВК слева и YouTube справа 80 на 90'));
  assert.throws(() => plan('Открой ВК слева и YouTube справа 70 на 30', false));
  assert.equal(plan('Расположи окна рядом 60 на 40')[0].ratio, 0.6);
  assert.equal(plan('Заметка: слева 70 на 30')[0].value, 'слева 70 на 30');
});
test('Чез открывает Лолку по русскому и английскому названию только из включённых приложений', () => {
  const apps = [...services, { id: 'lolka', name: 'Lolka' }];
  const open = planActions('Открой Lolka', apps, true);
  assert.equal(open[0].kind, 'open');
  assert.deepEqual(planActions('Открой Лолку', apps, true), open);
  assert.equal(plan('открой Лолку'), null);
});
const layout = (left, right, text) =>
  layoutFor(
    { left, right, mounted: [left, right].filter(Boolean) },
    plan(text),
    'row',
    (s) => s?.split('@')[0],
  );
test('Commands map to known services and bounded settings', () => {
  const steps = plan(
    'Чез, открой YouTube справа, ВК слева, громкость Spotify на 30% и отключи уведомления на час.',
  );
  assert.deepEqual(
    steps.map((s) => s.kind),
    ['open', 'open', 'mix', 'dnd'],
  );
  assert.equal(steps[2].patch.volume, 30);
  assert.equal(steps[3].ms, 3600000);
  assert.equal(plan('Поставь таймер на пять минут')[0].ms, 300000);
  assert.equal(plan('таймер 20с')[0].ms, 20000);
  assert.equal(plan('таймер на минуту')[0].ms, 60000);
  assert.equal(plan('таймер на двадцать пять минут')[0].ms, 1500000);
  assert.equal(plan('громкость ВК на тридцать пять процентов')[0].patch.volume, 35);
  assert.equal(plan('не беспокоить')[0].ms, 0);
  assert.equal(plan('Включи уведомления')[0].value, false);
});
test('Pane operations preserve live instances, even if the second one is requested first', () => {
  for (const left of [null, 'youtube', 'vk', 'spotify']) {
    assert.deepEqual(layout(left, null, 'Открой YouTube справа, ВК слева').slots, ['vk', 'youtube']);
  }
  assert.deepEqual(layout('vk@1', 'youtube@1', 'Поменяй панели местами, расположи окна друг над другом'), {
    slots: ['youtube@1', 'vk@1'],
    axis: 'column',
  });
  assert.deepEqual(layout('youtube@1', null, 'Открой ВК и YouTube').slots, ['vk', 'youtube@1']);
  assert.deepEqual(layout('vk', null, 'Открой ВК слева ВК справа').slots, ['vk', 'vk:copy']);
  assert.deepEqual(layout(null, null, 'Открой ютуб справа вк слева громкость вк 30 процентов').slots, [
    'vk',
    'youtube',
  ]);
  assert.throws(() => plan('Открой ВК слева и YouTube слева'));
  assert.throws(() => plan('Таймер на пять минут и таймер на час'));
});
test('Bad plans do not partially run and ordinary questions stay questions', () => {
  for (const text of [
    'Открой ВК, удали историю',
    'Громкость ВК 110%',
    'таймер на 0 минут',
    'таймер на 25 часов',
    'Открой ABC справа',
  ])
    assert.throws(() => plan(text));
  assert.throws(() => plan('Открой ВК', false));
  assert.equal(plan('Что такое таймер?'), null);
  assert.equal(plan('Поменяй стиль моего текста'), null);
  assert.throws(() => layout('vk', null, 'Поменяй панели местами'));
});
test('Notes keep following commands as literal text', () => {
  const steps = plan('Таймер на 5 минут и создай заметку: Купить молоко, открой YouTube и ВК!');
  assert.equal(steps.length, 2);
  assert.equal(steps[1].value, 'Купить молоко, открой YouTube и ВК!');
});
