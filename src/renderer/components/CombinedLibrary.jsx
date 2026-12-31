import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BrandIcon} from './Icons.jsx';
import {TransportIcon} from './PlayerTools.jsx';
import {originalService} from '../accounts.mjs';
import {providers} from '../chez-player.mjs';
import {changeLists,colors,hasTrack,normalize,playlistKey,recording,restoreLists,titleMatch} from '../chez-playlists.mjs';
import {read} from '../hub.js';
import './combined-library.css';

export const overview=(kind='tracks')=>({kind,filter:'',query:'',remote:''});
const provider=id=>providers.find(p=>p.id===originalService(id));
const tabs={tracks:'Треки',lists:'Плейлисты',mixes:'Плейлисты Chez'};

export function useChezLists() {
  const [lists,setLists]=useState(()=>restoreLists(read(playlistKey,[])));
  const [editor,edit]=useState(null);
  const [error,warn]=useState('');
  function commit(action) {
    try {
      const next=changeLists(lists,action);
      localStorage.setItem(playlistKey,JSON.stringify(next));
      setLists(next);warn('');edit(null);
      return true;
    } catch(e) {warn(e.name==='Error'?e.message:'Не удалось сохранить плейлист на компьютере.');return false;}
  }
  const open=data=>{warn('');edit(data);};
  return {lists,editor,error,commit,open,add:track=>open({type:lists.length?'add':'create',track})};
}

function Sleeve({list,Icon}) {
  return <span className="cl-cover" aria-hidden="true" style={{'--tone':list.color}}>
    <Icon name="disc" size={31}/><i>✦</i>
  </span>;
}

export function ListEditor({store,Icon,deleted}) {
  const {editor:{type,list,track},lists,error,commit,open}=store;
  const ref=useRef(null);
  const [name,rename]=useState(list?.name || '');
  const [color,tint]=useState(list?.color || colors[lists.length%colors.length]);
  const close=()=>open(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    if(type==='create' || type==='rename')dialog.querySelector('input')?.focus();
    return ()=>dialog.close();
  },[type]);
  const deleting=type==='delete';
  return <dialog className="cl-editor" ref={ref} aria-labelledby="cl-editor-title"
    onClick={e=>{if(e.target===ref.current)close();}}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();close();}}}
    onCancel={e=>{e.preventDefault();close();}}>
    <div>
      <header><b id="cl-editor-title">{{add:'В плейлист Chez',create:'Новый плейлист',rename:'Изменить плейлист',delete:'Удалить плейлист?'}[type]}</b>
        <button onClick={close} aria-label="Отмена"><Icon name="close"/></button></header>
      {track && <div className="cl-target"><Mark id={track.account}/><span><b>{track.title}</b><small>{track.artist}</small></span></div>}
      {type==='add'?<>
        <button className="cl-create" onClick={()=>open({type:'create',track})}><Icon name="plus"/>Новый плейлист</button>
        <div className="cl-pick">{lists.map(p=>{
          const added=hasTrack(p,track);
          return <button key={p.id} disabled={added} onClick={()=>commit({type,id:p.id,track})}>
            <Sleeve list={p} Icon={Icon}/><span><b>{p.name}</b><small>{added?'Уже добавлен':'Треков · '+p.tracks.length}</small></span><Icon name={added?'check':'plus'}/>
          </button>;
        })}</div>
      </>:<form onSubmit={e=>{
        e.preventDefault();
        if(commit({type,id:list?.id,name,color,track}) && deleting)deleted(list.id);
      }}>
        {deleting?<p>«{list.name}» исчезнет из Chez Player. В музыкальных сервисах всё останется на месте.</p>:<>
          <div className="cl-name"><Sleeve list={{color}} Icon={Icon}/>
            <input required maxLength="60" placeholder="Название плейлиста" aria-label="Название плейлиста" value={name} onChange={e=>rename(e.target.value)}/></div>
          <div className="cl-tones">{colors.map((tone,i)=><button type="button" key={tone} style={{background:tone}}
            aria-label={['Коралл','Сирень','Мята','Роза','Мёд','Небо'][i]} aria-pressed={tone===color} onClick={()=>tint(tone)}>
            {tone===color && <Icon name="check" size={16}/>}</button>)}</div>
          <small>Плейлист сохранится на этом компьютере. Добавляй треки из разных сервисов кнопкой «+».</small>
        </>}
        <button type="submit" className="cp-action" disabled={!deleting && !name.trim()}>
          {deleting?'Удалить':type==='rename'?'Сохранить':track?'Создать и добавить':'Создать'}</button>
      </form>}
      {error && <small role="alert">{error}</small>}
    </div>
  </dialog>;
}

