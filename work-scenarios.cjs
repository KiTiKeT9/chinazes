const assert = require('node:assert/strict');
const { ipcMain, app } = require('electron');
const wait = require('node:timers/promises').setTimeout;
module.exports = async ({ run, click, check, capture, q, fill, send, ready, exists, asset, local }) => {
  const requests = [];
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview')
      require(asset('src/main/assistant-work.js')).configureBrowser(contents);
  });
  let frames = 0,
    discarded = false;
  const fake =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+s1r8AAAAASUVORK5CYII=';
  ipcMain.removeHandler('ai:screen-list');
  ipcMain.removeHandler('ai:screen-frame');
  ipcMain.handle('ai:screen-list', () => [{ label: 'Тестовое окно', id: 'window:1' }]);
  ipcMain.handle('ai:screen-frame', () => {
    frames++;
    if (discarded) return { id: 'closed' };
    return { label: 'Тестовое окно', id: 'window:1', image: fake };
  });
  ipcMain.removeAllListeners('ai:chat-stream');
  ipcMain.on('ai:chat-stream', ({ sender }, args) => {
    requests.push(args);
    const post = (delta) => sender.send('ai:stream-chunk', { requestId: args.requestId, delta });
    const code = args.model === 'coder-local';
    if (code) post('\x60\x60\x60js\nfunction sum(a, b) {\n');
    else post('На экране открыта тестовая страница.');
    setTimeout(
      () => {
        if (code) post('  return a + b;\n}\n\x60\x60\x60');
        sender.send('ai:stream-done', { requestId: args.requestId });
      },
      code ? 900 : 80,
    );
  });
  global.fetch = async (url) => Response.json({ data: [{ id: 'coder-local' }] });
  await check('window.chinazes.ai.providers().then(c=>c.openai.hasKey)', false);
  await run('window.chinazes.ai.setConfig({provider:"openai",apiKey:"fake-test",model:"vision-fixture"})');
  await click('.as-title');
  await click('.as-form .as-primary');
  await click('.as-tools button:nth-child(2)');
  const select = async (selector, value) => {
    await check('!!' + q(selector + ' option[value="' + value + '"]'), true);
    await run(
      '(()=>{const el=' +
        q(selector) +
        ';el.value=' +
        JSON.stringify(value) +
        ';el.dispatchEvent(new Event("change",{bubbles:true}))})()',
    );
  };
  await select('.as-source select', 'lmstudio');
  await select('.model-picker select', 'coder-local');
  await click('.as-form .as-primary');
  await ready();
  await click('.as-title');
  await click('.as-card:not([data-active="true"]) .as-pick');
  await ready();
  await fill('.ai-chat-textarea', 'Напиши функцию суммы на JavaScript');
  await click('.wd-expand');
  await check(q('.ai-chat-textarea') + '.value', 'Напиши функцию суммы на JavaScript');
  await click('.chez-send');
  await exists('.wd-code');
  await check(q('.wd-code') + '.value.includes("function sum")', true);
  await click('.wd-expand');
  await click('.wd-expand');
  await ready();
  assert.equal(requests[0].model, 'coder-local');
  assert.equal(requests[0].provider, 'lmstudio');
  await check(q('.wd-code') + '.value.includes("return a + b")', true);
  const button = async (text) => {
    await run(
      '[...document.querySelectorAll(".wd-pane:not([hidden]) button")].find(el=>el.textContent===' +
        JSON.stringify(text) +
        ').click()',
    );
    await wait(150);
  };
  await button('Проверить');
  await check('document.body.innerText.includes("Синтаксис проверен")', true);
  await capture('work-code');
  await button('Изменения');
  await exists('.wd-diff [data-op="+"]');
  await button('Сохранить…');
  await button('Отмена');
  await send('Открой в браузере ' + local + '/search');
  const view = '.wd-pane webview';
  await exists(view);
  await check(q(view) + '.getURL()', local + '/search', 6000);
  const instance = await run(q(view) + '.getWebContentsId()');
  await click('.wd-tools button:last-child');
  await click('.wd-tools button:nth-child(2)');
  await check(q(view) + '.getWebContentsId()', instance);
  await button('Взять управление');
  await send('Открой в браузере ' + local + '/second');
  await check(q(view) + '.getURL()', local + '/search');
  await click('.wd-tools button:first-child');
  await send('Посмотри со мной демо экрана и опиши что видишь');
  await exists('.wd-review');
  await click('.wd-sources button:first-child');
  await exists('.wd-preview');
  assert.equal(requests.length, 1);
  await capture('work-screen');
  await click('.wd-review .as-primary');
  await ready();
  assert.ok(requests[1].messages[1].content[1].image_url.url.startsWith('data:image/'));
  assert.equal(requests[1].model, 'vision-fixture');
  await run(
    'window.originalTimeout=window.setTimeout;window.setTimeout=(fn,t,...args)=>originalTimeout(fn,t===12000?550:t,...args);void 0',
  );
  await click('.wd-screen');
  await click('.wd-sources button:last-child');
  await exists('.wd-preview');
  await click('.wd-review input[type=checkbox]');
  await click('.wd-review .as-primary');
  await exists('.wd-live');
  await wait(1050);
  assert.ok(frames >= 2);
  discarded = true;
  await check('!!' + q('.wd-live'), false, 5000);
  const done = requests.length;
  await wait(800);
  assert.equal(requests.length, done);
  await send('Как дела?');
  assert.doesNotMatch(JSON.stringify(requests.at(-1).messages), /base64|sum\(|демо экрана/);
  await ready();
  const prior = requests.length;
  await fill('.ai-chat-textarea', 'Напиши функцию на JavaScript');
  await click('.chez-send');
  await button('Остановить');
  await ready();
  await wait(1100);
  assert.equal(requests.length, prior + 1);
  await check(q('.wd-code') + '.value.includes("return a + b")', false);
  await check('document.body.innerText.includes("[Остановлено]")', true);
  console.log(
    'PASS delegation, split chat, code stream, syntax, browser handover, tab capture, consent, repeated frames, source closure, no replay',
  );
};
