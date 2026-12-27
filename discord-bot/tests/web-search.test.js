import test from 'node:test';
import assert from 'node:assert/strict';
import { DiscordSearch, WebResearch, discordPlan } from '../src/web-search.js';

test('search plans use only explicit topics and safe follow-ups', () => {
  for (const text of ['запомни патч 1.5', 'привет', 'Без поиска расскажи про обновление 1.4'])
    assert.equal(discordPlan(text), null);
  for (const text of ['найди в сети <@!123>', 'поищи мой api key', 'загугли <#15>', 'найди в сети строка\nстрока', 'поищи ' + 'я'.repeat(410)])
    assert.equal(discordPlan(text).blocked, true);
  assert.ok(discordPlan('поищи ещё').clarify);
  const a = discordPlan('Поищи патч таркова 1.4.0');
  assert.equal(discordPlan('поищи по оф сайту', a.topic).query, 'site:escapefromtarkov.com Escape from Tarkov "1.4.0" patch notes');
  assert.equal(discordPlan('дай источники', a.topic).query, a.query);
  assert.equal(discordPlan('космос', null, true).query, 'космос');
});

test('feed fallback is bounded, cached and follows both original providers', async () => {
  const search = new DiscordSearch(), hosts = [];
  search.fetchText = async url => {
    hosts.push(new URL(url).hostname);
    if (!url.startsWith('https://www.bing.com/')) throw Error('timeout');
    return '<rss><channel><item><title>A &amp; B</title><link>https://example.org/item</link>' +
      '<description>sample</description></item></channel></rss>';
  };
  assert.deepEqual(await search.searchWithUrls('x'.repeat(401)), []);
  for (let i=0; i<2; ++i) {
    const [row] = await search.searchWithUrls('test');
    assert.equal(row.url, 'https://example.org/item');
    assert.equal(row.title, 'A & B');
  }
  assert.deepEqual(hosts, ['html.duckduckgo.com','search.sethforprivacy.com','www.bing.com']);
});

const url = 'https://example.org/space';
const text = 'Город на Марсе пока не построен. Это пример описания проекта из текста статьи.';
const plan = discordPlan('Поищи Марс');
const provider = { searchWithUrls: async () => [{ url, title: 'Марс', snippet: 'Сниппет без подтверждения' }] };

test('no text, wrong version and private destinations cannot produce an answer', async () => {
  let reads = 0, calls = 0;
  const web = new WebResearch({ searchWithUrls: async () => [
    { url: 'https://127.0.0.1/private' }, { url: 'https://intranet.local' }, ...await provider.searchWithUrls(),
  ] }, async () => { reads++; return { url, text, plain: true }; });
  const result = await web.answer(discordPlan('найди патч 9.8.7'), 'патч', { ask: async () => { calls++; } });
  assert.equal(reads, 1);
  assert.equal(calls, 0);
  assert.equal(result.links.length, 1);
  assert.match(result.answer, /Не удалось подтвердить/);
  const missing = await new WebResearch(provider, async () => { throw Error('no page'); })
    .answer(plan, 'Марс', { ask: async () => { calls++; } });
  assert.equal(calls, 0);
  assert.equal(missing.verified, undefined);
});

test('no invented quote, external link, ping or freeform answer can masquerade as a verified result', async () => {
  const web = new WebResearch(provider, async () => ({ url, text, plain: true }));
  const fact = { answer: 'Город пока не построен.', source: 1, quote: 'Город на Марсе пока не построен.' };
  for (const change of [{ source: 5 }, { quote: 'Волшебный город уже открыли' }, { answer: 'https://fake.org' },
    { answer: '@everyone' }, { answer: 'www.fake.org' }, { answer: 'Построят 10 городов' }, null]) {
    const result = await web.answer(plan, 'Марс', { ask: async () =>
      change ? JSON.stringify({ facts: [{ ...fact, ...change }] }) : 'выдуманный ответ' });
    assert.match(result.answer, /Не удалось сверить/);
    assert.deepEqual(result.links.map(x => x.url), [url]);
    assert.ok(!result.verified);
  }
});
