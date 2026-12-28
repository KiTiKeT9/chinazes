const { app, ipcMain, session, BrowserWindow } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { TikTokRoute } = require('./tiktok-route');
const proxy = require('./proxy-manager');

function installTikTok(getMain, filter, options = {}) {
  const listeners = new Map();
  const partition = session.fromPartition('persist:tiktok');
  const route = new TikTokRoute({
    session: partition,
    probe: session.fromPartition('tiktok-probe'),
    resourcesDir: app.isPackaged ? process.resourcesPath : path.join(__dirname, '../../resources'),
    userDataDir: app.getPath('userData'),
    global: (ses) => proxy.applyToSession(ses),
    servers: () => proxy.getStoredConfig().xray?.servers || [],
    emit(state) {
      for (const wc of listeners.keys()) {
        if (!wc.isDestroyed()) wc.send('tiktok:state', state);
      }
    },
    ...options,
  });
  // Electron supports a single onBeforeRequest listener per session.
  filter.attach(partition, false, () => route.allowed);
  const local = pathToFileURL(path.join(__dirname, '../../dist/index.html')).href;
  const trusted = (wc) => {
    if (wc.getType() !== 'window' || !BrowserWindow.fromWebContents(wc)) return false;
    const url = wc.getURL().split(/[?#]/)[0];
    return url === local || (process.env.NODE_ENV === 'development' && url === 'http://127.0.0.1:5173/');
  };
  function track(wc) {
    if (listeners.has(wc)) return listeners.get(wc);
    const keys = new Set();
    listeners.set(wc, keys);
    const clear = () => {
      for (const key of keys) route.release(key);
      keys.clear();
    };
    wc.on('did-start-navigation', (_, url, inPlace, main) => {
      if (main && !inPlace) clear();
    });
    wc.on('render-process-gone', clear);
    wc.once('destroyed', () => { clear(); listeners.delete(wc); });
    return keys;
  }
  ipcMain.handle('tiktok:route', (event, action, input) => {
    const wc = event.sender;
    if (event.senderFrame !== wc.mainFrame || !trusted(wc)) throw Error('Недоступно');
    const keys = track(wc);
    if (action === 'account' && typeof input === 'string' && /^tiktok-acct-[a-f0-9]{32}$/.test(input)) {
      const ses = session.fromPartition('persist:' + input);
      filter.attach(ses,false,()=>route.allowed && route.sessions.has(ses));
      return route.addAccount(ses);
    }
    if (action === 'status') return route.status();
    if (action === 'retry') return route.connect();
    if (wc === getMain()?.webContents) {
      if (action === 'profiles') return route.profiles();
      if (action === 'save') return route.save(input);
    }
    if (typeof input !== 'string' || !/^[a-f0-9-]{36}$/.test(input)) throw Error('Нет панели');
    const key = wc.id + ':' + input;
    if (action === 'open') {
      keys.add(key);
      return route.open(key);
    }
    if (action === 'close' && keys.delete(key)) route.release(key);
  });
  app.on('before-quit', () => route.shutdown());
  return route;
}

module.exports = { installTikTok };
