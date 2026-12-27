import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ButtonStyle, MessageFlags, MessageType, PermissionsBitField } from 'discord.js';
import { ChezChat } from '../src/chat.js';
import { factFrom, Notes } from '../src/memory.js';
import { WebResearch } from '../src/web-search.js';

const who = { userId: '12', guildId: '23', channelId: '34' };
const bot = { id: '45', bot: true };

function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'chez-chat-'));
  const notes = new Notes(folder);
  const calls = [], sent = [], cache = new Map();
  const brain = { ask: async m => { calls.push(m); return 'Привет @everyone'; }, close: async () => {} };
  const queries = [];
  const search = new WebResearch({ searchWithUrls: async q => {
    queries.push(q);
    return [{ title: 'Про космос', url: 'https://example.org/space' }];
  } }, async url => ({ url: url.href, plain: true, text: 'Марс — четвёртая планета от Солнца. Текст страницы не нужно сохранять на диск.' }));
  const chat = new ChezChat({ user: bot }, { notes, brain, search });
  t.after(async () => { await chat.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  const channel = { messages: { cache }, sendTyping: async () => {}, isThread: () => false };
  const post = async payload => {
    const response = { id: String(sent.length + 101), author: bot, channelId: who.channelId, ...payload };
    sent.push(response);
    cache.set(response.id, response);
    return response;
  };
  const message = (content, extra = {}) => chat.message({
    ...who, channel, type: MessageType.Default, author: { id: who.userId }, content, reply: post, ...extra,
  });
  const button = (action, extra = {}) => chat.interaction({
    ...who, channel, user: { id: who.userId }, message: sent[0], memberPermissions: new PermissionsBitField(['SendMessages']),
    isButton: () => true, isModalSubmit: () => false, customId: 'chez:' + action, reply: post, update: post, ...extra,
  });
  return { chat, message, calls, sent, notes, button, post, brain, queries, channel };
}

test('only direct mentions and native replies to Chez enter the chat', async t => {
  const { message, calls, sent, notes } = fixture(t);
  for (const extra of [{ author: bot }, { webhookId: '99' }, { guildId: null }, { type: MessageType.UserJoin }]) {
    assert.equal(await message('<@45> я люблю кошек', extra), false);
  }
  await message('я люблю кошек');
  await message('<@99> я люблю кошек');
  await message('а ещё?', { type: MessageType.Reply, mentions: { repliedUser: { id: '67' } }, reference: { messageId: '90' } });
  assert.equal(calls.length, 0);
  assert.equal(fs.existsSync(notes.file(who)), false);
  await message('<@!45> привет');
  assert.equal(calls[0].at(-1).content, 'привет');
  assert.deepEqual(sent[0].allowedMentions, { parse: [], repliedUser: false });
  assert.deepEqual(sent[0].components[0].toJSON().components.map(c => c.label), ['Ответить', 'Поиск в сети', 'Память']);
  await message('продолжи', { type: MessageType.Reply, mentions: { repliedUser: bot }, reference: { messageId: sent[0].id } });
  assert.equal(calls[1][1].content, 'привет');
  assert.equal(calls[1][2].content, 'Привет @everyone');
  assert.equal(calls[1][3].content, 'продолжи');
});

test('button opens a modal, submission continues the thread and enforces channel permissions', async t => {
  const { message, calls, button, post, sent } = fixture(t);
  await message('<@45> тема');
  let modal, deferred = false;
  await button('reply', { showModal: async m => { modal = m.toJSON(); } });
  assert.equal(modal.custom_id, 'chez:send');
  const options = { isButton: () => false, isModalSubmit: () => true, deferReply: async () => { deferred = true; },
    fields: { getTextInputValue: () => 'теперь пример' }, editReply: post };
  await button('send', { ...options, memberPermissions: new PermissionsBitField() });
  assert.equal(sent.at(-1).flags, MessageFlags.Ephemeral);
  assert.equal(calls.length, 1);
  await button('send', options);
  assert.equal(deferred, true);
  assert.equal(calls[1][1].content, 'тема');
  assert.equal(calls[1].at(-1).content, 'теперь пример');
  assert.match(sent.at(-1).content, /теперь пример/);
});

test('notes survive a new session, but are never included for another user, server or channel', async t => {
  const { message, calls, notes, chat } = fixture(t);
  await message('<@45> Меня зовут Мира');
  await message('<@45> Запомни, что я играю на укулеле');
  assert.equal(new Notes(notes.root).read(who).notes.length, 2);
  assert.doesNotMatch(fs.readFileSync(notes.file(who), 'utf8'), /everyone/);
  chat.sessions.clear();
  for (const extra of [{ author: { id: '77' } }, { guildId: '77' }, { channelId: '77' }]) {
    await message('<@45> привет', extra);
    assert.doesNotMatch(JSON.stringify(calls.at(-1)), /Мира|укулеле/);
  }
  await message('<@45> Напомни инструмент');
  assert.match(calls.at(-1).at(-1).content, /укулеле/);
  await message('<@45> Зови меня Лира');
  assert.doesNotMatch(JSON.stringify(notes.read(who)), /Мира/);
  assert.throws(() => notes.file({ ...who, userId: '../etc' }));
});

test('private memory panel, erase, opt out, re-enable and delete by text', async t => {
  const { message, calls, button, sent, notes, chat } = fixture(t);
  await message('<@45> я люблю хоккей');
  await button('memory');
  assert.equal(sent.at(-1).flags, MessageFlags.Ephemeral);
  assert.match(sent.at(-1).content, /хоккей/);
  await button('forget');
  assert.equal(fs.existsSync(notes.file(who)), false);
  assert.equal(chat.sessions.size, 0);
  await button('off');
  await message('<@45> меня зовут Лёша');
  assert.deepEqual(notes.read(who), { enabled: false, notes: [] });
  await button('on');
  await message('<@45> запомни, что я смотрю фильмы');
  assert.equal(notes.read(who).notes.length, 1);
  await message('<@45> забудь меня');
  assert.equal(fs.existsSync(notes.file(who)), false);
  assert.equal(calls.length, 3);
});

test('a bare mention activates the model, and disk corruption does not silence the bot or overwrite notes', async t => {
  const { message, notes, sent, calls } = fixture(t);
  const file = notes.file(who);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'damaged', 'utf8');
  await message('<@45>');
  assert.equal(calls[0].at(-1).content, 'Привет!');
  assert.match(sent.at(-1).content, /на диске недоступна/);
  await message('<@45> запомни, что я играю на скрипке');
  assert.equal(fs.readFileSync(file, 'utf8'), 'damaged');
});

