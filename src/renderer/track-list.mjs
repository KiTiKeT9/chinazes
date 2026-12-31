// The account's own guest reads display metadata and operates native controls.
// Session data, private playlist links and playback URLs stay inside the guest.
export const libraryPages={
  vk:['https://vk.com/audio?section=all','https://vk.com/audio?section=all&block=my_playlists'],
  spotify:['https://open.spotify.com/collection/tracks','https://open.spotify.com/collection/playlists'],
  yamusic:['https://music.yandex.ru/collection/tracks','https://music.yandex.ru/collection/playlists'],
  youtube:['https://music.youtube.com/library/songs','https://music.youtube.com/library/playlists'],
};

function serviceLibrary({base,kind,action,row,position}) {
  const host=location.hostname, path=location.pathname, query=new URLSearchParams(location.search);
  const hosts={
    vk:/^(?:m\.|www\.)?vk\.(com|ru)$/,spotify:/^open\.spotify\.com$/,
    yamusic:/^music\.yandex\.(ru|com|by|kz)$/,youtube:/^music\.youtube\.com$/,
  };
  if (!hosts[base].test(host) || location.protocol!=='https:') return {phase:'auth'};
  const list=kind==='lists';
  const all=(selector,node=document)=>[...node.querySelectorAll(selector)];
  const text=el=>(el?.innerText || el?.textContent || '').replace(/\s+/g,' ').trim().slice(0,180);
  const visible=el=>el.getClientRects().length>0;
  const first=(root,selector)=>text(root.querySelector(selector));
  const login=!!document.querySelector('input[type=password],a[href="/landing/main_nologin"],[data-testid="login-button"],[data-test-id="login-button"]') ||
    all('button,a,[role=button]').some(el=>visible(el) && /^(войти|войти в аккаунт|sign in|log in|вход)$/i.test(text(el)));
  if (login && (kind==='tracks' || list)) return {phase:'auth'};
  if (base==='vk' && (kind==='tracks' || list)) {
    const section=query.get('section');
    const desktop=host!=='m.vk.ru' && host!=='m.vk.com';
    if (desktop && section!=='all' && (document.querySelector('[data-audio-id]') || !section)) {
      const link=all('a[href*="/audios"]').find(a=>a.origin===location.origin &&
        new URL(a.href).searchParams.get('section')==='all');
      if (link && action==='scan') link.click();
      return {phase:'moving'};
    }
    const my=all('a[href*="/audios"]').find(a=>a.origin===location.origin && /^\/audios\d+$/.test(a.pathname) &&
      new URL(a.href).searchParams.get('section')==='my');
    // Never mistake the general catalog's recommendations or the 15-song
    // carousel on "Моя музыка" for the user's full collection.
    if ((my || section==='my') && section!=='my_audios' && query.get('block')!=='my_playlists') {
      const link=all('a[href]').find(a=>a.origin===location.origin && (list?
        new URL(a.href).searchParams.get('block')==='my_playlists':
        a.pathname===(my?.pathname || path) && new URL(a.href).searchParams.get('section')==='my_audios'));
      const target=link || (section!=='my'?my:null);
      const total=document.querySelector('[data-testid="AudioCatalog_BlockHeader"]')?.innerText?.match(/(?:треки|tracks)\s*([\d \u00a0]+)/i)?.[1];
      if (target && action==='scan') target.click();
      return {phase:'moving',total:Number(total?.replace(/\D/g,'')) || 0};
    }
    if (section!=='all' && document.querySelector('[data-testid="AudioCatalogPageContent"]') &&
        (list?query.get('block')!=='my_playlists':section!=='my_audios')) return {phase:'moving'};
  }
  if (base==='spotify' && (kind==='tracks' || list) && !path.includes('/collection/')) return {phase:'waiting'};
  // YT Music switches to /watch after the first click. Keep the original
  // catalog for selection, never index the watch page's recommendations.
  const selectSong=base==='youtube' && !list && action==='activate' && !!row;
  if (base==='youtube' && !selectSong && (path==='/watch' ||
      ((kind==='tracks' || list) && !path.startsWith('/library')))) return {phase:'waiting'};
  if (base==='yamusic' && (kind==='tracks' || list) && !path.includes('/collection')) return {phase:'waiting'};

  const selectors={
    vk:{
      tracks:'[data-audio-id],[data-testid="audiorow-tappable"],.audio_row,.audio_item,.AudioItem,[data-testid="audio_row"]',
      title:'.audio_row__title_inner,.audio_row__title,.audio_item__title,.ai_title,.AudioItem__title',
      artist:'.audio_row__performers,.audio_item__artist,.ai_artist,.AudioItem__artist',
      time:'[data-testid="MusicTrackCell_Duration"],.audio_row__duration,.ai_dur',
      play:'.audio_row__play_btn,.audio_item__play,.ai_play,.AudioItem__playButton',
      lists:'a[href*="/music/playlist/"],a[href*="/audio_playlist"],a[href*="/music/album/"]',
      name:'.vkuiSimpleCell__children > div,.vkuiSimpleCell__children,.audio_pl_item__title,.audio_playlist__title,[data-testid*="Title"]',
    },
    spotify:{
      tracks:'[data-testid="tracklist-row"]',
      title:'a[href*="/track/"],[data-testid="internal-track-link"]',artist:'a[href*="/artist/"]',
      time:'[data-testid="track-duration"],[role=gridcell]:last-child',
      play:'button[data-testid="play-button"],button[data-testid="tracklist-row-play-button"]',
      lists:'[data-testid="your-library"] a[href*="/playlist/"],.YourLibraryX a[href*="/playlist/"],nav a[href*="/playlist/"],main a[href*="/playlist/"]',
      name:'[data-encore-id="listRowTitle"],[data-encore-id="cardTitle"],[data-testid="entityTitle"]',
    },
    yamusic:{
      tracks:'.d-track,[data-test-id="track"],[data-test-id="playlist-item"],[class*="PlaylistItem_root"],[class*="Track_root"],[class*="PlaylistItemDesktop_root"]',
      title:'.d-track__title,a[href*="/track/"],[data-test-id="track-title"]',
      artist:'.d-track__artists,a[href*="/artist/"],[data-test-id="track-artist"]',
      time:'.d-track__duration,[class*="duration"],[data-test-id="track-duration"]',
      play:'.d-track__play,button[data-test-id="play-button"],button[data-test-id="track-play-button"]',
      lists:'main a[href*="/playlists/"],main a[href*="/playlist/"],.playlist a[href*="/playlists/"],[data-test-id="playlist"] a[href]',
      name:'[class*="Title"],[class*="title"],[data-test-id="playlist-title"],.playlist__title',
    },
    youtube:{
      tracks:'ytmusic-responsive-list-item-renderer,ytmusic-playlist-shelf-renderer ytmusic-two-row-item-renderer',
      title:'.title a[href*="watch"],.title yt-formatted-string,yt-formatted-string.title,.flex-columns a[href*="watch"]',
      artist:'.secondary-flex-columns a,.subtitle a,.flex-columns a[href*="channel"],.flex-columns a[href*="artist"]',
      time:'.fixed-columns,.duration',
      play:'ytmusic-play-button-renderer #play-button,ytmusic-play-button-renderer button,ytmusic-play-button-renderer [role=button]',
      lists:'ytmusic-two-row-item-renderer a[href*="playlist?"],ytmusic-responsive-list-item-renderer a[href*="playlist?"]',
      name:'.title,.title a',
    },
  }[base];
  // VK desktop renders the recent carousel and the library on the same
  // page. Only the personal collection has sortable rows. The playlist
  // title opens its contents, while the cover starts playback.
  const desktopCollection=base==='vk' && query.get('section')==='all' && (list || kind==='tracks');
  const sortable=desktopCollection && all(list?'[data-sortable-id] span[role=button]':'[data-sortable-id] [data-audio-id]');
  if (desktopCollection && !sortable.length && document.querySelector('[data-audio-id]') &&
      !document.querySelector('[data-testid="audiorow-tappable"]')) return {phase:'moving'};
  const matches=(sortable?.length?sortable:all(list?selectors.lists:selectors.tracks))
    .filter(el=>selectSong || visible(el));
  function watchLink(root) {
    return all('a[href*="/watch?"]',root).find(a=>a.origin===location.origin && a.pathname==='/watch' &&
      /^[\w-]{11}$/.test(new URL(a.href).searchParams.get('v') || ''));
  }
  const targetId=selectSong && /^[\w-]{11}$/.test(row.videoId || '') ? row.videoId : '';
  // Prefer the native queue when the player has replaced the library.
  if (targetId && path==='/watch') {
    const item=all('ytmusic-player-queue-item').find(el=>{
      const a=watchLink(el);
      return a && new URL(a.href).searchParams.get('v')===targetId;
    });
    if (item && !item.matches('[disabled],[aria-disabled=true]')) {
      (item.querySelector('#play-button, .song-title') || watchLink(item)).click();
      return {phase:'played'};
    }
  }
  const rows=[], unique=new Set();
  let scroll=matches[0]?.parentElement;
  for (;scroll && scroll!==document.body;scroll=scroll.parentElement) {
    if (scroll.scrollHeight>scroll.clientHeight+2 && /auto|scroll/.test(getComputedStyle(scroll).overflowY)) break;
  }
  if (!scroll || scroll===document.body) scroll=document.scrollingElement;
  const top=Math.round(scroll?.scrollTop || 0);
  const more=!!scroll && scroll.scrollHeight>scroll.clientHeight+top+4;
  if (action==='scroll' && scroll) {
    // VK appends entire batches. Other services often recycle off-screen
    // rows, so advance less than one viewport to avoid gaps in those lists.
    scroll.scrollTop=Number.isFinite(position)?position:base==='vk' && matches.length>=80?
      scroll.scrollHeight:top+Math.max(150,scroll.clientHeight*.84);
    // Chromium may defer the scroll event indefinitely for an offscreen
    // guest. Notify the list only if it hasn't received the native event.
    const target=scroll===document.scrollingElement?window:scroll;
    let seen=false;
    const mark=()=>{seen=true;};
    target.addEventListener('scroll',mark,{once:true});
    setTimeout(()=>{
      target.removeEventListener('scroll',mark);
      if (!seen && scroll.scrollTop!==top) target.dispatchEvent(new Event('scroll'));
    },110);
    return {phase:'moving'};
  }
  for(const el of matches) {
    if (desktopCollection && el.hasAttribute('data-audio-id') && !el.closest('[data-sortable-id]')) continue;
    let root=el, title='', artist='', duration='';
    if (list && sortable?.length) {
      root=el.closest('[data-sortable-id]');
      title=text(el);
      if (!title || unique.has(root)) continue;
      unique.add(root);
      artist=first(root,'a[href^="/id"],a[href^="/club"],a[href^="/public"]');
    } else if (list) {
      if (el.origin!==location.origin || !el.pathname || unique.has(el.href)) continue;
      const card=el.closest('[data-testid="list-row"],[data-encore-id="listRow"],[data-testid="card"],ytmusic-two-row-item-renderer,ytmusic-responsive-list-item-renderer,[data-test-id="playlist"],[class*="PlaylistCard_root"]') || el;
      title=first(card,selectors.name) || text(el).split('\n')[0] || el.title || el.ariaLabel || '';
      if (!title) continue;
      artist=first(card,'.vkuiSimpleCell__text,.subtitle,[data-encore-id="listRowSubtitle"],[class*="PlaylistCard_description"]');
      unique.add(el.href);
    } else {
      if (base==='vk' && el.hasAttribute('data-audio-id') && !el.matches('.audio_row')) {
        const parts=el.innerText.split('\n').map(s=>s.trim()).filter(Boolean);
        title=first(el,'a[href*="/audio"]') || parts[0] || '';
        artist=parts[1] || first(el,'a[href*="/artist/"]');
        duration=parts.find(s=>/^(?:\d{1,2}:)?\d{1,3}:\d\d$/.test(s)) || '';
      } else if (el.dataset.testid==='audiorow-tappable') {
        root=el.parentElement;
        const info=root.querySelector('[data-testid="MusicTrackCell_Info"]');
        title=text(info?.children[0]);artist=text(info?.children[1]);
      } else {
        if (el.parentElement.closest(selectors.tracks)) continue;
        title=first(el,selectors.title);artist=first(el,selectors.artist);
      }
      if (!title) continue;
      duration=duration || first(root,selectors.time).match(/\b(?:\d{1,2}:)?\d{1,3}:\d\d\b/)?.[0] || '';
    }
    const index=Number(root.closest('[aria-rowindex]')?.getAttribute('aria-rowindex') || 0);
    const data={title:title.slice(0,180),artist,duration,index,position:top};
    const link=base==='youtube' && !list && watchLink(root);
    if (link) data.videoId=new URL(link.href).searchParams.get('v');
    if (action==='activate' && row && (targetId ? targetId===data.videoId :
        row.title===data.title && row.artist===artist && row.index===index && row.duration===duration)) {
      if (list) {
        if (el.target==='_blank') location.assign(el.href);
        else el.click();
        return {phase:'opened'};
      }
      if (selectSong) {
        if (root.matches('[disabled],[aria-disabled=true],[is-disabled]')) return {phase:'blocked'};
        const play=root.querySelector(selectors.play);
        const target=play || link || root.querySelector('ytmusic-play-button-renderer,.title a[href*="watch"]');
        if (!target || target.matches(':disabled,[aria-disabled=true]')) return {phase:'blocked'};
        if (!/^(pause|приостановить|пауза)(\s|$)/i.test(target.ariaLabel || target.title)) target.click();
        return {phase:'played'};
      }
      const desktopPlay=base==='vk' && el.hasAttribute('data-audio-id') && el.querySelector(':scope > div > [role=button][tabindex]');
      const button=el.dataset.testid==='audiorow-tappable'?el:root.querySelector(selectors.play) || desktopPlay ||
        all('button,[role="button"]',root).find(b=>/^(play|слушать|воспроизвести|играть)(\s|$)/i.test(b.ariaLabel || b.title)) ||
        (base==='youtube' && (root.querySelector('ytmusic-play-button-renderer') || root.querySelector('.title a[href*="watch"]')));
      if (button && !button.matches(':disabled,[aria-disabled=true]')) {
        if (!/^(pause|приостановить|пауза)(\s|$)/i.test(button.ariaLabel || button.title)) button.click();
        return {phase:'played'};
      }
      if (base==='spotify') {
        root.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,view:window}));
        return {phase:'played'};
      }
      return {phase:'blocked'};
    }
    if (rows.length<5000) rows.push(data);
  }
  if (targetId && path==='/watch') {
    // A virtualized library can have unmounted the row. Only carry the
    // public video ID to a new same-account watch page, never playlist keys.
    const link=all('ytmusic-player-queue a[href*="/watch?"]').find(a=>a.origin===location.origin &&
      a.pathname==='/watch' && new URL(a.href).searchParams.get('v')===targetId);
    if (link) link.click();
    else if (query.get('v')!==targetId) location.assign('/watch?v='+targetId);
    return {phase:'played'};
  }
  if (action==='activate') return {phase:'missing'};
  const empty=!rows.length && /нет треков|нет плейлистов|здесь пока пусто|вы пока не добавили|no songs|no playlists|nothing here/i.test(document.body?.innerText || '');
  const heading=desktopCollection && !list ? document.querySelector('[data-testid="AudioCatalog_BlockHeader"]')?.innerText : '';
  const count=heading?.match(/(?:треки|tracks)\s*([\d \u00a0]+)/i)?.[1];
  return {phase:rows.length?'ready':empty?'empty':login?'auth':'waiting',rows,more,top,total:Number(count?.replace(/\D/g,'')) || 0};
}

export function mergeRows(previous,rows) {
  const out=[...previous];
  const key=r=>r.videoId || JSON.stringify([r.index,r.title,r.artist,r.duration]);
  const seen=new Set(out.map(key));
  for(const row of rows) {
    if (out.length>=5000) break;
    const id=key(row);
    if (!seen.has(id)) {seen.add(id);out.push(row);}
  }
  return out;
}

export async function catalogCommand(view,base,kind,action='scan',row=null,position=null) {
  if (!Object.hasOwn(libraryPages,base)) throw Error('Неизвестный сервис');
  const payload=JSON.stringify({base,kind,action,row,position});
  const result=await view.executeJavaScript('('+serviceLibrary.toString()+')('+payload+')',action==='activate');
  if (!result || typeof result.phase!=='string') throw Error('Нет данных');
  if (result.rows) result.rows=result.rows.filter(r=>typeof r?.title==='string' && r.title && typeof r.artist==='string' &&
    typeof r.duration==='string' && Number.isFinite(r.index) && Number.isFinite(r.position)).slice(0,5000);
  return result;
}
