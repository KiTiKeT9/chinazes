import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BrandIcon} from './Icons.jsx';
import {Artwork,Timeline,PlayerVolume,TransportIcon,PlayModes,QueueView} from './PlayerTools.jsx';
import {Favorite,SyncedText} from './MusicLibrary.jsx';
import {command,PlayerGuest,CompanionVideo} from './PlayerGuests.jsx';
import {ClipSearch,useClipSearch} from './ClipSearch.jsx';
import {useLibrary} from '../music-store.js';
import {Collection,usePlayerLibrary} from './PlayerLibrary.jsx';
import {CombinedLibrary,ListEditor,overview,useChezLists} from './CombinedLibrary.jsx';
import {CoverLight,Spectrum,StageControls,useMiniPlayer,useStage} from './PlayerStage.jsx';
import {recording,titleMatch} from '../chez-playlists.mjs';
import {read} from '../hub.js';
import {playingTabs} from '../guest-media.js';
import {originalService} from '../accounts.mjs';
import {accountsFor,providers,bands,presets,settings,eqKey,youtubeId,relatedClip} from '../chez-player.mjs';
import avatar from '../chinazes.png';
import './chez-player.css';

const icon={
  palette:'M12 3a9 9 0 1 0 0 18c3 0 3-2 2-3.5s0-3.5 2-3.5h2c5 0 4-11-6-11ZM7 11h.2M10 7.5h.2m4.5.5h.2M7 15h.2',
  bars:'M3 10v4m4-7v10m5-14v18m5-13v8m4-6v4',
  signal:'M2 12h4l3-8 5 16 4-8h4',
  pop:'M3 5h18v14H3zM12 11h6v5h-6z',
  library:'M4 5v14M9 5v14M14 5l6 14',
  plus:'M12 5v14M5 12h14',check:'m5 12 5 5 9-10',
  edit:'m5 15 11-11 4 4-11 11-5 1zM13 7l4 4',
  trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5',
  up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  shrink:'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  notes:'M8 17V6l12-3v12M8 10l12-3M8 17.5a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
  words:'M4 5h16M4 10h12M4 15h16M4 20h9',
  eq:'M5 3v9m0 5v4M12 3v4m0 5v9m7-18v10m0 5v3M3 14h4M10 9h4m3 7h4',
  video:'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3zm5 4 6 4-6 4z',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  out:'M6 18 18 6M7 6h11v11', back:'M20 12H4m7-7-7 7 7 7',
  reload:'M20 11a8 8 0 1 0-1 5M20 4v7h-7', close:'M6 6l12 12M6 18 18 6',
  mini:'M4 15h16', disc:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 11a6 6 0 0 1 5-5',
};
function Icon({name,size=18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon[name]}/></svg>;
}
function Bars({count=5}) {
  return <span className="cp-wave" aria-hidden="true">{Array.from({length:count},(_,i)=>
    <i key={i} style={{'--n':(i*31%17)/17,'--h':Math.round(20+75*Math.abs(Math.sin(i*17+3)*Math.sin(i*2+4)))+'%'}}/>)}</span>;
}
const tools={notes:'Музыка',words:'Текст',eq:'Эквалайзер',video:'Клип'};
const isPlayer=s=>s?.slot.endsWith('@chez-player');
const providerFor=id=>providers.find(p=>p.id===originalService(id));
function Equalizer({service,track}) {
  const id=service.id;
  const [eq,set]=useState(()=>settings(read(eqKey(id),null)));
  const [error,fail]=useState(false);
  function change(next) {
    const eq=settings(next);
    set(eq);
    try {localStorage.setItem(eqKey(id),JSON.stringify(eq));fail(false);} catch {fail(true);}
    window.dispatchEvent(new CustomEvent('chinazes:player-eq',{detail:{id,eq}}));
  }
  return <div className="cp-eq">
    <div className="cp-between"><b>Эквалайзер</b>
      <button role="switch" aria-label="Включить эквалайзер" aria-checked={eq.enabled}
        onClick={()=>change({...eq,enabled:!eq.enabled})}><i/></button>
    </div>
    <div className="cp-presets">{Object.entries(presets).map(([title,gains])=>
      <button key={title} aria-pressed={gains.every((v,i)=>v===eq.gains[i])}
        onClick={()=>change({enabled:true,gains})}>{title}</button>)}</div>
    <div className="cp-bands">{bands.map((hz,i)=><label key={hz}>
      <output>{eq.gains[i]>0?'+':''}{eq.gains[i]}</output>
      <input type="range" min="-9" max="9" value={eq.gains[i]} aria-label={hz+' Гц'} aria-valuetext={eq.gains[i]+' дБ'}
        style={{'--level':(9+eq.gains[i])/18*100+'%'}} onChange={e=>change({
          enabled:true,gains:eq.gains.map((v,j)=>j===i?e.target.valueAsNumber:v)
        })}/>
      <span>{hz>=1000?hz/1000+'k':hz}</span>
    </label>)}</div>
    <small role="status">{error?'Не удалось сохранить настройки.':!eq.enabled?'Включи эквалайзер или выбери пресет.':
      !track?'Настройки применятся при воспроизведении.':
      track.eqStatus==='ready'?'Звук обрабатывается · усиление в дБ':
      track.eqStatus==='unavailable'?'Сервис ограничил обработку этого потока. Звук идёт без эквалайзера.':'Подключаем обработку звука…'}</small>
  </div>;
}


