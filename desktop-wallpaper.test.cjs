const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { readDesktop, fromEngine, sceneFile } = require('./src/main/desktop-wallpaper');
test(
  'Фон рабочего стола, несколько экранов, сцена и видео Wallpaper Engine',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chinazes-wp-'));
    const dir = path.join(root, 'Сцена');
    const config = path.join(root, 'config.json');
    await fs.mkdir(dir);
    const scene = path.join(dir, 'scene.pkg');
    const poster = path.join(dir, 'poster.jpg');
    const windows = path.join(root, 'photo.png');
    const movie = path.join(dir, 'background.webm');
    const project = path.join(dir, 'project.json');
    const files = [config, scene, poster, windows, movie, project];
    t.after(async () => {
      for (const file of files) await fs.unlink(file).catch(() => {});
      await fs.rmdir(dir);
      await fs.rmdir(root);
    });
    await fs.writeFile(windows, 'desktop image');
    await fs.writeFile(scene, 'scene');
    await fs.writeFile(movie, 'video');
    await fs.writeFile(poster, 'cover');
    await fs.writeFile(project, JSON.stringify({ preview: 'poster.jpg', type: 'Scene', file: 'scene.json' }));
    const selectedwallpapers = { Monitor0: { file: scene }, Monitor1: { file: movie } };
    await fs.writeFile(
      config,
      JSON.stringify({ user: { general: { wallpaperconfig: { selectedwallpapers } } } }),
    );
    const request = (opts) => readDesktop({ source: 'engine', ...opts }, { config, windows });
    const photo = await request({ source: 'windows' });
    assert.equal(photo.bytes.toString(), 'desktop image');
    assert.equal(photo.file, undefined);
    assert.ok((await request({ source: 'windows', previous: photo.version })).unchanged);
    const preview = await request();
    assert.equal(preview.count, 2);
    assert.equal(preview.preview, true);
    assert.equal(preview.sceneProject, true);
    assert.equal(await sceneFile(config, 0, preview.version), await fs.realpath(scene));
    assert.equal(await sceneFile(config, 1, preview.version), null);
    assert.equal(await sceneFile(config, -1, preview.version), null);
    assert.equal(await sceneFile(config, 0, 'a'.repeat(64)), null);
    await fs.writeFile(project, JSON.stringify({ preview: 'poster.jpg', type: 'Web', file: 'index.html' }));
    assert.equal(await sceneFile(config, 0, preview.version), null);
    assert.equal((await request()).sceneProject, false);
    await fs.writeFile(project, JSON.stringify({ preview: 'poster.jpg', type: 'Scene', file: 'scene.json' }));
    assert.equal(preview.bytes.toString(), 'cover');
    // Exercise a Windows 8.3 alias when the volume has short names enabled.
    const getShortPath = require('koffi')
      .load('kernel32.dll')
      .func('uint32_t __stdcall GetShortPathNameW(str16, void*, uint32_t)');
    const buffer = Buffer.alloc(65536);
    const length = getShortPath(dir, buffer, buffer.length / 2);
    if (length > 0 && length < buffer.length / 2) {
      const alias = buffer.toString('utf16le', 0, length * 2);
      const cover = await fromEngine(path.join(alias, 'scene.pkg'));
      assert.equal(cover?.version, preview.version);
    }
    assert.equal((await request({ index: 1 })).type, 'video/webm');
    assert.equal((await request({ index: 1, onlyPreview: true })).type, 'image/jpeg');
    await fs.writeFile(poster, 'changed');
    assert.equal(await sceneFile(config, 0, preview.version), null);
    assert.equal((await request({ previous: preview.version })).bytes.toString(), 'changed');
    await fs.writeFile(project, JSON.stringify({ preview: '../photo.png', file: '../photo.png' }));
    assert.ok((await request()).error);
    assert.ok((await request({ source: 'file', file: windows })).error);
    assert.ok((await request({ index: 5 })).error);
  },
);
