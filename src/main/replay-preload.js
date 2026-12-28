const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('replay',{
  onCommand: callback=>ipcRenderer.on('replay:command',(_,command)=>callback(command)),
  state: message=>ipcRenderer.send('replay:state',message),
});
