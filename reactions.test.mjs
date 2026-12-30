import test from 'node:test';
import assert from 'node:assert/strict';
import { canInitiate, rhythm, rhythms, songKey, expressionFor } from './src/renderer/components/chezReactions.mjs';
import { character } from './src/renderer/components/character.mjs';

test('Инициативность учитывает тихие часы, стрим, старые настройки и режим «По запросу»', () => {
  const profile = character({ character: { music: false } });
  assert.equal(profile.emotions, true);
  assert.equal(profile.music, false);
  const at = hour => new Date(2026, 1, 1, hour, 0);
  assert.equal(rhythm({chezHints:false}), rhythms.normal);
  assert.equal(rhythm({chezInitiative:'__proto__'}), rhythms.normal);
  assert.ok(rhythms.calm.hints > rhythms.normal.hints && rhythms.normal.hints > rhythms.lively.hints);
  assert.ok(rhythms.calm.music > rhythms.normal.music && rhythms.normal.music > rhythms.lively.music);
  for (const prefs of [{dnd:true}, {streamer:true}, {chezInitiative:'off'}])
    assert.equal(canInitiate(prefs, profile, at(14)), false);
  assert.equal(canInitiate({}, profile, at(22)), false);
  assert.equal(canInitiate({}, profile, at(8)), false);
  assert.equal(canInitiate({}, profile, at(9)), true);
});

test('Жесты учитывают отрицание, приветствие, благодарность и вопросы', () => {
  for (const [text, expected] of [
    ['Чез, привет!', 'wave'], ['Приветка', ''], ['Почему?', 'curious'], ['ура', 'joy'],
    ['Всё получилось', 'joy'], ['Не получилось 😢', 'support'], ['Спасибо 😊', 'bow'],
    ['Сейчас трудно', 'support'], ['Температура', ''], ['Ладно', '']
  ]) assert.equal(expressionFor(text), expected, text);
  assert.equal(expressionFor('Спасибо', true), 'joy');
  assert.equal(expressionFor('Помочь?', true), '');
});

const track = {kind:'audio', trackSerial:1, duration:90, volume:0.2, paused:false};
const mix = {volume:25, muted:false};
const audio = {playing:['vk'], quiet:[], calls:[]};

test('Только играющее аудио в микшере, без видео, коротких сигналов и звонков', () => {
  for (const change of [{kind:'video'}, {duration:1}, {paused:true}, {muted:true}, {volume:0}])
    assert.equal(songKey('vk', {...track,...change}, mix, audio), '');
  for (const change of [{muted:true}, {volume:0}])
    assert.equal(songKey('vk', track, {...mix,...change}, audio), '');
  for (const change of [{playing:[]}, {calls:['discord']}, {quiet:['vk']}])
    assert.equal(songKey('vk', track, mix, {...audio,...change}), '');
  assert.equal(songKey('other', track, mix, {...audio, playing:['other']}), '');
  assert.ok(songKey('other', {...track, hasMetadata:true}, mix, {...audio, playing:['other']}));
  assert.ok(songKey('vk', {...track, live:true, duration:0}, mix, audio));
});

test('Громкость, прогресс и заголовок вкладки не меняют идентификатор трека', () => {
  const key = patch => songKey('vk', {...track,...patch}, mix, audio);
  assert.ok(key({}));
  assert.equal(key({}), key({volume:0.32, title:'(1) VK', currentTime:23}));
  assert.notEqual(key({}), key({trackSerial:2}));
  assert.notEqual(key({hasMetadata:true,title:'A'}), key({hasMetadata:true,title:'B'}));
  assert.notEqual(key({publicId:'a'}), key({publicId:'b'}));
  const id = 'yamusic-acct-' + 'f'.repeat(32);
  assert.ok(songKey(id, track, mix, {...audio, playing:[id]}));
});
