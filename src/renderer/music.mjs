import {originalService} from './accounts.mjs';

const text = v => typeof v === 'string' ? v.trim().slice(0, 200) : '';
// Only reconstruct public page links. Never save a playback URL, a signed
// CDN image, a playlist token, a search string or a private chat address.
export function musicItem(id, name, state, page) {
  const title = text(state?.title);
  if (!title || !id) return null;
  let url;
  try { url = new URL(page); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname, path = url.pathname;
  const site = originalService(id);
  if (['discord','telegram','lolka','gmail','instagram','x'].includes(site)) return null;
  const playerPath = typeof state.playerPath === 'string' && state.playerPath.length < 150 ? state.playerPath : '';
  let link = '', home = '';
  if (/(^|\.)vk\.(com|ru)$/.test(host)) {
    if (state.kind !== 'audio' || (!state.publicId && !state.artist && !state.queue && /^\/(?:im|mail|chat)/.test(path))) return null;
    home = 'https://vk.com/audio';
    if (/^-?\d{1,20}_\d{1,20}$/.test(state.publicId)) link = 'https://vk.com/audio' + state.publicId;
  } else if (/(^|\.)youtube\.com$/.test(host) || host === 'youtu.be') {
    home = 'https://www.youtube.com/';
    const video = host === 'youtu.be' ? path.slice(1) : path === '/watch' ? url.searchParams.get('v')
      : path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
    if (/^[\w-]{11}$/.test(video || '')) link = home + 'watch?v=' + video;
  } else if (host === 'open.spotify.com') {
    home = 'https://open.spotify.com/';
    const match = (playerPath || path).match(/^\/(?:intl-[a-z]+\/)?(track|episode)\/([a-zA-Z0-9]{22})\/?$/);
    if (match) link = home + match[1] + '/' + match[2];
  } else if (/^music\.yandex\.(ru|com|kz|by)$/.test(host)) {
    home = 'https://' + host + '/';
    const track = playerPath || path;
    if (/^\/(?:album\/\d+\/)?track\/\d+\/?$/.test(track)) link = 'https://' + host + track;
  } else if (/(^|\.)twitch\.tv$/.test(host)) {
    home = 'https://www.twitch.tv/';
    if (/^\/(?:videos\/\d+|[\w]{2,30})$/.test(path)) link = 'https://www.twitch.tv' + path;
  } else if (/(^|\.)tiktok\.com$/.test(host)) {
    home = 'https://www.tiktok.com/';
    if (/^\/@[\w.-]+\/video\/\d+$/.test(path)) link = 'https://www.tiktok.com' + path;
  } else {
    if (url.protocol !== 'https:' || !state.hasMetadata || state.kind !== 'audio') return null;
    home = url.origin + '/';
  }
  const artist = text(state.artist);
  // VK's ID is asynchronous, keep the same key as the initial snapshot.
  const key = JSON.stringify([id, home, title, artist, home==='https://vk.com/audio' ? '' : link]);
  return {key, title, artist, source: text(name) || site, url: link || home, exact: !!link};
}

export const emptyLibrary = {history:[], favorites:[], record:true, glow:true};
export function changeLibrary(data, action) {
  const {item, type} = action;
  const without = rows => rows.filter(row => row.key !== item.key);
  if (type === 'listen' && data.record) {
    const known = data.history.find(row => row.key === item.key);
    const entry = {...(known?.exact && !item.exact ? known : item), at:action.at};
    const favorites = data.favorites.map(row => row.key === item.key && !row.exact && item.exact
      ? {...item, at:row.at} : row);
    return {...data, history:[entry,...without(data.history)].slice(0,150), favorites};
  }
  if (type === 'favorite') {
    const saved = data.favorites.some(row => row.key === item.key);
    if (!saved && data.favorites.length >= 500) throw Error('В избранном уже 500 записей. Удали одну, чтобы добавить новую.');
    return {...data, favorites:saved ? without(data.favorites) : [{...item, at:action.at}, ...data.favorites]};
  }
  if (type === 'remove') return {...data, history:without(data.history)};
  if (type === 'clear') return {...data, history:[]};
  if (type === 'record' || type === 'glow') return {...data, [type]:!!action.value};
  return data;
}

// Count actual time between recent snapshots, never a seek or a paused tab.
export function listening() {
  let key, last = 0, elapsed = 0, logged = false, linked = false;
  return (item, playing, now) => {
    if (key !== item?.key) {
      key = item?.key;
      elapsed = 0;
      logged = linked = false;
      last = 0;
    }
    if (playing && item && last && now - last < 12000) elapsed += Math.max(0, now - last);
    last = playing && item ? now : 0;
    if (!last || elapsed < 5000 || (logged && (linked || !item.exact))) return false;
    logged = true;
    linked = item.exact;
    return true;
  };
}

export function parseLyrics(raw,plain=false) {
  if (typeof raw?.plain==='string') return parseLyrics(raw.plain,true);
  if (typeof raw !== 'string' || raw.length > 262144) throw Error('Выбери файл LRC до 256 КБ.');
  if (plain) {
    if (!raw.trim()) throw Error('Файл пуст.');
    const rows=raw.trim().split(/\r\n?|\n/);
    if (rows.length>3000) throw Error('Слишком много строк. Максимум 3000.');
    return rows.map(value=>({time:null,value}));
  }
  const offset = Number(raw.match(/\[offset:\s*([+-]?\d{1,7})\s*\]/i)?.[1] || 0);
  const lines = [];
  for (const row of raw.split(/\r\n?|\n/)) {
    const tags = [...row.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) continue;
    const last = tags.at(-1);
    const rawLine = row.slice(last.index + last[0].length).trim().slice(0,2000);
    // Enhanced LRC uses inline absolute timestamps. Keep the plain text
    // available for the compact lyric view and offset repeated lines together.
    const markers=[...rawLine.matchAll(/<(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?>/g)];
    const value=rawLine.replace(/<\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?>/g,'').trim().slice(0,500);
    const stamp=([,min,sec,fraction])=>(+min*60 + +sec)*1000 + Number((fraction || '').padEnd(3,'0'));
    const parts=markers.map((m,i)=>({ms:stamp(m)-stamp(tags[0]),value:rawLine.slice(m.index+m[0].length,markers[i+1]?.index)}));
    if(markers[0]?.index)parts.unshift({ms:0,value:rawLine.slice(0,markers[0].index)});
    const timed=parts.length>0 && parts.length<=128 && parts.every((part,i)=>part.ms>=0 && (!i || part.ms>=parts[i-1].ms)) &&
      parts.map(p=>p.value).join('').trim()===value;
    for (const tag of tags) {
      const ms=stamp(tag)-offset;
      const line={time:Math.max(0, ms)/1000,value};
      if(timed)line.parts=parts.map(p=>({time:Math.max(0,ms+p.ms)/1000,value:p.value}));
      lines.push(line);
      if (lines.length > 3000) throw Error('Слишком много строк. Максимум 3000.');
    }
  }
  if (!lines.some(line => line.value)) throw Error('В LRC нужны строки с метками времени вида [00:12.50].');
  return lines.sort((a,b) => a.time - b.time);
}

export function lyricIndex(lines, time) {
  if (lines[0]?.time===null) return -1;
  let start = 0, end = lines.length;
  while (start < end) {
    const mid = (start + end) >> 1;
    if (lines[mid].time <= time) start = mid + 1;
    else end = mid;
  }
  return start - 1;
}

export function lyricProgress(start,next,now) {
  if(!Number.isFinite(next) || next<=start)return now>=start?1:0;
  return Math.max(0,Math.min(1,(now-start)/(next-start)));
}

export function lyricDelay(value) {
  return Number.isFinite(value)?Math.max(-10,Math.min(10,Math.round(value*4)/4)):0;
}
