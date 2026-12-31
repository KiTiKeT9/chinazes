const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('mini',{
  action:(name,token,value)=>ipcRenderer.send('mini:action',name,token,value),
  listen:fn=>{
    const receive=(_,state)=>fn(state);
    ipcRenderer.on('mini:state',receive);
    ipcRenderer.send('mini:action','ready');
    return ()=>ipcRenderer.removeListener('mini:state',receive);
  },
});
