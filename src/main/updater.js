
const { autoUpdater } = require('electron-updater');
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow = null;
let lastInfo = null;
let settingsPath;

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

function send(channel, payload) {
  try { mainWindow?.webContents?.send(channel, payload); } catch {}
}

function attachLogging(logger) {
  autoUpdater.logger = logger;
  autoUpdater.on('checking-for-update', () => logger.log('[updater] checking…'));
  autoUpdater.on('update-available',   (i) => { lastInfo = i; logger.log('[updater] available', i?.version); send('updater:available', i); });
  autoUpdater.on('update-not-available', (i) => { logger.log('[updater] up to date', i?.version); send('updater:none', i); });
  autoUpdater.on('error',              (e) => { logger.error('[updater] error', e?.message); send('updater:error', String(e?.message || e)); });
  autoUpdater.on('download-progress',  (p) => send('updater:progress', { percent: p.percent, transferred: p.transferred, total: p.total }));
  autoUpdater.on('update-downloaded',  (i) => { lastInfo = i; logger.log('[updater] downloaded', i?.version); send('updater:downloaded', i); });
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    return JSON.parse(raw);
  } catch { return {}; }
}

function saveSettings(s) {
  try {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2), 'utf8');
  } catch {}
}

function getAutoUpdateEnabled() {
  const s = loadSettings();
  return s.autoUpdate !== false;
}

function setAutoUpdateEnabled(val) {
  const s = loadSettings();
  s.autoUpdate = !!val;
  saveSettings(s);
  autoUpdater.autoDownload = !!val;
  autoUpdater.autoInstallOnAppQuit = !!val;
}

function init({ window, logger = console }) {
  mainWindow = window;
  settingsPath = path.join(app.getPath('userData'), 'app-settings.json');
  attachLogging(logger);

  // Apply persisted auto-update preference
  const autoUpdate = getAutoUpdateEnabled();
  autoUpdater.autoDownload = autoUpdate;
  autoUpdater.autoInstallOnAppQuit = autoUpdate;

  // Skip in dev (electron-updater needs a packaged build with metadata)
  if (process.env.NODE_ENV === 'development') {
    logger.log('[updater] skipped (dev mode)');
    return;
  }

  ipcMain.handle('updater:check', async () => {
    try { return await autoUpdater.checkForUpdates(); }
    catch (e) { return { error: String(e?.message || e) }; }
  });
  ipcMain.handle('updater:install', () => {
    autoUpdater.quitAndInstall(false, true);
  });
  ipcMain.handle('updater:state', () => lastInfo);
  ipcMain.handle('updater:get-auto-update', () => getAutoUpdateEnabled());
  ipcMain.handle('updater:set-auto-update', (_e, val) => { setAutoUpdateEnabled(val); return val; });

  // Only check on launch if auto-update is enabled
  if (autoUpdate) {
    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch((e) =>
        logger.error('[updater] check failed', e?.message)
      );
    }, 3000);
  }
}

module.exports = { init };