function Mark({id}) {
  const p=provider(id);
  return <span className="cl-mark" style={{'--tone':p.color}} title={p.name}><BrandIcon id={p.id} width={19} height={19}/></span>;
}
function Title({row,account}) {
  return <span className="cl-info"><b title={row.title}>{row.title}</b>
    <small>{[row.artist,account?.label].filter(Boolean).join(' · ') || provider(account?.id || row.account)?.name}</small>
  </span>;
}
function Mixes({store,hub,go,Icon,play,accounts,active,model}) {
  const {lists,open,commit}=store;
  const list=lists.find(p=>p.id===hub.mix);
  const edit=(p,type)=><button key={type} className="cl-edit" title={type==='delete'?'Удалить плейлист':'Изменить плейлист'}
    aria-label={(type==='delete'?'Удалить · ':'Изменить · ')+p.name}
    onClick={()=>open({type,list:p})}><Icon name={type==='delete'?'trash':'edit'} size={16}/></button>;
  if(!list) return <>
    <div className="cl-heading"><b>Мои плейлисты · {lists.length}</b>
      <button className="cl-create" onClick={()=>open({type:'create'})}><Icon name="plus"/>Создать</button></div>
    <div className="cp-list">{lists.map(p=><div className="cp-row cl-mix" key={p.id}>
      <button onClick={()=>go({...overview('mix'),mix:p.id})}><Sleeve list={p} Icon={Icon}/>
        <span><b>{p.name}</b><small>Треков · {p.tracks.length}</small></span>
        {[...new Set(p.tracks.map(t=>originalService(t.account)))].map(base=><Mark id={base} key={base}/>)}
      </button>{edit(p,'rename')}{edit(p,'delete')}
    </div>)}
      {!lists.length && <div className="cp-empty"><Sleeve list={{color:colors[0]}} Icon={Icon}/>
        <b>Музыка из разных сервисов</b><small>Создай плейлист или нажми «+» рядом с треком. Здесь можно собрать вместе VK, Spotify, Яндекс Музыку и YouTube Music.</small></div>}
    </div>
  </>;
  return <>
    <div className="cl-heading cl-detail">
      <button onClick={()=>go(overview('mixes'))} aria-label="К плейлистам Chez"><Icon name="back"/></button>
      <Sleeve list={list} Icon={Icon}/><span><b>{list.name}</b><small>Треков · {list.tracks.length}</small></span>
      <button className="cl-create" disabled={!list.tracks.length || !!model.starting} onClick={()=>play(list,0)}><TransportIcon name="play"/>Слушать</button>
      {edit(list,'rename')}{edit(list,'delete')}
    </div>
    <div className="cp-list">{list.tracks.map((row,index)=>{
      const account=accounts.find(a=>a.id===row.account);
      const now=active?.id===row.account && titleMatch(row,active.state);
      const change=(type,to)=>commit({type,id:list.id,index,to});
      return <div className="cp-row cl-entry" key={index} aria-current={now}>
        <button disabled={!!model.starting || !account} onClick={()=>play(list,index)}>
          <Mark id={row.account}/>{account?<Title row={row} account={account}/>:<span><b>{row.title}</b><small>Аккаунт удалён</small></span>}
          {model.starting===row.title?<i className="cp-spinner"/>:<TransportIcon name="play"/>}
        </button>
        <button disabled={!index} aria-label={'Выше · '+row.title} onClick={()=>change('move',index-1)}><Icon name="up" size={16}/></button>
        <button disabled={index===list.tracks.length-1} aria-label={'Ниже · '+row.title} onClick={()=>change('move',index+1)}><Icon name="down" size={16}/></button>
        <button aria-label={'Убрать · '+row.title} title="Убрать из плейлиста" onClick={()=>change('remove')}><Icon name="close" size={16}/></button>
      </div>;
    })}{!list.tracks.length && <div className="cp-empty"><Icon name="notes" size={34}/>
      <b>Добавь первый трек</b><small>Нажми «+» напротив нужной песни и выбери этот плейлист.</small>
      <button className="cp-action" onClick={()=>go(overview())}>К трекам</button></div>}</div>
  </>;
}