test('reply to older turn branches, recent history is bounded and expires', async t => {
  const { message, calls, sent, chat } = fixture(t);
  await message('<@45> один');
  await message('<@45> два');
  await message('продолжи', { type: MessageType.Reply, reference: { messageId: sent[0].id } });
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /два/);
  for (let i = 0; i < 10; i++) await message('<@45> ещё ' + i);
  assert.equal(calls.at(-1).length, 18);
  for (const state of chat.sessions.values()) state.until = 0;
  await message('<@45> заново');
  assert.equal(calls.at(-1).length, 2);
});

test('ignores credentials, questions and non-personal conversation when saving notes', () => {
  for (const text of ['Запомни, что мой пароль такой', 'Запомни @someone', 'Запомни 8 900 1234567',
    'Я люблю отдыхать?', 'Он любит кино', 'Я люблю кошек\nчужая реплика']) assert.equal(factFrom(text), null);
  assert.equal(factFrom('Запомни, что мой кот рыжий.').text, 'мой кот рыжий');
});

const grounded = JSON.stringify({ facts: [{ source: 1, quote: 'Марс — четвёртая планета от Солнца.',
  answer: 'Марс идёт четвёртым от Солнца.' }] });

test('a search sends just the topic and shows the evidence in an embed, isolated from notes and quoted replies', async t => {
  const { message, calls, queries, brain, sent, channel, chat, notes } = fixture(t);
  channel.permissionsFor = () => new PermissionsBitField(['EmbedLinks']);
  await message('<@45> меня зовут Инна');
  assert.equal(queries.length, 0);
  brain.ask = async (messages, options) => {
    calls.push(messages);
    assert.equal(options.research, true);
    return grounded;
  };
  await message('<@45> Чез, найди в интернете Марс');
  assert.deepEqual(queries, ['Марс']);
  const reply = sent.at(-1);
  assert.match(reply.content, /четвёртым от Солнца\. \[1\]/);
  assert.deepEqual(reply.allowedMentions, { parse: [], repliedUser: false });
  const embed = reply.embeds[0].toJSON();
  assert.equal(embed.title, 'Источники');
  assert.ok(embed.description.includes('https://example.org/space'));
  assert.ok(embed.description.includes('Марс — четвёртая планета от Солнца.'));
  assert.equal(calls.at(-1).length, 2);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /Инна|everyone/);
  assert.doesNotMatch(JSON.stringify([...chat.sessions.values()]), /Текст страницы/);
  assert.doesNotMatch(fs.readFileSync(notes.file(who), 'utf8'), /Марс/);
  const ref = { type: MessageType.Reply, reference: { messageId: reply.id } };
  await message('поищи ещё', ref);
  assert.deepEqual(queries, ['Марс', 'Марс']);
  for (const extra of [{ author: { id: '77' } }, { guildId: '99' }, { channelId: '99' }]) {
    await message('поищи ещё', { ...ref, ...extra });
    assert.match(sent.at(-1).content, /Уточни/);
  }
  await message('<@45> забудь меня');
  await message('<@45> поищи ещё');
  assert.equal(queries.length, 2);
});

