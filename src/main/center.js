const { app, ipcMain, webContents, dialog } = require('electron');
const fs = require('node:fs/promises');
const archive = require('./archive');
const notes = require('./notes');
const health = require('./tab-health');
module.exports = function center(getMain,panels = new Map()) {
  const owned = new Set();
  const hung = new Set();
  const statuses = new WeakMap();
  app.on('web-contents-created', (_, wc) => {
    if (wc.getType() !== 'webview') return;
    const id = wc.id;
    statuses.set(wc,health.track(wc));
    wc.on('unresponsive', () => hung.add(id));
    wc.on('responsive', () => hung.delete(id));
    wc.once('destroyed', () => hung.delete(id));
    if (!owned.has(wc.session)) {
      const ses = wc.session;
      owned.add(ses);
      ses.on('will-download', (event, item, source) => {
        if (!source || source.isDestroyed()) return;
        const status = statuses.get(source);
        if (status) {
          ++status.downloads;
          item.once('done',()=>{--status.downloads;});
        }
        if (source.hostWebContents !== getMain()?.webContents) return;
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
  handle('clear-account', async id => {
    if (typeof id !== 'string' || !/^[a-z0-9]+-acct-[a-f0-9]{32}$/.test(id)) return false;
    const account = require('electron').session.fromPartition('persist:' + id);
    if (webContents.getAllWebContents().some(w => !w.isDestroyed() && w.session === account)) return false;
    await account.clearStorageData();
    await account.clearCache();
    await account.clearAuthCache();
    return true;
  });
  handle('wallpaper', async (request) => {
    try {
      return await require('./desktop-wallpaper').readDesktop(request);
    } catch {
      return { error: 'Не удалось прочитать обои. Проверь доступ к файлу и повтори попытку.' };
    }
  });
  const memory = () => health.memory(process.getSystemMemoryInfo());
  handle('pressure', memory);
  ipcMain.handle('center:can-sleep', (event,id)=>{
    const guest = Number.isInteger(id) && webContents.fromId(id);
    if (!guest || guest.isDestroyed() || guest.hostWebContents!==event.sender ||
        event.senderFrame!==event.sender.mainFrame || guest.getType()!=='webview') return false;
    const status = statuses.get(guest);
    return !!status && !status.downloads && !hung.has(id) && !guest.isCurrentlyAudible() &&
      !guest.isLoading() && !guest.isCrashed() && !guest.isBeingCaptured() && !guest.isDevToolsOpened();
  });
  handle('metrics', () => {
    const rows = app.getAppMetrics();
    const vram = health.videoMemory();
    const resource = (row) => ({
      cpu: Math.max(0, row?.cpu?.percentCPUUsage || 0),
      mb: Math.round((row?.memory?.workingSetSize || 0) / 1024),
      vram: vram.get(row?.pid) ?? null,
    });
    const views = [];
    const detached = new Map([...panels].filter(([,win])=>!win.isDestroyed())
      .map(([slot,win])=>[win.webContents,slot]));
    for (const guest of webContents.getAllWebContents()) {
      if (
        guest.isDestroyed() ||
        guest.getType() !== 'webview' ||
        (guest.hostWebContents !== getMain().webContents && !detached.has(guest.hostWebContents))
      )
        continue;
      try {
        const pid = guest.getOSProcessId();
        const status = statuses.get(guest);
        views.push({
          id: guest.id,
          panel: detached.get(guest.hostWebContents),
          pid,
          title: guest.getTitle().slice(0, 120),
          hung: hung.has(guest.id) || guest.isCrashed(),
          downloads: status?.downloads || 0,
          audible: guest.isCurrentlyAudible(),
          issue: status?.problem || (status?.started && Date.now()-status.started>20000 ? 'slow' : null),
          ...resource(rows.find((m) => m.pid === pid)),
        });
      } catch {}
    }
    return {
      views,
      memory:memory(),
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
  const copies = require('./update-copies').localCopies();
  handle('copies', () => copies.list());
  handle('open-copy', async id => {
    pending = null;
    return prepare(await copies.read(id));
  });
  handle('import', async (pass) => {
    pending = null;
    const file = await dialog.showOpenDialog(getMain(), { filters, properties: ['openFile'] });
    if (file.canceled) return null;
    const path = file.filePaths[0];
    if ((await fs.stat(path)).size > archive.limit) throw Error('Копия больше 256 МБ.');
    return prepare(await archive.unseal(await fs.readFile(path), pass));
  });
  function prepare(copy) {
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
  }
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
