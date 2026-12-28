const { autoUpdater } = require('electron-updater');
const { app, ipcMain, Notification } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

function init({ window, logger = console }) {
  const settingsPath = path.join(app.getPath('userData'), 'app-settings.json');
  function settings() {
    try { return JSON.parse(fs.readFileSync(settingsPath, 'utf8')) || {}; }
    catch { return {}; }
  }
  const enabled = () => settings().autoUpdate !== false;
  autoUpdater.logger = logger;
  autoUpdater.autoDownload = autoUpdater.autoInstallOnAppQuit = enabled();

  // Keep the full display state so a slow renderer or a reload can recover it.
  let state = { event: 'none' };
  let checkedAt;
  let running = null;
  let installing = false;
  function publish(next) {
    state = { ...next, checkedAt };
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('updater:' + state.event, state);
    }
  }
  function failed(error) {
    logger.error('[updater]', error?.message || error);
    installing = false;
    const message = String(error?.message || error);
    const reason = /ENOSPC|not enough space/i.test(message) ? 'space'
      : /sha512|signature|checksum/i.test(message) ? 'integrity'
      : /net::|ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(message) ? 'network' : 'unknown';
    window.diagnostics?.add('update',reason);
    publish({ event: 'error', reason });
  }
  autoUpdater.on('update-available', info => {
    checkedAt = Date.now();
    publish({ event: 'available', version: info.version });
  });
  autoUpdater.on('update-not-available', () => {
    checkedAt = Date.now();
    publish({ event: 'none' });
  });
  autoUpdater.on('download-progress', p => publish({
    event: 'progress', version: state.version,
    percent: Math.min(100, Math.max(0, Number(p.percent) || 0)),
    transferred: p.transferred, total: p.total,
  }));
  autoUpdater.on('error', failed);
  autoUpdater.on('update-downloaded', info => {
    publish({ event: 'downloaded', version: info.version, onQuit: autoUpdater.autoInstallOnAppQuit });
    if (window.isDestroyed() || window.isFocused() || !Notification.isSupported()) return;
    try {
      const note = new Notification({
        title: 'Обновление Chinazes готово',
        body: state.onQuit ? 'Версия ' + state.version + ' установится при выходе.' : 'Перезапусти приложение для установки.',
      });
      note.on('click', () => {
        if (window.isDestroyed()) return;
        window.show();
        window.focus();
      });
      note.show();
    } catch (error) {
      logger.warn('[updater] Windows notification failed', error.message);
    }
  });

  // Electron's check result holds a Promise and cannot go through IPC.
  // Keep one check + download in flight, including manual retries.
  function check(manual) {
    if (rollback.busy) return false;
    if (running) return running;
    if (state.event === 'downloaded' || (!manual && !autoUpdater.autoDownload)) return state;
    running = (async () => {
      publish({ event: 'checking' });
      try {
        const result = await autoUpdater.checkForUpdates();
        if (result?.downloadPromise) await result.downloadPromise;
        else if (manual && result?.isUpdateAvailable) await autoUpdater.downloadUpdate();
        else if (state.event === 'checking') publish({ event: 'none' });
      } catch (error) {
        if (state.event !== 'error') failed(error);
      }
      return state;
    })().finally(() => { running = null; });
    return running;
  }
  function handle(channel, fn) {
    ipcMain.handle('updater:' + channel, (event, ...args) => {
      if (window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error('Invalid updater window');
      return fn(...args);
    });
  }
  handle('check', () => check(true));
  handle('state', () => state);
  handle('defer', () => {
    if (state.event !== 'downloaded' || installing || rollback.busy) return false;
    // One session only. Leave the user's automatic update preference intact.
    autoUpdater.autoInstallOnAppQuit = false;
    publish({ ...state, onQuit: false, deferred: true });
    return true;
  });
  handle('install', () => {
    if (state.event !== 'downloaded' || installing || rollback.busy) return false;
    installing = true;
    try {
      // The toast has already collected consent. Skip the setup wizard and reopen.
      autoUpdater.quitAndInstall(true, true);
    } catch (error) { failed(error); }
    return installing;
  });
  handle('get-auto-update', enabled);
  function setAuto(value) {
    const autoUpdate = !!value;
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify({ ...settings(), autoUpdate }, null, 2));
    autoUpdater.autoDownload = autoUpdater.autoInstallOnAppQuit = autoUpdate;
    if (state.event === 'downloaded') publish({ ...state, onQuit: autoUpdate, deferred: false });
    return autoUpdate;
  }
  const rollback = require('./rollback').createRollback(window,autoUpdater,setAuto,enabled);
  handle('set-auto-update', value => rollback.busy ? enabled() : setAuto(value));
  handle('rollback-target',()=>rollback.target || null);
  const recover = ()=>installing || running || ['progress','checking','available'].includes(state.event)
    ? {error:'Дождись завершения текущего обновления.'} : rollback.launch();
  handle('rollback',recover);
  if (rollback.target) window.recoverInstall = recover;
  if (app.isPackaged && process.env.NODE_ENV !== 'development' && autoUpdater.autoDownload) {
    const timer = setTimeout(() => check(false), 3000);
    window.once('closed', () => clearTimeout(timer));
  }
}

module.exports = { init };
