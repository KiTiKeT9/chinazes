// Synthetic display metadata only. No real account or audio resources.
module.exports=function playerFixture(id,request){
  const {pathname,searchParams}=new URL(request.url);
  if(pathname==='/results' && id==='youtube'){
    const ok=searchParams.get('search_query')==='Тестовая дорожка После заката клип' && searchParams.size===1;
    const card=(id,title,time,modern=false)=>'<ytd-video-renderer>'+
      (modern?'<a id="thumbnail" href="/watch?v='+id+'"><div class="ytThumbnailOverlayProgressBarHostLabel">0:12</div>'+
        '<yt-thumbnail-badge-view-model><badge-shape><div class="ytBadgeShapeText">'+time+'</div></badge-shape></yt-thumbnail-badge-view-model></a>':'')+
      '<a id="video-title" href="/watch?v='+id+'&amp;list=private">'+title+
      '</a><a href="/@fixture"></a><ytd-channel-name><a>Тестовая дорожка</a></ytd-channel-name>'+
      (modern?'':'<ytd-thumbnail-overlay-time-status-renderer>'+time+'</ytd-thumbnail-overlay-time-status-renderer>')+'</ytd-video-renderer>';
    return new Response('<meta charset="utf-8"><title>Local fixture</title>'+(ok?
      card('fixture0003','После заката (караоке)','0:30')+
      card('fixture0004','Тестовая дорожка — После заката (Премьера клипа)','0:33',true)+
      card('fixture0005','После заката • студия','0:35'):'<ytd-background-promo-renderer/>'),
      {headers:{'Content-Type':'text/html;charset=UTF-8'}});
  }
  const section=searchParams.get('section'),block=searchParams.get('block');
  const myLists=block==='my_playlists'||block==='playlists'||pathname.endsWith('/playlists');
  const detail=pathname.includes('/playlist/')||pathname.startsWith('/playlist')||pathname==='/users/test/playlists/7';
  const controls={
    spotify:'<button data-testid="lyrics-button" onclick="showWords()">Показать</button>',
    yamusic:'<button data-test-id="player-lyrics-button" onclick="showWords()">Показать</button>',
    youtube:'<tp-yt-paper-tab style="display:block" role="tab" onclick="showWords()">Текст песни</tp-yt-paper-tab>',
  };
  const header='<meta charset="utf-8"><title>Local fixture</title><video></video>'+(controls[id] || '')+
    '<script>function showWords(){window.opened=true;[...document.querySelectorAll("[data-testid=MusicTrackActionSheet]")].at(-1)?.remove();'+
    'if(window.noWords)return;setTimeout(()=>{const p=document.createElement("section");p.dataset.testid="lyrics-container";'+
    'p.innerHTML="<p>Первая метка</p><p aria-current=true>Вторая метка</p><p>Третья метка</p>";document.body.append(p)},360)}'+
    'function menu(id){window.targetRow=id;const n=document.createElement("div");n.dataset.testid="MusicTrackActionSheet";'+
    'n.innerHTML="<button onclick=window.wrong=true>Добавить</button><button data-testid=OpenLyrics onclick=showWords()>Текст песни</button>";document.body.append(n)}</script>';
  function body(){
    if(id.startsWith('vk-acct-'))return '<button>Войти</button>';
    if(id==='vk' && !detail && !block && !searchParams.has('q') && pathname!=='/vk'){
      if(!section)return '<div data-testid="AudioCatalogPageContent"><a href="/audios75?section=my">Моя музыка</a><div class="audio_row"><span class="ai_title">Рекомендация</span></div></div>';
      if(section==='my')return '<div data-testid="AudioCatalogPageContent"><div data-testid="AudioCatalog_BlockHeader">Мои треки 105 <a href="/audios75?section=my_audios">Показать все</a></div></div>';
    }
    if(myLists){
      return ['Вечерний город','Музыка для работы','Ночная поездка','Мои открытия'].map((name,i)=>{
        if (id==='spotify')return '<main><a href="/playlist/sample'+i+'">'+name+'</a></main>';
        if (id==='youtube')return '<ytmusic-two-row-item-renderer><a class="title" href="/playlist?list=sample'+i+'">'+name+'</a></ytmusic-two-row-item-renderer>';
        if (id==='yamusic')return '<main><a href="/users/test/playlists/7">'+name+' '+i+'</a></main>';
        if(section==='all')return '<div data-sortable-id="'+i+'"><div role="button" onclick="window.wrong=true">Обложка</div><span role="button" onclick="location.href=\'/music/playlist/75_'+i+'_private\'">'+name+'</span><a href="/id75">Тестовая коллекция</a></div>';
        return '<a style="display:block" href="/music/playlist/75_'+i+'_private"><span class="vkuiSimpleCell__children"><div>'+name+'</div></span><span class="vkuiSimpleCell__text">Тестовая коллекция</span></a>';
      }).join('');
    }
    const tag='onclick="window.selectedTrack=1"';
    const title=detail?'Трек из подборки':({spotify:'За облаками',youtube:'Лунный свет',yamusic:'Маяк'}[id]||'Полярная ночь');
    if (id==='spotify')return '<div data-testid="tracklist-row"><a href="/track/fixture">'+title+'</a><a href="/artist/fixture">Тест</a><button data-testid="play-button" '+tag+'>Play</button></div>';
    if (id==='youtube')return [title,'Северный маяк'].map((name,i)=>
      '<ytmusic-responsive-list-item-renderer><div class="title"><a href="/watch?v=fixture000'+(i+1)+'">'+name+'</a></div><div class="subtitle"><a>Тест</a></div><ytmusic-play-button-renderer><button onclick="window.selectedTrack='+(i+1)+'">Play</button></ytmusic-play-button-renderer></ytmusic-responsive-list-item-renderer>').join('');
    if (id==='yamusic')return '<div class="PlaylistItem_root__sample"><a href="/track/14">'+title+'</a><a href="/artist/52">Тест</a><button data-test-id="play-button" '+tag+'>Play</button></div>';
    const vkName=i=>[title,'Горизонт','После дождя','Тихая орбита','Огни у реки','Первый снег','После заката'][i] || 'Запись '+(i+1);
    const vkRow=i=>section==='all'?'<div data-sortable-id="'+i+'"><div data-audio-id="75_'+i+'"><div><div role="button" tabindex="0" '+tag+
      ' onmouseover="this.parentElement.querySelector(\'button\').hidden=false"></div><div><a href="/audio75_'+i+'">'+vkName(i)+'</a></div>'+
      '<div>Тестовая дорожка</div><div>3:0'+i%10+'</div><button hidden onclick="menu('+i+')"><svg class="vkuiIcon--more_20" width="20" height="20"></svg></button></div></div></div>':
      '<div data-testid="MusicTrackCell"><div role="button" style="height:16px" data-testid="audiorow-tappable" '+tag+'></div><div data-testid="MusicTrackCell_Info"><div>'+vkName(i)+
      '</div><div>Тестовая дорожка</div></div><button data-testid="MusicTrackCell_Menu" onclick="menu('+i+')">…</button><span data-testid="MusicTrackCell_Duration">3:0'+i%10+'</span></div>';
    if (detail)return vkRow(0);
    if (section==='all' && !block) return '<div data-audio-id="0_1">Недавняя запись</div>'+
      '<div data-testid="AudioCatalog_BlockHeader">Мои треки 105</div>'+
      Array.from({length:100},(_,i)=>vkRow(i)).join('')+
      '<script>window.onscroll=()=>{if(window.scrollY>0){window.onscroll=null;document.body.insertAdjacentHTML("beforeend",'+JSON.stringify([100,101,102,103,104].map(vkRow).join(''))+')}}</script>';
    return '<div data-testid="AudioCatalogPageContent">'+Array.from({length:100},(_,i)=>vkRow(i)).join('')+
      '</div><script>window.onscroll=()=>{if(window.scrollY>0){window.onscroll=null;document.body.insertAdjacentHTML("beforeend",'+JSON.stringify([100,101,102,103,104].map(vkRow).join(''))+')}}</script>';
  }
  return new Response(header+body(),{headers:{'Content-Type':'text/html;charset=UTF-8'}});
};
