const assert = require('node:assert/strict');
const {app,BrowserWindow,ipcMain,dialog,nativeImage} = require('electron');
const decode = require('jsqr');
const {X509Certificate} = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const wait = require('node:timers/promises').setTimeout;

module.exports=async ({win,run,click,check,capture,q,asset,guest,vk,requests,play,exists})=>{
  const remote = require(asset('src/main/remote')).installRemote(win,{networks:()=>[
    {name:'Wi-Fi • тест',address:'127.0.0.1',netmask:'255.0.0.0'}
  ]});
  ipcMain.removeHandler('game:configure');
  require(asset('src/main/game-overlay.js')).installOverlay(win,()=>{},new Map(),remote);
  const launches=[];
  ipcMain.handle('apps:launch',(_,id)=>{launches.push(id);return true;});
  await run('window.chinazes.ai.setConfig({provider:"openai",apiKey:"fake-test",model:"test-only"})');
  await click('[aria-label=VK]');
  await check(q(vk)+'?.isLoading()',false);
  await click('.cc-open');
  await click('[data-section=remote]');
  await exists('.remote-start');
  await capture('remote');
  await click('[aria-label="Разрешить чат"]');
  await click('[aria-label="Разрешить обмен"]');
  await click('.remote-access summary');
  await exists('.remote-games input');
  await click('.remote-games input');
  await click('.remote-access summary');
  await click('.remote-start');
  await check(q('.remote')+'?.dataset.phase','pair',8000);
  await check(q('.remote-qr')+'?.naturalWidth>100',true);
  const {origin,fingerprint,ticket}=remote.session;
  await win.webContents.capturePage();
  await wait(330);
  const bounds=await run('(()=>{const {x,y,width,height}=document.querySelector(".remote-qr").getBoundingClientRect();return {x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)}})()');
  const qr=nativeImage.createFromBuffer((await win.webContents.capturePage(bounds)).toPNG());
  const {width,height}=qr.getSize();
  const decoded=decode(new Uint8ClampedArray(qr.toBitmap()),width,height);
  assert.ok(decoded?.data===origin+'/#'+ticket,'QR must decode from the actual desktop pixels');
  const viewer=new BrowserWindow({width:390,height:844,useContentSize:true,show:false,webPreferences:{
    partition:'remote-test',sandbox:true,contextIsolation:true,backgroundThrottling:false
  }});
  const mobile=viewer.webContents;
  const js=code=>mobile.executeJavaScript(code);
  const until=async code=>{
    for (let i=0;i<65;i++) {if(await js(code))return; await wait(100);}
    throw Error('Phone check failed '+code+' • '+await js('document.body.innerText.slice(0,280)'));
  };
  const picture=async name=>{
    if (!process.env.CHINAZES_CAPTURE) return;
    await mobile.capturePage();
    await wait(250);
    fs.writeFileSync(path.join(app.getPath('temp'),'hub-remote-'+name+'.png'),(await mobile.capturePage()).toPNG());
  };
  mobile.session.setCertificateVerifyProc(({hostname,certificate},cb)=>{
    cb(hostname==='127.0.0.1' && new X509Certificate(certificate.data).fingerprint256===fingerprint ? 0 : -2);
  });
  await viewer.loadURL(decoded.data);
  await until('document.querySelector("#code").textContent.length===6');
  assert.equal(await js('location.hash'),'');
  assert.equal(await js('document.querySelector("#code").textContent'),remote.status().code);
  await exists('.remote-approve');
  await exists('.remote-live');
  await click('.remote-approve');
  await until('!document.querySelector("#connected").hidden');
  assert.equal(remote.status().phase,'active');
  await mobile.reload();
  await wait(550);
  await until('!!document.querySelector("#connected") && !document.querySelector("#connected").hidden');
  console.log('PASS one-time pairing, approval and reload with pinned localhost HTTPS');
  const music=play.replace("const m=document.querySelector('video');",
    "const m=window.track=new Audio();navigator.mediaSession.metadata=new MediaMetadata({title:'Полярная ночь',artist:'Тест плеера'});");
  await guest(vk,music);
  await until('document.querySelector("#song").textContent==="Полярная ночь"');
  await js('const vol=document.querySelector("#volume");vol.value="27";vol.dispatchEvent(new Event("change"));');
  await check(q(vk)+'.executeJavaScript("Math.round(window.track.volume*100)")',27,5000);
  await until('document.querySelector("#level").textContent==="27%"');
  await picture('music');
  await js('document.querySelector("#toggle").click()');
  await check(q(vk)+'.executeJavaScript("window.track.paused")',true,5000);
  console.log('PASS VK silent audio, volume 27% and pause via phone');
  await js('document.querySelector("[data-page=chat]").click();document.querySelector("#question").value="Тест связи";document.querySelector("#ask").requestSubmit()');
  await until('document.querySelector("#turns").textContent.includes("Результат")');
  assert.equal(requests.at(-1).messages.length,2);
  assert.equal(requests.at(-1).messages[1].content,'Тест связи');
  assert.equal(requests.at(-1).model,'test-only');
  await js('document.querySelector("[data-page=games]").click();window.confirm=()=>true;document.querySelector("#library button").click()');
  await wait(500);
  assert.deepEqual(launches,['steam:123']);
  console.log('PASS independent assistant context and selected game via mock provider/launcher');
  const received=path.join(app.getPath('userData'),'received.txt');
  dialog.showSaveDialog=async()=>({filePath:received});
  dialog.showOpenDialog=async()=>({filePaths:[received]});
  await js('document.querySelector("[data-page=exchange]").click();const dt=new DataTransfer();dt.items.add(new File(["wire test"],"проверка.txt"));document.querySelector("#file").files=dt.files;document.querySelector("#file").dispatchEvent(new Event("change"))');
  await exists('.remote-in');
  assert.equal(remote.status().inbox.name,'проверка.txt');
  assert.equal(fs.existsSync(received),false);
  await click('.remote-in .cc-primary');
  assert.equal(fs.readFileSync(received,'utf8'),'wire test');
  await click('.remote-exchange > .cc-line:last-child button');
  await until('document.querySelector("#filename").textContent.includes("received.txt")');
  await js('document.querySelector("#url").value="https://example.org/";document.querySelector("#share").requestSubmit()');
  await exists('.remote-in');
  assert.equal(remote.status().inbox.url,'https://example.org/');
  await capture('remote-active');
  await click('[aria-label="Разрешить обмен"]');
  await until('document.querySelector("#exchange .allowed").hidden');
  assert.ok(!remote.status().outbox && !remote.status().inbox);
  await js('document.querySelector("[data-page=computer]").click()');
  await until('document.querySelector("#cpu").textContent.includes("%")');
  assert.equal(remote.session.expires,null);
  await js('window.realFetch=window.fetch;window.fetch=()=>Promise.reject(new TypeError("offline"));document.querySelector("#reconnect").click()');
  await until('!document.querySelector("#retry").hidden');
  await js('window.fetch=window.realFetch;document.querySelector("#retry").click()');
  await until('!document.querySelector("#connected").hidden');
  for(const width of [320,390,430]) {
    viewer.setContentSize(width,720);
    await wait(120);
    for(const tab of ['computer','games','exchange','chat','music']) {
      await js('document.querySelector("[data-page='+tab+']").click()');
      assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'),tab+' overflows width '+width);
    }
  }
  const first=remote.session;
  await click('.remote-add');
  await check(q('.remote')+'?.dataset.phase','pair',8000);
  const second=remote.session;
  assert.notEqual(first,second);
  const viewer2=new BrowserWindow({width:360,height:740,show:false,webPreferences:{
    partition:'remote-second-test',sandbox:true,contextIsolation:true,backgroundThrottling:false
  }});
  viewer2.webContents.session.setCertificateVerifyProc(({hostname,certificate},cb)=>{
    cb(hostname==='127.0.0.1' && new X509Certificate(certificate.data).fingerprint256===second.fingerprint ? 0 : -2);
  });
  await viewer2.loadURL(second.origin+'/#'+second.ticket);
  await exists('.remote-approve');
  await click('.remote-approve');
  await check('document.querySelectorAll(".remote-device").length',2);
  assert.equal(second.permissions.games.length,1);
  assert.equal(second.permissions.chat,true);
  assert.equal(second.turns.length,0);
  assert.equal(first.turns.length,2);
  await capture('remote-devices');
  await click('.remote-device');
  assert.equal(remote.session,first);
  await click('.remote-device[aria-pressed=false]');
  assert.equal(remote.session,second);
  await click('.remote-renew');
  await check(q('.remote')+'?.dataset.phase','pair',8000);
  assert.equal(second.token,null);
  assert.equal(remote.status().devices.length,1);
  assert.ok(first.token);
  viewer2.destroy();
  await click('.remote-stop');
  await check(q('.remote')+'?.dataset.phase','active');
  assert.equal(remote.session,first);
  await js('document.querySelector("#reconnect").click()');
  await until('!document.querySelector("#connected").hidden');
  await click('.remote-stop');
  await check(q('.remote')+'?.dataset.phase','off');
  await check('!!'+q('.remote-live'),false);
  await check(q('[aria-label="Разрешить чат"]')+'.checked',true);
  await check(q('[aria-label="Разрешить обмен"]')+'.checked',false);
  assert.equal(remote.session,null);
  viewer.destroy();
  await click('[aria-label="Разрешить обмен"]');
  await click('[data-section=desk]');
  await click('[data-section=remote]');
  await check(q('[aria-label="Разрешить обмен"]')+'?.checked',true);
  await check(q('.remote-games input')+'?.checked',true);
  assert.deepEqual(await run('JSON.parse(localStorage.getItem("chinazes:remote-access-v1"))'),{chat:true,files:true,games:['steam:123']});
  await click('.remote-start');
  await check(q('.remote')+'?.dataset.phase','pair',8000);
  assert.ok(remote.session.ticket!==ticket);
  await run('location.reload()');
  await wait(400);
  assert.equal(remote.session,null);
  await check('!!'+q('.cc-open'),true,7500);
  await click('.cc-open');
  await click('[data-section=remote]');
  await check(q('.remote-games input')+'?.checked',true);
  await check(q('[aria-label="Разрешить чат"]')+'?.checked',true);
  await check(q('[aria-label="Разрешить обмен"]')+'?.checked',true);
  console.log('PASS saved permissions after reload, two separate phones, no active timeout, offline recovery and selective reconnect');
  console.log('PASS uploads, desktop approval, outgoing file, link, revocation, metrics, five tabs at 320/390/430 and disconnect');
};
