// End-to-end test with the official Windows tunnel binary. Both the control
// plane and the webhook recipient are test doubles, isolated from ChatGPT.
const { app, BrowserWindow, safeStorage, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { Webhook } = require('standardwebhooks');
const { installChez } = require('./src/main/chez-desktop');
const { createDot } = require('./src/main/chez-dot');
const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'chez-dot-test-'));
app.setPath('userData', temp);
const id = 'tunnel_' + '0123456789abcdef'.repeat(2);
const key = 'local-runtime-test-' + randomBytes(12).toString('hex');
const secret = 'whsec_' + randomBytes(32).toString('base64');
const incoming = [],
  outgoing = [],
  events = [];
let dot;
const control = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.headers.authorization !== 'Bearer ' + key) {
    res.writeHead(401);
    return res.end();
  }
  if (req.url.includes('/poll')) {
    await wait(95);
    return res.end(JSON.stringify({ commands: incoming.splice(0, 1) }));
  }
  if (req.url.endsWith('/response')) {
    const parts = [];
    for await (const part of req) parts.push(part);
    outgoing.push(JSON.parse(Buffer.concat(parts).toString()));
    return res.end('{}');
  }
  res.end(JSON.stringify({ id, object: 'tunnel' }));
});
async function until(fn, label, ms = 10000) {
  const limit = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > limit) throw Error('Timed out waiting for ' + label);
    await wait(100);
  }
}
async function rpc(method, params = {}) {
  const idx = outgoing.length;
  incoming.push({
    request_id: 'test_' + idx,
    shard_token: 'fixture',
    command_type: 'jsonrpc',
    created_at: new Date().toISOString(),
    channel: 'main',
    headers: {},
    jsonrpc: { jsonrpc: '2.0', id: idx + 1, method, params },
  });
  await until(() => outgoing.length > idx, method);
  const response = outgoing[idx];
  assert(
    response.resp_json?.result && !response.resp_json.result.isError,
    method + ' failed: ' + JSON.stringify(response).slice(0, 350),
  );
  return response.resp_json.result;
}
async function test() {
  control.listen(0, '127.0.0.1');
  await once(control, 'listening');
  dot = createDot(
    { app, safeStorage },
    {
      spawnClient: (bin, args, options) => {
        assert(!args.join(' ').includes(key));
        return spawn(
          bin,
          [...args, '--control-plane.base-url', 'http://127.0.0.1:' + control.address().port],
          { ...options, stdio: 'inherit' },
        );
      },
      submit: async (_, raw, h) => {
        const event = new Webhook(secret).verify(raw, h);
        if (event.type === 'verification') return { status: 200, challenge: event.challenge };
        events.push(event);
        return { status: 202 };
      },
    },
  );
  const parent = new BrowserWindow({ show: false });
  ipcMain.handle('ai:providers',()=>require('./src/main/ai-models').PROVIDERS);
  const chez = installChez(() => parent, dot);
  let win;
  app.once('browser-window-created', (_, w) => {
    win = w;
    w.show = () => {};
    w.webContents.setAudioMuted(true);
  });
  await chez.preview();
  const c = win.webContents;
  const run = (script) => c.executeJavaScript(script);
  const click = (label) =>
    run(
      '[...document.querySelectorAll("button")].find(b=>b.textContent===' +
        JSON.stringify(label) +
        ').click()',
    );
  const text = () => run('document.body.innerText');
  const capture = async (name) => {
    await c.capturePage();
    await wait(350);
    fs.writeFileSync(path.join(temp, name + '.png'), (await c.capturePage()).toPNG());
  };
  await until(async () => (await text()).includes('Проба голоса'), 'panel');
  await click('Профиль');
  await until(async () => (await text()).includes('Промпт Чез'), 'profile');
  await run('document.querySelector(".as-manager .chez-details").open=true');
  await until(async () => (await text()).includes('ChatGPT Dot'), 'settings');
  await click('ChatGPT Dot');
  await wait(400);
  await click('Локальный сервер');
  await until(async () => (await text()).includes('Запустить локальный сервер'), 'quick mode');
  await click('ngrok');
  await until(async () => (await text()).includes('Authtoken ngrok'), 'ngrok mode');
  await click('Запустить локальный сервер');
  await until(async () => (await text()).includes('Нужен Authtoken'), 'missing token');
  const agent = require('./src/main/ngrok-tunnel').worker();
  try {
    const loaded = once(agent, 'message', {signal: AbortSignal.timeout(8000)});
    agent.send({});
    assert.equal((await loaded)[0].type, 'loaded');
  } finally {agent.kill();}
  console.log('ngrok SDK loaded in Electron');
  await click('OpenAI Tunnel');
  await until(async () => (await text()).includes('Runtime API key'), 'OpenAI mode');
  await capture('dot-initial');
  await click('Проверить локально без аккаунта');
  await until(async () => (await text()).includes('Локальный тест пройден'), 'local diagnostic');
  const fill = (selector, value) =>
    run(
      '(()=>{ const f=document.querySelector(' +
        JSON.stringify(selector) +
        ');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f),"value").set.call(f,' +
        JSON.stringify(value) +
        '); f.dispatchEvent(new Event("input",{bubbles:true}));})()',
    );
  await fill('.chez-dot-card input', id);
  await fill('.chez-dot-card input[type=password]', key);
  await click('Подключить');
  await until(() => dot.status().ready, 'tunnel ready: ' + JSON.stringify(dot.status()));
  console.log('Official runtime ready');
  await rpc('initialize', {
    protocolVersion: '2025-11-25',
    clientInfo: { name: 'test', version: '1.0' },
    capabilities: {},
  });
  assert.equal((await rpc('events/list')).events[0].name, 'chez.message');
  assert.equal((await rpc('tools/list')).tools[0].name, 'chez_reply');
  await rpc('events/subscribe', {
    name: 'chez.message',
    arguments: {},
    delivery: { mode: 'webhook', secret, url: 'https://test.chatgpt.com/local-only' },
  });
  await until(async () => (await text()).includes('Подписка активна'), 'active status');
  const sealed = fs.readFileSync(path.join(temp, 'chez-dot.bin'));
  assert(!sealed.includes(key) && !sealed.includes(secret));
  await click('Mouse4 · Назад');
  await click('Сохранить');
  await until(async () => (await text()).includes('Сохранено.'), 'preferences saved');
  await click('В чат');
  await until(async () => (await text()).includes('Проба голоса'), 'chat');
  assert.equal(await run('window.chinazes.chez.preferences().then(p=>p.hotkey)'), 'Mouse4');
  await click('Голос');
  await run(
    'window.audioCount=0; const play=AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start=function(...args){window.audioCount++;return play.apply(this,args);};void 0',
  );
  let ai = false;
  ipcMain.on('ai:chat-stream', () => {
    ai = true;
  });
  async function send(phrase) {
    await fill('textarea', phrase);
    await run('document.querySelector("form").requestSubmit()');
  }
  await send('Запомни, что эта фраза остаётся локально');
  await until(async () => (await text()).includes('Память · 1'), 'local memory');
  assert.equal(events.length, 0);
  await send('Тест Чез');
  await until(() => events.length === 1, 'first message');
  assert.deepEqual(Object.keys(events[0].data).sort(), ['request_id', 'text']);
  assert.equal(events[0].data.text, 'Тест Чез');
  const answer = 'Тестовый ответ для проверки голоса.';
  await rpc('tools/call', {
    name: 'chez_reply',
    arguments: { request_id: events[0].data.request_id, text: answer },
  });
  await until(() => run('window.audioCount>0'), 'native voice');
  assert((await text()).includes(answer));
  await capture('dot-reply');
  await send('Вторая реплика');
  await until(() => events.length === 2, 'second message');
  await click('Отменить ожидание');
  await until(async () => (await text()).includes('отменено'), 'cancel');
  assert(!ai);
  dot.stop();
  await dot.configure('resume');
  await until(() => dot.status().available, 'resume encrypted subscription');
  await dot.configure('forget');
  assert(!fs.existsSync(path.join(temp, 'chez-dot.bin')));
  chez.close();
  console.log('OK: tunnel, subscription, reply, speech, cancel, restart, disconnect');
}
app
  .whenReady()
  .then(test)
  .then(() => finish(0))
  .catch((e) => {
    console.error(e.message, dot?.status());
    finish(1);
  });
function finish(code) {
  dot?.stop();
  control.close();
  control.closeAllConnections();
  app.exit(code);
}
