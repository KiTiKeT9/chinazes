import {originalService} from './accounts.mjs';

export const providers = [
  {id:'vk', name:'VK Музыка', home:'https://vk.com/audio', color:'#70b4ff'},
  {id:'spotify', name:'Spotify', home:'https://open.spotify.com/', color:'#51d888'},
  {id:'yamusic', name:'Яндекс Музыка', home:'https://music.yandex.ru/', color:'#ffcb45'},
  {id:'youtube', name:'YouTube Music', home:'https://music.youtube.com/', color:'#ff545e'},
];

export const bands=[60,120,250,500,1000,2000,4000,8000,16000];
export const eqKey=id=>'chinazes:player-eq-v1:'+id;
export const presets={
  'Ровно':[0,0,0,0,0,0,0,0,0],
  'Бас':[6,5,3,1,0,0,0,1,1],
  'Вокал':[-3,-2,-1,1,3,4,2,0,-1],
  'Рок':[4,3,1,-1,-2,1,3,4,3],
  'Электро':[5,4,0,-2,0,2,2,4,5],
  'Ночь':[-4,-3,-1,1,2,1,0,-2,-4],
};
export function settings(data) {
  return {
    enabled:data?.enabled===true,
    gains:bands.map((_,i)=>Number.isFinite(data?.gains?.[i]) ? Math.min(9,Math.max(-9,Math.round(data.gains[i]))) : 0),
  };
}
export function accountsFor(services,base) {
  if (!providers.some(p=>p.id===base)) return [];
  return services.filter(s=>!s.custom && originalService(s.id)===base && s.partition==='persist:'+s.id);
}
export function youtubeId(url) {
  try {
    const u=new URL(url);
    if (u.protocol!=='https:' || u.username || u.password || u.port) return '';
    const id=u.hostname==='youtu.be' ? u.pathname.slice(1) :
      /^(?:www\.|music\.|m\.)?youtube\.com$/.test(u.hostname) ?
        (u.pathname==='/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)$/)?.[1]) : '';
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch {return '';}
}
export function playableLink(item,account) {
  if (!item?.exact || !belongs(item,account)) return '';
  try {
    const url=new URL(item.url);
    if (url.protocol!=='https:' || url.port || url.username || url.password) return '';
    switch(originalService(account)) {
      case 'vk':return /^vk\.(com|ru)$/.test(url.hostname) && /^\/audio-?\d+_\d+$/.test(url.pathname) ? 'https://vk.com'+url.pathname : '';
      case 'spotify':return url.hostname==='open.spotify.com' && /^\/(track|episode)\/[\da-z]{22}$/i.test(url.pathname) ? url.origin+url.pathname : '';
      case 'yamusic':return /^music\.yandex\.(ru|com|kz|by)$/.test(url.hostname) && /^\/(album\/\d+\/)?track\/\d+$/.test(url.pathname) ? url.origin+url.pathname : '';
      case 'youtube':return youtubeId(item.url) ? 'https://music.youtube.com/watch?v='+youtubeId(item.url) : '';
    }
  } catch {}
  return '';
}
export function belongs(item,id) {
  try {const key=JSON.parse(item.key);return Array.isArray(key) && key[0]===id;} catch {return false;}
}
export function searchLink(base,query) {
  const term=encodeURIComponent(query.trim().slice(0,180));
  return ({
    vk:'https://vk.com/audio?act=search&q=',
    spotify:'https://open.spotify.com/search/',
    yamusic:'https://music.yandex.ru/search?text=',
    youtube:'https://music.youtube.com/search?q=',
  })[base]+term;
}
const clean=s=>String(s || '').replace(/\s+/g,' ').trim().toLowerCase();
export function relatedClip(item,rows,ytAccount) {
  if (!item?.title || !item.artist) return '';
  const match=rows.find(row=>belongs(row,ytAccount) && row.exact && clean(row.artist)===clean(item.artist) &&
    clean(row.title)===clean(item.title) && youtubeId(row.url));
  return match ? youtubeId(match.url) : '';
}
export function clipTime({currentTime,duration,paused,rate=1},updatedAt,now=Date.now()) {
  const time=(currentTime||0)+(paused?0:rate*Math.min(2,Math.max(0,(now-updatedAt)/1000)));
  return duration>0 ? Math.min(duration,time) : time;
}
