const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const wait=require('node:timers/promises').setTimeout;
const {app,BrowserWindow,desktopCapturer,ipcMain,nativeImage}=require('electron');

module.exports=async({win,asset,run,check,base,query:q})=>{
  const dir=app.getPath('userData');
  app.setPath('videos',dir);
  const id='manual:demo';
  const exe='C:\\Fixture\\Offline.exe';
  await fs.writeFile(path.join(dir,'apps-cache.json'),JSON.stringify({apps:[{id,name:'Ледяная орбита',path:exe,source:'manual'}]}));
  // Only the synthetic test window may be captured. Never read or save the desktop.
  const scene=new BrowserWindow({show:false,width:640,height:400,frame:false,focusable:false,skipTaskbar:true,webPreferences:{backgroundThrottling:false}});
  await scene.loadURL('data:text/html,'+encodeURIComponent('<body style="margin:0;background:#312450"><canvas width="640" height="400"></canvas><script>const ctx=document.querySelector("canvas").getContext("2d");setInterval(()=>{ctx.fillStyle="#312450";ctx.fillRect(0,0,640,400);ctx.fillStyle="#ffae7a";ctx.fillRect(Date.now()/7%600,70,44,220)},30)</script>'));
  const hwnd=scene.getNativeWindowHandle().readUInt32LE();
  const source=scene.getMediaSourceId();
  assert.ok(source.startsWith('window:'+hwnd+':'));
  const target={exe,hwnd,pid:process.pid,focus:true};
  if (process.argv.includes('--native-fixture')) {
    scene.setPosition(-28000,-28000);
    scene.showInactive();
  }
  // The actual encoder, ring and muxer run in the packaged recorder. Give it
  // a local moving canvas because a hidden HWND has no Windows compositor frames.
  app.on('browser-window-created',(_,w)=>{
    w.show=()=>{};
    w.showInactive=()=>{};
    const wc=w.webContents;
    const send=wc.send.bind(wc);
    wc.send=(channel,...args)=>{
      if(channel!=='replay:command' || !args[0]?.source) return send(channel,...args);
      assert.equal(args[0].source,source);
      if (process.argv.includes('--native-fixture')) return send(channel,...args);
      wc.executeJavaScript(`(()=>{
        const c=document.createElement('canvas');c.width=640;c.height=400;
        const ctx=c.getContext('2d');
        setInterval(()=>{ctx.fillStyle='#192342';ctx.fillRect(0,0,640,400);ctx.fillStyle='#abbeff';ctx.fillRect(Date.now()/7%600,70,44,220)},30);
        navigator.mediaDevices.getUserMedia=async()=>c.captureStream(24);
      })()`).then(()=>send(channel,...args));
    };
  });
  let visible=true;
  const watches=require(asset('src/main/game-watch.js'));
  const original=watches.createWatcher;
  let watcher;
  watches.createWatcher=opts=>watcher=original({...opts,windows:{list:()=>visible?[target]:[],valid:w=>w===target && visible}});
  const metrics=require(asset('src/main/game-metrics.js'));
  metrics.presentMonitor=()=>({read:()=>97,reason:()=>'',close(){}});
  metrics.gpuSensor=()=>({sample:()=>({temp:65,load:84,used:6020,total:12288}),close(){}});
  desktopCapturer.getSources=async opts=>{
    assert.deepEqual(opts.types,['window']);
    return [{id:source,thumbnail:await scene.webContents.capturePage()}];
  };
  const getPanel=require(asset('src/main/game-overlay.js')).installOverlay(win,()=>{});
  const file=asset('dist/index.html');
  await win.loadFile(file);
  await run('Object.entries('+JSON.stringify({
    'chinazes:launch-screen':'0','chinazes:sidebar-order':'["vk"]','chinazes:hidden-services':'[]',
    'chinazes:last-url:vk':base+'/vk',
    'chinazes:playbook':JSON.stringify({[id]:{track:true,freeVideo:true}}),
    'chinazes:hub-v1':JSON.stringify({externalGames:true,replayLength:30}),
  })+').forEach(([k,v])=>localStorage.setItem(k,v))');
  await win.loadFile(file);
  await wait(3400);
  const state='window.chinazes.game.action("state")';
  await check(state+'.then(s=>s?.ready)',true,6500);
  const data=await run(state);
  assert.equal(data.external,true);
  assert.equal(data.id,id);
  assert.equal(data.fps,97);
  assert.equal(data.recording,false);
  assert.equal(data.seconds,30);
  assert.equal(await run('window.chinazes.game.toggle()'),true);
  const panel=getPanel();
  const overlay=code=>panel.webContents.executeJavaScript(code);
  const press=selector=>overlay(q(selector)+'.click()');
  await wait(350);
  await press('nav button:nth-child(4)');
  await wait(250);
  assert.match(await overlay('document.body.innerText'),/Ледяная орбита/);
  await overlay(`(()=>{
    const input=document.querySelector('.gd-journal textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Цель 01');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await check('localStorage.getItem("chinazes:journal:manual:demo")','Цель 01');
  if (process.env.CHINAZES_CAPTURE) await fs.writeFile(path.join(app.getPath('temp'),'hub-game212.png'),(await panel.webContents.capturePage()).toPNG());
  await press('.gd-capture button');
  await check(state+'.then(s=>s.shots)',1);
  await press('.gd-replay>div button');
  await wait(3000);
  const recording=await run(state);
  console.log('Recording',recording.recording,recording.elapsed,recording.message);
  assert.ok(recording.recording);
  await check(state+'.then(s=>s.elapsed>=1)',true,8500);
  if (process.argv.includes('--long-replay')) {
    await wait(30200);
    await check(state+'.then(s=>s.elapsed>=28 && s.elapsed<=30)',true);
  }
  await press('.gd-capture button:last-child');
  await check(state+'.then(s=>s.clips)',1,5000);
  const destination=require(asset('src/main/game-tools.js')).folder(dir,id);
  const names=await fs.readdir(destination);
  const clip=await fs.readFile(path.join(destination,names.find(name=>name.endsWith('.webm'))));
  assert.equal(clip.readUInt32BE(),0x1a45dfa3);
  assert.ok(!nativeImage.createFromPath(path.join(destination,names.find(name=>name.endsWith('.png')))).isEmpty());
  const probe=new BrowserWindow({show:false});
  await probe.loadURL('data:text/html,<video muted></video>');
  const metadata=await probe.webContents.executeJavaScript('new Promise(resolve=>{const v=document.querySelector("video");v.onerror=()=>resolve([0,0,0,v.error.message]);v.onloadeddata=()=>resolve([v.duration,v.videoWidth,v.videoHeight]);v.src="data:video/webm;base64,'+clip.toString('base64')+'"})');
  console.log('WebM decode',metadata);
  assert.ok(metadata[0]>0 && metadata[0]<=30.1 && metadata[1]>0 && metadata[2]>0 && !metadata[3]);
  if (process.argv.includes('--long-replay')) assert.ok(metadata[0]>=28);
  assert.ok(await probe.webContents.executeJavaScript('new Promise(resolve=>{const v=document.querySelector("video");v.onseeked=()=>resolve(v.readyState>=2 && v.currentTime>0.5);v.currentTime=v.duration/2})'));
  probe.destroy();
  await press('.gd-replay>div button');
  await check(state+'.then(s=>s.recording)',false);
  panel.close();
  visible=false;
  await watcher.check();await watcher.check();
  await check(state+'.then(s=>s===null)',true);
  const session=await run('JSON.parse(localStorage.getItem("chinazes:playbook"))["manual:demo"].recent[0]');
  assert.equal(session.shots,1);
  assert.equal(session.clips,1);
  assert.equal(session.average,97);
  assert.equal(session.peak,65);
  console.log('PASS external launch and exit, scoped game journal, overlay, real VP8 recording, PNG, statistics');
  scene.destroy();
};
