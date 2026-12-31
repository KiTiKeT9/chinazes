// Runs in the playing guest. The service owns the lyrics, scrolling and
// synchronization. Only UI status crosses the webview boundary.
function control({base,title,artist,publicId,token,action,step,embedded,rowOnly}) {
  const hosts={
    vk:/^(m\.|www\.)?vk\.(com|ru)$/,spotify:/^open\.spotify\.com$/,
    yamusic:/^music\.yandex\.(ru|com|by|kz)$/,youtube:/^music\.youtube\.com$/,
  };
  if (location.protocol!=='https:' || !hosts[base]?.test(location.hostname)) return 'unavailable';
  const all=(sel,root=document)=>[...root.querySelectorAll(sel)];
  const visible=n=>n && n.getClientRects().length && getComputedStyle(n).visibility!=='hidden' &&
    !n.closest('[hidden],[aria-hidden=true]');
  const first=(sel,root)=>all(sel,root).find(visible);
  const text=n=>(n?.textContent || '').replace(/\s+/g,' ').trim();
  const norm=s=>(s || '').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[\s.,&·]+/g,' ').trim();
  const label=n=>(n.ariaLabel || n.title || n.querySelector('.vkuiVisuallyHidden__host')?.textContent || n.innerText || '').trim();
  const flag='data-chez-words';
  const owned='['+flag+'="'+token+'"]';
  const page=document.documentElement;
  const vkId=base==='vk' && /^-?\d{1,20}_\d{1,20}$/.test(publicId || '')?publicId:'';
  const rowSelector='[data-audio-id],[data-testid="MusicTrackCell"],.audio_row,[data-testid="tracklist-row"]';
  const rowOf=n=>n.closest(rowSelector) ||
    n.closest('[data-testid="MusicTrackCell_Info"]')?.parentElement ||
    (base==='vk' && n.closest(':has(> [data-testid="audiorow-tappable"])'));
  const matches=row=>{
    if (vkId && row.dataset.audioId) return row.dataset.audioId===vkId;
    if (row.hasAttribute('data-audio-id') && !row.matches('.audio_row')) {
      const name=text(row.querySelector('a[href*="/audio"]'));
      if (name && norm(name)!==norm(title)) return false;
      const parts=row.innerText.split('\n').map(s=>s.trim()).filter(Boolean);
      return norm(name || parts[0])===norm(title) && (!artist || norm(parts[1])===norm(artist));
    }
    const info=row.querySelector('[data-testid="MusicTrackCell_Info"]');
    const name=text(info?.children[0] || row.querySelector('.audio_row__title_inner,a[href*="/track/"]'));
    const by=text(info?.children[1] || row.querySelector('.audio_row__performers'));
    return norm(name)===norm(title) && (!artist || !by || norm(artist)===norm(by));
  };
  // VK keeps dismissed sheets in the DOM, sometimes with non-zero bounds.
  const interactive=n=>visible(n) && getComputedStyle(n).pointerEvents!=='none' && !n.closest('[inert]');
  const sheetSelector='[data-testid="MusicTrackActionSheet"],[data-testid="AudioTrackActionSheet"],[data-testid="MusicTrackMenu"]';
  const desktopPlayer='[role=dialog]:has(button [class*="vkuiIcon--skip_forward_"]):has(button [class*="vkuiIcon--text_tt_outline_"])';
  const desktopToggle='[aria-expanded]:is([aria-label="Аудиоплеер"],[title="Аудиоплеер"],[aria-label="Audio player"])';
  const playerSelector='[data-testid="AudioPlayerModal"],[data-testid="AudioPlayerBottomExpanded"],[class*="AudioPlayerBottomExpanded__root"],'+desktopPlayer;
  const sheet=all(sheetSelector).reverse().find(interactive) || (base==='vk' &&
    page.dataset.chezLyricsMenu===token && all('[role=menu],[class*="ActionSheet__content"],[role=dialog]:not([data-testid=AudioPlayerModal],.vkitInternalModalBox)').reverse().find(interactive));
  const player=all(playerSelector).reverse().find(interactive);
  function dismissMenu() {
    const modal=sheet?.closest('[class*="PopoutWrapper__host"],[role=dialog]') || sheet;
    const close=modal && all('button,[role=button]',modal).find(n=>/^(закрыть|отмена|close|cancel)$/i.test(label(n)));
    const overlay=sheet?.closest('[class*="PopoutWrapper__host"]')?.querySelector('[class*="PopoutWrapper__overlay"]');
    if(close || overlay)(close || overlay).click();
    else sheet?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
  }
  if (action==='release') {
    for(const n of all(owned)) n.removeAttribute(flag);
    for(const dialog of all('[data-chez-lyrics-modal="'+token+'"]')) {
      dialog.removeAttribute('data-chez-lyrics-modal');
      const close=dialog.querySelector(':scope > [role=button]:has([class*="vkuiIcon--cancel_"]),:scope > button:has([class*="vkuiIcon--cancel_"])');
      if(close && /^(закрыть|close)$/i.test(label(close)))close.click();
    }
    if (page.dataset.chezLyricsMenu===token) {
      delete page.dataset.chezLyricsMenu;
      if (sheet) dismissMenu();
    }
    if (page.dataset.chezLyricsPlayer===token) {
      delete page.dataset.chezLyricsPlayer;
      player?.querySelector('[data-testid="AudioPlayerModal_CloseButton"],[data-testid="AudioPlayerBottomExpanded_Collapse"]')?.click();
    }
    for(const n of all('[data-chez-player-toggle="'+token+'"]')) {
      n.removeAttribute('data-chez-player-toggle');
      if(n.ariaExpanded==='true')n.click();
    }
    for (const trigger of all('[data-chez-lyrics-open="'+token+'"]')) {
      trigger.removeAttribute('data-chez-lyrics-open');
      if (trigger.matches('[aria-pressed=true],[aria-expanded=true]') && visible(trigger)) trigger.click();
    }
    return 'done';
  }
  const metadata=navigator.mediaSession?.metadata;
  if (metadata?.title && title && norm(metadata.title)!==norm(title)) return 'changed';
  if (base==='vk' && metadata?.artist && artist && norm(metadata.artist)!==norm(artist)) return 'changed';
  const selectors={
    vk:'.audio_row__playing .audio_row__lyrics,.audio_lyrics,.audio_page_player_lyrics_text,[data-testid="MusicLyrics"],[data-testid="MusicLyricsModal"],[data-testid*="LyricsContent" i],[data-testid*="LyricsText" i],[class*="MusicLyrics__content"],[class*="MusicLyricsKaraoke"],[class*="MusicLyricsStatic"],[class*="LyricsModal__content"],[class*="Lyrics__text"]',
    spotify:'[data-testid="lyrics-container"],[data-testid="lyrics-content"],.lyrics-lyricsContent-lyrics,.lyrics-lyricsContent-text',
    yamusic:'[data-test-id="lyrics-content"],[data-test-id="lyrics-container"],[class*="Lyrics_content"],[class*="Lyrics_text"],[class*="Lyrics_root"],[class*="LyricsTab_lyrics"],[class*="SyncLyrics_root"],.lyrics__content,.lyrics__text',
    youtube:'ytmusic-tab-renderer[tab-id="FEmusic_lyrics"] ytmusic-description-shelf-renderer,ytmusic-player-page ytmusic-description-shelf-renderer .description,ytmusic-player-page ytmusic-lyrics-renderer,ytmusic-player-page ytmusic-synced-lyrics-renderer',
  };
  const owner=Symbol.for('chinazes.lyrics.track');
  const identity=JSON.stringify([title,artist,vkId]);
  // Desktop VK puts the *track title* in h2. The middle sibling between
  // the heading and transport is the native scrollport, with no lyrics ID.
  // Only enter a matching player dialog after requesting the lyrics.
  let desktopBody;
  if (base==='vk' && step==='requested') {
    const dialogs=all('[role=dialog].vkitInternalModalBox').reverse();
    for(const dialog of dialogs){
      if(!dialog.getClientRects().length || dialog.closest('[hidden],[aria-hidden=true],[inert]'))continue;
      const header=dialog.querySelector(':scope > :has(h2)');
      if(!header || norm(text(header.querySelector('h2')))!==norm(title))continue;
      const body=header.nextElementSibling;
      if(!body || !body.nextElementSibling?.querySelector('[class*="vkuiIcon--skip_back_"],[class*="vkuiIcon--skip_forward_"]'))continue;
      if(embedded && !dialog.dataset.chezLyricsModal)dialog.dataset.chezLyricsModal=token;
      const state=body.innerText?.trim() || '';
      if (body.querySelector('[class*="vkuiIcon--illustration_lyrics_"]') ||
          /^(у этого трека пока нет текста|текст (?:песни |трека )?(?:пока )?недоступен|lyrics (?:are )?(?:unavailable|not available))[.!]?$/i.test(state))return 'no-lyrics';
      // VK's spinner has nonempty, visually hidden announcement text.
      if(!state || body.matches('[aria-busy=true]') || body.querySelector(':scope > [role=status],[role=progressbar],[aria-busy=true]'))return 'opening';
      desktopBody=body;
      break;
    }
  }
  // Only expose VK's own panel. The desktop site can mount empty copies,
  // a player tab or a portal outside the original menu. A button, an icon,
  // the catalog and another track's inline panel must never become the slot.
  function vkPanel() {
    const controls='button,[role=button],[role=menuitem],[role=tab],[role=menu],svg';
    function eligible(n) {
      if (!n || n.matches('html,body') || !visible(n) || n.closest(controls+', [inert], [aria-busy=true]') ||
          n.querySelector('[role=progressbar],[data-sortable-id],[data-testid=MusicTrackActionSheet]')) return false;
      if ((n[owner] && n[owner]!==identity) || (n.dataset.trackTitle && norm(n.dataset.trackTitle)!==norm(title)))return false;
      const row=n.closest(rowSelector);
      if(row && !matches(row))return false;
      const body=n.innerText?.trim();
      return body && !/^(?:загрузка|loading|текст(?: песни| трека)?(?: недоступен)?|слова песни|lyrics(?: unavailable)?)[.…]*$/i.test(body);
    }
    const current=first(owned);
    if (eligible(current))return current;
    const known=all(selectors.vk+',[data-testid="lyrics-container"],[data-lyrics-content],[data-testid="AudioPlayerLyrics"],[data-testid="AudioLyrics"],[data-testid="MusicTrackLyrics"],[data-testid="AudioLyricsModal"],[data-testid="LyricsModal"],[class*="LyricsModal__body"],[class*="AudioLyrics__content"],[class*="Lyrics__lines"],.audio_row__lyrics_inner');
    const panel=known.find(eligible);
    if(panel)return panel;
    // An SPA can keep the previous panel during a track transition. Wait for
    // replacement or a content mutation instead of opening a second copy.
    const previous=known.find(n=>n[owner] && n[owner]!==identity && visible(n));
    if(previous)return previous;
    const lines=all('[class*="LyricsLine_"],[data-testid="lyrics-line"],[data-testid="MusicLyricsLine"],[data-testid="AudioLyricsLine"]');
    const group=lines.find(n=>visible(n) && eligible(n.parentElement));
    if(group)return group.parentElement;
    if(step!=='requested')return;
    const trigger=document.querySelector('[data-chez-lyrics-open="'+token+'"]');
    const controlled=trigger?.getAttribute('aria-controls');
    const target=controlled && document.getElementById(controlled);
    if(target && eligible(target) && !target.contains(trigger))return target;
    const heading=/^(?:текст(?: песни| трека| композиции)?|слова песни|lyrics|song lyrics)$/i;
    return all('[role=dialog],[role=tabpanel],[class*="ModalPage__content"],[class*="ModalCard__content"],.box_body')
      .reverse().find(n=>eligible(n) && (heading.test(n.ariaLabel || '') ||
        all('h1,h2,h3,[role=heading],[class*="PanelHeader__content"],span',n)
          .some(el=>!el.closest(controls) && heading.test(text(el)))));
  }
  let content=base==='vk'?desktopBody || vkPanel():first(selectors[base]) || first('[data-testid="lyrics-container"],[data-lyrics-content]');
  if (!content && base!=='vk') {
    const line=first('.lyrics-lyricsContent-lyric,[class*="LyricsLine_"],[class*="LyricsLine__"],[data-testid="lyrics-line"],[data-testid="MusicLyricsLine"],[data-testid="AudioLyricsLine"]');
    if (line) content=line.parentElement;
  }
  // Never reuse the previous song's panel while a single-page site is
  // switching tracks. Remember its owner until its text nodes change.
  if (content?.[owner] && content[owner]!==identity) return 'waiting';
  if (content && !content.matches('[aria-busy=true]') && !content.querySelector('[role=progressbar]') &&
      content.innerText?.trim().length && !/^(loading[.…]*|загрузка[.…]*|текст( песни| трека)?( недоступен)?|lyrics( unavailable)?)$/i.test(content.innerText.trim())) {
    if (content.dataset.trackTitle && norm(content.dataset.trackTitle)!==norm(title)) return 'waiting';
    if (embedded) {
      if (!content[owner]) {
        content[owner]=identity;
        const observer=new MutationObserver(()=>{observer.disconnect();delete content[owner];});
        observer.observe(content,{childList:true,characterData:true,subtree:true});
      }
      content.setAttribute(flag,token);
    }
    return 'ready';
  }
  if (action==='check')return 'waiting';
  if (step==='requested') {
    if (base==='vk' && first('[data-chez-lyrics-open="'+token+'"]:is([aria-expanded=true],[aria-pressed=true],[aria-selected=true]),[class*="lyrics" i][aria-busy=true],[data-testid*="lyrics" i][aria-busy=true]'))return 'opening';
    return 'waiting';
  }

  const buttons={
    vk:'[data-testid="OpenLyrics"],[data-testid="MusicAudio_OpenLyrics"],[data-testid="MusicTrackCell_Lyrics"],[data-testid="AudioPlayerModal_Lyrics"],[data-testid="audio-player-bottom-expanded-actions"] [data-testid="lyrics"],[data-testid="AudioPlayerLyricsButton"],[data-testid="MusicLyricsButton"],.audio_row__lyrics_btn,.audio_page_player_lyrics,.audio_page_player_btn_lyrics',
    spotify:'[data-testid="lyrics-button"],[data-testid="control-button-lyrics"]',
    yamusic:'[data-test-id="lyrics-button"],[data-test-id="player-lyrics-button"],[class*="PlayerBar_lyricsButton"]',
    youtube:'[role=tab][tab-id="FEmusic_lyrics"]',
  };
  const lyrics=/^(?:(?:показать|открыть|посмотреть)\s+)?(?:текст|слова)(?:\s+(?:песни|трека|композиции|аудиозаписи))?$|^перейти к тексту(?: песни| трека)?$|^(?:show |open |view )?(?:song )?lyrics$|^караоке$/i;
  const suitable=n=>interactive(n) && !n.closest(':disabled,[aria-disabled=true]') && (!rowOf(n) || matches(rowOf(n))) &&
    (!n.closest(sheetSelector) || sheet?.contains(n));
  if (sheet && page.dataset.chezLyricsMenu!==token) return 'waiting';
  const row=base==='vk' && ((vkId && first('[data-audio-id="'+vkId+'"]')) ||
    all('[data-audio-id],[data-testid="audiorow-tappable"],.audio_row,[data-testid="MusicTrackCell"]').map(n=>n.dataset.testid==='audiorow-tappable'?n.parentElement:n)
    .find(n=>n && matches(n) && visible(n)));
  const root=sheet || (rowOnly?row:player || document);
  const findButton=root=>{
    if(!root)return;
    const direct=all(buttons[base],root).find(suitable);
    if(direct)return direct;
    if(base==='vk'){
      const icon=all('button:has([class*="vkuiIcon--lyrics_"]),[role=button]:has([class*="vkuiIcon--lyrics_"])',root).find(suitable);
      if(icon)return icon;
    }
    if(base==='vk' && root!==document){
      const local=all('[data-testid="lyrics" i],[data-testid="showlyrics" i],[data-testid$="_Lyrics" i],button[class*="LyricsButton"]',root).find(suitable);
      if(local)return local;
    }
    return all('button,[role=button],[role=menuitem],[role=tab],tp-yt-paper-tab,[data-tooltip],[role=option],[class*="ActionSheetItem__host"]',root)
      .find(n=>[label(n),n.dataset.tooltip,n.title,n.ariaLabel,base==='vk' && text(n)].some(v=>v && lyrics.test(v.trim())) && suitable(n));
  };
  const button=findButton(root);
  if (button) {
    if (!button.matches('[aria-selected=true],[aria-pressed=true],[aria-expanded=true]')) {
      if (embedded) button.setAttribute('data-chez-lyrics-open',token);
      button.click();
    }
    return base==='vk' && (rowOnly || step==='row-menu' || rowOf(button)) ? 'row-requested' : 'requested';
  }
  if (sheet) return 'no-button';
  if (step==='menu' || step==='row-menu') return 'waiting';
  if (base==='vk') {
    const desktop=all(desktopToggle).find(n=>interactive(n) && n.ariaExpanded==='false');
    const mini=desktop || all('[class*="AudioPlayerBottomCollapsed__info"],[class*="AudioPlayerMini__info"],[data-testid="AudioPlayerMini__info"],[class*="AudioPlayerMini__action"][role=button],button[class*="AudioPlayerMini__action"]')
      .find(n=>interactive(n) && (/открыть.*плеер|развернуть|open.*player|expand/i.test(label(n)) || n.matches('[class*="__info"]')));
    if (!rowOnly && !step && !player && mini) {
      if (embedded && desktop)desktop.dataset.chezPlayerToggle=token;
      else if (embedded) page.dataset.chezLyricsPlayer=token;
      mini.click();
      return 'expanded';
    }
    if (step==='expanded' && !player) return 'waiting';
    if (row?.hasAttribute('data-audio-id') && step!=='hover' && (rowOnly || !player)) {
      // Desktop VK mounts row actions lazily. Hover its overlay, never click
      // the row itself (that would toggle playback).
      const overlay=row.querySelector('[data-testid="audiorow-tappable"],[role=button]') || row;
      overlay.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,view:window,pointerType:'mouse'}));
      overlay.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,view:window}));
      return 'hover';
    }
    const playerMenu=!rowOnly && (player?.querySelector('[class*="Icon--more_horizontal"],[class*="Icon--more_vertical"]')?.closest('button,[role=button]') ||
      first('.AudioPlayerBottomExpanded__more,[data-testid="AudioPlayerBottomExpanded__more"]'));
    const menu=playerMenu || (row && first('[data-testid="MusicTrackCell_Menu"],[data-testid="MusicTrackCell_More"],.audio_row__more,button:has([class*="vkuiIcon--more_"])',row));
    if (menu && interactive(menu)) {
      page.dataset.chezLyricsMenu=token;
      menu.click();
      return playerMenu?'menu':'row-menu';
    }
  }
  if (base==='youtube' && !step) {
    const open=first('ytmusic-player-bar #player-page-button,ytmusic-player-bar .expand-button');
    if (open && open.ariaExpanded!=='true') {open.click();return 'expanded';}
  }
  return 'waiting';
}

