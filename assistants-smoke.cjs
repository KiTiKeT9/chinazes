const { app, ipcMain, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wait = require('node:timers/promises').setTimeout;
const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'chinazes-profiles-'));
const root = process.argv.includes('--packaged')
  ? path.join(__dirname, 'release', process.env.CHINAZES_TEST_BUILD || require('./package.json').version, 'win-unpacked/resources/app.asar')
  : __dirname;
app.setPath('userData', temp);
const requests = [];
ipcMain.handle('chez:voices', () => []);
ipcMain.handle('chez:documents', (_, {action}) => {
  assert.equal(action,'clearProfile');
  return {folders:[]};
});
ipcMain.handle('chez:voice-catalog', () => ({packs:[],speechkit:false}));
const prefs = { bound: true, hotkey: 'F9', provider: 'ai', prompt: 'Исходный промпт' };
for (const action of ['panel', 'preferences']) ipcMain.handle('chez:' + action, () => prefs);
ipcMain.handle('ai:get-config', () => ({ provider: 'groq' }));
ipcMain.handle('ai:providers', () => require('./src/main/ai-models').PROVIDERS);
ipcMain.handle('ai:list-local-models', () => ({ ok: true, models: ['fixture:latest'] }));
ipcMain.on('ai:chat-stream', ({ sender }, args) => {
  requests.push(args);
  const question = String(args.messages.at(-1).content).split('\n\nИсточники')[0];
  const delta = process.argv.includes('--search') && args.skipCompression
    ? JSON.stringify({facts:[{source:1, quote:question.includes('подделка') ? 'фальшивая цитата из статьи' : 'Новый режим тренировок',
        answer:question.includes('подделка') ? 'Придуманный факт' : 'Доступны тренировки'}]})
    : 'Ответ ' + requests.length;
  sender.send('ai:stream-chunk', {requestId:args.requestId, delta});
  sender.send('ai:stream-done', { requestId: args.requestId });
});
function createWindow() {
  const win = new BrowserWindow({
    show: false,
    width: 410,
    height: 690,
    frame: false,
    webPreferences: { preload: path.join(root, 'src/main/preload.js'), backgroundThrottling: false },
  });
  win.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 3) console.error(msg);
  });
  return win.webContents;
}

