import React, {useEffect, useRef, useState} from 'react';
import {listProfiles} from './assistantStore';
import {launchGame} from './gameSessions';
import avatar from '../chinazes.png';
import './remote.css';

const api = window.chinazes?.remote;
const empty = {chat:false,files:false,games:[]};
const accessKey='chinazes:remote-access-v1';
function savedAccess(apps) {
  try {
    const prefs=JSON.parse(localStorage.getItem(accessKey));
    const ids=new Set(Array.isArray(prefs?.games) ? prefs.games : []);
    return {chat:prefs?.chat===true,files:prefs?.files===true,
      games:apps.filter(g=>ids.has(g.id)).slice(0,60).map(({id,name})=>({id,name}))};
  } catch { return empty; }
}
const size = n => n<1024 ? n+' Б' : n<1048576 ? Math.ceil(n/1024)+' КБ' : (n/1048576).toFixed(1)+' МБ';

// The phone supplies only plain chat turns. Never route through desktop tools,
// saved conversation, screen context or the assistant's personal memory.
async function chat(turns,signal) {
  const {ai,chez} = window.chinazes;
  const [profiles,prefs,config,providers] = await Promise.all([listProfiles(),chez.preferences(),ai.getConfig(),ai.providers()]);
  const profile = profiles.find(p=>p.id==='chez') || {};
  if (signal.aborted || (!profile.provider && prefs.provider==='dot')) return null;
  const provider=profile.provider || config.provider;
  const model=(profile.provider ? profile.model : config.model) || providers[provider]?.defaultModel;
  if (!providers[provider] || !model) return null;
  const messages=[{role:'system',content:(prefs.prompt || 'Ты Чез.')+
    '\nТы отвечаешь в отдельном чате телефона. У тебя нет доступа к экрану, файлам и командам ПК.'},...turns];
  return new Promise(resolve=>{
    let answer='';
    const cancel=ai.chatStream({provider,model,messages,skipCompression:true},delta=>{answer+=delta;},result=>{
      resolve(result?.error ? null : {answer:answer.trim()});
    });
    signal.addEventListener('abort',()=>{cancel();resolve(null);},{once:true});
  });
}

export function RemoteBridge({ai}) {
  useEffect(()=>{
    const pending=new Map();
    const off=api?.onRequest(async ({id,type,value})=>{
      if (type==='cancel') return pending.get(id)?.abort();
      const controller=new AbortController();
      pending.set(id,controller);
      const {signal}=controller;
      let result=null;
      try {
        if (type==='chat' && ai) result=await chat(value,signal);
        if (type==='launch') {
          const {apps}=await window.chinazes.apps.list();
          if (!signal.aborted && apps.some(a=>a.id===value)) result={ok:await launchGame(value,signal)};
        }
      } catch { /* Keep provider and local errors on the PC. */ }
      finally {
        pending.delete(id);
        api.reply(id,result);
      }
    });
    return ()=>{off?.();pending.forEach(c=>c.abort());};
  },[ai]);
  return null;
}

function PhoneArt() {
  return <div className="remote-art" aria-hidden="true"><div>
    <img src={avatar} alt=""/><b>Chinazes</b><span>◂　Ⅱ　▸</span>
  </div></div>;
}