// Keep the service page mounted and expose just its own lyrics panel.
// No HTML, playback URLs or text are sent to the renderer or saved to disk.
const panelStyle=[
  'html,body {background:#1c1622!important;overflow:hidden!important}',
  'body:not(:has([data-chez-words])) {opacity:0!important;pointer-events:none!important}',
  'body:has([data-chez-words]) * {visibility:hidden!important;pointer-events:none!important}',
  'body :has([data-chez-words]) {transform:none!important;contain:none!important;overflow:visible!important;clip-path:none!important;filter:none!important;opacity:1!important;perspective:none!important}',
  'body [data-chez-words],body [data-chez-words] * {visibility:visible!important;pointer-events:auto!important}',
  'body [data-chez-words] {position:fixed!important;inset:0!important;box-sizing:border-box!important;width:100vw!important;height:100vh!important;max-height:none!important;max-width:none!important;margin:0!important;transform:none!important;overflow:auto!important;padding:5%!important;z-index:2147483646!important;scrollbar-width:thin;color:#fff0ee!important;background:#1c1622!important;font:600 clamp(18px,4vw,32px)/1.55 "Segoe UI",sans-serif!important}',
  'body [data-chez-words] [aria-current=true] {color:#ffab9d!important}',
].join('\n');

// VK opens the dialog with a translated, fading wrapper. Prevent that
// transition from painting the catalog or shifting the lyrics off screen.
const vkWords=`
  html,body,body :has([data-chez-words]),body [data-chez-words] {
    transform:none!important;translate:none!important;rotate:none!important;scale:none!important;
    contain:none!important;container-type:normal!important;will-change:auto!important;
    backdrop-filter:none!important;transition:none!important;animation:none!important;
  }
  body *:not([data-chez-words]):not([data-chez-words] *) {
    transition:none!important;animation:none!important;
  }
`;

