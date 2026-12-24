const { Menu, BrowserWindow } = require('electron');

const maxBytes = 24 * 1024 * 1024;
const tooLarge = 'Изображение больше 24 МБ. Выбери другое.';
const fallback = 'Не удалось получить картинку. Скопируй изображение и вставь в «Оформление» через Ctrl+V.';

// Only the native image context menu can trigger a fetch. No URL from a renderer IPC.
async function readPicture(session, source) {
  if (!/^(?:https?:\/\/|data:image\/)/i.test(source) || source.length > maxBytes * 1.4) throw Error(fallback);
  if (source.startsWith('data:')) {
    const prefix = /^data:(image\/(?:jpeg|png|webp|avif));base64,/i.exec(source);
    if (!prefix) throw Error(fallback);
    const bytes = Buffer.from(source.slice(prefix[0].length), 'base64');
    if (bytes.length > maxBytes) throw Error(tooLarge);
    return { type: prefix[1].toLowerCase(), bytes };
  }
  const signal = AbortSignal.timeout(18000);
  const response = await session.fetch(source, { credentials: 'omit', redirect: 'error', signal });
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (
    !response.ok ||
    !response.body ||
    !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(type)
  ) {
    await response.body?.cancel();
    throw Error(fallback);
  }
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body.cancel();
    throw Error(tooLarge);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > maxBytes) throw Error(tooLarge);
    chunks.push(chunk);
  }
  return { type, bytes: Buffer.concat(chunks, total) };
}

function wallpaperMenu(
  contents,
  getMain,
  popup = (items) =>
    Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(contents.hostWebContents) }),
) {
  contents.on('context-menu', (event, params) => {
    if (params.mediaType !== 'image' || !params.hasImageContents || !params.srcURL) return;
    const host = getMain()?.webContents;
    if (!host || host.isDestroyed()) return;
    const { srcURL, x, y } = params;
    const notify = (data) => {
      if (!host.isDestroyed()) host.send('appearance:picture', data);
    };
    event.preventDefault();
    popup([
      {
        label: 'Установить как фон Chinazes',
        click: async () => {
          if (contents.isDestroyed()) return;
          notify({ loading: true });
          try {
            notify(await readPicture(contents.session, srcURL));
          } catch (err) {
            notify({ error: err.message === tooLarge ? tooLarge : fallback });
          }
        },
      },
      {
        label: 'Копировать изображение',
        click: () => {
          if (!contents.isDestroyed()) contents.copyImageAt(x, y);
        },
      },
    ]);
  });
}
module.exports = { wallpaperMenu, readPicture };
