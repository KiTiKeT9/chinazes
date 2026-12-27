// Run after npm run build with Electron. Optional argument is a synthetic Russian WAV.
const { app, BrowserWindow, ipcMain, globalShortcut } = require('electron');
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const { installChez } = require('./src/main/chez-desktop');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'chez-test-'));
app.setPath('userData', dir);
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const requests = [];
ipcMain.handle('ai:providers', () => require('./src/main/ai-models').PROVIDERS);
ipcMain.on('ai:chat-stream', (e, { requestId, messages }) => {
  requests.push(messages);
  console.log('Turn', requests.length, messages.at(-1).content);
  e.sender.send('ai:stream-chunk', { requestId, delta: 'Привет!' });
  e.sender.send('ai:stream-done', { requestId });
});
app
  .whenReady()
  .then(async () => {
    const parent = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.resolve('src/main/preload.js') },
    });
    const { close: shutdown, show } = installChez(() => parent);
    await parent.loadURL('about:blank');
    let win;
    app.once('browser-window-created', (_, w) => {
      win = w;
      w.show = () => {};
      w.webContents.on('console-message', (_, level, m) => {
        if (level > 1 && !m.includes('Electron Security')) console.log(m.slice(0, 200));
      });
    });
    await show();
    const c = win.webContents;
    c.setAudioMuted(true);
    const run = (s) => c.executeJavaScript(s);
    const click = async (label) => {
      const button = `Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
      await until(() => run(`!!${button} && !${button}.disabled`));
      await run(`${button}.click()`);
    };
    async function shot(n) {
      await c.capturePage();
      await wait(350);
      fs.writeFileSync(path.join(dir, n + '.png'), (await c.capturePage()).toPNG());
    }
    async function until(fn, ms = 5000) {
      const end = Date.now() + ms;
      while (!(await fn())) {
        if (Date.now() > end)
          throw new Error('Timeout: ' + fn + ' ' + (await run('document.body.innerText')));
        await wait(120);
      }
    }
    console.log('Screenshots', dir);
    await until(() => globalShortcut.isRegistered('Ctrl+Shift+F8'));
    await wait(700);
    await shot('chat');
    await click('Профиль');
    await until(() => run("!!document.querySelector('.chez-details summary')"));
    await run("document.querySelector('.chez-details summary').click()");
    await until(() => run("!!document.querySelector('.chez-settings textarea')"));
    await run(`const area=document.querySelector('.chez-settings textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(area,'Тест диалога');
    area.dispatchEvent(new Event('input',{bubbles:true}));`);
    await click('Ctrl+Shift+F8');
    await wait(100);
    await run(
      `document.querySelector('.chez-settings .chez-row button').dispatchEvent(new KeyboardEvent('keydown',{code:'F9',ctrlKey:true,bubbles:true}))`
    );
    await shot('settings');
    await click('Сохранить');
    await until(() => globalShortcut.isRegistered('Ctrl+F9'));
    assert(!globalShortcut.isRegistered('Ctrl+Shift+F8'));
    await click('В чат');
    await click('Который час?');
    await wait(100);
    await run("document.querySelector('form').requestSubmit()");
    await until(() => run('/\\d+:\\d+/.test(document.body.innerText)'));
    await click('Включить 3D');
    await wait(1000);
    await click('Помаши');
    await wait(500);
    await shot('wave');
    await click('Прогулка');
    await wait(600);
    console.log('Walk', win.getBounds());
    await until(() => Math.abs(win.getBounds().width - 300) <= 2);
    const start = win.getBounds().x;
    await until(() => Math.abs(win.getBounds().x - start) > 48, 6500);
    await wait(1400);
    await shot('walk');
    console.log('After moving', win.getBounds());
    assert(Math.abs(win.getBounds().width - 300) <= 2);
    await run(
      "document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))"
    );
    await wait(300);
    await shot('dance');
    await run("window.chinazes.chez.motion('pause')");
    const paused = win.getBounds().x;
    await wait(800);
    assert.equal(win.getBounds().x, paused);
    await show();
    await wait(400);
    console.log('Returning', win.getBounds());
    await until(() => Math.abs(win.getBounds().width - 410) <= 2);
    await wait(500);
    if (process.argv[2]) {
      const wav = fs.readFileSync(process.argv[2]).toString('base64');
      await run(`window.streams=[]; window.spoken=[];
      const startBuffer = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args) {
        if(this.context.sampleRate===16000 || this.buffer?.sampleRate===16000) spoken.push(this.buffer.duration);
        return startBuffer.apply(this,args);
      };
      const originalSay=speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = utterance=>{
        utterance.volume=0;
        spoken.push(utterance.text);
        originalSay(utterance);
      };
      navigator.mediaDevices.getUserMedia=async()=>{
        const a=new AudioContext();
        const dest=a.createMediaStreamDestination();
        const src=a.createBufferSource();
        src.buffer=await a.decodeAudioData(Uint8Array.from(atob('${wav}'),c=>c.charCodeAt(0)).buffer);
        src.connect(dest);
        src.start(a.currentTime+.5);
        streams.push(dest.stream);
        return dest.stream;
      }; void 0`);
      c.send('chez:mic', 'toggle');
      await until(() => requests.length >= 2, 36000);
      await until(() => run('spoken.length>=2'));
      assert(await run('spoken.every(v=>Number.isFinite(v) && v>0)'));
      assert.equal(requests[1][0].content, 'Тест диалога');
      assert.equal(requests[1][2].content, 'Привет!');
      assert.equal(requests[1].length, 4);
      await until(() => run('streams.length===3'), 7000);
      c.send('chez:mic', 'toggle');
      await until(() => run('streams.every(s=>!s.active)'));
      console.log('Two voice turns OK. Capture stopped.');
    }
    shutdown();
    await until(() => !globalShortcut.isRegistered('Ctrl+F9'));
    console.log('Desktop test OK');
  })
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