// insertCSS resolves before Electron necessarily presents the styled frame.
// Wait for two consecutive layouts of the right panel inside the guest.
function panelBounds(token) {
  const panel=document.querySelector('[data-chez-words="'+token+'"]');
  if(!panel)return null;
  const rect=panel.getBoundingClientRect(),css=getComputedStyle(panel);
  const fits=css.position==='fixed' && css.visibility==='visible' && rect.width>0 && rect.height>0 &&
    Math.abs(rect.left)<2 && Math.abs(rect.top)<2 &&
    Math.abs(rect.width-innerWidth)<2 && Math.abs(rect.height-innerHeight)<2;
  return fits?[innerWidth,innerHeight]:null;
}

async function paintedPanel(view,token,cancelled) {
  const probe='('+panelBounds.toString()+')('+JSON.stringify(token)+')';
  const until=performance.now()+3000;
  let previous='';
  // A fully covered guest can suspend its own animation callbacks. Sample
  // from the player and allow the guest's resize to reach the compositor.
  while(!cancelled() && performance.now()<until){
    await new Promise(resolve=>setTimeout(resolve,65));
    if(cancelled())return false;
    if(!view.closest('.cp-native'))continue;
    const size=await view.executeJavaScript(probe);
    // Chromium defers the guest resize in occluded windows. Its last frame
    // must already be isolated, even at the old viewport dimensions.
    if(!size || !view.clientHeight || !view.clientWidth){
      previous='';
      continue;
    }
    const key=[view.clientWidth,view.clientHeight,...size].join('/');
    if(key===previous)return true;
    previous=key;
  }
  return false;
}