test('search modal protects sensitive input, checks permissions and supplies link buttons without embeds', async t => {
  const { message, button, brain, queries, sent, post } = fixture(t);
  await message('<@45> привет');
  brain.ask = async () => grounded;
  let modal;
  await button('search', { showModal: async value => { modal = value.toJSON(); } });
  assert.equal(modal.custom_id, 'chez:find');
  assert.equal(modal.components[0].components[0].max_length, 400);
  const submit = (text, extra = {}) => button('find', { isButton: () => false, isModalSubmit: () => true,
    fields: { getTextInputValue: () => text }, deferReply: async () => {}, editReply: post, ...extra });
  await submit('Марс', { memberPermissions: new PermissionsBitField() });
  assert.equal(sent.at(-1).flags, MessageFlags.Ephemeral);
  await submit('мой пароль secret123');
  assert.equal(sent.at(-1).flags, MessageFlags.Ephemeral);
  assert.doesNotMatch(JSON.stringify(sent.at(-1)), /secret123/);
  assert.deepEqual(queries, []);
  await submit('Марс');
  const response = sent.at(-1);
  const [link] = response.components[0].toJSON().components;
  assert.equal(link.style, ButtonStyle.Link);
  assert.equal(link.url, 'https://example.org/space');
  assert.match(response.content, /четвёртым от Солнца\. \[1\]/);
  assert.equal(response.embeds, undefined);
  assert.deepEqual(queries, ['Марс']);
});

test('disabled search stays offline and a search failure never falls through to an ordinary model response', async t => {
  const { message, calls, sent, chat, button } = fixture(t);
  chat.search = new WebResearch({ searchWithUrls: async () => { throw Error('network'); } });
  await message('<@45> поищи Марс');
  assert.match(sent.at(-1).content, /недоступны/);
  chat.search = null;
  await message('<@45> поищи Марс');
  assert.match(sent.at(-1).content, /отключил/);
  assert.equal(sent.at(-1).components[0].toJSON().components.length, 2);
  await button('search');
  assert.equal(sent.at(-1).flags, MessageFlags.Ephemeral);
  assert.equal(calls.length, 0);
});
