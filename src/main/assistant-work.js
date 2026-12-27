const { desktopCapturer, dialog, BrowserWindow, session } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

function installWork(panelOnly) {
  panelOnly('ai:screen-list', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 200, height: 115 },
    });
    return sources.map((s) => ({ id: s.id, label: s.name, thumbnail: s.thumbnail.toDataURL() }));
  });
  panelOnly('ai:screen-frame', async (id) => {
    if (typeof id !== 'string' || !/^(window|screen):/.test(id)) throw Error('Выбери источник.');
    const sources = await desktopCapturer.getSources({
      types: [id.split(':')[0]],
      thumbnailSize: { width: 1440, height: 900 },
    });
    const source = sources.find((s) => s.id === id);
    if (!source || source.thumbnail.isEmpty()) throw Error('Источник закрыт или снимок недоступен.');
    return {
      id,
      label: source.name,
      image: 'data:image/jpeg;base64,' + source.thumbnail.toJPEG(80).toString('base64'),
    };
  });
  panelOnly('ai:check-code', (name, text) => {
    if (typeof text !== 'string' || text.length > 500000) throw Error('Файл слишком большой.');
    try {
      if (/\.json$/i.test(name)) JSON.parse(text);
      else if (/\.(js|cjs)$/i.test(name)) new vm.Script(text, { filename: 'preview.js' });
      else return 'Нет проверки для этого формата. Доступны JS (скрипт), CJS и JSON.';
      return 'Синтаксис проверен без запуска.';
    } catch (e) {
      return 'Ошибка синтаксиса · ' + e.message.slice(0, 180);
    }
  });
  panelOnly('ai:save-code', async (name, text) => {
    if (typeof name !== 'string' || typeof text !== 'string' || text.length > 500000)
      throw Error('Не удалось сохранить файл.');
    const safe = path
      .basename(name)
      .replace(/[^\p{L}\p{N}._ -]/gu, '_')
      .slice(0, 100);
    const result = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Сохранить предложенный код',
      defaultPath: safe || 'example.txt',
      properties: ['showOverwriteConfirmation'],
    });
    if (result.canceled || !result.filePath) return '';
    await fs.writeFile(result.filePath, text, 'utf8');
    return path.basename(result.filePath);
  });
}

function configureBrowser(contents) {
  if (contents.session !== session.fromPartition('assistant-browser') &&
      contents.session !== session.fromPartition('game-browser')) return false;
  const ses = contents.session;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const event of ['will-navigate', 'will-redirect'])
    contents.on(event, (e, url) => {
      if (!/^https?:\/\//i.test(url)) e.preventDefault();
    });
  return true;
}
module.exports = { installWork, configureBrowser };
