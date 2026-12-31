const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,160):'';
const norm=value=>clean(value).normalize('NFKC').toLowerCase().replace(/ё/g,'е')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(text,part)=>!!part && (' '+text+' ').includes(' '+part+' ');

export function clipQuery(track) {
  const title=clean(track?.title),artist=clean(track?.artist);
  if (!norm(title) || !norm(artist) || [artist,title].some(s=>/(?:https?|file|data|blob):|www\.|[\\/]{2}/i.test(s))) return '';
  return artist+' '+title+(/[а-яё]/i.test(artist+title)?' клип':' official music video');
}

export function rankClips(rows,track) {
  const title=norm(track.title),artist=norm(track.artist);
  if(!artist || !title || !Array.isArray(rows))return [];
  const seen=new Set(),choices=[];
  for(const row of rows.slice(0,25)){
    const id=row?.id, name=norm(row?.title), channel=norm(row?.channel);
    if(typeof id!=='string' || !/^[\w-]{11}$/.test(id) || seen.has(id) || !name)continue;
    const duration=Number(row.duration);
    if(!Number.isFinite(duration) || duration<15 || duration>3600)continue;
    const variant=word=>contains(name,word) && !contains(title,word);
    if(['shorts','lyrics','lyric video','текст песни','караоке','karaoke','reaction','реакция',
        'cover','кавер','instrumental','remix','ремикс','slowed','sped up','live','концерт',
        'official audio','visualizer','аудио'].some(variant) || / - Topic$/i.test(clean(row.channel)))continue;
    const inName=contains(name,artist);
    const byArtist=channel===artist || channel===artist+' official' || channel===artist+'vevo';
    if(!contains(name,title) || !(inName || byArtist || contains(channel,artist)))continue;
    const delta=track.duration>0?Math.abs(track.duration-duration):Infinity;
    if(track.duration>0 && delta>Math.max(50,track.duration*.32))continue;
    const official=['official music video','official video','официальный клип','премьера клипа','official mv'].some(variant);
    const marked=official || ['клип','music video','mv'].some(variant);
    const score=(official?6:marked?3:0)+(byArtist?4:0)+(inName?2:0)+(delta<=5?4:delta<=12?2:0);
    // A title substring or the top search result alone is never enough.
    const rest=(' '+name+' ').replace(' '+artist+' ',' ').replace(' '+title+' ',' ')
      .replace(/(?:^| )(?:official|music|video|mv|клип|премьера|клипа|официальный|видео|hd|4k|20\d\d)(?= |$)/g,' ').trim();
    const strong=marked && !rest && (official || byArtist) && delta<=12;
    seen.add(id);
    choices.push({id,title:clean(row.title),channel:clean(row.channel),duration,score,strong});
  }
  choices.sort((a,b)=>Number(b.strong)-Number(a.strong) || b.score-a.score);
  if(choices[1]?.strong && choices[0].score-choices[1].score<3)choices[0].strong=false;
  return choices.slice(0,4);
}

// Executed in a separate YouTube results guest. Only public labels, IDs
// and duration leave the page. Never open a preview or a watch page here.
export function readClipResults(query) {
  if(location.origin==='https://accounts.google.com')return {phase:'login'};
  if(['https://consent.youtube.com','https://consent.google.com'].includes(location.origin) ||
     document.querySelector('ytd-consent-bump-v2-lightbox,#captcha-form'))return {phase:'confirm'};
  if(location.origin!=='https://www.youtube.com' || location.pathname!=='/results' ||
      new URLSearchParams(location.search).get('search_query')!==query)return {phase:'redirect'};
  const clockText=value=>String(value||'').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim()
    .match(/^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/)?.[0];
  const results=[];
  const cards=document.querySelectorAll('ytd-video-renderer,yt-lockup-view-model');
  for(const card of [...cards].slice(0,25)){
    if(card.closest('ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-reel-shelf-renderer'))continue;
    // A comma-separated querySelector returns the first node in DOM order.
    // The thumbnail precedes the real title and often contains only clocks.
    const link=card.querySelector('a#video-title,a.yt-lockup-metadata-view-model__title,a.ytLockupMetadataViewModelTitle,h3 a[href*="/watch?"]') ||
      card.querySelector('a[href^="/watch?"][title]');
    if(!link || link.origin!==location.origin || link.pathname!=='/watch')continue;
    const id=new URL(link.href).searchParams.get('v');
    const title=(link.title||link.textContent||'').trim().slice(0,160);
    if(!/^[\w-]{11}$/.test(id||'') || !title)continue;
    const clock=[...card.querySelectorAll('yt-thumbnail-badge-view-model .ytBadgeShapeText,.ytBadgeShapeText,.yt-badge-shape__text,ytd-thumbnail-overlay-time-status-renderer,#time-status')]
      .map(n=>clockText(n.textContent)).find(Boolean) ||
      clockText(card.data?.videoId===id && card.data?.lengthText?.simpleText);
    if(!clock)continue;
    const channel=[...card.querySelectorAll('ytd-channel-name a,#channel-name a,a[href^="/@"],a[href^="/channel/"]')]
      .map(n=>n.textContent?.trim()).find(Boolean);
    results.push({id,title,channel:(channel||'').slice(0,160),
      duration:clock.split(':').reduce((n,s)=>n*60+Number(s),0)});
  }
  if(results.length || document.querySelector('ytd-background-promo-renderer'))return {phase:'ready',results};
  return {phase:'pending',cards:cards.length};
}
