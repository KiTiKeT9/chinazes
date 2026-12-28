const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// Known-good Windows installers from KiTiKeT9/chinazes release assets. The
// renderer cannot supply a URL, a hash, a filename or installer arguments.
const releases = [
  {version:'2.0.9', bytes:186695007, sha256:'de06df234c815dc6451a7e66044aee2036727b789a402069609fd08fcc4acac0'},
  {version:'2.0.8', bytes:186710252, sha256:'9a1e09b9c84a1c1ea358a012dd2ea6f96a9f8f48bdb55d565d55fe4579017be2'},
  {version:'2.0.7', bytes:182705953, sha256:'a66c9a5ea83a0c8048eba7aee4ef5ab727327e50a2201b1e6fc241abd548424d'},
];
function previous(version) {
  return releases.find(r => r.version.localeCompare(version,'en',{numeric:true})<0);
}

async function downloadVerified(release, directory, fetcher, progress) {
  const name='Chinazes-Setup-'+release.version+'.exe';
  const url='https://github.com/KiTiKeT9/chinazes/releases/download/v'+release.version+'/'+name;
  const response=await fetcher(url,{signal:AbortSignal.timeout(300000)});
  if(!response.ok || !response.body)throw Error('download');
  const digest=crypto.createHash('sha256');
  let size=0, last=-1;
  const partial=path.join(directory,name+'.part');
  const output=path.join(directory,name);
  const handle=await fs.open(partial,'wx');
  try {
    try {
      for await (const chunk of response.body) {
        size+=chunk.byteLength;
        if(size>release.bytes)throw Error('integrity');
        digest.update(chunk);
        await handle.writeFile(chunk);
        const percent=Math.floor(100*size/release.bytes);
        if(percent!==last)progress(last=percent);
      }
    } finally {await handle.close();}
    if(size!==release.bytes || digest.digest('hex')!==release.sha256)throw Error('integrity');
    await fs.rename(partial,output);
    return output;
  } catch (e) {
    await fs.unlink(partial).catch(()=>{});
    throw e;
  }
}
function createRollback(win, updater, setAuto, getAuto) {
  const {app, dialog, net, shell} = require('electron');
  const target=app.isPackaged && process.platform==='win32' && previous(app.getVersion());
  let busy=false;
  async function launch() {
    if(!target || busy || win.isDestroyed())return false;
    busy=true;
    const publish=percent=>{
      if(!win.isDestroyed()) win.webContents.send('updater:rollback-progress',percent);
    };
    let folder, file, paused=false;
    const wasAuto=getAuto();
    try {
      const {response}=await dialog.showMessageBox(win,{type:'warning',title:'Восстановление Chinazes',
        message:'Установить Chinazes '+target.version+' вместо '+app.getVersion()+'?',
        detail:'Сохрани работу и сделай резервную копию. После загрузки и проверки установщика приложение закроется. Автообновление будет выключено до ручного включения. Настройки новых версий могут быть несовместимы.',
        buttons:['Отмена','Скачать и установить'],defaultId:0,cancelId:0});
      if(response!==1)return {cancelled:true};
      publish(0);
      folder=await fs.mkdtemp(path.join(app.getPath('temp'),'chinazes-recovery-'));
      file=await downloadVerified(target,folder,(url,opts)=>net.fetch(url,opts),publish);
      if(win.isDestroyed())throw Error('closed');
      setAuto(false);
      paused=true;
      updater.autoInstallOnAppQuit=false;
      if(await shell.openPath(file))throw Error('launch');
      app.quit();
      return {ok:true};
    } catch (err) {
      if(paused)setAuto(wasAuto);
      if(file)await fs.unlink(file).catch(()=>{});
      if(folder)await fs.rmdir(folder).catch(()=>{});
      return {error:err.message==='integrity'?'Проверка установщика не пройдена. Установка отменена.':
        'Не удалось подготовить откат. Проверь подключение и свободное место.'};
    } finally {
      busy=false;
      publish(null);
    }
  }
  return {launch, target:target && {version:target.version,bytes:target.bytes},get busy(){return busy;}};
}
module.exports={previous,downloadVerified,createRollback};
