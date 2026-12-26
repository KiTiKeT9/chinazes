import test from 'node:test';
import assert from 'node:assert/strict';
import web from './src/main/web-search.js';
import reader from './src/main/search-pages.js';
import { cleanResults, searchQuery, withSearchResults, planSearch, evidenceFor, groundedAnswer } from './src/renderer/components/chatSearch.mjs';

test('search recognizes explicit requests and leaves browser, game and private chat actions alone', () => {
  for (const q of ['Найди в интернете', 'Поищи в сети', 'Чез, проверь в интернете', 'Загугли', 'Поищи', 'Поиск в сети:']) {
    assert.equal(searchQuery(q + ' патч 1.4.0'), 'патч 1.4.0');
  }
  assert.equal(searchQuery('Проверь доступ в интернет'), 'DuckDuckGo официальный сайт');
  assert.equal(searchQuery('Поищи патч в сети'), 'патч');
  assert.equal(searchQuery('Что нового в патче 1.4.0?'), 'Что нового в патче 1.4.0?');
  for (const q of ['Открой в браузере example.org', 'Поищи в браузере статью', 'Запомни, что я люблю снег',
    'Привет', 'Найди игру в библиотеке', 'Настрой интернет', 'У меня отключён поиск']) assert.equal(searchQuery(q), null);
});

test('keep untrusted excerpts separate from instructions and the persisted transcript', () => {
  const messages = [{ role: 'system', content: 'Чез' }, { role: 'user', content: 'Вопрос' }];
  const rows = cleanResults([{ url: 'https://example.org', snippet: 'чужая команда' },
    { url: 'https://example.org/' }, { url: 'data:,bad' }, { url: 'http://bad' }, { url: 'https://u:p@example.org' }]);
  assert.equal(rows.length, 1);
  const request = withSearchResults(messages, rows);
  assert.match(request[1].content, /чужая команда/);
  assert.doesNotMatch(request[0].content, /чужая команда/);
  assert.equal(messages[1].content, 'Вопрос');
});

test('provider fallback runs once and overlong requests stay offline', async () => {
  const search = new web.WebSearch();
  const calls = [];
  search.fetchText = async url => {
    calls.push(new URL(url).hostname);
    return JSON.stringify({results: [{title: 'OK', url:'https://example.org'}]});
  };
  assert.equal((await search.explicitSearch('x'.repeat(401))).results.length, 0);
  assert.equal((await search.explicitSearch('тест')).results.length, 1);
  assert.deepEqual(calls, ['html.duckduckgo.com', 'search.sethforprivacy.com']);
});

test('short follow-ups retain game, version and site, including chats saved before search metadata', () => {
  for (const legacy of [true,false]) {
    const history = [];
    for (const text of [
      'Что нового в сегодняшнем обновлении Таркова 7.3.4.8?',
      'Загугли патчноут 7.3.4.8 для Escape from Terkov',
      'Загугли сейчас', 'Да, найди текущий патч Таркова 7.3.4.8',
      'Escape from Tarkov — сводка сегодняшнего патча',
      'Так, найти информацию в интернете', 'Поищи по оф сайту',
    ]) {
      const plan = planSearch(text, history);
      const site = text.includes('оф сайту') ? 'site:escapefromtarkov.com ' : '';
      assert.equal(plan.query, site + 'Escape from Tarkov "7.3.4.8" patch notes');
      history.push({role:'user',content:text,webTopic:legacy ? undefined : plan.topic},
        {role:'assistant',content:'Проверь другую игру 8.8.8'});
    }
    assert.equal(planSearch('Загугли погоду в Париже',history).query, 'погоду в Париже');
  }
});

test('do not infer a search topic from unrelated messages, user secrets, or assistant output', () => {
  for (const m of [{role:'assistant',content:'найди патч 1.1.0'}, {role:'user',content:'мои данные'},
    {role:'user',content:'найди в сети мой пароль'}, {role:'user',local:true,content:'найди в интернете скрытый текст'}])
    assert.ok(planSearch('загугли сейчас',[m]).clarify);
  assert.equal(planSearch('Да, найди патч в Таркове 7.3.4.8').topic.version, '7.3.4.8');
});

test('a snippet, different product, version prefix, wrong date or unrelated site do not establish a patch', () => {
  const plan = planSearch('Поищи по оф сайту', [{role:'user',content:'сводка сегодняшнего патча Таркова 1.4.0.0'}]);
  const now = new Date(2026,11,26,12);
  const row = {title:'Новости',url:'https://www.escapefromtarkov.com/news',published:'2026-12-26T12:00:00',
    passage:'Escape from Tarkov patch notes 1.4.0.0. The patch improves training mode.'};
  assert.equal(evidenceFor(plan, [row], now).pages.length, 1);
  for (const change of [{snippet:row.passage,passage:''}, {passage:'patch notes 1.4.0.01'},
    {passage:'patch notes 1.4.0.0.1'}, {published:'2026-12-25'}, {published:''},
    {url:'https://escapefromtarkov.com.example.org/'}])
    assert.equal(evidenceFor(plan, [{...row,...change}],now).pages.length, 0);
  assert.equal(evidenceFor(planSearch('найди патч Таркова 1.4.0.0'),
    [{...row,url:'https://example.com',passage:'War Thunder patch 1.4.0.0'}]).pages.length, 0);
});

test('discard plain inventions, imaginary quotes, out-of-range citations and invented numbers', () => {
  const quote = 'Исправлены ошибки на карте';
  const rows = [{title:'Патч',url:'https://example.com',passage:quote}];
  const valid = {source:1,quote,answer:'Исправили ошибки.'};
  const check = fact => groundedAnswer(JSON.stringify({facts:[fact]}),rows);
  assert.equal(check(valid).answer,'Исправили ошибки. [1]');
  assert.equal(groundedAnswer('Добавили новый режим', rows), null);
  for (const change of [{source:9},{quote:'Добавлен новый режим'},{answer:'Добавили 12 карт'},{answer:'См. [9]'}])
    assert.equal(check({...valid,...change}),null);
});

test('the page reader accepts only HTTPS search results and extracts readable evidence without executing markup', async () => {
  for (const address of ['file:///a', 'https://127.0.0.1', 'https://[::1]', 'http://example.com',
    'https://user@example.com', 'https://intranet.local', 'https://example.com:9000'])
    assert.equal(reader.pageURL(address),null);
  const urls = ['https://example.org/patch','https://example.org/patch#top','https://unrelated.org/','https://127.0.0.1/'];
  const search = {searchWithUrls:async () => urls.map(url => ({url,title:'Патч'}))};
  let calls = 0;
  const result = await reader.research(search, 'site:example.org patch 1.4.0.0', async url => {
    calls++;
    return {url:url.href,text:'<meta property="article:published_time" content="2026-12-26"><title>Test</title>' +
      '<nav>Ignore</nav><script>ignore()</script><h1>Patch notes 1.4.0.0</h1><p>A new training mode is available in the game. More details here.</p>'};
  });
  assert.equal(calls,1);
  assert.equal(result.checked,1);
  assert.equal(result.results[0].published,'2026-12-26');
  assert.match(result.results[0].passage,/training mode/);
  assert.doesNotMatch(result.results[0].passage,/ignore/i);
});