app
  .whenReady()
  .then(async () => {
    const c = createWindow();
    const run = (script) => c.executeJavaScript(script);
    const show = (contents) => contents.loadFile(path.join(root, 'dist/index.html'), { hash: 'chez' });
    const q = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
    async function check(expr, contents = c) {
      for (let i = 0; i < 100; i++) {
        if (await contents.executeJavaScript('Boolean(' + expr + ')')) return;
        await wait(45);
      }
      throw Error('Timeout ' + expr + ' · ' + (await contents.executeJavaScript('document.body.innerText')));
    }
    const visible = (str) => check('document.body.innerText.includes(' + JSON.stringify(str) + ')');
    async function click(label) {
      const el = label.startsWith('.')
        ? q(label)
        : '[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===' +
          JSON.stringify(label) +
          ')';
      await check(el + ' && !(' + el + ').disabled');
      await run('(' + el + ').click()');
      await wait(60);
    }
    async function input(selector, value) {
      await check(q(selector));
      await run(
        '(()=>{const el=' +
          q(selector) +
          ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
          JSON.stringify(value) +
          ');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
      );
      await wait(60);
    }
    async function send(text) {
      await input('.ai-chat-textarea', text);
      await click('.chez-send');
      await check('!' + q('.as-title') + '.disabled');
    }
    async function shot(name) {
      if (!process.env.CHINAZES_CAPTURE) return;
      await c.capturePage();
      await check('Math.abs(document.querySelector(".ai-chat-panel").getBoundingClientRect().left)<2');
      c.invalidate();
      await wait(180);
      fs.writeFileSync(path.join(temp, name + '.png'), (await c.capturePage()).toPNG());
    }
    console.log(temp);
    const seed = path.join(temp, 'seed.html');
    fs.writeFileSync(seed, '<!doctype html><title>Seed</title>');
    await c.loadFile(seed);
    await run(`localStorage.setItem('chinazes:ai-history',JSON.stringify([{role:'user',content:'Старый чат Чез'}]));
    localStorage.setItem('chinazes:workspaces',JSON.stringify([{id:'books',name:'Учёба'}]))`);
    await show(c);
    await visible('Старый чат Чез');
    if (process.argv.includes('--search')) {
      const queries = [];
      ipcMain.handle('ai:search', async (_, query) => {
        queries.push(query);
        if (query === 'пусто') return { results: [] };
        if (query === 'долго') await wait(1400);
        return {results: [
          { title: 'Патч', url: '//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fpatch', snippet: 'Краткое описание', passage: 'Патч 1.4.0, тест обновления. Новый режим тренировок. Проверка подделка' },
          { title: 'Лишнее', url: 'javascript:alert(1)', snippet: 'опасная ссылка' },
        ]};
      });
      await send('Найди в интернете патч 1.4.0');
      await visible('Включи «Поиск в сети»');
      assert.equal(queries.length, 0);
      await click('.studio-open');
      await click('.st-options [data-tab="skills"]');
      await click('.st-skill [data-skill="search"]');
      await click('.st-skill [data-use="search"]');
      await input('.studio textarea', 'патч 1.4.0');
      await click('Найти и ответить в чате');
      await visible('Доступны тренировки [1]');
      await click('.chez-evidence summary');
      await visible('Новый режим тренировок');
      await check(q('.chez-results button') + '?.textContent.includes("example.org")');
      assert.deepEqual(queries, ['патч 1.4.0']);
      assert.match(requests[0].messages.at(-1).content, /Новый режим тренировок/);
      assert.doesNotMatch(JSON.stringify(requests[0]), /опасная ссылка|Старый чат Чез/);
      await send('Поищи в интернете тест обновления');
      await check('document.querySelectorAll(".chez-evidence summary").length===2');
      assert.equal(queries[1], 'тест обновления');
      await click('.web-toggle');
      await send('пусто');
      await visible('Нет подходящих источников');
      assert.equal(requests.length, 2);
      await send('Привет');
      await visible('Ответ 3');
      assert.equal(queries.length, 3);
      assert.doesNotMatch(JSON.stringify(requests[2]), /Новый режим тренировок/);
      await input('.ai-chat-textarea', 'Поищи в сети долго');
      await click('.chez-send');
      await visible('Ищу источники');
      await click('Остановить ответ');
      await wait(1600);
      assert.equal(requests.length, 3);
      await send('Да, найди патч Таркова 7.3.4.8');
      await visible('Нет подтверждения');
      await send('Поищи на официальном сайте');
      assert.equal(queries.at(-1), 'site:escapefromtarkov.com Escape from Tarkov "7.3.4.8" patch notes');
      assert.equal(requests.length, 3);
      await send('Поищи в сети подделка');
      await visible('Нет подтверждённых цитат');
      assert.equal(await run('document.body.innerText.includes("Придуманный факт")'), false);
      console.log('PASS private query, source quotes, unknown version, official follow-up, fabricated citation, cancel');
      app.exit(0);
      return;
    }
    if (process.argv.includes('--history')) {
      await require('./history-scenarios.cjs')({
        c,
        run,
        q,
        click,
        input,
        send,
        check,
        visible,
        shot,
        requests,
        createWindow,
        show,
        temp,
      });
      app.exit(0);
      return;
    }
    await send('Запомни, что я люблю фонк');
    await visible('Память · 1');
    await send('Моя музыка');
    await check(q('.as-title .as-avatar img') + '?.naturalWidth === 256');
    assert.equal(await run(q('.as-title .as-avatar') + '.offsetWidth'), 27);
    assert.equal(await run(q('.as-title b') + '.scrollWidth <= ' + q('.as-title b') + '.clientWidth'), true);
    await check(q('.ai-msg--assistant .as-avatar img') + '?.src === ' + q('.as-title .as-avatar img') + '.src');
    await shot('chez-avatar');
    assert.match(requests[0].messages[0].content, /люблю фонк/);
    await click('.as-title');
    await click('+ Создать ассистента');
    await click('⌘ Кодер');
    await run(`new Promise(resolve => document.createElement('canvas').toBlob(blob => {
      const upload = document.querySelector('.as-tools input[type=file]');
      const files = new DataTransfer();
      files.items.add(new File([blob], 'portrait.png', {type:'image/png'}));
      upload.files = files.files;
      upload.dispatchEvent(new Event('change', {bubbles:true}));
      resolve(true);
    }))`);
    await check(q('.as-tools .as-avatar img') + '?.naturalWidth === 192');
    await input('.as-form select', 'ollama');
    await input('.model-picker select', 'fixture:latest');
    await shot('editor');
    await click('Сохранить и открыть');
    await visible('Привет, я Кодер');
    await check(q('.as-title .as-avatar img') + '?.src.startsWith("data:image/webp")');
    await send('Открой YouTube');
    await visible('отключён в профиле');
    await send('Тест кода');
    assert.equal(requests[1].model, 'fixture:latest');
    assert.equal(requests[1].provider, 'ollama');
    assert.doesNotMatch(JSON.stringify(requests[1]), /фонк|Чез|Открой YouTube|Исходный промпт/);
    await send('Запомни мой язык Python');
    await click('Память · 1');
    await input('.as-form select', 'books');
    await visible('Проект · Учёба');
    await send('Запомни, что проект Atlas');
    await click('Память · 2');
    await shot('memory');
    await click('.as-fact .ai-chip');
    await input('.as-form textarea', 'Проект Луна');
    await click('Сохранить изменения');
    await click('В чат');
    await send('Какой проект?');
    assert.match(requests[2].messages[0].content, /Луна/);
    assert.match(requests[2].messages[0].content, /Python/);
    assert.doesNotMatch(JSON.stringify(requests[2]), /Atlas|Тест кода/);
    await click('Очистить');
    await click('.ch-do-clear');
    await check('!' + q('.ai-msg'));
    await click('Память · 2');
    await click('.as-toggle input');
    await click('В чат');
    await send('Проверка без памяти');
    assert.doesNotMatch(JSON.stringify(requests[3]), /Луна|Python|Какой проект/);
    c.reload();
    await visible('Проверка без памяти');
    await click('Память · 2');
    await click('.as-toggle input');
    await input('.as-form select', '');
    await visible('Тест кода');
    await send('Ещё вопрос');
    assert.match(requests[4].messages[0].content, /Python/);
    assert.doesNotMatch(JSON.stringify(requests[4]), /Луна|Проверка без памяти/);
    const other = createWindow();
    await show(other);
    await check('document.body.innerText.includes("Ещё вопрос")', other);
    await click('Профиль');
    await input('.as-form input:not([type])', 'Разработчик');
    await click('Сохранить и открыть');
    await check('document.body.innerText.includes("Разработчик")', other);
    await visible('Ещё вопрос');
    await click('Память · 1');
    await click('Забыть');
    await check('document.body.innerText.includes("Память · 0")', other);
    await click('Ассистенты');
    await shot('profiles');
    await click('.as-card:last-of-type .as-edit');
    await click('Удалить ассистента');
    await click('Да, удалить');
    await check('document.body.innerText.includes("Старый чат Чез")', other);
    await check('!document.body.innerText.includes("Разработчик")');
    assert.equal(requests.length, 5);
    console.log('Assistant migration, profiles, local memory, projects, model routing and shared windows OK');
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
