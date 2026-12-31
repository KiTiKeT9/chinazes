const path = require('node:path');
const {BrowserWindow,screen} = require('electron');
const {rememberPosition} = require('./placement');

// This window owns no playback and gets no webview, cookies or service URLs.
module.exports = function installMini(main,{show=true}={}) {
  const owner=main.webContents;
  let mini=null, state=null;
  function send(action,extra) {
    if(!owner.isDestroyed()) owner.send('chez:mini',{action,...extra});
  }
  function close() {
    if(mini && !mini.isDestroyed()) mini.close();
  }
  function open(){
    const area=screen.getDisplayMatching(main.getBounds()).workArea;
    const size={width:386,height:154};
    const position=rememberPosition('chez-mini',size);
    const win=mini=new BrowserWindow({
      title:'Chez Player · Мини', ...size, show:false, frame:false, resizable:false,
      maximizable:false, fullscreenable:false, alwaysOnTop:true, skipTaskbar:true,
      x:area.x+area.width-size.width-22,y:area.y+area.height-size.height-22,...position.bounds,
      backgroundColor:'#18131f',
      webPreferences:{preload:path.join(__dirname,'player-mini-preload.js'),
        nodeIntegration:false,sandbox:true,contextIsolation:true,webviewTag:false},
    });
    position.watch(win);
    const page=win.webContents;
    const fail=()=>{if(mini===win){close();send('failed');}};
    const timeout=setTimeout(fail,10000);
    win.once('closed',()=>{
      clearTimeout(timeout);
      if(mini!==win)return;
      mini=null;state=null;send('closed');
    });
    page.setWindowOpenHandler(()=>({action:'deny'}));
    page.on('will-navigate',e=>e.preventDefault());
    page.on('render-process-gone',fail);
    page.ipc.on('mini:action',(event,action,token,value)=>{
      if(mini!==win || event.senderFrame!==page.mainFrame || owner.isDestroyed())return;
      if(action==='ready'){
        clearTimeout(timeout);
        page.send('mini:state',state);
        if(show)win.showInactive();
        // Windows may drop the initial topmost flag while creating the
        // frameless window or transitioning out of the fullscreen player.
        if(!win.isAlwaysOnTop())win.setAlwaysOnTop(true);
        send('opened');
        return;
      }
      if(action==='close')return close();
      if(action==='restore'){
        close();
        if(main.isMinimized())main.restore();
        if(show){main.show();main.focus();}
        send('restore');
        return;
      }
      if(!state || token!==state.token)return;
      if(['play','pause','prev','next'].includes(action))send(action,{token});
      if(action==='volume' && Number.isFinite(value) && value>=0 && value<=1)send(action,{token,value});
      if(action==='seek' && Number.isFinite(value) && value>=0 && value<=state.duration)send(action,{token,value});
    });
    const loading=process.env.NODE_ENV==='development'
      ? win.loadURL('http://127.0.0.1:5173/mini.html')
      : win.loadFile(path.join(__dirname,'../../dist/mini.html'));
    loading.catch(fail);
  }
  owner.ipc.on('window:player-mini',(event,action,data)=>{
    if(event.senderFrame!==owner.mainFrame)return;
    if(action==='close')return close();
    if(action!=='open' && (action!=='state' || !mini))return;
    state=data;
    if(!mini){
      try {open();} catch {close();send('failed');}
    }else if(!mini.isDestroyed())mini.webContents.send('mini:state',state);
  });
  return close;
};