function VideoSettings({clip,enabled,toggle,save,manual,live,account,finder}) {
  const [text,edit]=useState('');
  const id=youtubeId(text.trim());
  return <div className="cp-video">
    <div className="cp-video-heading">
      <Icon name="video" size={26}/>
      <div><b>Клип на фоне</b>
        <small>{live?'Видео из YouTube Music':clip?
          (manual?'Сохранённый клип':finder.best?'Клип найден на YouTube':'Видео из медиатеки'):
          'По названию трека и исполнителю'}</small></div>
    {clip && <button className="cp-action" onClick={()=>toggle(!enabled)}>{enabled?'Вернуть обложку':'Включить клип'}</button>}
    </div>
    <ClipSearch finder={finder} save={save} selected={clip}/>
    <details className="cp-video-link"><summary>{manual?'Изменить сохранённый клип':'Указать ссылку вручную'}</summary>
    <form onSubmit={e=>{e.preventDefault();if(id){save(id);edit('');}}}>
      <small>YouTube · {account}</small>
      <input aria-label="Ссылка на клип" value={text} placeholder="https://www.youtube.com/watch?v=…" onChange={e=>edit(e.target.value)}/>
      {text && !id && <small role="alert">Вставь ссылку на конкретное видео YouTube.</small>}
      <button disabled={!id}>Сохранить ссылку</button>
      {manual && <button type="button" onClick={()=>save('')}>Убрать ссылку</button>}
    </form>
    </details>
  </div>;
}

