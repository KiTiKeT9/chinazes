const {contextBridge,ipcRenderer}=require('electron');

contextBridge.exposeInMainWorld('region',{
  frame:()=>ipcRenderer.invoke('region:frame'),
  ready:()=>ipcRenderer.send('region:ready'),
  finish:(box,action)=>ipcRenderer.send('region:finish',box,action),
});
