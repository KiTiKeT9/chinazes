'use strict';
(() => {
  const by = id => document.getElementById(id);
  const all = selector => document.querySelectorAll(selector);
  const text = (id,value) => {by(id).textContent=value;};
  const show = (id,visible) => {by(id).hidden=!visible;};
  const format = seconds => {
    const s=Math.floor(Math.max(seconds || 0,0));
    return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  };
  const ticket = location.hash.slice(1);
  history.replaceState(null,'','/');
  let token, timer, toastTimer, generation=0, offlineSince=0;
  try {token=sessionStorage.getItem('remote');} catch { /* Private tab with storage disabled. */ }
  let state, track, picked, activity=0, sending=false, asking=false;
  const seen={};
  function changed(name, data) {
    const key=JSON.stringify(data);
    if (seen[name]===key) return false;
    seen[name]=key;
    return true;
  }
  function toast(message) {
    clearTimeout(toastTimer);
    text('toast',message);
    show('toast',true);
    toastTimer=setTimeout(()=>show('toast',false),3600);
  }
  function closed(message) {
    clearTimeout(timer);
    generation++;
    token=null;
    try {sessionStorage.removeItem('remote');} catch {}
    state=track=null;
    by('connected')?.remove();
    show('leave',false);
    show('gate',true);
    show('retry',false);
    text('status',message);
    text('code','');
    text('hint','Открой «Управление → Телефон» на ПК и отсканируй новый QR-код.');
  }
  async function request(path, data={}, file) {
    const headers={'Content-Type':file?'application/octet-stream':'application/json'};
    if (token) headers.Authorization='Bearer '+token;
    if (file) headers['X-File-Name']=encodeURIComponent(file.name.slice(0,180));
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),['/state','/pair','/disconnect'].includes(path)?6500:130000);
    try {
      const result=await fetch(path,{method:'POST',headers,body:file || JSON.stringify(data),signal:controller.signal,
        cache:'no-store',redirect:'error',credentials:'omit'});
      if (result.status===401) {
        closed('Нужна новая привязка');
        throw Error('Код истёк или уже использован');
      }
      if (result.ok && path==='/download') return await result.blob();
      const json=await result.json();
      if (!result.ok) throw Error(json.error);
      return json;
    } catch (err) {
      if (err.name==='AbortError' || err instanceof TypeError) throw Error('Нет связи с компьютером');
      throw err;
    } finally {clearTimeout(timeout);}
  }
  async function act(path,data,file) {
    if (!token) return;
    try {return await request(path,data,file);}
    catch (err) {toast(err.message);}
    finally {if (token) poll();}
  }
  function gate(code) {
    show('connected',false);show('gate',true);show('leave',true);
    text('status','Сверь код с компьютером');
    text('code',code);
    text('hint','Если цифры совпадают, нажми «Код совпал» на ПК.');
  }
  async function poll() {
    if (!token) return;
    clearTimeout(timer);
    const n=++generation;
    try {
      const next=await request('/state');
      if (generation!==n) return;
      offlineSince=0;
      show('retry',false);
      if (next.phase==='pending') gate(next.code);
      else {
        state=next;
        show('gate',false);show('leave',true);show('connected',true);
        render();
      }
    } catch {
      if (generation!==n || !token) return;
      if (!offlineSince) offlineSince=Date.now();
      show('connected',false);show('gate',true);show('retry',true);
      text('status','Связь прервана');text('code','');
      text('hint','Проверь сеть и пульт на ПК. Если сеанс завершён, отсканируй новый QR-код.');
    } finally {
      if (n===generation && token) timer=setTimeout(poll,document.hidden?12000:offlineSince?5000:1500);
    }
  }

  function renderMusic() {
    const list=state.sources;
    track=list.find(s=>s.key===picked) || list.find(s=>s.active&&!s.paused&&!s.muted) ||
      list.find(s=>!s.paused&&!s.muted) || list.find(s=>s.active) || list[0];
    show('player',track); show('empty',!track);
    if (!track) return;
    if (changed('sources',list.map(s=>[s.key,s.name,s.paused,s.muted]))) {
      by('source').replaceChildren(...list.map(s=>new Option(s.name+' · '+(s.paused?'Пауза':s.muted?'Без звука':'Играет'),s.key)));
    }
    by('source').value=track.key;
    text('song',track.title||track.name);text('artist',track.artist||'');
    show('muted',track.muted);
    const toggle=by('toggle');
    toggle.setAttribute('aria-label',track.paused?'Воспроизвести':'Пауза');
    toggle.querySelector('use').setAttribute('href',track.paused?'#play':'#pause');
    if (Date.now()<activity) return;
    const seek=by('seek');
    seek.disabled=!(track.duration>0);
    seek.max=track.duration||1; seek.value=track.currentTime || 0;
    text('elapsed',format(track.currentTime));
    text('duration',track.duration?format(track.duration):'Эфир');
    const level=Math.round((track.volume??1)*100);
    by('volume').value=level;
    text('level',level+'%');
    by('mute').setAttribute('aria-label',level?'Выключить звук':'Вернуть звук');
    by('mute').querySelector('use').setAttribute('href',level?'#sound':'#quiet');
  }
  function control(action,args={}) {
    if (!track) return;
    return act('/player',{key:track.key,action,...args});
  }
  by('source').onchange=e=>{picked=e.target.value;activity=0;renderMusic();};
  for (const id of ['prev','next']) by(id).onclick=()=>control(id);
  by('toggle').onclick=()=>control(track.paused?'play':'pause');
  by('mute').onclick=()=>control('volume',{value:track.volume===0?track.restoreVolume || .5:0});
  for (const id of ['seek','volume']) {
    const range=by(id);
    let key;
    range.onpointerdown=()=>{key=track?.key;activity=Infinity;};
    range.onpointercancel=range.onpointerup=()=>{activity=Date.now()+900;};
    range.oninput=()=>{
      activity=Date.now()+1600;
      if (id==='seek') text('elapsed',format(range.value));
      else text('level',range.value+'%');
    };
    range.onchange=()=>{
      activity=Date.now()+900;
      if (!key || key===track?.key) control(id,id==='seek'?{time:+range.value}:{value:range.value/100});
      key=null;
    };
  }
  function access(id,enabled) {
    by(id).querySelector('.blocked').hidden=enabled;
    by(id).querySelector('.allowed').hidden=!enabled;
  }
  function render() {
    renderMusic();
    access('chat',state.chat);access('exchange',state.files);
    if (changed('turns',state.turns)) {
      by('turns').replaceChildren(...state.turns.map(turn=>{
        const node=document.createElement('p');
        node.className=turn.role;
        node.textContent=turn.content;
        return node;
      }));
      show('intro',!state.turns.length);
      if (!by('chat').hidden) by('ask').scrollIntoView({block:'end'});
    }
    show('thinking',state.thinking);
    by('ask').querySelector('button').disabled=asking||state.thinking;
    show('waiting',state.waiting);
    show('share',!state.waiting);show('upload',!state.waiting);
    const item=state.outbox;
    if (changed('item',item)) {
      show('from',item);
      if (item) {
        text('filename',item.url || item.name+' · '+Math.ceil(item.size/1024)+' КБ');
        show('download',!item.url);show('open',item.url);
        if (item.url) by('open').href=item.url;
      } else {text('filename','');by('open').removeAttribute('href');}
    }
    if (changed('games',state.games)) {
      show('no-games',!state.games.length);
      by('library').replaceChildren(...state.games.map(game=>{
        const button=document.createElement('button');
        button.textContent=game.name;
        button.onclick=async()=>{
          if (!confirm('Запустить «'+game.name+'» на компьютере?')) return;
          button.disabled=true;
          if (await act('/launch',{key:game.key})) toast('Команда запуска отправлена');
          button.disabled=false;
        };
        return button;
      }));
    }
    const {cpu,total,used}=state.stats;
    const ram=Math.round(100*used/total);
    const gb=n=>(n/1073741824).toFixed(1).replace('.',',');
    text('cpu',cpu==null?'…':cpu+'%');
    text('ram',ram+'%');
    text('memory',gb(used)+' из '+gb(total)+' ГБ');
    by('cpu').nextElementSibling.value=cpu || 0;
    by('ram').nextElementSibling.value=ram;
  }
  by('ask').onsubmit=async e=>{
    e.preventDefault();
    const field=by('question'), message=field.value.trim();
    if (!message || asking) return;
    asking=true;
    field.value='';
    by('ask').querySelector('button').disabled=true;
    show('thinking',true);show('intro',false);
    if (!await act('/chat',{text:message}) && !field.value) field.value=message;
    asking=false;
  };
  async function transfer(path,data,file) {
    if (sending) return;
    sending=true;
    try {
      if (await act(path,data,file)) {
        by('url').value='';
        toast('Передано на ПК');
      }
    } finally {sending=false;}
  }
  by('share').onsubmit=e=>{
    e.preventDefault();
    transfer('/link',{url:by('url').value.trim()});
  };
  by('upload').onclick=()=>by('file').click();
  by('file').onchange=e=>{
    const file=e.target.files[0];
    e.target.value='';
    if (!file) return;
    if (file.size>25*1024*1024) return toast('Выбери файл до 25 МБ');
    transfer('/file',{},file);
  };
  by('download').onclick=async()=>{
    const {id,name}=state.outbox;
    const data=await act('/download',{id});
    if (!data) return;
    const anchor=document.createElement('a');
    anchor.href=URL.createObjectURL(data);
    anchor.download=name;
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
  };
  for (const button of all('nav button')) button.onclick=()=>{
    for (const b of all('nav button')) {
      b.setAttribute('aria-pressed',String(b===button));
      show(b.dataset.page,b===button);
    }
    scrollTo(0,0);
    if (button.dataset.page==='chat') by('ask').scrollIntoView({block:'end'});
  };
  by('leave').onclick=async()=>{
    try {await request('/disconnect');} catch { /* Local sign-out also works offline. */ }
    closed('Телефон отключён');
  };
  by('reconnect').onclick=by('retry').onclick=async()=>{
    if (ticket&&!token) return start();
    await poll();
    if (token && !offlineSince) toast('Связь восстановлена');
  };
  window.addEventListener('online',()=>{if (token) poll();});
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) poll();});
  async function start() {
    if (ticket) {
      try {
        const session=await request('/pair',{ticket});
        token=session.token;
        try {sessionStorage.setItem('remote',token);} catch {toast('После перезагрузки понадобится новый QR-код');}
        gate(session.code);
      } catch (err) {
        if (by('connected')) {
          text('status',err.message);
          show('retry',true);
        }
        return;
      }
    }
    if (token) poll();
    else closed('Подключи телефон');
  }
  start();
})();
