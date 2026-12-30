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
  require('./resume').installResume(autoUpdater.httpExecutor, require('electron').net);
  autoUpdater.autoDownload = enabled();
  autoUpdater.autoInstallOnAppQuit = false;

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
      : /net::|ENOTFOUND|ECONN|ETIMEDOUT|network|fetch failed|premature close|terminated/i.test(message) ? 'network' : 'unknown';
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
  let token, deadline, writing = false;
  function backupError() {
    clearTimeout(deadline);
    if (state.event!=='backup') return;
    publish({event:'error', reason:'backup', version:state.version});
  }
  function requestCopy(version) {
    clearTimeout(deadline);
    autoUpdater.autoInstallOnAppQuit = false;
    token = require('node:crypto').randomUUID();
    writing = false;
    publish({event:'backup',version,token});
    deadline = setTimeout(backupError, 90000);
    deadline.unref();
  }
  autoUpdater.on('update-downloaded', info => requestCopy(info.version));
  handle('snapshot', async (id,data) => {
    if (state.event!=='backup' || id!==token || writing) return false;
    writing = true;
    try {
      if (data?.notes !== true || !data.profiles || !data.chats || !data.work || !data.look) throw Error('incomplete');
      data.notes = await require('./notes').snapshot();
      await require('./update-copies').localCopies().save(app.getVersion(),data);
      if (state.event==='backup' && id===token) ready(true);
      return true;
    } catch {
      if (state.event==='backup' && id===token) backupError();
      return false;
    }
  });
  handle('skip-copy', () => {
    if (state.reason!=='backup') return false;
    ready(false);
    return true;
  });
  function ready(saved) {
    clearTimeout(deadline);
    autoUpdater.autoInstallOnAppQuit = saved && enabled();
    // electron-updater checks this flag synchronously after update-downloaded.
    // Re-arm the exit hook only once the write and atomic rename have succeeded.
    if (autoUpdater.autoInstallOnAppQuit) autoUpdater.addQuitHandler?.();
    publish({ event: 'downloaded', version: state.version, saved, onQuit: autoUpdater.autoInstallOnAppQuit });
    if (window.isDestroyed() || window.streamer || window.isFocused() || !Notification.isSupported()) return;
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
  }

  // Electron's check result holds a Promise and cannot go through IPC.
  // Keep one check + download in flight, including manual retries.
  function check(manual) {
    if (rollback.busy) return false;
    if (state.event==='backup') return state;
    if (state.reason==='backup') {
      requestCopy(state.version);
      return state;
    }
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
    autoUpdater.autoDownload = autoUpdate;
    autoUpdater.autoInstallOnAppQuit = autoUpdate && state.event === 'downloaded' && state.saved;
    if (autoUpdater.autoInstallOnAppQuit) autoUpdater.addQuitHandler?.();
    if (state.event === 'downloaded') publish({ ...state, onQuit: autoUpdater.autoInstallOnAppQuit, deferred: false });
    return autoUpdate;
  }
  const rollback = require('./rollback').createRollback(window,autoUpdater,setAuto,enabled);
  handle('set-auto-update', value => rollback.busy ? enabled() : setAuto(value));
  handle('rollback-target',()=>rollback.target || null);
  const recover = ()=>installing || running || ['progress','checking','available','backup'].includes(state.event)
    ? {error:'Дождись завершения текущего обновления.'} : rollback.launch();
  handle('rollback',recover);
  if (rollback.target) window.recoverInstall = recover;
  if (app.isPackaged && process.env.NODE_ENV !== 'development' && autoUpdater.autoDownload) {
    const timer = setTimeout(() => check(false), 3000);
    window.once('closed', () => clearTimeout(timer));
  }
}

module.exports = { init };
