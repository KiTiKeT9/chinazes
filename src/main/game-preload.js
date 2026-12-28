const { contextBridge, ipcRenderer } = require('electron');
function on(channel, callback) {
  const receive = (_, data) => callback(data);
  ipcRenderer.on(channel, receive);
  return () => ipcRenderer.removeListener(channel, receive);
}
contextBridge.exposeInMainWorld('game', {
  action: (name,id) => ipcRenderer.invoke('game:action',name,id),
  performance: callback => on('game:performance',callback),
  command: name => ipcRenderer.invoke('game:command', name),
  onTrack: callback => on('game:track', callback),
  onFeatures: callback => on('game:features', callback),
  notes: async () => (await ipcRenderer.invoke('notes:list')).filter(n => n.type === 'text').slice(0,20)
    .map(({id, text}) => ({id, text})),
  save: text => ipcRenderer.invoke('notes:add', {text}),
});
