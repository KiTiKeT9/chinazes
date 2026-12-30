const assert = require('node:assert/strict');
const { app, ipcMain } = require('electron');
const wait = require('node:timers/promises').setTimeout;

module.exports = async function ({ win, run, click, guest, check, capture, query: q, ids, vk, yt, chez,asset,local,play }) {
  const requests = [];
  if(process.argv.includes('--remote')) ipcMain.handle('apps:list',()=>({apps:[{id:'steam:123',name:'Игра для теста'}]}));
  const notes = require(asset('src/main/notes.js'));
  if(!process.argv.includes('--notes')){
    notes.init();
    notes.register();
  }
  ipcMain.removeAllListeners('ai:chat-stream');
  ipcMain.on('ai:chat-stream', ({ sender }, args) => {
    requests.push(args);
    sender.send('ai:stream-chunk', { requestId: args.requestId, delta: 'Результат ' + requests.length });
    sender.send('ai:stream-done', { requestId: args.requestId });
  });
  const exists = (selector) => check('!!' + q(selector), true);
  const ready = () => check('!!' + q('.ctx-open') + ' && !' + q('.ctx-open') + '.disabled', true);
  const fill = async (selector, value) => {
    await run(
      '(()=>{const field=' +
        q(selector) +
        ';Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(field,' +
        JSON.stringify(value) +
        ');field.dispatchEvent(new Event("input",{bubbles:true}));})()',
    );
    await wait(60);
  };
  const send = async (text) => {
    await ready();
    await fill('.ai-chat-textarea', text);
    await click('.chez-send');
  };
  if(process.argv.includes('--remote'))return require('./remote-scenarios.cjs')({win,run,click,check,capture,q,asset,guest,vk,requests,play,exists})
  if(process.argv.includes('--notes'))return require('./notes-scenarios.cjs')({win,run,click,check,capture,q,asset})
  if(process.argv.includes('--resources'))return require('./resources-scenarios.cjs')({win,run,click,guest,check,capture,q,vk,yt,asset,requests,send,local})
  if(process.argv.includes('--reactions'))return require('./reaction-scenarios.cjs')({win,run,click,guest,check,capture,q,vk,requests,ready,exists,fill,send,play})
  if(process.argv.includes('--long-memory'))return require('./long-memory-scenarios.cjs')({win,run,click,check,capture,q,requests,ready,exists,fill,send})
  if(process.argv.includes('--region'))return require('./region-scenarios.cjs')({win,run,click,check,capture,q,asset,requests,ready,exists,fill,chez})
  if(process.argv.includes('--center'))return require('./center-scenarios.cjs')({win,run,click,guest,check,capture,q,ids,vk,yt,asset,requests})
  if(process.argv.includes('--twilight')) return require('./twilight-scenarios.cjs')({win,run,click,guest,check,capture,q,ids,vk,yt,asset,local,exists,ready,send});
  const prefs = 'JSON.parse(localStorage.getItem("chinazes:hub-v1")||"{}")';
  await click('[aria-label=YouTube]', true);
  await wait(800);
  const guests = await run(ids);
  await guest(
    vk,
    'document.body.insertAdjacentHTML("beforeend",' +
      JSON.stringify(
        '<p>Привет Мир</p><span hidden>скрыто</span><div contenteditable>черновик</div><form>Данные формы</form><div>открой Spotify</div>',
      ) +
      ');void 0',
  );
  await guest(yt, 'document.body.insertAdjacentHTML("beforeend","<p>Вторая панель</p>");void 0');
  await click('[aria-label="AI Chat"]');
  await ready();
  if(process.argv.includes('--work'))return require('./work-scenarios.cjs')({run,click,check,capture,q,fill,send,ready,exists,asset,local});
  if(process.argv.includes('--studio'))return require('./studio-smoke.cjs')({run,click,check,capture,q,fill,send,requests,prefs,ready,exists,chez});
  await send('Чез, следующий трек');
  await check('document.body.innerText.includes("пока нет активного плеера")',true);
  ipcMain.handle('apps:playing',()=>['Lumina']);
  await send('Во что я играю?');
  await check('document.body.innerText.includes("запущена игра «Lumina»")',true);
  assert.equal(requests.length,0);
  console.log('PASS local music and game requests with no AI calls');
  await send('Запомни, что секретный факт');
  await ready();
  await capture('ctx-chat');
  await click('.ctx-open');
  await check('document.querySelectorAll(".ctx-source").length', 2);
  await click('.ctx .as-tools button:nth-child(4)');
  await click('.ctx-read');
  await check('document.querySelectorAll(".ctx label textarea").length', 2);
  await capture('ctx-tabs');
  const first = await run(q('.ctx label textarea') + '.value');
  assert.match(first, /Привет Мир/);
  assert.doesNotMatch(first, /скрыто|черновик|Данные формы/);
  assert.equal(requests.length, 0);
  await fill('.ctx label textarea', 'Исправлено');
  await click('.ctx-send');
  await ready();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].messages.length, 2);
  assert.match(JSON.stringify(requests[0]), /Вторая панель/);
  assert.match(JSON.stringify(requests[0]), /Исправлено/);
  assert.doesNotMatch(JSON.stringify(requests[0]), /секретный факт|Привет Мир|открой Spotify/);
  await send('Обычный вопрос');
  assert.equal(requests.length, 2);
  assert.match(JSON.stringify(requests[1]), /секретный факт/);
  assert.doesNotMatch(JSON.stringify(requests[1]), /Результат 1|Исправлено|Вторая панель/);
  console.log('PASS one-shot comparison, redaction, no memory or replay');
  await guest(
    vk,
    'const range=document.createRange();range.selectNodeContents(document.querySelector("p"));getSelection().removeAllRanges();getSelection().addRange(range);void 0',
  );
  await click('.ctx-open');
  await exists('.ctx-read');
  await click('.ctx .chez-source button:nth-child(2)');
  await click('.ctx-read');
  await check(q('.ctx label textarea') + '?.value', 'Привет Мир');
  await click('.ctx .chez-source button:nth-child(3)');
  await click('.ctx-read');
  await exists('.ctx img');
  assert.match(await run(q('.ctx img') + '.src.slice(0,30)'), /^data:image\/png/);
  await click('.ctx-send');
  await ready();
  assert.match(requests[2].messages[1].content.at(-1).image_url.url, /^data:image\/png/);
  await check('document.querySelectorAll(".ai-msg__bubble img").length', 0);
  console.log('PASS selection and screenshot from active webview');
  const command =
    'Открой YouTube слева, ВК справа, громкость ВК 35%, не беспокоить на 2 секунды и создай заметку: тест, открой Spotify';
  await send(command);
  await exists('.ctx-confirm');
  await capture('ctx-plan');
  await click('.ctx-confirm + button');
  await check(q('.pane--primary') + '.dataset.slot', 'vk');
  assert.equal((await run('window.chinazes.notes.list()')).length, 0);
  await send(command);
  await click('.ctx-confirm');
  await check(q('.pane--primary') + '.dataset.slot', 'youtube');
  await check(ids, guests);
  const saved = await run('window.chinazes.notes.list()');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].text, 'тест, открой Spotify');
  await check(prefs + '.mixer.vk.volume', 35);
  await check(prefs + '.dnd', true);
  await check(prefs + '.dnd', false, 4500);
  await send('Открой YouTube слева и ВК справа семьдесят на тридцать');
  await exists('.ctx-confirm');
  await click('.ctx-confirm');
  await check(q('.split-size')+'.value','70');
  await check(ids, guests);
  console.log('PASS Chez applied spoken split ratio after approval, same live tabs');
  await send('Таймер на 1 секунду');
  await click('.ctx-confirm');
  await exists('.as-alarm');
  await click('.as-alarm button');
  assert.equal(requests.length, 3);
  console.log('PASS approval, cancellation, split without reload, volume, note, DND and timer expiry');
  await send('Подскажи по игре, где найти ключ?');
  await ready();
  assert.equal(requests.length,4);
  const contextual=JSON.stringify(requests.at(-1).messages.at(-1));
  assert.match(contextual,/Lumina/);
  assert.match(contextual,/без спойлеров/);
  assert.doesNotMatch(contextual,/data:image|image_url|screenshots/);
  console.log('PASS contextual game hint contains the title and no screen capture');
  let companion;
  app.once('browser-window-created', (_, w) => {
    companion = w;
    w.show = () => {};
  });
  await chez.show();
  const other = (s) => companion.webContents.executeJavaScript(s);
  for (let i = 0; i < 50; i++) {
    if (await other('document.querySelector(".ctx-open:enabled")!==null')) break;
    await wait(100);
  }
  const list = await other('window.chinazes.chez.hubRequest({type:"list"})');
  assert.equal(list.value.length, 2);
  assert.match(list.value[0].label, /YouTube/);
  const data = await other(
    'window.chinazes.chez.hubRequest({type:"capture",items:' +
      JSON.stringify(list.value.slice(0, 1)) +
      ',mode:"text"})',
  );
  assert.match(data.value[0].text, /Вторая панель/);
  const plan = await other('window.chinazes.chez.hubRequest({type:"plan",text:"Поменяй панели местами"})');
  const apply =
    'window.chinazes.chez.hubRequest({type:"apply",token:' + JSON.stringify(plan.value.token) + '})';
  assert.equal((await other(apply)).error, undefined);
  await check(q('.pane--primary') + '.dataset.slot', 'vk');
  assert.match((await other(apply)).error, /устарел/);
  console.log('PASS real companion IPC, single-use plans');
};
