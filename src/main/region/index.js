const {app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, screen} = require('electron');
const path = require('node:path');
const keys = require('./keys.json');
const {monitorSource, makeRegion} = require('./geometry');

function installRegion({getMain, handle, trusted, panels}) {
  let active, owner, shortcut = '';
  const usable = () => {
    const main = getMain();
    return main && !main.isDestroyed() && !main.streamer && !main.webContents.isDestroyed() &&
      trusted(main.webContents);
  };
  function stop(result = null) {
    if (!active) return;
    const job = active;
    active = null;
    clearTimeout(job.timer);
    job.sender.removeListener('destroyed',job.cancel);
    job.sender.removeListener('did-start-navigation',job.navigate);
    screen.removeListener('display-removed',job.cancel);
    screen.removeListener('display-metrics-changed',job.cancel);
    job.frame = null;
    if (job.win && !job.win.isDestroyed()) job.win.destroy();
    job.resolve(result);
  }
  async function launch(job) {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const {bounds,scaleFactor} = display;
    const sources = await desktopCapturer.getSources({
      types:['screen'],
      thumbnailSize:{
        width:Math.min(8192, Math.round(bounds.width*scaleFactor)),
        height:Math.min(8192, Math.round(bounds.height*scaleFactor)),
      },
    });
    if (active !== job) return;
    if (!usable()) return stop();
    const source = monitorSource(display,sources,screen.getAllDisplays().length===1);
    if (!source || source.thumbnail.isEmpty()) return stop({error:'Не удалось получить снимок этого монитора. Проверь доступ к экрану.'});
    job.frame = source.thumbnail;
    const win = job.win = new BrowserWindow({
      ...bounds, show:false, frame:false, resizable:false, movable:false, minimizable:false,
      maximizable:false, skipTaskbar:true, alwaysOnTop:true, hasShadow:false, backgroundColor:'#11121e',
      webPreferences:{
        preload:path.join(__dirname,'preload.js'), sandbox:true, contextIsolation:true,
        nodeIntegration:false, partition:'chez-region', devTools:false, spellcheck:false,
      },
    });
    win.setAlwaysOnTop(true,'screen-saver');
    win.setBounds(bounds);
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',e=>e.preventDefault());
    win.webContents.on('before-input-event',(event,input)=>{
      if (input.key==='Escape' && input.type==='keyDown') {
        event.preventDefault();
        job.cancel();
      }
    });
    win.once('closed',job.cancel);
    win.once('blur',job.cancel);
    win.webContents.once('render-process-gone',job.cancel);
    await win.loadFile(path.join(__dirname,'selector.html'));
  }
  function capture(sender) {
    if (!usable()) return Promise.resolve({error:'Снимки сейчас недоступны.'});
    if (active) return Promise.resolve({error:'Уже открыто выделение области. Нажми Esc для отмены.'});
    return new Promise(resolve=>{
      const job = active = {sender,resolve};
      job.cancel = () => {if (active===job) stop();};
      job.navigate = (_event,_url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace)job.cancel();};
      job.timer = setTimeout(job.cancel,90000);
      sender.once('destroyed',job.cancel);
      sender.on('did-start-navigation',job.navigate);
      screen.on('display-removed',job.cancel);
      screen.on('display-metrics-changed',job.cancel);
      launch(job).catch(()=>{
        if (active===job) stop({error:'Не удалось открыть выделение. Проверь доступ к экрану и повтори попытку.'});
      });
    });
  }

  // The full frame exists only in main and the isolated local selector.
  const selector = e => active?.win && !active.win.isDestroyed() &&
    active.win.webContents === e.sender && e.senderFrame === e.sender.mainFrame;
  ipcMain.handle('region:frame',e=>{
    if (!selector(e) || active.sent || !usable()) return null;
    active.sent=true;
    const frame=active.frame;
    return {size:frame.getSize(), image:frame.toJPEG(92)};
  });
  ipcMain.on('region:ready',e=>{
    if (!selector(e)) return;
    if (!usable()) return stop();
    const {win}=active;
    win.show();
    if(!win.isDestroyed())win.focus();
  });
  ipcMain.on('region:finish',(e,box,action)=>{
    if (!selector(e)) return;
    if (!box || !usable()) return stop();
    let data;
    try { data=makeRegion(active.frame,box,action); } catch {}
    stop(data || {error:'Не удалось вырезать фрагмент. Выдели область ещё раз.'});
  });

  async function trigger() {
    if (!shortcut || !usable() || active) return;
    const main = getMain();
    const result = await capture(main.webContents);
    if (!result || !usable() || main!==getMain() || !shortcut) return;
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    main.webContents.send('chez:region',result);
  }
  function release() {
    if (shortcut) globalShortcut.unregister(shortcut);
    shortcut='';
  }
  function reset() {
    stop();
    release();
    owner?.removeListener('destroyed',reset);
    owner?.removeListener('render-process-gone',reset);
    owner?.removeListener('did-navigate',reset);
    owner=null;
  }
  handle('region-key',(sender,key)=>{
    if (sender!==getMain()?.webContents || (key!=='' && !keys.includes(key))) return false;
    if (key && !usable()) return false;
    if (key===shortcut) return true;
    if (owner && owner!==sender) reset();
    release();
    if (!key) return true;
    try {
      if (!globalShortcut.register(key,trigger)) return false;
    } catch {return false;}
    shortcut=key;
    if (owner!==sender) {
      owner=sender;
      sender.once('destroyed',reset);
      sender.once('render-process-gone',reset);
      sender.once('did-navigate',reset);
    }
    return true;
  });
  handle('region-pick',sender=>{
    if (!panels.has(sender)) return {error:'Открой чат Чез.'};
    return capture(sender);
  });
  app.once('will-quit',reset);
  return {suspend:()=>{stop();release();}};
}

module.exports={installRegion};