export default function ChezPlayer({services,initial,open,minimize,close,wide,expand,streamer,saving,restore}) {
  const dialog=useRef(null), views=useRef(new Map());
  const library=useLibrary();
  const [sources,update]=useState(playingTabs);
  const [selected,pick]=useState(()=>initial || sources.find(s=>providerFor(s.id) && !s.state.paused)?.id || read('chinazes:player-last','vk'));
  const [chosen,choose]=useState(()=>typeof selected==='string'?{[originalService(selected)]:selected}:{});
  const [browser,show]=useState(false);
  const [tool,setTool]=useState('notes');
  const [sing,karaoke]=useState(false);
  useEffect(()=>{if(tool!=='words')karaoke(false);},[tool]);
  const [message,notify]=useState('');
  const [clips,remember]=useState(()=>read('chinazes:player-clips-v1',{}));
  const [screen,display]=useState(null);
  const [nativeWords,setNativeWords]=useState(null);
  const [lookupAccount,setLookupAccount]=useState(null);
  const [hub,go]=useState(null);
  const style=useStage();
  const store=useChezLists();
  const [run,playing]=useState(null);
  const allAccounts=providers.flatMap(p=>accountsFor(services,p.id));
  const connected=providers.map(p=>{
    const options=accountsFor(services,p.id);
    return options.find(a=>a.id===chosen[p.id]) || options[0];
  }).filter(Boolean);
  const provider=providerFor(typeof selected==='string'?selected:'') || providers[0];
  const accounts=accountsFor(services,provider.id);
  const service=accounts.find(s=>s.id===selected) || accounts[0];
  const id=service.id;
  const ytAccounts=accountsFor(services,'youtube');
  const yt=provider.id==='youtube'?service:ytAccounts.find(s=>s.id===chosen.youtube) || ytAccounts[0];
  const active=sources.filter(s=>s.id===id).sort((a,b)=>Number(a.state.paused)-Number(b.state.paused) ||
    Number(isPlayer(b))-Number(isPlayer(a)) || b.updatedAt-a.updatedAt)[0];
  const track=active?.state,item=active?.item;
  const model=usePlayerLibrary({open,id,views,sources,browser,show,notify,hub,accounts:connected,
    onPlay:(account,mixed)=>{
      if (!mixed) playing(null);
      if(account!==id) pick(account);
    },
    onAlbum:(account,title)=>go({...overview('playlist'),title,filter:account})});
  const site=allAccounts.find(s=>s.id===model.pages.find(p=>p.token===browser)?.id) || service;
  const siteProvider=providerFor(site.id);
  const first=hub?model.matches[0]?.row:model.tracksData.rows[0];
  const selectedMix=store.lists.find(p=>p.id===hub?.mix);
  const other=sources.find(s=>s.id!==id && providerFor(s.id) && !s.state.paused);
  const mix=run && store.lists.find(p=>p.id===run.list && p.tracks.includes(run.entry));
  const index=mix?mix.tracks.indexOf(run.entry):-1;
  const inQueue=mix && active?.view===run.view && titleMatch(run.entry,active.state);
  async function play(list,position) {
    if(model.starting || !list?.tracks.length)return;
    const entry=list.tracks[(position+list.tracks.length)%list.tracks.length];
    if(!allAccounts.some(a=>a.id===entry.account)) {notify('Аккаунт для этого трека удалён.');return;}
    if(isPlayer(active) && active.id===entry.account && titleMatch(entry,active.state)){
      playing({list:list.id,entry,view:active.view});
      if(track.paused)command(active,'play');else command(active,'seek',{time:0});
      return;
    }
    const request=await model.playSaved(entry);
    if(request)playing({list:list.id,entry,view:views.current.get(request.token)});
  }
  function send(action,extra) {
    if(inQueue && (action==='prev' || action==='next')) return play(mix,index+(action==='next'?1:-1));
    command(active,action,extra);
  }
  const pop=useMiniPlayer({active,provider,open,streamer,minimize,restore,notify,send});
  useEffect(()=>{
    if(!mix)return;
    const next=({detail})=>{
      if(detail.view!==run.view || !titleMatch(detail.state,run.entry)) return;
      playing(null);
      if(index+1<mix.tracks.length)play(mix,index+1);
    };
    window.addEventListener('chinazes:player-ended',next);
    return ()=>window.removeEventListener('chinazes:player-ended',next);
  },[mix,run,index,model]);
  const key=item?.key;
  const manual=/^[\w-]{11}$/.test(clips[key] || '')?clips[key]:'';
  const finder=useClipSearch({open,track:item?track:null,account:id,yt,manual,visible:tool==='video' && !browser});
  const picked=manual || finder.best?.id;
  const live=!picked && isPlayer(active) && provider.id==='youtube' && track?.hasVideo;
  const own=provider.id==='youtube' && item?.exact && youtubeId(item.url);
  const clip=live?'live':picked || own || relatedClip(item,[...library.history,...library.favorites],yt.id);
  const words=open && !browser && tool==='words' && nativeWords?.key===key && nativeWords?.view===active?.view && !!active;
  const video=!!(open && !browser && clip && key && screen===key && !(live && tool==='words'));
  const background=open && !video && style.cover && track?.artwork;
  const queue=tool==='queue' && track?.queue;
  const panel=tool==='queue' && !queue?'notes':tool;
  function select(account) {
    go(null);
    pick(account);show(false);notify('');display(null);
    choose(old=>({...old,[originalService(account)]:account}));
    setTool('notes');
    try {localStorage.setItem('chinazes:player-last',JSON.stringify(account));} catch {}
  }
  useEffect(()=>{
    const sync=()=>update(playingTabs());
    sync();
    window.addEventListener('chinazes-media-state',sync);
    return ()=>window.removeEventListener('chinazes-media-state',sync);
  },[]);
  useLayoutEffect(()=>{
    if (open) {
      if (!dialog.current.open) dialog.current.showModal();
      if (initial) select(initial);
    } else {
      dialog.current.close();show(false);display(null);store.open(null);setLookupAccount(null);
    }
  },[open,initial]);
  useEffect(()=>{display(null);notify('');},[key]);
  useLayoutEffect(()=>{
    if (!open || !wide) return;
    const controls=window.chinazes?.window;
    controls?.playerFullscreen?.(true);
    return ()=>controls?.playerFullscreen?.(false);
  },[open,wide]);
  function saveClip(value,preview=false) {
    const copy={...clips};
    delete copy[key];
    if (value) copy[key]=value;
    try {
      localStorage.setItem('chinazes:player-clips-v1',JSON.stringify(copy));
      remember(copy);display(preview?key:null);notify('');
    } catch {notify('Не удалось сохранить ссылку.');}
  }
  function navigate(fn){try{fn(views.current.get(browser));}catch{}}
  const sizeLabel=wide?'Выйти из полноэкранного режима':'На весь экран';
  return <dialog ref={dialog} className={'cp'+(wide?' cp-full':'')+(track && !track.paused?' cp-playing':'')} aria-label="Chez Player"
    style={{'--provider':provider.color}} onCancel={e=>{e.preventDefault();wide?expand(false):minimize();}}>
    {wide && <CoverLight url={background}/>}
    <header className="cp-head">
      <strong><Bars/>CHEZ <em>PLAYER</em></strong>
      <nav aria-label="Музыкальные сервисы">
        <button className="cl-home" aria-pressed={!!hub} onClick={()=>{show(false);setTool('notes');notify('');go(overview());}}>
          <Icon name="library" size={20}/>Медиатека</button>
        {providers.map(p=>{
        const source=sources.find(s=>originalService(s.id)===p.id && !s.state.paused);
        return <button key={p.id} data-provider={p.id} aria-pressed={!hub && p===provider}
          onClick={()=>select(source?.id || chosen[p.id] || p.id)}>
          <BrandIcon id={p.id} width={21} height={21}/>{p.name}{source && <i/>}
        </button>;
      })}</nav>
      <div><button className="cs-mini" title={track?'Мини-плеер поверх окон':'Сначала включи трек'} disabled={!track} aria-label="Мини-плеер поверх окон" onClick={pop}><Icon name="pop"/></button>
        <button title="Свернуть · музыка продолжит играть" aria-label="Свернуть плеер" onClick={minimize}><Icon name="mini"/></button>
        <button className="cp-expand" title={sizeLabel+(wide?' · Esc':'')} aria-label={sizeLabel} aria-pressed={wide} onClick={()=>expand(!wide)}><Icon name={wide?'shrink':'expand'}/></button>
        <button title="Закрыть плеер и его вкладки" aria-label="Закрыть плеер" onClick={close}><Icon name="close"/></button></div>
    </header>
    <div className="cp-main">
      <section className={'cp-stage'+(video?' cp-film':'')} aria-label="Сейчас играет">
        {!wide && <CoverLight url={background}/>}
        {!video && <StageControls style={style} Icon={Icon}/>}
        {!video && (track?<div className="cp-art"><div className="cp-record"/><Artwork url={track.artwork} fallback={<img src={avatar} alt=""/>}/></div>:
          <div className="cp-chez"/>)}
        <div className="cp-badge">{track?<><Bars/>{track.paused?'На паузе':'Сейчас играет'}</>:<>✦ &nbsp; CHINAZES</>}</div>
        <div className="cp-caption">
          {open && track && !video && !browser && !sing && style.spectrum!=='off' && <Spectrum active={active} mode={style.spectrum}
            saving={saving || matchMedia('(prefers-reduced-motion: reduce)').matches}/>}
          <div><h2 title={track?.title}>{track?.title || 'Твоя музыка'}</h2>
            {item && <><button className="cp-plus" aria-label="Добавить текущий трек в плейлист Chez"
              title="В плейлист Chez" onClick={()=>store.add(recording(item,id))}><Icon name="plus"/></button><Favorite item={item}/></>}
          </div>
          <span>{track?(track.artist || provider.name)+(hub?' · '+provider.name:''):hub?'Медиатека · '+connected.length+' сервиса':provider.name+' · '+(service.label || 'Основной аккаунт')}</span>
          {!track && <button className="cp-action" disabled={!!model.starting || (hub?.kind==='mix' && !selectedMix?.tracks.length)}
            onClick={()=>{setTool('notes');if(hub){
                if(hub.kind==='mix') play(selectedMix,0);
                else if(first && hub.kind!=='lists')model.activate(first,model.matches[0].source.page);
                else go(overview(hub.kind==='mixes'?'tracks':'mixes'));
              }else if(first){model.change('tracks');model.activate(first,model.tracks);}
              else if(model.tracksData.phase==='auth')model.browse(model.tracks.token);
              else model.change('lists');}}>
            <TransportIcon name="play"/>{hub?(hub.kind==='mixes'?'К трекам':hub.kind==='mix'||first && hub.kind!=='lists'?'Слушать с начала':'Плейлисты Chez'):first?'Слушать с начала':model.tracksData.phase==='auth'?'Войти':'Мои плейлисты'}</button>}
        </div>
      </section>
      <aside className="cp-panel">
        <nav aria-label="Раздел плеера">{Object.entries(tools).map(([name,title])=>
          <button key={name} data-tool={name} aria-pressed={panel===name} onClick={()=>{setTool(name);notify('');}}><Icon name={name}/>{title}</button>)}</nav>
        {accounts.length>1 && !hub && <select aria-label="Аккаунт" value={id} onChange={e=>select(e.target.value)}>
          {accounts.map(s=><option key={s.id} value={s.id}>{s.label || 'Основной аккаунт'}</option>)}</select>}
        {message && <small role="status">{message}</small>}
        {panel==='notes' && hub?<CombinedLibrary hub={hub} go={go} accounts={allAccounts} selected={connected}
            store={store} active={active} model={model} play={play} Icon={Icon}/>:
          panel==='notes'?<Collection key={id} provider={provider} service={service} library={library}
          model={model} active={active} Icon={Icon} add={store.add}/>:
          panel==='eq'?<Equalizer key={id} service={service} track={track}/>:
          queue?<QueueView key={active.slot} track={track} send={send} target="player"/>:
          !item?<div className="cp-empty"><Icon name={panel} size={38}/><b>Сначала включи трек</b><small>{panel==='video'?'Для клипа можно выбрать видео из YouTube.':'Здесь появится текст песни, если он есть в сервисе.'}</small></div>:
          panel==='words'?(open && !browser && <SyncedText key={active.slot+key} active={active} send={send}
            provider={provider} embedded={isPlayer(active)} onPreview={setNativeWords} minimize={minimize}
            autoLookup={lookupAccount===id} setAutoLookup={enabled=>setLookupAccount(enabled?id:null)}
            openSite={model.tokenOf(active.view)?()=>model.browse(model.tokenOf(active.view)):null}
            sing={sing} karaoke={karaoke} cover={style.cover}/>):
          <VideoSettings key={key} clip={clip} enabled={video} live={live} finder={finder} account={yt.label || 'основной аккаунт'}
            toggle={value=>display(value?key:null)} manual={manual} save={saveClip}/>}
      </aside>
      {browser && <div className="cp-nav">
        <button onClick={tool==='words'?()=>show(false):model.returnFromSite}><Icon name="back"/>К плееру</button>
        <button onClick={()=>navigate(v=>v.canGoBack()&&v.goBack())}>Назад</button>
        <button title="Обновить" onClick={()=>navigate(v=>v.reload())}><Icon name="reload"/></button>
        <button onClick={()=>navigate(v=>v.loadURL(siteProvider.home).catch(()=>{}))}>{siteProvider.name} · Главная</button>
        <span>{site.label || 'Основной аккаунт'}</span>
      </div>}
      {model.readers}
      {finder.reader}
      {model.pages.map(request=>{
        const account=request.id;
        const svc=accountsFor(services,originalService(account)).find(s=>s.id===account);
        return svc && <PlayerGuest key={request.token} service={svc} request={request} views={views}
          words={words && views.current.get(request.token)===active.view}
          visible={open && browser===request.token} stage={video && live && model.tokenOf(active?.view)===request.token}/>;
      })}
      {video && !live && <CompanionVideo key={clip} id={clip} partition={yt.partition} active={active} stop={()=>display(null)}/>}
    </div>
    <footer className="cp-foot">
      {track ? <>
        <div className="cp-controls">
          {['prev',track.paused?'play':'pause','next'].map(action=><button key={action} data-action={action}
            aria-label={({prev:'Предыдущий',next:'Следующий',play:'Играть',pause:'Пауза'})[action]} onClick={()=>send(action)}><TransportIcon name={action}/></button>)}
        </div>
        {track.live?<b>Прямой эфир</b>:<Timeline key={key} track={track} send={send}/>}
        {inQueue?<button className="cl-queue" aria-label="К текущему плейлисту" onClick={()=>{show(false);go({...overview('mix'),mix:mix.id});setTool('notes');}}>
          <Icon name="library"/><span>{mix.name} · {index+1}/{mix.tracks.length}</span></button>:
          <PlayModes track={track} send={send} open={!!queue} toggle={()=>{show(false);setTool(queue?'notes':'queue');}}/>}
        <PlayerVolume key={id} track={track} send={send}/>
      </> : <>
        <img src={avatar} alt=""/><span>{other?'Играет в '+providerFor(other.id).name:'Chez Player'}<small>{other?.state.title || 'Музыка продолжит играть, если свернуть плеер'}</small></span>
        {other && <button onClick={()=>select(other.id)}>К треку <Icon name="out"/></button>}
      </>}
    </footer>
    {open && store.editor && <ListEditor store={store} Icon={Icon} deleted={list=>{
      if(run?.list===list)playing(null);
      if(hub?.mix===list)go(overview('mixes'));
    }}/>}
  </dialog>;
}
