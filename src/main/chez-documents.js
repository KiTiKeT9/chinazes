'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { promises: io } = fs;

const maxFile = 1024 * 1024;
const maxText = 8000;
const formats = /\.(?:txt|md|csv)$/i;
const skip = new Set(['node_modules', 'vendor', 'appdata', 'windows', '$recycle.bin', 'system volume information']);
const normalize = text => text.toLowerCase().replaceAll('ё', 'е');
const equal = (a,b) => path.relative(a,b) === '';
const local = dir => path.isAbsolute(dir) && !/^[\\/]{2}/.test(dir) && !equal(dir, path.parse(dir).root);

async function directory(dir) {
  if (!local(dir)) return false;
  const stat = await io.lstat(dir);
  return stat.isDirectory() && !stat.isSymbolicLink() && equal(dir, await io.realpath(dir));
}

async function readText(file, budget) {
  const stat = await io.lstat(file);
  if (!stat.isFile() || stat.nlink !== 1 || !stat.size || stat.size > maxFile || stat.size > budget ||
      !equal(file, await io.realpath(file))) return null;
  const handle = await io.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const current = await handle.stat();
    if (current.ino !== stat.ino || current.dev !== stat.dev || current.size !== stat.size || current.nlink !== 1)
      return null;
    const bytes = Buffer.alloc(stat.size);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== bytes.length || bytes.includes(0)) return {bytes: bytesRead};
    try {
      return { text: new TextDecoder('utf-8', {fatal:true}).decode(bytes), bytes:bytesRead };
    } catch { return {bytes:bytesRead}; }
  } finally {
    await handle.close();
  }
}

function excerpt(name, text, terms) {
  const title = normalize(name);
  const body = normalize(text);
  const offsets = terms.map(term => body.indexOf(term));
  if (terms.some((term,i) => offsets[i] < 0 && !title.includes(term))) return;
  const phrase = terms.join(' ');
  const exact = body.indexOf(phrase);
  const first = exact >= 0 ? exact : Math.min(body.length, ...offsets.filter(i => i >= 0));
  const match = first === body.length ? 0 : first;
  const start = Math.max(0, Math.min(match - 1800, text.length - maxText));
  const snippet = Math.max(0, match - 68);
  return {
    score: Number(title.includes(phrase))*4 + Number(exact >= 0)*2 + Number(terms.every(t => title.includes(t))),
    snippet: (snippet ? '…' : '') + text.slice(snippet,snippet+195).replace(/\s+/g,' ').trim() +
      (snippet + 195 < text.length ? '…' : ''),
    fragment: text.slice(start, start + maxText),
    truncated: text.length > maxText,
    line: text.slice(0,match).split('\n').length,
  };
}

// Search never follows directory links. Only the top matches leave the main process.
// Every invocation reads the current files, with no persistent index or query log.
async function searchFolders(roots, query, cancelled = () => false) {
  if (typeof query !== 'string' || query.length > 160 || query.trim().length < 2)
    return {error:'Введи от 2 до 160 символов.'};
  const terms = [...new Set(normalize(query.trim()).split(/\s+/))];
  const result = {hits:[], checked:0, skipped:0, missing:0, limited:false};
  const todo = roots.map(root => ({root, dir:root.dir, depth:0}));
  let budget = 24 * maxFile, visited = 0, files = 0;
  const deadline = Date.now() + 8000;
  const seen = new Set();
  while (todo.length) {
    const { root, dir, depth } = todo.shift();
    if (cancelled()) return {cancelled:true};
    if (seen.has(dir)) continue;
    seen.add(dir);
    try {
      if (!await directory(dir)) throw Error();
      for await (const item of await io.opendir(dir)) {
        if (cancelled()) return {cancelled:true};
        if (++visited > 6000 || files >= 600 || budget < 1 || Date.now() > deadline) {
          result.limited = true;
          return result;
        }
        if (item.name.startsWith('.') || item.isSymbolicLink()) continue;
        const file = path.join(dir, item.name);
        if (item.isDirectory()) {
          if (skip.has(normalize(item.name))) continue;
          if (depth < 6) todo.push({root,dir:file,depth:depth+1});
          else result.limited = true;
          continue;
        }
        if (!item.isFile() || !formats.test(item.name)) continue;
        files++;
        const record = await readText(file, budget).catch(() => null);
        budget -= record?.bytes || 0;
        if (!record?.text?.trim()) { result.skipped++; continue; }
        result.checked++;
        const hit = excerpt(item.name, record.text, terms);
        if (!hit) continue;
        result.hits.push({...hit, folder:root.id, name:path.relative(root.dir,file)});
        result.hits.sort((a,b) => b.score - a.score || a.name.localeCompare(b.name, 'ru'));
        if (result.hits.length > 12) result.hits.pop();
      }
    } catch {
      if (depth === 0) result.missing++;
      else result.skipped++;
    }
  }
  return cancelled() ? {cancelled:true} : result;
}

