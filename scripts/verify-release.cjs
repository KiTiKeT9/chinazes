// Validate the local Windows package before publishing its three release assets.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const yaml = require('js-yaml');
const asar = require('@electron/asar');
const {version, build} = require('../package.json');
const root = process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname, '../release');
const resources = path.join(root, 'win-unpacked/resources');
const load = file => yaml.load(fs.readFileSync(file,'utf8'));
const manifest = load(path.join(root,'latest.yml'));
const app = load(path.join(resources,'app-update.yml'));
for (const key of ['provider','repo','owner']) assert.equal(app[key], build.publish[0][key]);
const name = 'Chinazes-Setup-' + version + '.exe';
const installer = path.join(root,name);
const size = fs.statSync(installer).size;
const digest = createHash('sha512').update(fs.readFileSync(installer)).digest('base64');
assert.equal(manifest.version,version);
assert.equal(manifest.path,name);
assert.equal(manifest.sha512,digest);
assert.equal(manifest.files.length,1);
const file = manifest.files[0];
assert.equal(file.url,name);
assert.equal(file.size,size);
assert.equal(file.sha512,digest);
const map = JSON.parse(gunzipSync(fs.readFileSync(installer+'.blockmap')));
assert.equal(map.files.length,1);
const {checksums,sizes} = map.files[0];
assert.equal(checksums.length,sizes.length);
assert.equal(sizes.reduce((acc,n)=>acc+n,0),size);
for (const item of ['dot/cloudflared.exe','dot/tunnel-client-runtime.exe','dot/NOTICE','dot/cloudflared-LICENSE.txt','xray/xray.exe','xray/geoip.dat','xray/geosite.dat','xray/LICENSE']) {
  assert.ok(fs.statSync(path.join(resources,item)).size>0,item);
}
const archive = path.join(resources,'app.asar');
assert.equal(JSON.parse(asar.extractFile(archive,'package.json')).version,version);
const files = asar.listPackage(archive).map(s=>s.replaceAll('\\','/'));
for (const file of ['/dist/game.html', '/src/main/game-overlay.js', '/src/main/game-preload.js',
  '/dist/mini.html', '/src/main/player-window.js', '/src/main/player-mini.js', '/src/main/player-mini-preload.js',
  '/src/main/remote/index.js', '/src/main/remote/player.js', '/src/main/remote/server.js', '/src/main/remote/devices.js',
  '/src/main/remote/site/index.html', '/src/main/remote/site/remote.css', '/src/main/remote/site/remote.js',
  '/node_modules/selfsigned/package.json', '/node_modules/qrcode-generator/package.json',
  '/src/main/region/index.js', '/src/main/region/selector.html', '/src/main/chez-documents.js', '/src/main/resume.js',
  '/dist/replay.html','/src/main/game-watch.js','/src/main/game-metrics.js','/src/main/game-tools.js','/src/main/replay-preload.js',
  '/src/main/tab-health.js', '/src/main/update-copies.js',
  '/src/main/player-keys.js', '/src/main/placement.js', '/src/main/recovery.js', '/src/main/rollback.js']) {
  assert.ok(files.includes(file), file);
}
for(const match of [/^\/dist\/index\.html$/, /^\/dist\/assets\/chez-.*\.glb$/, /\/speech\/ru-0\.4\.tar\.gz$/, /\/notif\.mp3$/, /\/src\/main\/panels\.js$/, /\/src\/main\/search-pages\.js$/, /\/src\/main\/public-lookup\.js$/, /^\/node_modules\/htmlparser2\/package\.json$/, /\/ngrok\.win32-x64-msvc\.node$/, /\/koffi\.node$/]) {
  assert.ok(files.some(s=>match.test(s)),String(match));
}
assert.ok(!files.some(s=>/\/(?:ai-config\.json|chez-dot\.bin|\.env|previev\.png|chinazes-config\.json)$/.test(s)));
console.log('Verified',version,app.owner+'/'+app.repo,name,size,'bytes, SHA-512 and block map size OK');