// YT Music uses a clipped, sometimes translated shelf inside a second
// scroller. Make the native shelf itself the only scrollport in our slot.
const youtubeWords=`
  html,body,body :has([data-chez-words]) {
    will-change:auto!important;translate:none!important;rotate:none!important;scale:none!important;
    container-type:normal!important;backdrop-filter:none!important;content-visibility:visible!important;
    mask:none!important;perspective:none!important;contain:none!important;transform:none!important;
  }
  body [data-chez-words] {
    display:block!important;min-width:0!important;min-height:0!important;inset:0!important;
    width:100%!important;height:100%!important;overflow:hidden auto!important;
    overscroll-behavior:contain!important;scrollbar-gutter:stable!important;
    padding:clamp(14px,4vw,32px) clamp(14px,4vw,36px) clamp(34px,9vh,80px)!important;
    font:600 clamp(16px,3.6vw,27px)/1.5 "Segoe UI",sans-serif!important;
  }
  body [data-chez-words], body [data-chez-words] * {
    box-sizing:border-box!important;overflow-wrap:anywhere!important;white-space:pre-wrap!important;
    text-overflow:clip!important;-webkit-line-clamp:unset!important;mask:none!important;
  }
  body [data-chez-words] :is(.description,#description,yt-formatted-string,p,span,div,pre) {
    max-height:none!important;height:auto!important;min-width:0!important;max-width:100%!important;
    overflow:visible!important;font-size:inherit!important;line-height:inherit!important;
  }
  body [data-chez-words] :is(.description,#description,yt-formatted-string,pre) {
    display:block!important;margin:0!important;padding:0!important;width:auto!important;
  }
`;

