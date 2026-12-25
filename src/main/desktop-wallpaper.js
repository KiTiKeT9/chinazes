const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);

const types = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};
const MB = 1024 * 1024;
const local = (file) =>
  typeof file === 'string' &&
  /^[A-Za-z]:[\\/]/.test(file) &&
  !file.slice(2).includes(':') &&
  !file.includes('\0');
async function stat(file) {
  if (!local(file)) return null;
  const s = await fs.stat(file).catch(() => null);
  return s?.isFile() && s.size > 0 ? s : null;
}
async function json(file) {
  const s = await stat(file);
  if (!s || s.size > 12 * MB) return null;
  try {
    return JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}
function windowsFile() {
  try {
    const get = require('koffi')
      .load('user32.dll')
      .func('int __stdcall SystemParametersInfoW(unsigned int,unsigned int,void*,unsigned int)');
    const data = Buffer.alloc(32768 * 2);
    if (get(0x73, 32768, data, 0)) return data.toString('utf16le').split('\0')[0];
  } catch {}
  return '';
}
let lastConfig;
async function engineConfig() {
  if (lastConfig && (await stat(lastConfig))) return lastConfig;
  // Read only the installation directory. No command or executable from a wallpaper is run.
  const script = String.raw`[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
 Get-Process -Name wallpaper32,wallpaper64 -ErrorAction SilentlyContinue | ForEach-Object {if($_.Path){Split-Path -LiteralPath $_.Path}}
 $steam=(Get-ItemProperty -LiteralPath 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
 if($steam){Join-Path $steam 'steamapps\common\wallpaper_engine'}
 exit 0`;
  const paths = [];
  try {
    const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await execFile(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 6000,
      maxBuffer: 32768,
    });
    paths.push(...stdout.trim().split(/\r?\n/));
  } catch {}
  if (process.env['ProgramFiles(x86)'])
    paths.push(
      path.join(process.env['ProgramFiles(x86)'], 'Steam', 'steamapps', 'common', 'wallpaper_engine'),
    );
  for (const folder of paths) {
    if (!local(folder)) continue;
    const file = path.join(folder, 'config.json');
    if (await stat(file)) {
      lastConfig = file;
      return file;
    }
  }
  return null;
}
async function engineFiles(config) {
  const settings = await json(config);
  if (!settings) return [];
  const files = [];
  for (const user of Object.values(settings)) {
    const selected = user?.general?.wallpaperconfig?.selectedwallpapers;
    for (const item of Object.values(selected || {})) {
      if (local(item?.file) && !files.includes(item.file)) files.push(item.file);
    }
  }
  return files.slice(0, 12);
}
async function sceneFile(config, index, version) {
  if (!Number.isInteger(index) || index < 0 || index >= 12 || !/^[a-f0-9]{64}$/.test(version)) return null;
  const selected = (await engineFiles(config))[index];
  if (!selected || !/^scene\.(pkg|json)$/i.test(path.basename(selected))) return null;
  const file = await fs.realpath(selected).catch(() => null);
  if (!local(file) || !/^scene\.(pkg|json)$/i.test(path.basename(file))) return null;
  const project = await json(path.join(path.dirname(file), 'project.json'));
  if (String(project?.type).toLowerCase() !== 'scene') return null;
  // A saved cover may belong to an earlier selection when sync is disabled.
  const cover = await fromEngine(file, true);
  return cover?.version === version ? file : null;
}
async function candidate(file, preview = false) {
  if (!local(file)) return null;
  const type = types[path.extname(file).toLowerCase()];
  if (!type || (preview && !type.startsWith('image/'))) return null;
  const s = await stat(file);
  if (!s || s.size > (type.startsWith('video/') ? 120 : 32) * MB) return null;
  const version = crypto
    .createHash('sha256')
    .update(file + '|' + s.size + '|' + s.mtimeMs)
    .digest('hex');
  return { file, type, version, preview };
}
async function fromEngine(file, onlyPreview = false) {
  if (!local(file)) return null;
  // Windows may supply a short (8.3) directory name. Compare paths from the
  // same canonical root while still rejecting links out of the project.
  const dir = await fs.realpath(path.dirname(file)).catch(() => null);
  if (!local(dir)) return null;
  const project = await json(path.join(dir, 'project.json'));
  async function inProject(relative, preview) {
    if (typeof relative !== 'string' || path.isAbsolute(relative)) return null;
    const item = path.resolve(dir, relative);
    const rel = path.relative(dir, item);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    const real = await fs.realpath(item).catch(() => null);
    if (!real || real.toLowerCase() !== item.toLowerCase()) return null;
    return candidate(item, preview);
  }
  if (!onlyPreview) {
    const media = (await candidate(file)) || (await inProject(project?.file, false));
    if (media) return media;
  }
  // Scenes, web projects and unsupported video formats use the author's local cover.
  for (const image of [project?.preview, 'preview.jpg', 'preview.png', 'preview.gif', 'preview.webp']) {
    const result = await inProject(image, true);
    if (result) return { ...result, sceneProject: String(project?.type).toLowerCase() === 'scene' };
  }
  return null;
}
async function readDesktop({ source, index = 0, previous, onlyPreview = false } = {}, overrides = {}) {
  if (process.platform !== 'win32') return { error: 'Эта функция доступна в Windows.' };
  let item,
    count = 1;
  if (source === 'engine') {
    const files = await engineFiles(overrides.config || (await engineConfig()));
    count = files.length;
    if (!count)
      return { error: 'Обои Wallpaper Engine не найдены. Запусти его и выбери обои, затем повтори попытку.' };
    if (!Number.isInteger(index) || index < 0 || index >= count)
      return { error: 'Выбери доступный фон Wallpaper Engine.', count };
    item = await fromEngine(files[index], onlyPreview);
    if (!item)
      return {
        error: 'Нет доступного изображения или видео. Поддерживаются MP4 и WebM до 120 МБ и обложки сцен.',
        count,
      };
  } else if (source === 'windows') {
    const picture = overrides.windows || windowsFile();
    item = await candidate(picture);
    if (!item && picture && !overrides.windows && process.env.APPDATA) {
      const file = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
      const s = await stat(file);
      if (s && s.size < 32 * MB)
        item = { file, type: 'image/jpeg', version: 'win-' + s.size + '-' + s.mtimeMs };
    }
    if (!item)
      return {
        error: 'Windows не вернула изображение рабочего стола. Проверь, что для фона выбрана картинка.',
      };
  } else return { error: 'Выбери источник фона.' };
  const { file, ...result } = item;
  if (previous === result.version) return { unchanged: true, count };
  return { ...result, count, bytes: await fs.readFile(file) };
}
module.exports = { readDesktop, fromEngine, engineFiles, sceneFile };