function Exchange({state,act,busy,label}) {
  const [url,setUrl]=useState('');
  const {inbox,outbox}=state;
  return <section className="cc-surface remote-exchange">
    <h3>Обмен · {label} · {state.ip}</h3>
    {inbox && <div className="remote-in">
      <small>С телефона {inbox.name && ' · '+size(inbox.size)}</small>
      <p>{inbox.name || inbox.url}</p>
      <div className="remote-actions">
        <button disabled={busy} className="cc-primary" onClick={()=>act('receive',{id:inbox.id})}>{inbox.name?'Сохранить как…':'Скопировать ссылку'}</button>
        <button disabled={busy} onClick={()=>act('discard',{id:inbox.id})}>Отклонить</button>
      </div>
    </div>}
    {outbox ? <div className="cc-line"><p>Доступно на телефоне · {outbox.name || outbox.url}</p>
      <button disabled={busy} onClick={()=>act('withdraw',{id:outbox.id})}>Убрать</button></div> :
    <><div className="cc-line"><input aria-label="Ссылка для телефона" placeholder="https://…" value={url} maxLength={3000} onChange={e=>setUrl(e.target.value)}/>
      <button disabled={busy || !url.trim()} onClick={async()=>{if(await act('share',{url:url.trim()}))setUrl('');}}>Передать ссылку</button></div>
      <div className="cc-line"><button disabled={busy} onClick={()=>act('pick')}>Выбрать файл</button><small>До 25 МБ за раз</small></div></>}
  </section>;
}
export default function Remote({ai,streamer}) {
  const [state,set]=useState(null);
  const [address,choose]=useState('');
  const [options,change]=useState(empty);
  const [apps,library]=useState(null);
  const [query,search]=useState('');
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  const [now,time]=useState(Date.now);
  const current=useRef(0);
  function apply(next) {
    time(Date.now());
    set(next);
    if (next.permissions) change(next.permissions);
  }
  useEffect(()=>{
    async function refresh() {
      const n=++current.current;
      try {
        const next=await api.admin({action:'status'});
        if (current.current===n) apply(next);
      } catch {warn('Перезапусти Chinazes для подключения телефона.');}
    }
    refresh();
    const off=api?.onChange(refresh);
    window.chinazes.apps.list().then(r=>library(r.apps || [])).catch(()=>{
      library([]);
      warn('Не удалось открыть библиотеку. Проверь список игр перед подключением.');
    });
    return ()=>{++current.current;off?.();};
  },[]);
  useEffect(()=>{
    if (apps && state?.phase==='off') change(savedAccess(apps));
  },[apps,state?.phase]);
  const connected=!!state?.devices?.length;
  useEffect(()=>{
    if (!connected) return;
    const timer=setInterval(async()=>{
      const n=current.current;
      const next=await api.admin({action:'status'}).catch(()=>null);
      if (next && n===current.current) apply(next);
    },5000);
    return ()=>clearInterval(timer);
  },[connected]);
  useEffect(()=>{
    if (!state?.expires) return;
    const timer=setInterval(()=>time(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[state?.expires]);
  async function act(action,args={}) {
    wait(true);warn('');
    try {
      const result=await api.admin({action,device:state?.device,...args});
      ++current.current;
      apply(result);
      if (result.error) warn(result.error);
      return !result.error;
    } catch {warn('Не удалось выполнить действие. Попробуй ещё раз.');}
    finally {wait(false);}
  }
  if (streamer) return <p>Пульт отключён на время стрима.</p>;
  if (!state || !apps) return <p>{error || 'Проверяю сеть…'}</p>;
  const {phase,networks,expires,ip,devices=[],device}=state;
  const active=devices.find(item=>item.device===device);
  const host=networks.some(n=>n.address===address) ? address : networks[0]?.address;
  const off=phase==='off';
  const left=Math.max(0, Math.ceil((expires-now)/1000));
  const clock=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
  const update=async patch=>{
    const next={...options,...patch};
    if (off) change(next);
    else if (!await act('configure',{options:next})) return;
    try {
      localStorage.setItem(accessKey,JSON.stringify({chat:next.chat,files:next.files,games:next.games.map(g=>g.id)}));
    } catch {warn('Не удалось сохранить разрешения на ПК.');}
  };
  const gameList=apps.filter(g=>g.name.toLowerCase().includes(query.toLowerCase()));
  return <div className="cc-form remote" data-phase={phase}>
    <section className="cc-surface remote-hero">
      <div>
        <b className="remote-caption">CHINAZES　/　REMOTE</b>
        <h2>{{off:'Телефон как пульт',starting:'Создаю подключение…',pair:'Отсканируй QR-код',pending:'Сверь код на телефоне',active:active?.online?'Пульт подключён':'Ожидаю связи'}[phase]}</h2>
        {off && <>
          <p>Подключи телефон к той же сети, что и ПК. Управляй музыкой и следи за нагрузкой компьютера.</p>
          {host ? <>
            <select aria-label="Сеть компьютера" disabled={busy} value={host} onChange={e=>choose(e.target.value)}>
              {networks.map(n=><option key={n.address} value={n.address}>{n.name} · {n.address}</option>)}
            </select>
            <button disabled={busy} className="cc-primary remote-start" onClick={()=>act('start',{address:host,options})}>{busy?'Создаю код…':'Показать QR-код'}</button>
          </> : <p>Нет локального IPv4-адреса. Подключи ПК к домашней сети и открой этот раздел снова.</p>}
        </>}
        {phase==='pair' && <><p>Открой камеру телефона и наведи на код. Ссылка действует ещё {clock}.</p><small>{state.origin}</small></>}
        {phase==='pending' && <><p>{ip} · Подтверди только при совпадении цифр. Осталось {clock}.</p>
          <strong className="remote-code">{state.code}</strong></>}
        {phase==='active' && <p>Сеанс без ограничения времени. При потере связи нажми «Переподключить» на телефоне.</p>}
        {!off && <div className="remote-actions">
          {phase==='pending' && <button className="cc-primary remote-approve" disabled={busy} onClick={()=>act('approve',{code:state.code})}>Код совпал</button>}
          {active && <button className="cc-primary remote-add" disabled={busy || devices.length>=8} onClick={()=>act('start',{address:new URL(state.origin).hostname,options})}>+ Устройство</button>}
          {phase==='pair' && <button disabled={busy} onClick={()=>act('reconnect')}>Обновить QR-код</button>}
          <button className={active?'remote-all':'remote-stop'} disabled={busy} onClick={()=>act(active?'stopAll':'stop')}>{phase==='pending'?'Отклонить':active?'Отключить все':'Отмена'}</button>
        </div>}
      </div>
      {phase==='pair' ? <img className="remote-qr" src={state.qr} alt="Одноразовый QR-код"/> : <PhoneArt/>}
    </section>
    {error && <p role="alert">{error}</p>}
    {phase==='pair' && <div><p>Локальный сертификат HTTPS подписан самим приложением. Если браузер покажет предупреждение, сверь адрес и отпечаток SHA-256 перед переходом.</p><small className="remote-hash">{state.fingerprint}</small></div>}
    {devices.length>0 && <section className="cc-surface remote-devices">
      <div className="cc-line"><h3>Устройства · {devices.length}</h3><small>На связи · {devices.filter(item=>item.online).length}</small></div>
      {devices.map(item=><button key={item.device} className="remote-device" disabled={busy || phase!=='active'}
        aria-pressed={item.device===device} onClick={()=>act('select',{device:item.device})}>
        <span><b>{item.label} · {item.ip}</b><small>С {new Date(item.since).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}{item.inbox?' · Входящая передача':''}</small></span>
        <span data-online={item.online}>{item.online?'На связи':'Нет связи'}</span>
      </button>)}
      {active && <div className="remote-actions">
        <button className="remote-renew" disabled={busy} onClick={()=>act('reconnect')}>Переподключить</button>
        <button className="remote-stop" disabled={busy} onClick={()=>act('stop')}>Отключить</button>
      </div>}
      {active && <small>Переподключение с ПК завершит выбранный сеанс и выдаст новый QR-код. Другие устройства останутся на связи.</small>}
    </section>}
    {active && options.files && <Exchange key={device} state={state} act={act} busy={busy} label={active.label}/>}
    <section className="cc-surface remote-access">
      <div className="cc-line"><h3>Разрешения</h3>
        <button disabled={busy || (!options.chat && !options.files && !options.games.length)} onClick={()=>update(empty)}>Сбросить</button></div>
      <small>Настройки сохраняются на этом ПК для всех подтверждённых устройств. Музыка и нагрузка ПК доступны после привязки.</small>
      {ai && <label className="cc-line"><span>Чат с Чез<small>Модель и системный промпт Чез, без истории и памяти с ПК. Облачный провайдер может брать плату. Dot не поддерживается.</small></span>
        <input type="checkbox" aria-label="Разрешить чат" disabled={busy} checked={options.chat} onChange={e=>update({chat:e.target.checked})}/></label>}
      <label className="cc-line"><span>Файлы и ссылки<small>В обе стороны. Приём на ПК только вручную.</small></span>
        <input type="checkbox" aria-label="Разрешить обмен" disabled={busy} checked={options.files} onChange={e=>update({files:e.target.checked})}/></label>
      <details><summary>Запуск игр · {options.games.length} из {apps.length}</summary>
        {apps.length ? <>
          <small>Телефон сможет запускать только отмеченные игры и приложения. До 60 за сеанс.</small>
          <input aria-label="Поиск в библиотеке" placeholder="Найти игру" value={query} onChange={e=>search(e.target.value)}/>
          <div className="remote-games">{gameList.map(({id,name})=>{
            const checked=options.games.some(g=>g.id===id);
            return <label key={id} className="cc-line"><span>{name}</span>
              <input type="checkbox" disabled={busy || (!checked && options.games.length>=60)} checked={checked}
                onChange={()=>update({games:checked ? options.games.filter(g=>g.id!==id) : [...options.games,{id,name}]})}/></label>;
          })}{!gameList.length && <small>Совпадений нет</small>}</div>
        </> : <small>Сначала добавь игры в библиотеку Chinazes.</small>}
      </details>
    </section>
    <small>Используй доверенную домашнюю сеть. Для нового подключения понадобится новый код. При отключении чат и непринятые файлы удаляются из пульта.</small>
  </div>;
}
