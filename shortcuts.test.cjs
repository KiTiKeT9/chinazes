const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { shortcutRoots, scanShortcuts, localId } = require('./src/main/shortcuts');

test('Системный, общий и перенесённый рабочий стол, обе папки Пуск', () => {
  const roots = shortcutRoots(path.resolve('Cloud/Desktop'), {
    OneDrive: 'Cloud',
    USERPROFILE: 'User',
    PUBLIC: 'Shared',
    APPDATA: 'Roaming',
    PROGRAMDATA: 'Common',
  });
  assert.equal(roots.length, 5);
  for (const dir of [
    'User/Desktop',
    'Cloud/Desktop',
    'Shared/Desktop',
    'Roaming/Microsoft/Windows/Start Menu/Programs',
    'Common/Microsoft/Windows/Start Menu/Programs',
  ]) {
    assert.ok(roots.some((item) => path.resolve(item) === path.resolve(dir)));
  }
});
test('Длинные пути не конфликтуют, учитываются параметры запуска и ручной выбор', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chinazes-shortcut-tests-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const sub = path.join(root, 'Игры');
  await fs.mkdir(sub);
  for (const name of [
    'Первая.lnk',
    'Вторая.lnk',
    'Игры/Вторая.lnk',
    'Игры/Пропустить.lnk',
    'Плохой.lnk',
    'uninstall game.lnk',
    'Третья.lnk',
    'Игры/Третья.lnk',
  ]) {
    await fs.writeFile(path.join(root, name), 'fixture');
  }
  const read = (file) => {
    if (file.endsWith('Плохой.lnk')) throw Error('invalid');
    return { target: 'Launcher.exe', args: file.endsWith('Третья.lnk') ? file : '' };
  };
  const rows = await scanShortcuts([root, sub, path.join(root, 'missing')], read, [
    { path: path.join(sub, 'Пропустить.lnk') },
  ]);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map((a) => a.id)).size, 4);
  assert.equal(
    localId('manual', path.join(root, 'first.exe')),
    localId('manual', path.join(root, 'FIRST.exe')),
  );
  assert.notEqual(
    localId('manual', path.join(root, 'first.exe')),
    localId('manual', path.join(root, 'second.exe')),
  );
});
test('Steam и ярлыки .url, разбор UTF-16, альтернативные названия и отбор игровых ссылок', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chinazes-link-tests-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const entries = {
    Пример: 'steam://rungameid/42',
    Игра: 'steam://run/89/',
    Epic: 'com.epicgames.launcher://apps/test?action=launch',
    Ubisoft: 'uplay://launch/1/0',
    Site: 'https://example.org',
    Local: 'file:///C:/test',
    Empty: 'steam://run/abc',
  };
  for (const [name, url] of Object.entries(entries)) {
    await fs.writeFile(
      path.join(root, name + '.URL'),
      '\ufeff[InternetShortcut]\r\nURL=' + url + '\r\n',
      'utf16le',
    );
  }
  const game = { steamAppId: '42', name: 'Example' };
  const rows = await scanShortcuts([root], null, [game]);
  assert.deepEqual(game.aliases, ['Пример']);
  assert.deepEqual(rows.map((a) => a.name).sort(), ['Epic', 'Ubisoft', 'Игра']);
  assert.ok(rows.some((a) => a.id === 'steam:89'));
});