export function watchLyrics(view,track,embedded,report) {
  const token=crypto.randomUUID();
  const mask=embedded && track.base==='vk';
  let step='',timer,style,closed=false,shown=false,attempts=0;
  let rowOnly=false,sawMenu=false,requested=false;
  const deadline=setTimeout(unavailable,11000);
  const call=action=>view.executeJavaScript('('+control.toString()+')('+JSON.stringify({...track,action,token,step,embedded,rowOnly})+')');
  function reset() {
    if (closed) return;
    closed=true;
    clearTimeout(deadline);
    clearTimeout(timer);
    if (mask && view.dataset.wordsPainted===token) delete view.dataset.wordsPainted;
    try {if (style) view.removeInsertedCSS(style).catch(()=>{});} catch {}
    try {call('release').catch(()=>{});} catch {}
  }
  function unavailable(missing) {
    if (closed) return;
    reset();
    const reason=missing || (!shown && track.base==='vk' && (requested?'timeout':sawMenu?'no-button':''));
    report('missing',reason);
  }
  async function poll() {
    try {
      const result=await call(shown?'check':'open');
      if (closed) return;
      if (result==='ready') {
        attempts=0;
        if (!shown) {
          if (embedded) {
            style=mask ? await view.insertCSS(panelStyle+vkWords) : track.base==='youtube'
              ? await view.insertCSS(panelStyle+youtubeWords,{cssOrigin:'user'})
              : await view.insertCSS(panelStyle);
            if (closed) return void view.removeInsertedCSS(style).catch(()=>{});
            if(mask){
              report('preparing');
              // Mount the guest at the final size under an opaque loading layer.
              const painted=await paintedPanel(view,token,()=>closed);
              if(closed)return;
              if(!painted)return unavailable('timeout');
              view.dataset.wordsPainted=token;
            }
          }
          clearTimeout(deadline);
          shown=true;
          report('ready');
        }
        if (embedded) timer=setTimeout(poll,900);
        return;
      }
      if (result==='changed' || result==='unavailable') return unavailable();
      if (result==='no-lyrics')return unavailable('no-lyrics');
      if(result==='opening'){
        // Do not collapse an active VK lyrics tab while the service loads it.
        // The overall deadline still applies.
        timer=setTimeout(poll,280);
        return;
      }
      if (result==='no-button') sawMenu=true;
      else if (result!=='waiting' && step!==result) {
        rowOnly ||= result==='row-menu' || result==='row-requested';
        step=result==='row-requested'?'requested':result;
        requested ||= step==='requested';
        attempts=0;
      }
      attempts++;
      // VK may open a collapsed player without actions or an empty player
      // menu. Try the matching library row once, keeping the same webview.
      const fallback=track.base==='vk' && embedded && !shown && !rowOnly && step;
      if (fallback && attempts>=(step==='requested'?15:7)) {
        await call('release');
        if (closed) return;
        rowOnly=true;
        step='';
        attempts=0;
      } else if (attempts>(shown?2:step==='requested'?45:9)) return unavailable();
      timer=setTimeout(poll,220);
    } catch {if (!closed) unavailable();}
  }
  poll();
  return reset;
}
