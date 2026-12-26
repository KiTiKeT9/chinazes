const { app, ipcMain, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wait = require('node:timers/promises').setTimeout;
const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'chinazes-profiles-'));
const root = process.argv.includes('--packaged')
  ? path.join(__dirname, 'release', require('./package.json').version, 'win-unpacked/resources/app.asar')
  : __dirname;
app.setPath('userData', temp);
const requests = [];
ipcMain.handle('chez:voices', () => []);
ipcMain.handle('chez:voice-catalog', () => ({packs:[],speechkit:false}));
const prefs = { bound: true, hotkey: 'F9', provider: 'ai', prompt: 'Исходный промпт' };
for (const action of ['panel', 'preferences']) ipcMain.handle('chez:' + action, () => prefs);
ipcMain.handle('ai:get-config', () => ({ provider: 'groq' }));
ipcMain.handle('ai:providers', () => require('./src/main/ai-models').PROVIDERS);
ipcMain.handle('ai:list-local-models', () => ({ ok: true, models: ['fixture:latest'] }));
ipcMain.on('ai:chat-stream', ({ sender }, args) => {
  requests.push(args);
  sender.send('ai:stream-chunk', { requestId: args.requestId, delta: 'Ответ ' + requests.length });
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
    assert.match(requests[0].messages[0].content, /люблю фонк/);
    await click('.as-title');
    await click('+ Создать ассистента');
    await click('⌘ Кодер');
    await input('.as-form select', 'ollama');
    await input('.model-picker select', 'fixture:latest');
    await shot('editor');
    await click('Сохранить и открыть');
    await visible('Привет, я Кодер');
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
