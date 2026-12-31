import React,{useState,useEffect,useRef,useCallback} from 'react';
import {libraryPages,catalogCommand,mergeRows} from '../track-list.mjs';
import {belongs,searchLink} from '../chez-player.mjs';
import {sameRecording,recording,interleave,normalize as normalizeTerm} from '../chez-playlists.mjs';
import {originalService} from '../accounts.mjs';
import {Favorite} from './MusicLibrary.jsx';
import {TransportIcon} from './PlayerTools.jsx';
import {playingTabs,setMediaMode} from '../guest-media.js';

const empty={rows:[],phase:'waiting',total:0,more:false};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const normalize=text=>text.toLocaleLowerCase().replace(/ё/g,'е').trim();
const labels={tracks:'Мои треки',lists:'Плейлисты',history:'Недавние',favorites:'Избранное'};
const pageKey=(id,kind)=>id+'/'+(kind==='tracks'?'tracks':'other');
function createPage(id,base,kind,query='') {
  const url=kind==='search'?searchLink(base,query):libraryPages[base][kind==='lists'?1:0];
  return {id,base,kind,token:crypto.randomUUID(),url,query};
}

// Keep the same webview when it moves from a catalog to playback. A search
// must never navigate the tab that is currently making sound.
export function usePlayerLibrary({open,id,views,sources,browser,show,notify,hub,accounts,onPlay,onAlbum}) {
  const [pages,setPages]=useState({});
  const [results,save]=useState({});
  const [group,setGroup]=useState('tracks');
  const [starting,start]=useState('');
  const generation=useRef(0),pending=useRef(''),confirmed=useRef(null);
  const previous=useRef(null);
  const tracks=pages[pageKey(id,'tracks')],other=pages[pageKey(id,'lists')];
  const dataOf=p=>p && results[p.token]?.page===p?results[p.token]:empty;
  const tracksData=dataOf(tracks),otherData=dataOf(other);
  const current=['playlist','lists','search'].includes(group)?other:tracks;
  const data=group==='tracks'?tracksData:otherData;
  const tokenOf=view=>Object.values(pages).find(p=>views.current.get(p.token)===view)?.token;
  const report=useCallback((token,result)=>save(old=>{
    if(!result){const next={...old};delete next[token];return next;}
    return old[token]===result?old:{...old,[token]:result};
  }),[]);
  const remote=hub && ['search','playlist','lists','tracks'].includes(hub.kind);
  // A catalog search may only reach the accounts selected on submit.
  const scope=hub?.kind==='search'?hub.scope:hub?.filter;
  const targets=remote ? accounts.filter(a=>!scope || a.id===scope).map(a=>a.id):[];
  const query=hub?.kind==='search'?hub.remote:'';
  const kind=hub?.kind;
  const wanted=targets.join(',');
  function replace(state,key,page) {
    const old=state[key];
    if(old && (old.token===pending.current || playingTabs().some(s=>s.view===views.current.get(old.token))))
      state['playing/'+old.token]=old;
    state[key]=page;
  }
  function reset(next) {
    const fresh=next.map(([type,term])=>createPage(id,originalService(id),type,term));
    setPages(old=>{
      const state={...old};
      for(const page of fresh) replace(state,pageKey(id,page.kind),page);
      return state;
    });
  }
  useEffect(()=>{
    if (!open) return;
    const requests=!hub ? [[id,'tracks'],[id,'other']] :
      remote && kind!=='playlist'?targets.map(account=>[account,kind]):[];
    if(!hub) setGroup('tracks');
    setPages(old=>{
      const next={...old};
      for (const [account,type] of requests) {
        const key=pageKey(account,type),previous=next[key];
        if(previous && (type==='other'|| (previous.kind===type && previous.query===query))) continue;
        replace(next,key,createPage(account,originalService(account),type==='other'?'lists':type,query));
      }
      return next;
    });
  },[open,hub?'shared':id,wanted,kind,query]);
  useEffect(()=>()=>{generation.current++;clearTimeout(confirmed.current);},[]);
  const needed=(key,p)=>!key.startsWith('playing/') && key!=='resolver' && (hub ?
    remote && targets.includes(p.id) && p.kind===kind && p.query===query : p.id===id);
  // Release idle sources after leaving the overview. Keep the main pair for
  // instant back navigation, and keep any in-progress handoff alive.
  useEffect(()=>{
    const connected=new Set(sources.map(s=>s.view));
    const remove=Object.entries(pages).filter(([key,p])=>{
      if (browser===p.token || pending.current===p.token) return false;
      const view=views.current.get(p.token);
      if (connected.has(view)) return sources.some(s=>s.id===p.id && s.view!==view && !s.state.paused) &&
        (key.startsWith('playing/') || key==='resolver');
      if(key.startsWith('playing/') || key==='resolver') return true;
      if(p.id===id || (hub && (kind==='mix' || kind==='mixes') && open && p.kind==='tracks')) return false;
      return !open || !needed(key,p);
    });
    if(remove.length) setPages(old=>{
      const next={...old};
      for(const [key,p] of remove) if(next[key]===p) delete next[key];
      return next;
    });
  },[sources,id,open,pages,views,browser,wanted,kind,query,starting]);

  function change(type,term='') {
    notify('');
    if (type==='lists' && other?.kind!=='lists' || type==='search') reset([[type,term]]);
    setGroup(type);
  }
  function reload() {
    notify('');
    if (group==='playlist') {change('lists');return;}
    if (group==='search') reset([['search',other.query]]);
    else reset([['tracks'],['lists']]);
  }
  function refresh(account,type=kind){
    if(type==='playlist') return;
    setPages(old=>{
      const next={...old};
      for(const a of account?[account]:targets.filter(t=>!hub.filter || t===hub.filter)) {
        const p=createPage(a,originalService(a),type,query);
        replace(next,pageKey(a,type),p);
      }
      return next;
    });
  }
  function browse(token=current?.token || tracks?.token) {if(token) show(token);}
  function returnFromSite() {
    const p=Object.values(pages).find(r=>r.token===browser);
    show(false);
    if(hub && p) {refresh(p.id,p.kind);return;}
    if (tracksData.phase==='auth' || otherData.phase==='auth') {
      reset([['tracks'],['lists']]);setGroup('tracks');
    }
  }
  function begin(row,page) {
    clearTimeout(confirmed.current);
    confirmed.current=null;
    previous.current=null;
    pending.current=page?.token || '';
    start(row.title);notify('');
    return ++generation.current;
  }
  function finish(n) {
    if(n!==generation.current)return;
    pending.current='';start('');
  }
  async function activate(row,request=current,session=null) {
    const view=views.current.get(request?.token);
    if (!view || (!session && starting)) return;
    const n=session || begin(row,request);
    const isList=request.kind==='lists';
    const before=request.base==='youtube' && playingTabs().find(s=>s.view===view && !s.state.paused)?.state;
    previous.current=before && normalizeTerm(before.title)!==normalizeTerm(row.title)?before:null;
    try {
      if (!isList) setMediaMode(view,false,true);
      const run=(action,position)=>catalogCommand(view,request.base,request.kind,action,row,position);
      let result=await run('activate');
      if (result.phase==='missing') {
        await run('scroll',row.position);
        for (let i=0; i<5 && result.phase==='missing';i++) {
          await sleep(230);
          if (n!==generation.current) return;
          result=await run('activate');
        }
      }
      if (n!==generation.current) return;
      if (result.phase==='opened' && isList) {
        const key=pageKey(request.id,'lists');
        setPages(old=>old[key]!==request?old:{...old,[key]:{...request,kind:'playlist',name:row.title}});
        if(hub) onAlbum(request.id,row.title);else setGroup('playlist');
      } else if (result.phase==='played') {
        onPlay(request.id,!!session);
        // Wait for a media report. A click can also open a subscription prompt.
        confirmed.current=setTimeout(()=>{
          if(n!==generation.current)return;
          const current=playingTabs().find(s=>s.view===view && !s.state.paused)?.state;
          if(before && current && normalizeTerm(before.title)!==normalizeTerm(row.title) &&
              current.title===before.title && current.trackSerial===before.trackSerial)
            notify('YouTube Music оставил прежний трек. Проверь доступ к выбранной записи в сервисе.');
          else if(!current)
            notify('Сервис не подтвердил воспроизведение. Проверь вход и доступ к записи.');
          finish(n);
        },7500);
        return request;
      } else throw Error();
    } catch {
      if(n===generation.current) notify('Сервис не открыл выбранную запись. Обнови список или проверь вход.');
    } finally {
      if(n===generation.current) {
        start('');
        if (isList || !confirmed.current) pending.current='';
      }
    }
  }
  useEffect(()=>{
    if(!confirmed.current || !pending.current)return;
    const current=sources.find(s=>s.view===views.current.get(pending.current) && !s.state.paused)?.state;
    if(!current || (previous.current && current.title===previous.current.title &&
        current.trackSerial===previous.current.trackSerial))return;
    // Once playback has started the user may pause it at any time.
    clearTimeout(confirmed.current);
    confirmed.current=null;
    pending.current='';
  },[sources,starting]);
  async function playSaved(entry) {
    if(!entry || starting)return;
    // Prefer the original loaded entry, even when it is deep inside a playlist.
    for(const page of Object.values(pages)) {
      if(page.id!==entry.account || page.kind==='lists')continue;
      const row=dataOf(page).rows.find(r=>sameRecording(r,entry));
      if(row) return activate(row,page,begin(row,page));
    }
    const page=createPage(entry.account,originalService(entry.account),'search',[entry.title,entry.artist].filter(Boolean).join(' '));
    const n=begin(entry,page);
    setPages(old=>{const next={...old};replace(next,'resolver',page);return next;});
    for(let i=0;i<40;i++){
      await sleep(250);
      if(n!==generation.current) return;
      const view=views.current.get(page.token);
      try{
        const result=await catalogCommand(view,page.base,'search');
        if(n!==generation.current) return;
        if(result.phase==='auth' || result.phase==='empty')break;
        const row=result.rows?.find(r=>sameRecording(r,entry));
        if(row) return activate(row,page,n);
      }catch{}
    }
    if(n===generation.current) {
      notify('Не удалось найти точную запись «'+entry.title+'». Проверь вход в сервис и доступ к треку.');
      finish(n);
    }
  }
  const catalog=targets.filter(t=>!hub.filter || t===hub.filter).map(account=>{
    const p=pages[pageKey(account,kind)];
    return {id:account,...(p && needed(pageKey(account,kind),p)?{...dataOf(p),page:p}:empty)};
  });
  const term=kind==='search' && normalizeTerm(query)===normalizeTerm(hub.query)?'':hub?.query;
  const matches=React.useMemo(()=>interleave(catalog,term),[results,pages,wanted,kind,query,hub?.filter,term]);
  const readers=Object.entries(pages).filter(([key,p])=>open && !browser && (needed(key,p) ||
    (hub && (kind==='mix' || kind==='mixes') && p.kind==='tracks'))).map(([,p])=>
    <Reader key={p.token} page={p} views={views} report={report}/>);
  return {pages:Object.values(pages),tracks,other,tracksData,otherData,data,group,current,starting,activate,
    tokenOf,change,browse,returnFromSite,reload,catalog,matches,refresh,readers,playSaved};
}

