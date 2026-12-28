const fs = require('node:fs');
const path = require('node:path');
const kinds = ['window','guest','unclean','gpu','unresponsive','update'];
const reasons = ['crashed','abnormal-exit','killed','oom','launch-failed','integrity-failure','space','integrity','network'];
function journal(storage, version) {
  const file=path.join(storage,'diagnostic-events.json');
  let events=[];
  try {
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    for (const e of saved.slice(-24)) {
      if(kinds.includes(e.kind) && Number.isFinite(e.time) && /^\d+\.\d+\.\d+$/.test(e.version))
        events.push({time:e.time,version:e.version,kind:e.kind,reason:reasons.includes(e.reason)?e.reason:'other'});
    }
  } catch {}
  const save=()=>{try {fs.writeFileSync(file, JSON.stringify(events));}catch {}};
  return {
    add(kind,reason) {
      if(!kinds.includes(kind))return;
      events=[...events.slice(-23),{time:Date.now(),version,kind,reason:reasons.includes(reason)?reason:'other'}];
      save();
    },
    clear(){events=[];save();},
    list:()=>events.slice().reverse(),
  };
}

function installRecovery(win, open) {
  const {app, dialog, ipcMain} = require('electron');
  const root=app.getPath('userData');
  const marker=path.join(root,'running-session');
  const events=journal(root,app.getVersion());
  let quit=false, attempts=[], first='', dialogOpen=false;
  try {
    if(fs.existsSync(marker)){
      first='offer';
      events.add('unclean');
    }
    fs.writeFileSync(marker,'1');
  } catch {}
  const exiting=()=>{quit=true;};
  const clean=()=>{try{fs.unlinkSync(marker);}catch{}};
  const report=(_,data)=>{
    if(!quit && data.type==='GPU' && data.reason!=='clean-exit')events.add('gpu',data.reason);
  };
  const attached=(_,guest)=>guest.on('render-process-gone',(_,details)=>{
    if(!quit && details.reason!=='clean-exit') events.add('guest',details.reason);
  });
  const loss=async (_,details)=>{
    if(quit || win.isDestroyed() || details.reason==='clean-exit' || dialogOpen)return;
    events.add('window',details.reason);
    const now=Date.now();
    attempts=attempts.filter(t=>now-t<60000);
    attempts.push(now);
    let mode=attempts.length===1?'restore':'safe';
    if(attempts.length>2) {
      dialogOpen=true;
      try {
        const {response}=await dialog.showMessageBox(win,{type:'error',title:'Восстановление Chinazes',
          message:'Окно несколько раз завершилось с ошибкой.',
          detail:'Можно открыть пустое рабочее пространство без восстановления вкладок.',
          buttons:['Открыть без вкладок','Закрыть Chinazes',...(win.recoverInstall?['Откатить обновление']:[])],cancelId:1});
        if(response===1)return app.quit();
        if(response===2 && win.recoverInstall){
          const result=await win.recoverInstall();
          if(result?.ok)return;
          if(result?.error)dialog.showErrorBox('Откат Chinazes',result.error);
        }
      } finally {dialogOpen=false;}
    }
    if(!win.isDestroyed() && !quit)open(mode);
  };
  win.webContents.on('render-process-gone',loss);
  win.webContents.on('did-attach-webview',attached);
  win.on('unresponsive',()=>{if(!quit)events.add('unresponsive');});
  app.on('child-process-gone',report);
  app.on('before-quit',exiting);
  app.once('will-quit',clean);
  ipcMain.handle('recovery:status',(e,action)=>{
    if(win.isDestroyed() || e.sender!==win.webContents || e.senderFrame!==e.sender.mainFrame)return null;
    if(action==='clear')events.clear();
    return {version:app.getVersion(), platform:process.platform, electron:process.versions.electron,
      arch:process.arch, events:events.list()};
  });
  win.once('closed',()=>{
    quit=true;
    clean();
    app.removeListener('child-process-gone',report);
    app.removeListener('before-quit',exiting);
    ipcMain.removeHandler('recovery:status');
  });
  return {first, events};
}
module.exports={installRecovery,journal};
