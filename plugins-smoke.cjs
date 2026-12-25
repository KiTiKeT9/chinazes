const {app, BrowserWindow, session, ipcMain} = require('electron');
const path = require('node:path');
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
const filter = require('./src/main/adblock').createFilter();
app.setPath('userData', require('node:fs').mkdtempSync(path.join(app.getPath('temp'), 'plugins-test-')));
app.commandLine.appendSwitch('host-resolver-rules','MAP m.vk.com 127.0.0.1');
app.commandLine.appendSwitch('no-proxy-server');
app.whenReady().then(async () => {
  const vk = session.fromPartition('persist:vk');
  filter.attach(vk, true);
  const server = require('node:http').createServer((req,res)=>{
    res.setHeader('content-type','text/html');
    res.end('<div class="audio_ad_banner">Ad</div><audio></audio>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  ipcMain.on('plugins:filter', (_, flags) => filter.configure(flags));
  ipcMain.handle('plugins:status', () => filter.status());
  for (const channel of ['ai:providers','ai:get-config','ai:get-routing','app:get-version','app:set-user-agent','proxy:get-config',
    'proxy:get-state','updater:get-auto-update','youtube-miniplayer:is-open','zapret-panel:status'])
    ipcMain.handle(channel, () => channel === 'ai:providers' ? [] : channel === 'app:get-version' ? '1.20.0' : {});
  const win = new BrowserWindow({width:1100,height:720,show:false,webPreferences:{
    webviewTag:true, backgroundThrottling:false, preload:path.resolve('src/main/preload.js')
  }});
  const run = script => win.webContents.executeJavaScript(script);
  win.webContents.on('console-message', (_, level, msg) => {
    if (level >= 2 && /plugin|TypeError|ReferenceError/i.test(msg)) console.log(msg.slice(0,200));
  });
  const click = selector => run('document.querySelector('+JSON.stringify(selector)+').click()');
  const count = selector => run('document.querySelectorAll('+JSON.stringify(selector)+').length');
  const load = async () => {await win.loadFile('dist/index.html');await wait(3600);};
  const capture = async name => {
    await win.webContents.capturePage(); await wait(250);
    require('node:fs').writeFileSync(path.join(require('node:os').tmpdir(),name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  await load();
  assert.equal(await count('.service-picker'),1);
  assert.equal(await count('webview'),0);
  await load();
  assert.equal(await count('.service-picker'),1);
  for (const id of ['vk','youtube','spotify']) await click('[data-service='+id+']');
  await capture('chinazes-first');
  await click('.pick-save');
  await wait(1000);
  assert.equal(await count('.cc-shell [data-section="desk"][aria-pressed="true"]'),1);
  await click('[aria-label="Закрыть управление"]');
  await wait(150);
  await capture('chinazes-selected');
  await load();
  assert.equal(await count('.service-picker'),0);
  assert.equal(await count('.sidebar__nav [aria-label]'),3);
  assert.equal(await count('.launch-screen__card'),3);
  await click('.launch-manage');
  await wait(150);
  assert.equal(await count('.pick-grid [aria-pressed=true]'),3);
  await click('.pick-save');
  await wait(250);
  await click('[aria-label=Settings]');
  await wait(350);
  await run('[...document.querySelectorAll(".modal__seg-btn")].find(b=>b.textContent==="Приложения").click()');
  await wait(150);
  await click('input[aria-label=Telegram]');
  await load();
  assert.equal(await count('.launch-screen__card'),4);
  await run("localStorage.removeItem('chinazes:hidden-services')");
  await win.loadFile('dist/index.html',{query:{demo:'plugins'}});
  await wait(900);
  await run("localStorage.setItem('chinazes:last-url:vk','http://m.vk.com:"+server.address().port+"/')");
  assert.equal(filter.status().vk,true);
  assert.equal(await run("document.querySelectorAll('.plugin-row').length"),15);
  await run("document.querySelector('[aria-label=VK]').click()");
  const guest = script => run("document.querySelector('webview').executeJavaScript("+JSON.stringify(script)+")");
  const check = () => guest("[typeof window.__chinazesVkOff,getComputedStyle(document.querySelector('.audio_ad_banner')).display]");
  await wait(1500);
  const request = () => guest("fetch('/audio_ads/test').then(r=>r.ok,()=>false)");
  assert.equal(await request(),false);
  assert.equal(filter.status().blocked,1);
  assert.equal(await guest("fetch('/song.mp3?ads=1').then(r=>r.ok)"),true);
  assert.deepEqual(await check(), ['function','none']);
  assert.deepEqual(await guest("(()=>{const a=document.querySelector('audio');let seeks=[]; Object.defineProperties(a,{paused:{value:false},duration:{value:12},currentSrc:{get(){return this.dataset.url}},currentTime:{set(v){seeks.push(v)}}});a.volume=.45;a.dataset.url='https://m.vk.com/song.mp3?ads=1';a.dispatchEvent(new Event('play'));const before=seeks.length;a.dataset.url='https://m.vk.com/audio_ads/test.mp3';for(const e of ['play','playing','durationchange'])a.dispatchEvent(new Event(e));return [before,seeks,a.volume,a.muted]})()"),[0,[12],.45,false]);
  const toggle = async i => {
    await run("document.querySelectorAll('.plugin-row input')["+i+"].click()");
    await wait(350);
  };
  await toggle(0);
  assert.equal(await request(),true);
  assert.deepEqual(await check(), ['undefined','block']);
  await toggle(0);
  assert.deepEqual(await check(), ['function','none']);
  await toggle(1);
  assert.equal(filter.status().global,true);
  console.log('PASS VK renderer, audio, CSS cleanup, re-enable, network settings');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
setTimeout(()=>app.exit(2),60000);
