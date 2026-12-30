const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { synthesize, cancelSpeech, voices, voiceCatalog, installVoice, saveSpeechKey } = require('./chez-tts');
const { startWalk } = require('./chez-walk');
const { createDot } = require('./chez-dot');
const { watchMouse } = require('./chez-mouse');
const { diagnostic } = require('./dot-server');
const { fileURLToPath } = require('node:url');

const defaults = {
  provider: 'ai',
  hotkey: 'Ctrl+Shift+F8',
  prompt:
    'Ты — Чез, виртуальная помощница в Chinazes. Поддерживай живой диалог, учитывай предыдущие реплики. Отвечай кратко на языке пользователя. Если уместно, задай уточняющий вопрос.',
};
const isMouse = key => key === 'Mouse4' || key === 'Mouse5';
const validKey = (key) => isMouse(key) ||
  typeof key === 'string' &&
  /^(?:(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?F(?:[1-9]|1\d|2[0-4])|(?:Ctrl\+(?:Alt\+)?|Alt\+)(?:Shift\+)?(?:[A-Z0-9]|Space))$/.test(
    key,
  );

function installChez(getMain, dot = createDot(require('electron'))) {
  let companion,
    walker,
    registered,
    owner,
    lastPress = 0;
  let prefs = { ...defaults };
  const panels = new Set();
  const file = path.join(app.getPath('userData'), 'chez.json');
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.provider === 'dot') prefs.provider = 'dot';
    if (validKey(saved.hotkey)) prefs.hotkey = saved.hotkey;
    if (typeof saved.prompt === 'string' && saved.prompt.trim()) prefs.prompt = saved.prompt;
  } catch {}
  const trusted = (sender) => {
    if (sender !== getMain()?.webContents && sender !== companion?.webContents) return false;
    const url = new URL(sender.getURL());
    if (url.protocol === 'file:')
      return fileURLToPath(url) === path.resolve(__dirname, '../../dist/index.html');
    return process.env.NODE_ENV === 'development' && url.origin === 'http://127.0.0.1:5173';
  };
  function handle(name, callback) {
    ipcMain.handle('chez:' + name, (e, ...args) => {
      if (!trusted(e.sender) || e.senderFrame !== e.sender.mainFrame)
        throw new Error('Недоступно в этом окне');
      return callback(e.sender, ...args);
    });
  }
  const region = require('./region').installRegion({getMain,handle,trusted,panels});
  const documents = require('./chez-documents').installDocuments({getMain,handle,panels});
  // Only the trusted companion can request the main window's visible panels.
  const hubRequests = new Map();
  handle('hub-request', (sender, data) => {
    const main = getMain()?.webContents;
    if (sender !== companion?.webContents || !panels.has(sender) || !main || main.isDestroyed() ||
        !trusted(main) || hubRequests.size >= 5) return { error: 'Главное окно недоступно.' };
    const key = require('node:crypto').randomUUID();
    return new Promise(resolve => {
      const timeout = setTimeout(() => finish({ error: 'Главное окно не ответило.' }), 12000);
      function finish(result) {
        clearTimeout(timeout);
        hubRequests.delete(key);
        resolve(result);
      }
      hubRequests.set(key, finish);
      main.send('chez:hub-request', { key, data });
    });
  });
  handle('hub-result', (sender, key, result) => {
    if (sender === getMain()?.webContents) hubRequests.get(key)?.(result);
  });
  app.whenReady().then(() => dot.configure('resume'));
  app.on('before-quit', dot.stop);
  handle('quick-start', () => dot.configure('quick'));
  handle('ngrok-start', (_,token) => dot.configure('ngrok',token));
  handle('ngrok-site', () => shell.openExternal('https://dashboard.ngrok.com/get-started/your-authtoken'));
  handle('quick-stop', () => dot.configure('stop-quick'));
  handle('quick-pin', () => dot.pairing());
  handle('dot-status', () => dot.status());
  handle('dot-connect', (_, credentials) => dot.configure('connect', credentials));
  handle('dot-forget', () => dot.configure('forget'));
  let localTest;
  handle(
    'dot-test',
    () =>
      (localTest ||= diagnostic()
        .catch(() => false)
        .finally(() => {
          localTest = null;
        })),
  );
  handle('dot-ask', (sender, text) => {
    if (!panels.has(sender) || prefs.provider !== 'dot')
      return { error: 'Выбери ChatGPT Dot в настройках Чез.' };
    return dot.ask(sender, text);
  });
  handle('dot-cancel', (sender) => dot.cancel(sender));
  handle('voice-catalog',()=>voiceCatalog());
  handle('voice-install',(_,id)=>installVoice(id));
  handle('speech-key',(_,key)=>saveSpeechKey(key));
  handle('speak', (sender,text,voice,engine,rate,expression) => (panels.has(sender) ? synthesize(sender,text,voice,engine,rate,expression) : null));
  handle('voice-preview',(sender,voice,engine,rate,expression)=>synthesize(sender,
    engine==='silero'?'Ого, у нас получилось! Спасибо, что ты рядом. Хочешь попробовать ещё?':'Привет! Я Чез. Как тебе мой голос? Можем обсудить игру или просто поболтать.',
    voice,engine,rate,expression));
  handle('voices', sender => voices(sender));
  handle('stop-speech', (sender) => cancelSpeech(sender));
  let stopMouse;
  function release() {
    if (stopMouse) stopMouse();
    else if (registered) globalShortcut.unregister(registered);
    stopMouse = null;
    registered = null;
  }
  function trigger() {
    const now = Date.now();
    const repeat = !isMouse(registered) && now - lastPress < 520;
    lastPress = now;
    if (repeat) return;
    const focused = BrowserWindow.getFocusedWindow()?.webContents;
    const target = owner || (panels.has(focused) && focused) || panels.values().next().value;
    if (target && !target.isDestroyed()) target.send('chez:mic', 'toggle');
  }
  function bind(key) {
    if (registered === key) return true;
    try {
      const nextMouse = isMouse(key) ? watchMouse(key, trigger) : null;
      if (!nextMouse && !globalShortcut.register(key, trigger)) return false;
      release();
      stopMouse = nextMouse;
      registered = key;
      return true;
    } catch {
      return false;
    }
  }
  function leave(sender) {
    documents.stop(sender);
    dot.cancel(sender);
    cancelSpeech(sender);
    panels.delete(sender);
    if (owner === sender) owner = null;
    if (!panels.size) release();
  }
  const watched = new WeakSet();
  handle('panel', (sender, open) => {
    if (!open) {
      leave(sender);
      return;
    }
    if (!watched.has(sender)) {
      watched.add(sender);
      sender.once('destroyed', () => leave(sender));
      sender.on('render-process-gone', () => leave(sender));
      sender.on('did-start-loading', () => {
        if (sender.isLoadingMainFrame()) leave(sender);
      });
    }
    panels.add(sender);
    return { ...prefs, bound: bind(prefs.hotkey) };
  });
  handle('claim', (sender, active) => {
    if (!active) {
      if (owner === sender) owner = null;
      return;
    }
    if (!panels.has(sender)) throw new Error('Открой чат Чез');
    if (owner && owner !== sender && !owner.isDestroyed()) owner.send('chez:mic', 'off');
    owner = sender;
  });
  handle('preferences', () => ({ ...prefs, defaults }));
  handle('save', (_, value) => {
    if (!validKey(value?.hotkey) || typeof value.prompt !== 'string' || value.prompt.length > 32000)
      return { error: 'Проверь сочетание клавиш и длину промпта.' };
    if (!bind(value.hotkey)) return { error: isMouse(value.hotkey)
      ? 'Не удалось подключить боковую кнопку мыши в Windows.' : 'Сочетание уже занято. Выбери другое.' };
    const next = {
      hotkey: value.hotkey,
      prompt: value.prompt.trim() || defaults.prompt,
      provider: value.provider === 'dot' ? 'dot' : 'ai',
    };
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(next, null, 2));
      fs.renameSync(file + '.tmp', file);
    } catch {
      if (panels.size) bind(prefs.hotkey);
      else release();
      return { error: 'Не удалось сохранить настройки Чез.' };
    }
    if (prefs.provider !== next.provider) {
      for (const panel of panels) {
        dot.cancel(panel);
        panel.send('chez:mic', 'off');
      }
    }
    prefs = next;
    if (!panels.size) release();
    for (const panel of panels) panel.send('chez:preferences', prefs);
    return prefs;
  });
  app.on('will-quit', release);
  handle('show', (sender) => {
    if (sender === getMain()?.webContents) return show(false);
  });
  async function show(portrait) {
    if (companion) {
      companion.webContents.send('chez:restore');
      companion.show();
      companion.focus();
      return;
    }
    const { x, y, width, height } = screen.getDisplayMatching(getMain().getBounds()).workArea;
    const win = (companion = new BrowserWindow({
      width: 410,
      title: portrait ? 'Чез — превью' : 'Чез',
      height: Math.min(690, height),
      x: x + width - 426,
      y: y + Math.max(0, height - 706),
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      resizable: false,
      show: false,
      hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    }));
    function stopWalking() {
      walker?.stop();
      walker = null;
    }
    win.once('closed', () => {
      stopWalking();
      companion = null;
    });
    win.webContents.on('did-start-loading', stopWalking);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    try {
      if (process.env.NODE_ENV === 'development') await win.loadURL('http://127.0.0.1:5173/#chez');
      else
        await win.loadFile(path.join(__dirname, '../../dist/index.html'), {
          hash: 'chez',
          query: portrait ? { portrait: '1' } : {},
        });
      if (!win.isDestroyed()) win.show();
    } catch (error) {
      if (!win.isDestroyed()) win.destroy();
      throw error;
    }
  }
  handle('walk', (sender, enabled) => {
    if (sender !== companion?.webContents) return;
    if (enabled && !walker) walker = startWalk(companion,getMain);
    if (!enabled) {
      walker?.stop();
      walker = null;
    }
  });
  ipcMain.on('chez:motion', (e, action) => {
    if (e.sender === companion?.webContents && e.senderFrame === e.sender.mainFrame) walker?.action(action);
  });
  handle('site', async (_, address) => {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    await shell.openExternal(url.href);
    return true;
  });
  return { close: () => companion?.destroy(), show: () => show(false), preview: () => show(true),
    suspendPrivateTools: () => { region.suspend(); documents.suspend(); } };
}
module.exports = { installChez, validKey };
