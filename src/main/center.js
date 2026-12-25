const { app, ipcMain, webContents, dialog } = require('electron');
const fs = require('node:fs/promises');
const archive = require('./archive');
const notes = require('./notes');
module.exports = function center(getMain) {
  const owned = new Set();
  const hung = new Set();
  app.on('web-contents-created', (_, wc) => {
    if (wc.getType() !== 'webview') return;
    const id = wc.id;
    wc.on('unresponsive', () => hung.add(id));
    wc.on('responsive', () => hung.delete(id));
    wc.once('destroyed', () => hung.delete(id));
    if (!owned.has(wc.session)) {
      const ses = wc.session;
      owned.add(ses);
      ses.on('will-download', (event, item, source) => {
        if (!source || source.isDestroyed() || source.hostWebContents !== getMain()?.webContents) return;
        const name = item.getFilename();
        item.once('done', (_, state) => {
          const main = getMain();
          if (main && !main.isDestroyed())
            main.webContents.send('center:event', { kind: 'download', name, state });
        });
      });
    }
  });
  function handle(id, fn) {
    ipcMain.handle('center:' + id, async (e, ...args) => {
      if (!getMain() || e.sender !== getMain().webContents || e.senderFrame !== e.sender.mainFrame)
        throw Error('Только из главного окна');
      return fn(...args);
    });
  }
  require('./live-wallpaper').install(handle, getMain);
  handle('wallpaper', async (request) => {
    try {
      return await require('./desktop-wallpaper').readDesktop(request);
    } catch {
      return { error: 'Не удалось прочитать обои. Проверь доступ к файлу и повтори попытку.' };
    }
  });
  handle('metrics', () => {
    const rows = app.getAppMetrics();
    const resource = (row) => ({
      cpu: Math.max(0, row?.cpu?.percentCPUUsage || 0),
      mb: Math.round((row?.memory?.workingSetSize || 0) / 1024),
    });
    const views = [];
    for (const guest of webContents.getAllWebContents()) {
      if (
        guest.isDestroyed() ||
        guest.getType() !== 'webview' ||
        guest.hostWebContents !== getMain().webContents
      )
        continue;
      try {
        const pid = guest.getOSProcessId();
        views.push({
          id: guest.id,
          pid,
          title: guest.getTitle().slice(0, 120),
          hung: hung.has(guest.id) || guest.isCrashed(),
          ...resource(rows.find((m) => m.pid === pid)),
        });
      } catch {}
    }
    return {
      views,
      total: rows
        .map(resource)
        .reduce((s, m) => ({ cpu: s.cpu + m.cpu, mb: s.mb + m.mb }), { cpu: 0, mb: 0 }),
      gpu: resource(rows.find((m) => m.type === 'GPU')),
    };
  });
  const filters = [{ name: 'Chinazes', extensions: ['chz'] }];
  let pending = null;
  handle('export', async (data, pass) => {
    const file = await dialog.showSaveDialog(getMain(), {
      filters,
      defaultPath: 'Chinazes-' + new Date().toISOString().slice(0, 10) + '.chz',
    });
    if (file.canceled) return false;
    if (data.notes === true) data.notes = await notes.snapshot();
    const encrypted = await archive.seal({ format: 1, data }, pass);
    await fs.writeFile(file.filePath, encrypted, { flag: 'wx' });
    return true;
  });
  handle('import', async (pass) => {
    pending = null;
    const file = await dialog.showOpenDialog(getMain(), { filters, properties: ['openFile'] });
    if (file.canceled) return null;
    const path = file.filePaths[0];
    if ((await fs.stat(path)).size > archive.limit) throw Error('Копия больше 256 МБ.');
    const copy = await archive.unseal(await fs.readFile(path), pass);
    if (copy.format !== 1 || !copy.data || typeof copy.data !== 'object')
      throw Error('Формат не поддерживается.');
    const { notes: items, ...data } = copy.data;
    const token = require('node:crypto').randomUUID();
    if (items) {
      pending = { token, items };
      setTimeout(() => {
        if (pending?.token === token) pending = null;
      }, 300000).unref();
    }
    return { ...data, ...(items ? { notes: token } : {}) };
  });
  handle('merge', async (token) => {
    if (!pending || pending.token !== token) throw Error('Снова выбери файл.');
    const { items } = pending;
    pending = null;
    return notes.merge(items);
  });
  handle('forget', () => {
    pending = null;
  });
};
