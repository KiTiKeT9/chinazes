const {playerCommand} = require('../player-keys');
const {randomUUID} = require('node:crypto');

module.exports = function remotePlayer(players, owners, onChange) {
  const keys = new Map();
  function list() {
    const result = [];
    const live = new Set();
    for (const {owner,activeId,sources,detached} of players.values()) {
      for (const {id,name,track,muted} of sources) {
        if (!track) continue;
        const ref = owner+'/'+id;
        live.add(ref);
        if (!keys.has(ref)) keys.set(ref,randomUUID());
        const label = (name || 'Медиа') + (id.endsWith(':copy') ? ' · 2' : '') + (detached ? ' · в окне' : '');
        result.push({key:keys.get(ref),owner,id,track,name:label,muted:!!muted,active:activeId===id});
      }
    }
    for (const ref of keys.keys()) if (!live.has(ref)) keys.delete(ref);
    return result;
  }
  return {
    enabled(active) {
      if (!active) keys.clear();
      onChange(active);
    },
    snapshot() {
      return list().map(({key,name,active,track,muted}) => {
        const {title,artist,paused,duration,currentTime,volume,restoreVolume} = track;
        return {key,active,muted,name:String(name).slice(0,80),
          title:String(title||'').slice(0,200),artist:String(artist||'').slice(0,160),
          paused:!!paused,duration,currentTime,volume,restoreVolume};
      });
    },
    command({key,action,time,value}) {
      if (!['play','pause','prev','next','seek','volume'].includes(action)) return false;
      const src = list().find(item=>item.key===key);
      if (!src || (action==='seek' && !(time<=src.track.duration))) return false;
      const win = owners().find(w=>w.webContents.id===src.owner);
      const command = playerCommand({id:src.id,action,time,value});
      if (!win || !command) return false;
      win.webContents.send('game:control',command);
      return true;
    },
  };
};