function installDocuments({handle, panels, getMain}) {
  const { app, dialog, BrowserWindow } = require('electron');
  const store = path.join(app.getPath('userData'), 'chez-document-folders.json');
  const jobs = new Map();
  let grants;
  const stop = sender => jobs.delete(sender);
  const suspend = () => jobs.clear();
  const allowed = sender => panels.has(sender) && !getMain()?.streamer && !sender.isDestroyed();
  function save(next) {
    fs.writeFileSync(store + '.tmp', JSON.stringify(next), {mode:0o600});
    fs.renameSync(store + '.tmp',store);
    grants = next;
    suspend();
  }
  handle('documents', async (sender, {action, profile, project, id, query} = {}) => {
    if (action === 'stop') { stop(sender); return {}; }
    if (!allowed(sender) || typeof profile !== 'string' || !profile || profile.length > 128 ||
        typeof project !== 'string' || project.length > 256) return {error:'Открой чат Чез вне режима стримера.'};
    try {
      if (!grants) {
        const rows = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store,'utf8')) : [];
        if (!Array.isArray(rows)) throw Error();
        grants = rows;
      }
      const owns = g => g.profile === profile && g.project === project;
      const roots = () => grants.filter(owns);
      if (action === 'search') {
        if (!roots().length) return {error:'Сначала добавь папку для поиска.'};
        const token = Symbol();
        jobs.set(sender, token);
        const cancelled = () => jobs.get(sender) !== token || !allowed(sender);
        try {
          const result = await searchFolders(roots(), query, cancelled);
          return cancelled() ? {cancelled:true} : result;
        } finally { if (jobs.get(sender) === token) stop(sender); }
      }
      if (action === 'add') {
        const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender), {
          title:'Разрешить Чез поиск в папке и её подпапках', properties:['openDirectory','dontAddToRecent'],
        });
        if (!allowed(sender) || picked.canceled || !picked.filePaths.length) return {cancelled:true};
        const dir = path.resolve(picked.filePaths[0]);
        if (!await directory(dir)) return {error:'Выбери локальную папку. Корни дисков и ссылки недоступны.'};
        if (!allowed(sender)) return {cancelled:true};
        if (roots().some(g => equal(g.dir,dir))) return {error:'Эта папка уже подключена.'};
        if (roots().length >= 8) return {error:'Можно подключить до 8 папок на проект.'};
        save([...grants, {id:randomUUID(), profile, project, dir}]);
      } else if (action === 'remove') {
        save(grants.filter(g => !owns(g) || g.id !== id));
      } else if (action === 'clearProfile') {
        if (profile !== 'chez' && grants.some(g => g.profile === profile)) save(grants.filter(g => g.profile !== profile));
      } else if (action !== 'list') return {error:'Неизвестное действие.'};
      return {folders:roots().map(g => ({id:g.id, name:path.basename(g.dir), path:g.dir}))};
    } catch {
      return {error:'Не удалось открыть папку или сохранить настройки доступа. Проверь права и свободное место.'};
    }
  });
  return { stop, suspend };
}
module.exports = { installDocuments, searchFolders };