function Reader({page,views,report}) {
  const result=useScan(page,true,views);
  useEffect(()=>{report(page.token,result);},[page,report,result]);
  useEffect(()=>()=>report(page.token,null),[page,report]);
  return null;
}

function useScan(page,enabled,views) {
  const [state,save]=useState(empty);
  const ref=useRef(empty);
  const more=useRef(null);
  const loadMore=useCallback(()=>more.current?.(),[]);
  useEffect(()=>{
    if (!page || !enabled) return;
    const view=views.current.get(page.token);
    if (!view) return;
    let cancelled=false,busy=false,timer,first=Date.now(),idle=0,stalled=0,advance=false;
    let snapshot=ref.current.page===page?ref.current:{...empty,page};
    function publish(data){
      if(cancelled)return;
      snapshot={...snapshot,...data};
      ref.current=snapshot;
      save(snapshot);
    }
    function schedule(ms){
      if(cancelled)return;
      clearTimeout(timer);
      timer=setTimeout(scan,ms);
    }
    const call=action=>catalogCommand(view,page.base,page.kind,action);
    async function scan(){
      if (busy || cancelled) return;
      busy=true;
      try {
        const result=await call('scan');
        if(cancelled) return;
        if (result.total && result.total!==snapshot.total) publish({total:result.total});
        if (result.phase==='auth' || result.phase==='empty') {
          publish({...empty,phase:result.phase,busy:false});return;
        }
        if (result.phase==='ready') {
          const rows=mergeRows(snapshot.rows,result.rows);
          const added=rows.length>snapshot.rows.length;
          const missing=snapshot.total>rows.length;
          const canGrow=rows.length<5000 && (result.more || missing ||
            (page.base==='vk' && !snapshot.total && rows.length>=100 && rows.length%20===0));
          if (advance && !added && canGrow && stalled++<9){
            if (result.more) await call('scroll');
            schedule(300);return;
          }
          const stuck=canGrow && !added && stalled>9;
          advance=false;stalled=0;
          publish({phase:'ready',rows,more:canGrow,busy:false,stuck});
          // SPA hydration can fill the rest of the first page asynchronously.
          if (!stuck && idle++<2) schedule(1000);
          return;
        }
      } catch {} // guest creation and in-site navigation can interrupt a scan
      finally {busy=false;}
      if (Date.now()-first<16000) schedule(450);
      else publish({phase:snapshot.rows.length?'ready':'error',busy:false});
    }
    more.current=async()=>{
      if(cancelled || busy || snapshot.busy || !snapshot.more)return;
      clearTimeout(timer);advance=true;stalled=0;first=Date.now();
      publish({busy:true,stuck:false});
      try {await call('scroll');} catch {}
      schedule(430);
    };
    function loaded(){if(!snapshot.rows.length)schedule(140);}
    view.addEventListener('dom-ready',loaded);
    view.addEventListener('did-navigate-in-page',loaded);
    publish({busy:false});
    schedule(150);
    return ()=>{
      cancelled=true;clearTimeout(timer);more.current=null;
      view.removeEventListener('dom-ready',loaded);
      view.removeEventListener('did-navigate-in-page',loaded);
    };
  },[page,enabled,views]);
  return React.useMemo(()=>({...(state.page===page?state:empty),loadMore}),[page,state,loadMore]);
}