export function CombinedLibrary({hub,go,store,accounts,selected,active,model,Icon,play}) {
  const [limit,expand]=useState(55);
  const {catalog,starting,matches}=model;
  const {kind,query,filter,remote}=hub;
  const mixes=kind==='mixes' || kind==='mix';
  const list=kind==='lists',album=kind==='playlist';
  const term=normalize(query);
  const result=kind==='search';
  function filterBy(id) {
    const local=result && hub.scope && id!==hub.scope;
    go({...(local?overview():hub),query,filter:id});
  }
  const wait=catalog.some(s=>s.phase==='waiting'||s.busy);
  const more=catalog.some(s=>s.more);
  const tab=mixes?'mixes':album?'lists':result?'tracks':kind;
  useEffect(()=>{expand(55);},[query,filter,kind,remote]);
  function next(){
    if(limit<matches.length)expand(i=>i+80);
    else catalog.filter(s=>s.more && !s.busy).forEach(s=>s.loadMore());
  }
  function submit(e){
    e.preventDefault();
    if(!term)return;
    if(result && remote===query)model.refresh();
    else go({...hub,kind:'search',remote:query,scope:filter});
  }
  return <>
    <div className="cp-collection cl-tabs">{Object.entries(tabs).map(([key,title])=>
      <button key={key} aria-pressed={key===tab} data-overview={key} onClick={()=>go(overview(key))}>{title}</button>)}</div>
    {mixes?<Mixes {...{store,hub,go,Icon,play,accounts,active,model}}/>:<>
      <div className="cp-lib-tools">
        <form className="cp-search" onSubmit={submit}>
          <Icon name="search"/><input type="search" aria-label="Поиск по медиатеке" maxLength="180" value={query}
            placeholder={album?'В плейлисте':list?'Плейлист':'Трек или артист'}
            onChange={e=>{const text=e.target.value;go(result&&!text?{...overview(),filter}:{...hub,query:text});}}/>
          <button type="submit" disabled={!term} title={filter?'Найти треки в сервисе':'Найти треки во всех сервисах'} aria-label="Искать в каталогах"><Icon name="out"/></button>
        </form>
        {!album && <select aria-label="Фильтр сервисов" value={filter} onChange={e=>filterBy(e.target.value)}>
          <option value="">Все сервисы</option>
          {selected.map(a=><option key={a.id} value={a.id}>{provider(a.id).name}{a.label?' · '+a.label:''}</option>)}
        </select>}
        {!album && <button title="Обновить" aria-label="Обновить медиатеку" onClick={()=>model.refresh()}><Icon name="reload"/></button>}
      </div>
      {term && !album && !list && (!result || query!==remote) && <button className="cl-search-all" onClick={submit}>
        <Icon name="search" size={15}/>{filter?'Искать в каталоге сервиса':'Искать во всех каталогах'} · Enter</button>}
      <div className="cl-sources">
        {(album || result) && <button aria-label="Назад к общей медиатеке" onClick={()=>go(overview(album?'lists':'tracks'))}><Icon name="back"/></button>}
        {album && <b>{hub.title}</b>}
        {catalog.map(s=>{
          const auth=s.phase==='auth',error=s.phase==='error';
          const name=provider(s.id).name;
          const action=auth?'Войти':error?'Повторить':s.phase==='empty'?'Нет записей':String(s.rows.length)+(s.more?'+':'');
          return <button key={s.id} data-source={s.id} title={name+' · '+action} aria-label={name+' · '+action}
            disabled={!s.page || album && !auth} aria-pressed={filter===s.id}
            onClick={()=>auth?model.browse(s.page.token):error?model.refresh(s.id):filterBy(filter?'':s.id)}>
            <Mark id={s.id}/>{s.phase==='waiting'||s.busy?<i className="cp-spinner"/>:action}
          </button>;
        })}
      </div>
      <div className="cp-list" key={kind+filter+query} onScroll={e=>{
        const box=e.currentTarget;
        if(box.scrollHeight-box.scrollTop-box.clientHeight<90)next();
      }}>
        {matches.slice(0,limit).map(({row,source},i)=>{
          const now=!list && source.id===active?.id && titleMatch(row,active.state);
          return <div className="cp-row cl-row" key={i} data-origin={source.id} aria-current={now}>
            <button disabled={!!starting} onClick={()=>model.activate(row,source.page)}>
              <Mark id={source.id}/><Title row={row} account={accounts.find(a=>a.id===source.id)}/>
              {row.duration && <time>{row.duration}</time>}
              {starting===row.title?<i className="cp-spinner"/>:list?<Icon name="out"/>:<TransportIcon name="play"/>}
            </button>
            {!list && <button className="cp-plus" title="В плейлист Chez" aria-label={'В плейлист · '+row.title}
              onClick={()=>store.add(recording(row,source.id))}><Icon name="plus"/></button>}
          </div>;
        })}
        {!matches.length && <div className="cp-empty" role="status">
          {wait?<><i className="cp-spinner"/><b>Собираем музыку</b></>:<><Icon name="disc" size={34}/><b>{term?'Совпадений пока нет':'Нет доступных записей'}</b>
            <small>{catalog.some(s=>s.phase==='auth')?'Нажми «Войти» рядом с нужным сервисом.':'Проверь выбранный сервис или обнови список.'}</small></>}
        </div>}
        {(more || matches.length>limit) && <button className="cp-more" onClick={next}>Загрузить ещё</button>}
      </div>
    </>}
  </>;
}
