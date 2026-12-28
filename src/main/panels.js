const { BrowserWindow, webContents, ipcMain, shell } = require('electron');
const { fileURLToPath } = require('node:url');
const path = require('node:path');

// The auxiliary window loads our renderer. Remote content stays in a webview
// with the same service partition as in the main window.
module.exports = function installPanels(getMain, show = true, openSite = url => shell.openExternal(url)) {
  const windows = new Map();
  const trusted = (e) => e.sender === getMain()?.webContents && e.senderFrame === e.sender.mainFrame;
  // The library is shared by the main window and detached players. Remote
  // webviews and navigated frames cannot use this host-only action.
  ipcMain.handle('panel:music-site', async (event, address) => {
    if (event.senderFrame !== event.sender.mainFrame || typeof address !== 'string' || address.length > 1024) return false;
    if (!trusted(event) && ![...windows.values()].some(w=>!w.isDestroyed() && event.sender===w.webContents)) return false;
    try {
      const owner = new URL(event.sender.getURL());
      const local = owner.protocol==='file:' && fileURLToPath(owner)===path.resolve(__dirname,'../../dist/index.html');
      if (!local && !(process.env.NODE_ENV==='development' && owner.origin==='http://127.0.0.1:5173')) return false;
      const url = new URL(address);
      if (url.protocol!=='https:' || url.username || url.password) return false;
      await openSite(url.href);
      return true;
    } catch { return false; }
  });
  ipcMain.handle('panel:open', async (event, { slot, source, before, index }) => {
    if (!trusted(event) || typeof slot !== 'string' || !/^[\w.@:-]{1,160}$/.test(slot)) return false;
    const guest = webContents.fromId(source);
    if (!guest || guest.hostWebContents !== event.sender || guest.getType() !== 'webview') return false;
    if (windows.has(slot)) {
      windows.get(slot).focus();
      return false;
    }
    const position=require('./placement').rememberPosition('panel:'+slot);
    const panel = new BrowserWindow({
      width: 850,
      height: 720,
      ...position.bounds,
      minWidth: 440,
      minHeight: 350,
      show: false,
      backgroundColor: '#10111d',
      autoHideMenuBar: true,
      title: 'Chinazes',
      webPreferences: {
        webviewTag: true,
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.js'),
      },
    });
    const owner = getMain();
    const destroy = () => {
      if (!panel.isDestroyed()) panel.destroy();
    };
    owner.once('closed', destroy);
    windows.set(slot, panel);
    let ready = false;
    panel.on('closed', () => {
      owner.removeListener('closed', destroy);
      windows.delete(slot);
      if (ready && !owner.isDestroyed()) owner.webContents.send('panel:returned', { slot, before, index });
    });
    try {
      if (process.env.NODE_ENV === 'development')
        await panel.loadURL('http://127.0.0.1:5173/?panel=' + encodeURIComponent(slot) + '#panel');
      else
        await panel.loadFile(path.join(__dirname, '../../dist/index.html'), {
          query: { panel: slot },
          hash: 'panel',
        });
      if (panel.isDestroyed()) return false;
      ready = true;
      if (show && position.maximized) panel.maximize();
      if (show) panel.show();
      position.watch(panel);
      return true;
    } catch {
      destroy();
      return false;
    }
  });
  ipcMain.handle('panel:float', (event, value) => {
    const panel = [...windows.values()].find((w) => !w.isDestroyed() && w.webContents === event.sender);
    if (!panel || event.senderFrame !== event.sender.mainFrame) return false;
    const pinned = value?.pinned === true;
    panel.setOpacity(Math.max(0.45, Math.min(1, Number(value?.opacity) || 1)));
    if (panel.isAlwaysOnTop() !== pinned) panel.setAlwaysOnTop(pinned, 'floating');
    // Some Windows desktops ignore the floating level for detached players.
    if (process.platform === 'win32' && pinned && !panel.isAlwaysOnTop()) {
      panel.setAlwaysOnTop(true, 'pop-up-menu');
    }
    return { pinned: panel.isAlwaysOnTop(), opacity: panel.getOpacity() };
  });
  ipcMain.on('panel:focus', (event, slot) => {
    if (trusted(event)) {
      const panel = windows.get(slot);
      panel?.restore();
      panel?.focus();
    }
  });
  ipcMain.on('panel:notify', (e, data) => {
    if ([...windows.values()].some((w) => w.webContents === e.sender) && e.senderFrame === e.sender.mainFrame)
      getMain()?.webContents.send('panel:notification', data);
  });
  return windows;
};
