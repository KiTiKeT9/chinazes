const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');

const normalize = (file) => path.resolve(file).toLowerCase();
function localId(source, file) {
  return source + ':' + createHash('sha256').update(normalize(file)).digest('hex').slice(0, 32);
}

function shortcutRoots(desktop, env = process.env) {
  const programs = 'Microsoft/Windows/Start Menu/Programs';
  const roots = [
    desktop,
    env.PUBLIC && path.join(env.PUBLIC, 'Desktop'),
    env.APPDATA && path.join(env.APPDATA, programs),
    env.PROGRAMDATA && path.join(env.PROGRAMDATA, programs),
    ...[env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial, env.USERPROFILE]
      .filter(Boolean)
      .map((root) => path.join(root, 'Desktop')),
  ].filter(Boolean);
  return [...new Map(roots.map((dir) => [normalize(dir), dir])).values()];
}

async function gameLink(file) {
  if ((await fs.stat(file)).size > 65536) return;
  const bytes = await fs.readFile(file);
  const text = bytes
    .toString(bytes[0] === 255 && bytes[1] === 254 ? 'utf16le' : 'utf8')
    .replace(/^\uFEFF/, '');
  const target = text.match(/^[ \t]*URL[ \t]*=[ \t]*([^\r\n]+)/im)?.[1]?.trim();
  if (!target) return;
  // Never treat arbitrary web bookmarks or local files as game launchers.
  const steam = target.match(/^steam:\/\/(?:rungameid|run)\/(\d+)\/?$/i);
  if (steam) return { steamAppId: steam[1] };
  if (
    /^(?:com\.epicgames\.launcher:\/\/apps\/|uplay:\/\/launch\/|origin2?:\/\/game\/launch|link2ea:\/\/launchgame\/|goggalaxy:\/\/launch\/|battlenet:\/\/|roblox-player:|xbox:\/\/game\/)/i.test(
      target,
    )
  )
    return { target };
}

async function scanShortcuts(dirs, readLink, known = []) {
  const found = [];
  const games = new Map(known.filter((a) => a.steamAppId).map((a) => [String(a.steamAppId), a]));
  const seen = new Set(known.filter((a) => a.path).map((a) => normalize(a.path)));
  const targets = new Set();
  async function visit(dir, depth = 0) {
    if (depth > 8) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await visit(file, depth + 1);
        continue;
      }
      if (!entry.isFile() || !/\.(lnk|url)$/i.test(file) || seen.has(normalize(file))) continue;
      const name = entry.name.slice(0, -4).trim();
      if (
        !name ||
        /^(?:uninstall(?:\s|$)|readme\b|visit |help |license\b|удалить |деинсталляция )/i.test(name)
      )
        continue;
      seen.add(normalize(file));
      let key;
      if (/\.url$/i.test(file)) {
        const game = await gameLink(file).catch(() => null);
        if (!game) continue;
        if (game.steamAppId) {
          const id = game.steamAppId;
          const existing = games.get(id);
          if (existing) {
            if (name !== existing.name) existing.aliases = [...new Set([...(existing.aliases || []), name])];
          } else {
            const item = {
              id: 'steam:' + id,
              source: 'steam',
              steamAppId: id,
              name,
              path: '',
              icon: 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + id + '/header.jpg',
            };
            games.set(id, item);
            found.push(item);
          }
          continue;
        }
        key = game.target;
      } else {
        // Launch the shortcut itself to retain the working directory and arguments.
        try {
          const { target, args, cwd } = readLink(file);
          if (target && !/\.(exe|com|lnk)$/i.test(target) && !target.startsWith('::')) continue;
          if (target) key = JSON.stringify([name.toLowerCase(), target.toLowerCase(), args, cwd]);
        } catch {
          continue;
        }
      }
      if (key && targets.has(key)) continue;
      if (key) targets.add(key);
      found.push({ id: localId('shortcut', file), source: 'shortcut', name, path: file });
    }
  }
  for (const dir of dirs) await visit(dir);
  return found;
}

module.exports = { shortcutRoots, scanShortcuts, localId, gameLink };
