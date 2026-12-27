const { BrowserWindow, ipcMain, globalShortcut, screen } = require('electron');
const path = require('node:path');

function installOverlay(main, showChez, detached = new Map()) {
  let panel, shortcut = '', features = {};
  const players = new Map();
  const owners = () => [main, ...detached.values()].filter(win => !win.isDestroyed());
  function broadcast(action) {
    for (const win of owners()) win.webContents.send('game:control', action);
  }
  function publish() {
    if (panel && !panel.isDestroyed()) panel.webContents.send('game:track', [...players.values()]);
  }
  const allowed = ['Ctrl+Shift+F10','Ctrl+Shift+F11','Alt+Shift+O'];
  function send(channel, data) {
    if (!main.isDestroyed()) main.webContents.send('game:' + channel, data);
  }
  async function toggle() {
    if (panel) {
      panel.close();
      return true;
    }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width = Math.min(524, area.width - 24);
    const height = Math.min(628, area.height - 24);
    const win = panel = new BrowserWindow({
      title: 'Chinazes · Игра', width, height, minWidth: Math.min(width,380), minHeight: Math.min(height,395),
      x: area.x + area.width - width - 12, y: area.y + Math.round((area.height - height) / 2),
      show:false, frame:false, alwaysOnTop:true, skipTaskbar:true, backgroundColor:'#191727',
      webPreferences:{preload:path.join(__dirname,'game-preload.js'), sandbox:true, contextIsolation:true,
        nodeIntegration:false, webviewTag:true},
    });
    win.once('closed', () => {
      if (panel !== win) return;
      panel = null;
      players.clear();
      broadcast('idle');
    });
    win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('will-attach-webview', (event, prefs, params) => {
      if (params.partition !== 'game-browser' || params.src !== 'about:blank') return event.preventDefault();
      delete prefs.preload;
      Object.assign(prefs, {nodeIntegration:false, contextIsolation:true, sandbox:true, webSecurity:true});
    });
    win.webContents.on('did-attach-webview', (_, guest) => {
      guest.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape' && !win.isDestroyed()) {
          event.preventDefault();
          win.close();
        }
      });
    });
    try {
      if (process.env.NODE_ENV === 'development') await win.loadURL('http://127.0.0.1:5173/game.html');
      else await win.loadFile(path.join(__dirname, '../../dist/game.html'));
      if (!win.isDestroyed()) {
        win.show();
        win.setAlwaysOnTop(true, 'pop-up-menu');
        setTimeout(() => {
          if (!win.isDestroyed() && !win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'pop-up-menu');
        }, 150);
      }
      return true;
    } catch {
      if (!win.isDestroyed()) win.destroy();
      return false;
    }
  }
  function bind(key) {
    if (key === shortcut) return true;
    if (key && !allowed.includes(key)) return false;
    try {
      if (shortcut) globalShortcut.unregister(shortcut);
      shortcut = '';
      if (key && !globalShortcut.register(key, toggle)) return false;
      shortcut = key;
      return true;
    } catch { return false; }
  }
  ipcMain.handle('game:configure', (e, key, prefs) => {
    if (e.sender !== main.webContents || typeof key !== 'string') return false;
    features = {ai: !!prefs?.ai, notes: !!prefs?.notes};
    if (panel) panel.webContents.send('game:features', features);
    return bind(key);
  });
  ipcMain.handle('game:toggle', e => e.sender === main.webContents && toggle());
  ipcMain.handle('game:command', (e, action) => {
    if (!panel || e.sender !== panel.webContents) return false;
    if (action === 'features') return features;
    if (action === 'close') return panel.close();
    if (action === 'chez' && features.ai) {
      panel.close();
      return showChez();
    }
    if (action === 'notes') { send('control', action); return true; }
    if (action === 'sync') { broadcast('sync'); return true; }
    if (action === 'auto') { broadcast('auto'); return true; }
    const owner = owners().find(win => win.webContents.id === action?.owner);
    if (!owner || !['select','prev','play','pause','next'].includes(action?.action) ||
        !players.get(action.owner)?.sources.some(item => item.id === action.id && item.track)) return false;
    owner.webContents.send('game:control', {action:action.action, id:action.id});
    return true;
  });
  const watching = new WeakSet();
  const forward = (e, snapshot) => {
    if (!panel || e.senderFrame !== e.sender.mainFrame || !owners().some(win => win.webContents === e.sender)) return;
    const owner = e.sender.id;
    if (!watching.has(e.sender)) {
      watching.add(e.sender);
      e.sender.once('destroyed', () => { players.delete(owner); publish(); });
    }
    // A newly opened or reloaded panel asks whether it should report playback.
    if (!snapshot) {
      players.delete(owner);
      publish();
      e.sender.send('game:control','sync');
    } else {
      players.set(owner, {...snapshot, owner, detached: e.sender !== main.webContents});
      publish();
    }
  };
  ipcMain.on('game:track', forward);
  main.once('closed', () => {
    bind('');
    panel?.destroy();
    ipcMain.removeListener('game:track', forward);
    ['game:command', 'game:toggle', 'game:configure'].forEach(name => ipcMain.removeHandler(name));
  });
  return () => panel;
}
module.exports = {installOverlay};