export function Collection({model,provider,service,library,active,Icon,add}) {
  const {change,group,data,current,tracksData,otherData,browse,activate,starting,reload}=model;
  const [query,search]=useState('');
  const [limit,expand]=useState(65);
  const [indexing,index]=useState(false);
  const local=group==='history' || group==='favorites';
  const lists=group==='lists';
  const rows=local?library[group].filter(row=>belongs(row,service.id)):data.rows;
  const term=normalize(query);
  const matches=term?rows.filter(row=>normalize(row.title+' '+row.artist).includes(term)):rows;
  function choose(kind,term=''){search('');index(false);expand(65);change(kind,term);}
  function next(){
    if(limit<matches.length)expand(count=>count+80);
    else if(!local)data.loadMore();
  }
  useEffect(()=>{
    if (data.stuck || !data.more) {index(false);return;}
    if (!indexing || !term || local || data.busy) return;
    const timer=setTimeout(data.loadMore,250);
    return ()=>clearTimeout(timer);
  },[indexing,term,local,data.more,data.stuck,data.busy,data.rows.length,data.loadMore]);
  const title=group==='playlist'?current?.name:group==='search'?'Поиск · '+current?.query:labels[group];
  const selected=group==='playlist'?'lists':group;
  const auth=!local && data.phase==='auth';
  return <>
    <div className="cp-lib-tools">
      <form className="cp-search" onSubmit={e=>{e.preventDefault();if(term)choose('search',query);}}>
        <Icon name="search"/><input type="search" maxLength="180" aria-label={'Поиск · '+provider.name}
          value={query} placeholder="Поиск по библиотеке" onChange={e=>{search(e.target.value);expand(65);index(false);}}/>
        <button type="submit" disabled={!term} title="Найти во всём сервисе" aria-label="Найти в сервисе"><Icon name="out"/></button>
      </form>
      <button className="cp-reload" title="Обновить библиотеку" aria-label="Обновить библиотеку" onClick={reload}><Icon name="reload"/></button>
      <button className="cp-browse" title={'Открыть '+provider.name} aria-label={'Открыть '+provider.name} onClick={()=>browse()}><Icon name="out"/></button>
    </div>
    <div className="cp-collection">{Object.entries(labels).map(([kind,label])=>
      <button key={kind} data-group={kind} aria-pressed={kind===selected} onClick={()=>choose(kind)}>
        {label}{kind==='lists' && otherData.page?.kind==='lists' && otherData.rows.length>0 && <small>{otherData.rows.length}</small>}
      </button>)}</div>
    {!auth && (rows.length>0 || group==='playlist' || group==='search') && <div className="cp-lib-status">
      {(group==='playlist' || group==='search') && <button aria-label="Назад к библиотеке" onClick={()=>choose(group==='playlist'?'lists':'tracks')}><Icon name="back"/></button>}
      <b title={title}>{title}</b>
      <small>{term?'Найдено '+matches.length+' · ':''}{rows.length}{!local && data.total>rows.length?' из '+data.total:''}</small>
      {data.busy && !local && <i className="cp-spinner"/>}
    </div>}
    <div key={group+term} className="cp-list" onScroll={e=>{
      const box=e.currentTarget;
      if(box.scrollHeight-box.scrollTop-box.clientHeight<100)next();
    }}>
      {matches.slice(0,limit).map((row,i)=>{
        const now=!lists && row.title===active?.state.title && row.artist===active?.state.artist;
        return <div className="cp-row" key={row.key || i} aria-current={now}>
          <button disabled={!!starting} onClick={()=>{
            if(local){
              const match=tracksData.rows.find(r=>r.title===row.title && r.artist===row.artist);
              if(match){choose('tracks');activate(match,model.tracks);}else choose('search',[row.artist,row.title].filter(Boolean).join(' '));
            } else {index(false);search('');activate(row);}
          }}>
            {lists?<span className="cp-album"><Icon name="notes" size={21}/></span>:<span className="cp-number">
              {starting===row.title?<i className="cp-spinner"/>:now?'♫':i+1}</span>}
            <span><b>{row.title}</b><small>{row.artist || provider.name}</small></span>
            {row.duration && <time>{row.duration}</time>}
            {lists?<Icon name="out"/>:<TransportIcon name="play"/>}
          </button>
          {local && <Favorite item={row}/>}
          {!lists && <button className="cp-plus" aria-label={'В плейлист · '+row.title} title="Добавить в плейлист Chez"
            onClick={()=>add(recording(row,service.id))}><Icon name="plus"/></button>}
        </div>;
      })}
      {!matches.length && <div className="cp-empty" role="status">
        {!local && data.phase==='waiting'?<><i className="cp-spinner"/><b>{lists?'Загружаем плейлисты':'Загружаем треки'}</b><small>{provider.name}</small></>:
          auth?<><Icon name="notes" size={32}/><b>Войди в {provider.name}</b><small>После входа нажми «К плееру». Библиотека обновится автоматически.</small>
            <button className="cp-action" onClick={()=>browse()}>Войти</button></>:
          !local && data.phase==='error'?<><b>Не удалось открыть библиотеку</b><small>Проверь подключение и доступ к {provider.name}.</small>
            <button onClick={reload}>Попробовать снова</button></>:
          <><Icon name="disc" size={32}/><b>{term?'В загруженном списке нет совпадений':group==='history'&&!library.record?'История отключена':'Здесь пока пусто'}</b>
            {term && <button onClick={()=>choose('search',query)}>Найти в {provider.name}</button>}</>}
      </div>}
      {limit<matches.length && <button className="cp-more" onClick={next}>Показать ещё</button>}
      {!local && data.more && limit>=matches.length && <button className="cp-more" disabled={!indexing && data.busy}
        onClick={()=>data.stuck?data.loadMore():term?index(!indexing):next()}>{data.stuck?'Повторить загрузку':term?(indexing?'Остановить поиск':lists?'Искать в остальных плейлистах':'Искать в остальных треках'):data.busy?'Загружаем…':'Загрузить ещё'}</button>}
    </div>
  </>;
}
