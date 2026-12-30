const {app, ipcMain, clipboard, dialog} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {safeName, link, MAX_FILE, secret} = require('./server');
const {RemoteDevices} = require('./devices');

function installRemote(main, {networks} = {}) {
  const page = main.webContents;
  const pending = new Map();
  function trusted(e) {
    try {
      if (page.isDestroyed() || e.sender!==page || !e.senderFrame || e.senderFrame!==page.mainFrame) return false;
      const url = new URL(e.senderFrame.url);
      if (!app.isPackaged && url.origin==='http://127.0.0.1:5173') return true;
      return url.protocol==='file:' && fileURLToPath(url)===path.resolve(__dirname,'../../../dist/index.html');
    } catch { return false; }
  }
  function bridge(type, value, signal) {
    return new Promise(resolve=>{
      if (signal.aborted || page.isDestroyed()) return resolve(null);
      const id = secret();
      const finish = result => {
        pending.delete(id);
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        resolve(result);
      };
      const cancel = () => {
        finish(null);
        if (!page.isDestroyed()) page.send('chez:remote-request',{id,type:'cancel'});
      };
      const timer = setTimeout(cancel,120000);
      pending.set(id,finish);
      signal.addEventListener('abort',cancel,{once:true});
      page.send('chez:remote-request',{id,type,value});
    });
  }
  const reply = (e,id,result) => {
    if (trusted(e)) pending.get(id)?.(result);
  };
  const devices = new RemoteDevices({networks,bridge,changed(event){
    if (!page.isDestroyed()) page.send('chez:remote-change',event);
  }});
  function permissions(data) {
    const prev = devices.session?.permissions?.games || [];
    const games = (data.games || []).filter(g=>typeof g?.id==='string' && g.id && typeof g.name==='string')
      .map(({id,name})=>({id,name:name.slice(0,100),key:prev.find(g=>g.id===id)?.key || secret()}));
    return {games,chat:data.chat,files:data.files};
  }
  async function admin({action,address,code,options,id,url,device}) {
    if (action==='status') return;
    if (action==='stopAll') return devices.stop();
    if (main.streamer) throw Error('Выключи режим стримера');
    if (action==='select') return devices.select(device);
    if (device!==devices.selected) throw Error('Список устройств изменился');
    const server=devices.current;
    const s=devices.session;
    if (action==='start') return devices.start(address,s?.permissions || permissions(options));
    if (!server) throw Error('Сеанс завершён');
    if (action==='stop') return server.stop();
    server.assertLive(s);
    if (action==='reconnect') {
      const network=s.network.address;
      const options=s.permissions;
      server.stop();
      return devices.start(network,options);
    }
    if (action==='approve') return server.approve(code);
    if (action==='configure') return devices.configure(permissions(options));
    if (s.phase!=='active' || !s.permissions.files) throw Error('Доступ закрыт');
    if (action==='share') return server.transfer(s,{url:link(url)});
    if (action==='withdraw' && s.outbox?.id===id) { s.outbox=null; server.changed(); return; }
    if (action==='pick') {
      const picked=await dialog.showOpenDialog(main,{title:'Отправить на телефон',properties:['openFile']});
      if (picked.canceled || !picked.filePaths.length) return;
      server.assertLive(s);
      const filename=picked.filePaths[0];
      const file=await fs.open(filename,'r');
      try {
        const stat=await file.stat();
        if (!stat.isFile() || stat.size>MAX_FILE) throw Error('Выбери файл до 25 МБ');
        const data=Buffer.alloc(stat.size);
        let offset=0;
        while (offset<data.length) {
          const {bytesRead}=await file.read(data,offset,data.length-offset,offset);
          if (!bytesRead) throw Error('Файл изменился');
          offset+=bytesRead;
        }
        server.transfer(s,{name:safeName(filename),data});
      } finally { await file.close(); }
      return;
    }
    const item=s.inbox;
    if (!item || item.id!==id) throw Error('Передача уже завершена');
    if (action==='receive') {
      if (item.url) clipboard.writeText(item.url);
      else {
        const save=await dialog.showSaveDialog(main,{title:'Принять с телефона',defaultPath:item.name});
        if (save.canceled || !save.filePath) return;
        server.assertLive(s);
        if (item!==s.inbox) return;
        await fs.writeFile(save.filePath,item.data,{flag:'wx'});
      }
    } else if (action!=='discard') throw Error('Неизвестная команда');
    s.inbox=null;
    server.changed();
  }
  ipcMain.handle('remote:admin',async(e,data)=>{
    if (!trusted(e)) throw Error('Только для основного окна');
    try {
      await admin(data);
      return devices.status();
    } catch (err) {
      const error = err.code==='EEXIST' ? 'Файл уже существует. Выбери другое имя.' :
        data.action==='start' ? 'Не удалось создать пульт. Проверь подключение к локальной сети.' :
        err.code ? 'Проверь доступ к файлу' : err.message;
      return {...devices.status(),error};
    }
  });
  ipcMain.on('remote:reply',reply);
  const stop=()=>devices.stop();
  page.on('render-process-gone',stop);
  page.on('did-start-navigation',(_,url,inPlace,mainFrame)=>{ if (mainFrame && !inPlace) stop(); });
  app.on('before-quit',stop);
  main.once('closed',()=>{
    stop();
    app.removeListener('before-quit',stop);
    ipcMain.removeHandler('remote:admin');
    ipcMain.removeListener('remote:reply',reply);
  });
  return devices;
}
module.exports = {installRemote};
