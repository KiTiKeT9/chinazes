import {parseLyrics} from './music.mjs';

const norm=s=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const clean=s=>typeof s==='string' ? s.trim().slice(0,200) : '';
let blockedUntil=0;

export function lyricChoices(records,track) {
  const choices=[];
  if (!Array.isArray(records)) throw Error('LRCLIB вернул неожиданный ответ.');
  for (const record of records.slice(0,20)) {
    if (!record || record.instrumental) continue;
    const title=clean(record.trackName || record.name), artist=clean(record.artistName);
    const duration=Number(record.duration);
    if (!title || !artist || !Number.isFinite(duration) || duration<0) continue;
    let lines;
    // Prefer a valid time-coded version. Some entries have only plain text.
    if (typeof record.syncedLyrics==='string') {
      try {lines=parseLyrics(record.syncedLyrics);} catch {}
    }
    if (!lines && typeof record.plainLyrics==='string') {
      try {lines=parseLyrics(record.plainLyrics,true);} catch {}
    }
    if (!lines) continue;
    const difference=Math.abs(track.duration-duration);
    const exact=norm(title)===norm(track.title) && !!track.artist &&
      norm(artist)===norm(track.artist) && difference<=2;
    choices.push({title,artist,duration,lines,exact,synced:lines[0].time!==null,difference});
  }
  return choices.sort((a,b)=>Number(b.exact)-Number(a.exact) ||
    Number(b.synced)-Number(a.synced) || a.difference-b.difference);
}

// Only on click or opt-in for this player session. Never send account data or playback URLs.
export async function searchLyrics(track,version,signal) {
  const remaining=()=>Math.ceil((blockedUntil-Date.now())/1000);
  const cooldown=()=>Error('LRCLIB временно занят. Повтори через '+remaining()+' с.');
  if (remaining()>0) throw cooldown();
  const title=clean(track.title),artist=clean(track.artist);
  if (!title || [title,artist].some(s=>/(?:https?|file|blob|data):/i.test(s))) throw Error('Нет названия для поиска.');
  const params=new URLSearchParams({track_name:title});
  if (artist) params.set('artist_name',artist);
  const response=await fetch('https://lrclib.net/api/search?'+params,{
    credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),
    headers:{'X-User-Agent':'Chinazes '+version+' (https://github.com/KiTiKeT9/chinazes)',Accept:'application/json'},
  });
  if ([429,503].includes(response.status)) {
    const delay=Number(response.headers.get('Retry-After')) || 60;
    blockedUntil=Date.now()+1000*Math.max(1,delay);
    throw cooldown();
  }
  if (response.status===404) return [];
  if (!response.ok) throw Error('LRCLIB недоступен (HTTP '+response.status+').');
  if (Number(response.headers.get('Content-Length'))>4194304) throw Error('Ответ LRCLIB слишком большой.');
  return lyricChoices(await response.json(),track);
}
