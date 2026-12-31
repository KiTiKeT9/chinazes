import {originalService} from './accounts.mjs';
import {providers} from './chez-player.mjs';

export const playlistKey='chinazes:chez-playlists-v1';
export const colors=['#ffa493','#bda6ff','#82d8ce','#eb90bd','#f6c173','#95c3ff'];
const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,180):'';
export const normalize=s=>clean(s).normalize('NFKC').toLowerCase().replace(/ё/g,'е');
export function titleMatch(a,b) {
  return normalize(a.title)===normalize(b.title) && normalize(a.artist)===normalize(b.artist);
}
const secs=s=>s.split(':').reduce((total,n)=>total*60+Number(n),0);
export function sameRecording(a,b) {
  return titleMatch(a,b) && (!a.duration || !b.duration || Math.abs(secs(a.duration)-secs(b.duration))<=2);
}
export function recording(row,account) {
  const title=clean(row?.title), artist=clean(row?.artist);
  if (!title || typeof account!=='string' || !providers.some(p=>p.id===originalService(account))) return null;
  // No URLs, credentials, streaming identifiers or webview handles in a Chez playlist.
  const duration=/^(?:\d{1,2}:)?\d{1,3}:[0-5]\d$/.test(row.duration)?row.duration:'';
  return {account,title,artist,duration};
}
export function restoreLists(value) {
  if (!Array.isArray(value)) return [];
  const ids=new Set(),out=[];
  for (const p of value) {
    if (!clean(p?.name) || !Array.isArray(p.tracks) || typeof p.id!=='string' || !p.id || ids.has(p.id)) continue;
    ids.add(p.id);
    out.push({id:p.id,name:clean(p.name).slice(0,60),color:colors.includes(p.color)?p.color:colors[0],
      tracks:p.tracks.map(t=>recording(t,t?.account)).filter(Boolean)});
  }
  return out;
}
export const hasTrack=(list,entry)=>list.tracks.some(row=>row.account===entry.account && sameRecording(row,entry));
export function changeLists(lists,action) {
  const {type,id,index}=action;
  const list=lists.find(p=>p.id===id);
  if (type!=='create' && !list) throw Error('Плейлист не найден.');
  if (type==='delete') return lists.filter(p=>p!==list);
  if (type==='create' || type==='rename') {
    const name=clean(action.name).slice(0,60);
    if (!name) throw Error('Укажи название плейлиста.');
    if (lists.some(p=>p!==list && normalize(p.name)===normalize(name))) throw Error('Это название уже занято.');
    const color=colors.includes(action.color)?action.color:colors[0];
    if (type==='rename') return lists.map(p=>p===list?{...p,name,color}:p);
    const entry=recording(action.track,action.track?.account);
    return [{id:crypto.randomUUID(),name,color,tracks:entry?[entry]:[]},...lists];
  }
  const tracks=[...list.tracks];
  if(type==='add') {
    const entry=recording(action.track,action.track?.account);
    if (!entry) throw Error('Не удалось определить трек.');
    if (hasTrack(list,entry)) throw Error('Трек уже в плейлисте.');
    tracks.push(entry);
  } else if (type==='remove' && tracks[index]) tracks.splice(index,1);
  else if (type==='move' && tracks[index] && tracks[action.to]) tracks.splice(action.to,0,tracks.splice(index,1)[0]);
  else return lists;
  return lists.map(p=>p===list?{...p,tracks}:p);
}

// Round-robin keeps shorter catalogs visible even next to thousands of VK rows.
export function interleave(sources,term='') {
  const tokens=normalize(term).split(' ').filter(Boolean);
  const groups=sources.map(source=>({source,rows:tokens.length ?
    source.rows.filter(row=>{
      const label=normalize(row.title)+' '+normalize(row.artist);
      return tokens.every(t=>label.includes(t));
    }):source.rows}));
  const result=[],count=Math.max(0,...groups.map(g=>g.rows.length));
  for (let i=0;i<count;i++) {
    for (const {source,rows} of groups) if(rows[i]) result.push({source,row:rows[i]});
  }
  return result;
}
