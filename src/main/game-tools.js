const {app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, screen, shell} = require('electron');
const {randomUUID,createHash} = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs/promises');
const {createWatcher} = require('./game-watch');
const {gpuSensor,presentMonitor,performanceStats} = require('./game-metrics');

function folder(base,id) {
  const clean = id.replace(/[^a-z0-9_-]/gi,'-').slice(0,55);
  const suffix = createHash('sha256').update(id).digest('hex').slice(0,8);
  return path.join(base,'Chinazes','game-'+clean+'-'+suffix);
}
function sourceFor(sources, target) {
  if (!target) return null;
  return sources.find(source=>{
    const match = /^window:(\d+):\d+$/.exec(source.id);
    return match && Number(match[1])===target.hwnd;
  }) || null;
}
async function local(win, page, hash='') {
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  if (process.env.NODE_ENV==='development')
    await win.loadURL('http://127.0.0.1:5173/'+page+'.html#'+hash);
  else await win.loadFile(path.join(__dirname,'../../dist/'+page+'.html'),{hash});
}

function installTools(main, getPanel) {
  let active=null, watch, target=null, hud=null, recorder=null, monitor=null, gpu=null;
  let closed=false, showHud=false, seconds=60, savedSeconds=0, stats, sample={}, message='', until=0;
  let writing=false, starting=false, shots=0, clips=0, monitorTimer, timeout, recordSeconds=0;
  const keys={shot:'Ctrl+Shift+F7',replay:'Ctrl+Shift+F9'};
  const validId = id=>typeof id==='string' && /^[a-z0-9_.:-]{1,160}$/i.test(id);
  const bound={};
  const owned = (e,win)=>{
    if (!win || win.isDestroyed() || win.webContents!==e.sender || e.senderFrame!==e.sender.mainFrame) return false;
    const page=win===main?'index':win===recorder?'replay':'game';
    try {
      const url=new URL(e.sender.getURL());
      if (process.env.NODE_ENV==='development' && url.origin==='http://127.0.0.1:5173')
        return url.pathname==='/'+page+'.html' || (page==='index' && url.pathname==='/');
      return url.protocol==='file:' && require('node:url').fileURLToPath(url)===path.resolve(__dirname,'../../dist/'+page+'.html');
    } catch {return false;}
  };
  const home = (channel,data)=>{if(!closed && !main.isDestroyed()) main.webContents.send(channel,data);};
  function snapshot() {
    return active && {...active,...sample,ready:!!target, keys:bound, shots, clips, seconds:recorder ? recordSeconds : seconds,
      recording:!!recorder && !starting, starting, elapsed:savedSeconds, writing, message:until>Date.now()?message:'',
      fpsHint:monitor?.reason() || 'Нужны окно игры и установленный PresentMon.'};
  }
  function publish() {
    const data=snapshot();
    home('game:performance',data);
    for (const win of [hud,getPanel()]) if (win && !win.isDestroyed()) win.webContents.send('game:performance',data);
  }
  function notice(text) {
    message=text;
    until=Date.now()+4500;
    publish();
  }
  async function display() {
    if (!active || !(showHud || recorder)) {
      hud?.destroy();
      hud=null;
      return;
    }
    if (hud) return;
    const pos=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const win=hud=new BrowserWindow({x:pos.x+18,y:pos.y+18,width:405,height:78,
      frame:false,transparent:true,focusable:false,resizable:false,skipTaskbar:true,show:false,
      alwaysOnTop:true,hasShadow:false,
      webPreferences:{preload:path.join(__dirname,'game-preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
    win.setIgnoreMouseEvents(true);
    win.once('closed',()=>{if(win===hud)hud=null;});
    try {
      await local(win,'game','hud');
      if (win!==hud || win.isDestroyed()) return;
      win.setAlwaysOnTop(true,'pop-up-menu');
      win.showInactive();
      publish();
    } catch { if(!win.isDestroyed())win.destroy(); }
  }
  function stopReplay() {
    clearTimeout(timeout);
    const old=recorder;
    recorder=null;
    starting=false;
    writing=false;
    savedSeconds=0;
    old?.destroy();
    display();
  }
  function changeWindow(next) {
    if (next?.hwnd===target?.hwnd && next?.pid===target?.pid) return;
    if (recorder || starting) { stopReplay(); notice('Окно игры сменилось. Повтор остановлен.'); }
    monitor?.close();
    target=next;
    monitor=target ? presentMonitor(target.pid) : null;
    sample.fps=null;
    publish();
  }
  function sampleNow() {
    if (!active) return;
    if (target && !watch?.valid(target)) changeWindow(null);
    const data={fps:monitor?.read() ?? null};
    try { Object.assign(data,gpu?.sample()); } catch {}
    sample={...data,...stats.add(data)};
    publish();
  }
  function configure(e, config) {
    if (!owned(e,main) || !config || closed) return;
    const next=validId(config.active?.id) && typeof config.active.name==='string' &&
      (typeof config.active.session==='string' || Number.isFinite(config.active.session)) ? {
      id:config.active.id,name:config.active.name.slice(0,140),start:config.active.start,
      session:config.active.session,external:!!config.active.external,
    } : null;
    showHud=!!config.hud;
    seconds=[30,60,90,120].includes(config.seconds)?config.seconds:60;
    if (active?.session!==next?.session || active?.id!==next?.id) {
      reset();
      active=next;
      if (active) {
        stats=performanceStats();
        try {gpu=gpuSensor();} catch {}
        for (const [action,key] of Object.entries(keys)) {
          try {bound[action]=globalShortcut.register(key,()=>command(action)) ? key : '';} catch {bound[action]='';}
        }
        monitorTimer=setInterval(sampleNow,1000);
        sampleNow();
      }
    }
    display();
    if (!watch && (active || config.external) && process.platform==='win32') {
      try {
        watch=createWatcher({
          cache:path.join(app.getPath('userData'),'apps-cache.json'),readLink:file=>shell.readShortcutLink(file),
          changed:changeWindow,
          started:game=>home('center:event',{kind:'start', id:game.id,name:game.name,steam:!!game.steam,
            automatic:true,external:true,session:randomUUID()}),
          ended:game=>home('center:event',{kind:'exit',id:game.id, session:game.session}),
        });
      } catch {}
    }
    watch?.sync({tracked:config.tracked || {},external:!!config.external,active});
    publish();
  }
  async function gameSource(image) {
    const current=target;
    if (!current || !watch?.valid(current)) return null;
    const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:image ? {width:2560,height:1440} : {width:0,height:0}});
    if (current!==target || !watch.valid(current)) return null;
    return sourceFor(sources,current);
  }
  async function saveFile(data,extension,session) {
    if (!active || active.session!==session) return;
    const dir=folder(app.getPath('videos'),active.id);
    await fs.mkdir(dir,{recursive:true});
    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    await fs.writeFile(path.join(dir,stamp+'-'+randomUUID().slice(0,6)+'.'+extension),data,{flag:'wx'});
    if (active?.session!==session) return;
    if (extension==='png') shots++; else clips++;
    notice(extension==='png'?'Снимок сохранён':'Повтор сохранён');
  }
  async function startReplay() {
    if (starting || recorder) return;
    starting=true;
    publish();
    const session=active.session;
    const source=await gameSource(false);
    if (!starting || session!==active?.session || recorder) return;
    if (!source) {starting=false;return notice('Нет доступного окна игры. Проверь оконный режим.');}
    const win=recorder=new BrowserWindow({show:false,skipTaskbar:true,
      webPreferences:{preload:path.join(__dirname,'replay-preload.js'),sandbox:true,contextIsolation:true,
        nodeIntegration:false,backgroundThrottling:false,partition:'game-replay'}});
    recordSeconds=seconds;
    const fail=()=>{
      if (recorder!==win) return;
      stopReplay();
      notice('Захват недоступен. Попробуй безрамочный режим.');
    };
    win.webContents.once('render-process-gone',fail);
    win.once('closed',()=>{
      if (recorder!==win) return;
      recorder=null;
      stopReplay();
      notice('Захват окна остановлен');
    });
    timeout=setTimeout(fail,12000);
    try {
      await local(win,'replay');
      if (recorder!==win || !watch.valid(target) || !sourceFor([source],target)) return fail();
      win.webContents.send('replay:command',{source:source.id,seconds:recordSeconds});
      display();
      notice('Жду первый кадр…');
    } catch { fail(); }
  }
  async function replayState(e,data) {
    if (!owned(e,recorder)) return;
    if (data?.error || !watch?.valid(target)) {
      stopReplay();
      return notice('Захват игры прерван');
    }
    if (Number.isFinite(data?.elapsed)) {
      clearTimeout(timeout);
      savedSeconds=data.elapsed;
      if (starting) {
        starting=false;
        return notice('Буфер включён · только видео');
      }
      return publish();
    }
    if (!writing) return;
    const win=recorder;
    try {
      if (!(data?.bytes instanceof Uint8Array) || data.bytes.length>76*1024*1024 || data.bytes.length<32)
        return notice('Буфер ещё пуст');
      await saveFile(data.bytes,'webm',active.session);
    } catch {notice('Не удалось записать клип на диск');}
    finally {if (recorder===win) {writing=false; publish();}}
  }
  async function command(name) {
    if (!active) return;
    const session=active.session;
    try {
      if (name==='stop') { stopReplay(); return notice('Буфер очищен'); }
      if (name==='start') return await startReplay();
      if (name==='replay') {
        if (!recorder) return notice('Включи буфер повторов в игровой панели');
        if (writing || savedSeconds<1) return notice(writing?'Клип сохраняется…':'Буфер ещё пуст');
        writing=true;
        recorder.webContents.send('replay:command','save');
        return publish();
      }
      if (name==='shot') {
        const source=await gameSource(true);
        if (!source || source.thumbnail.isEmpty()) return notice('Снимок недоступен. Проверь окно игры.');
        await saveFile(source.thumbnail.toPNG(),'png',session);
      }
    } catch {
      if (active?.session===session) {starting=false;notice('Не удалось сохранить. Проверь доступ к окну и папке видео.');}
    }
  }
  async function action(e,name,id) {
    if (!(owned(e,main) || owned(e,getPanel()))) return false;
    if (name==='state') return snapshot();
    if (name==='folder' && validId(id) && (owned(e,main) || active?.id===id)) {
      const dir=folder(app.getPath('videos'),id);
      await fs.mkdir(dir,{recursive:true});
      return !await shell.openPath(dir);
    }
    if (active && active.id===id) await command(name);
    return snapshot();
  }
  function reset() {
    active=null;
    clearInterval(monitorTimer);
    changeWindow(null);
    stopReplay();
    gpu?.close();
    gpu=null;
    for(const key of Object.keys(bound)) {
      if (bound[key]) globalShortcut.unregister(bound[key]);
      delete bound[key];
    }
    shots=clips=until=0;
    sample={};
  }
  const navigating=(_e,_url,inPlace,mainFrame)=>{
    if (!inPlace && mainFrame) {
      reset();
      watch?.close();
      watch=null;
    }
  };
  main.webContents.on('did-start-navigation',navigating);
  main.webContents.on('render-process-gone',()=>navigating(null,null,false,true));
  ipcMain.on('game:session',configure);
  ipcMain.on('replay:state',replayState);
  ipcMain.handle('game:action',action);
  return {close(){
    closed=true;
    reset();
    watch?.close();
    ipcMain.removeListener('game:session',configure);
    ipcMain.removeListener('replay:state',replayState);
    ipcMain.removeHandler('game:action');
  }};
}
module.exports={installTools,sourceFor,folder};
