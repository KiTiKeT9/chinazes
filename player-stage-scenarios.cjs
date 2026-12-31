const assert=require('node:assert/strict');
const {app,BrowserWindow}=require('electron');
const wait=require('node:timers/promises').setTimeout;
module.exports=async({win,run,click,guest,check,capture,q,media,tool,ready,v,file,tab})=>{
  const snap=async name=>{
    await run('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())');
    await capture('player-'+name);
  };
  const web=code=>guest(v,code);
  const escape=()=>run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
  await run('localStorage.removeItem("chinazes:player-eq-v1:vk")');
  await click('.dock-player');
  await tab('vk');
  await ready(v);
  await check(q('.cp-row b')+'?.innerText','Полярная ночь',6500);
  await click('.cp-row button');
  const wc=await run(q(v)+'.getWebContentsId()');
  // Synthetic noise and an abstract cover, with Electron sound output muted.
  await web(media.replace('await m.play();',''+
    'const art=document.createElement("canvas");art.width=art.height=220;const ctx=art.getContext("2d");'+
    'const grad=ctx.createLinearGradient(0,0,160,240);grad.addColorStop(0,"#11115e");grad.addColorStop(.5,"#5080ff");grad.addColorStop(.75,"#ff9885");grad.addColorStop(1,"#191445");'+
    'ctx.fillStyle=grad;ctx.fillRect(0,0,220,220);ctx.fillStyle="#ffe3d0";ctx.beginPath();ctx.arc(147,96,37,0,Math.PI*2);ctx.fill();'+
    'for(let i=0;i<120;i++){ctx.fillStyle=i%2?"#fff8":"#ffacc9";ctx.fillRect((59*i)%220,(17*i)%110,1,1)}'+
    'for(let j=0;j<3;j++){ctx.fillStyle=["#34226c","#231457","#120d30"][j];ctx.beginPath();ctx.moveTo(0,220);'+
    'for(let x=0;x<=220;x++)ctx.lineTo(x,136+(j*25)+Math.sin(x*.035+j*2)*16+Math.cos(x*.11)*3);ctx.lineTo(220,220);ctx.fill()}'+
    'navigator.mediaSession.metadata=new MediaMetadata({title:"После заката",artist:"Тестовая дорожка",artwork:[{src:art.toDataURL()}]});'+
    'let seed=5000,s=0;const noise=new Uint8Array(wav,44);for(let j=0;j<noise.length;j++){seed=(seed*16807)%2147483647;s=s*.88+((seed/2147483647)-.5)*41;noise[j]=128+s;}'+
    'm.src=URL.createObjectURL(new Blob([wav],{type:"audio/wav"}));'+
    'window.taps=0;window.reads=0;const analyzer=AudioContext.prototype.createAnalyser;'+
    'AudioContext.prototype.createAnalyser=function(){window.taps++;const a=analyzer.call(this),get=a.getByteFrequencyData;a.getByteFrequencyData=function(d){window.reads++;get.call(this,d);window.hasSignal=d.some(v=>v>0)};return a};await m.play();'));
  await check(q('.cp h2')+'?.textContent','После заката');
  await check('!!'+q('.cs-light img.ready'),true);
  await click('[aria-label="Фон по обложке"]');
  await check('!!'+q('.cs-light'),false);
  await click('[aria-label="Фон по обложке"]');
  await click('[data-spectrum=off]');
  await check(q(v)+'.executeJavaScript("window.hasSignal")',true,4000);
  assert.equal(await web('filters.length'),0);
  const drawn='(()=>{const c='+q('.cs-spectrum canvas')+';return c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(n=>n>0)})()';
  await check(drawn,true);
  await snap('spectrum');
  await click('[data-spectrum=bars]');
  await check(drawn,true);
  await click('.cp-expand');
  await check('!!'+q('.cp-full>.cs-light img.ready'),true);
  await snap('ambient');
  await escape();
  await click('[data-spectrum=wave]');
  await wait(150);
  const reads=await web('window.reads');
  await wait(240);
  assert.equal(await web('window.reads'),reads);
  await click('.cp [data-action=pause]');
  await tool('video');
  assert.equal(await run('!!'+q('.cp-clip-finder')),false);
  await click('.cp-clip-tools [role=switch]');
  await check('!!'+q('.cp-clip-finder'),true);
  assert.equal(await run(q('.cp-clip-finder')+'.partition'),'persist:youtube');
  await check('!!'+q('.cp-clip-row[aria-pressed=true]'),true,6500);
  assert.equal(await run('document.querySelectorAll(".cp-clip-row").length'),2);
  assert.equal(await run(q('.cp-clip-row[aria-pressed=true] small')+'.textContent'),'Тестовая дорожка · 0:33');
  assert.equal(await run(q('.cp-panel')+'.innerText.includes("Сервис не подтвердил")'),false);
  assert.equal(await run('!!'+q('.cp-clip-finder')),false);
  await snap('clip-search');
  await click('.cp-video .cp-action');
  await ready('.cp-onstage webview');
  await check(q('.cp-onstage webview')+'.getURL()','https://www.youtube.com/watch?v=fixture0004');
  const film=await run(q('.cp-onstage webview')+'.getWebContentsId()');
  await tool('words');
  await check('!!'+q('.cp-native webview[data-words-painted]'),true,5200);
  await click('.cs-sing');
  await check('!!'+q('.cs-karaoke'),true);
  await check('getComputedStyle('+q('.cp-panel nav')+').display','none');
  await check('getComputedStyle('+q('.cp-panel .ml-options')+').display','none');
  await check('getComputedStyle('+q('.cp-onstage')+').visibility','hidden');
  await check(q('.cp-native')+'.getBoundingClientRect().top>='+q('.cs-karaoke')+'.getBoundingClientRect().bottom-1',true);
  await snap('native-karaoke-clip');
  await click('.cp-expand');
  await check('!!'+q('.cp-full .cs-karaoke'),true);
  await check('getComputedStyle('+q('.cp-full .cp-panel nav')+').display','none');
  await check('getComputedStyle('+q('.cp-onstage')+').visibility','hidden');
  await click('.cp-expand');
  await check(q('.cp-native')+'.clientWidth>'+q('.cp-main')+'.clientWidth*.8',true);
  assert.equal(await run('document.querySelector(".cp").textContent.includes("Вторая метка")'),false);
  await escape();
  await check('!!'+q('.cs-karaoke'),false);
  assert.equal(await run(q('.cp-onstage webview')+'.getWebContentsId()'),film);
  await check('getComputedStyle('+q('.cp-onstage')+').visibility','visible');
  await tool('video');
  await click('.cp-video .cp-action');
  await click('.cp-clip-row[aria-pressed=false]');
  await ready('.cp-onstage webview');
  await check(q('.cp-onstage webview')+'.getURL()','https://www.youtube.com/watch?v=fixture0005');
  await click('.cp-video .cp-action');
  await click('.cp-clip-tools [role=switch]');
  await tool('words');
  await check('!!'+q('.cp-native webview[data-words-painted]'),true,5200);
  await file('sample.txt','Строка 1\nСтрока 2');
  await check('!!'+q('.ml-lyrics p'),true);
  await click('.cs-sing');
  await check('!!'+q('.cs-sync'),false);
  await click('.cs-exit');
  await file('sample.lrc','[00:00]Первая метка\n[00:03]Проверка синхронизации\n[00:06]<00:06>Подсветка <00:07>в такт <00:09>музыке\n[00:11]Следующая строка\n[00:14]Конец теста');
  await check('!!'+q('.ml-lyrics button'),true);
  await click('.cs-sing');
  await click('[aria-label="Текст позже"]');
  await click('.ml-lyrics button:nth-child(3)');
  await check(q(v)+'.executeJavaScript("track.currentTime")',6.25);
  await web('track.currentTime=8.25;true');
  await check(q('.cs-sung span:nth-child(2)')+'?.style.getPropertyValue("--filled")','50.0%');
  await snap('karaoke');
  await escape();
  await tool('notes');await tool('words');
  await check('!!'+q('.cs-sing'),true);
  await click('.cs-sing');
  await check(q('.cs-sync button:nth-child(2)')+'.textContent','+0,25 с');
  await click('.cs-exit');
  await click('.cs-mini');
  await check(q('.cp')+'.open',false,5000);
  let mini;
  for(let n=0;n<40;n++){
    mini=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/mini.html'));
    if(mini && mini.isAlwaysOnTop() && !mini.webContents.isLoadingMainFrame())break;
    await wait(75);
  }
  assert.ok(mini,'Mini window missing');
  const pinned=mini.isAlwaysOnTop();
  const exec=js=>mini.webContents.executeJavaScript(js);
  const miniClick=sel=>exec(q(sel)+'.click()');
  assert.equal(await exec('document.querySelector("strong")?.textContent'),'После заката');
  assert.equal(await exec('document.querySelectorAll("webview,audio,video").length'),0);
  assert.equal(await exec('document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight'),true);
  await exec('(()=>{const input=document.querySelector(".timeline input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,12.5);input.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await check(q(v)+'.executeJavaScript("track.currentTime")',12.5);
  await miniClick('.control.play');
  await check(q(v)+'.executeJavaScript("!track.paused")',true);
  await exec('(()=>{const input=document.querySelector(".player-volume input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,.41);input.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await check(q('.cp-foot .player-volume input')+'.value','0.41');
  await miniClick('.control.next');
  await check(q(v)+'.executeJavaScript("window.skipped")',1);
  if(process.env.CHINAZES_CAPTURE){
    await mini.webContents.capturePage();
    await wait(350);
    const page=await mini.webContents.capturePage();
    require('node:fs').writeFileSync(require('node:path').join(app.getPath('temp'),'hub-player-mini.png'),page.toPNG());
  }
  await miniClick('[aria-label="Открыть плеер"]');
  await check(q('.cp')+'.open',true);
  assert.equal(mini.isDestroyed(),true);
  assert.equal(await run(q(v)+'.getWebContentsId()'),wc);
  assert.equal(await web('track.paused'),false);
  await click('.cs-mini');
  await check(q('.cp')+'.open',false);
  const again=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/mini.html'));
  await again.webContents.executeJavaScript(q('[aria-label="Закрыть мини-плеер"]')+'.click()');
  await wait(200);
  assert.equal(again.isDestroyed(),true);
  assert.equal(await web('track.paused'),false);
  await click('.dock-player');
  await check(q('.cp')+'.open',true);
  await click('.cp [aria-label="Закрыть плеер"]');
  console.log('PASS 2.3.2 · artwork, spectrum, clip search and selection, fullscreen karaoke with and without clip, word timing, offset, mini, volume and restore');
  assert.ok(pinned,'Mini window not pinned');
};
