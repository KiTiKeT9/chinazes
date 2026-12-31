const assert=require('node:assert/strict');
const wait=require('node:timers/promises').setTimeout;

module.exports=async({win,run,click,guest,check,capture,q,vk,play})=>{
  const web=id=>'.cp webview[data-player="'+id+'"][data-kind=tracks]';
  const group=name=>click('.cp [data-group="'+name+'"]');
  const head=q('.cp-row b')+'?.innerText';
  const v=web('vk');
  const tab=id=>click('.cp [data-provider="'+id+'"]');
  const tool=id=>click('.cp [data-tool="'+id+'"]');
  async function ready(selector){
    await check('!!'+q(selector),true);
    await check(q(selector)+'.isLoading()',false);
    await check(q(selector)+'.executeJavaScript("document.title")','Local fixture');
  }
  const set=(selector,value)=>run('(()=>{const el='+q(selector)+';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()');
  const media=play.replace("const m=document.querySelector('video');",`
    const m=window.track=new Audio();
    window.filters=[];
    const filter=AudioContext.prototype.createBiquadFilter;
    AudioContext.prototype.createBiquadFilter=function(){const b=filter.call(this);filters.push(b);return b};
    navigator.mediaSession.metadata=new MediaMetadata({title:'Полярная ночь',artist:'Тестовая дорожка'});
    navigator.mediaSession.setActionHandler('nexttrack',()=>window.skipped=1);
  `);
  await click('[aria-label="VK"]');
  await ready(vk);
  // The VK tab signs in on mobile. Its cookie is scoped to the parent
  // domain, but per-origin storage must stay separate on desktop.
  await guest(vk,'document.cookie="login-test=session-A; Domain=vk.com; Path=/; Secure";localStorage.setItem("login-test","mobile")');
  const stage=()=>require('./player-stage-scenarios.cjs')({win,run,click,guest,check,capture,q,media,tool,ready,v,file,tab});
  const vkLyrics=()=>require('./vk-lyrics-scenarios.cjs')({run,click,guest,check,capture,q,media,tool,ready,v,tab});
  if(process.argv.includes('--lyrics-only'))return vkLyrics();
  if(process.argv.includes('--stage-only'))return stage();
  await click('.dock-player');
  await check(q('.cp')+'?.open',true);
  await check('document.querySelectorAll(".cp webview").length',2);
  await check(head,'Полярная ночь',6500);
  await check(q('.cp-lib-status small')+'?.textContent','100 из 105');
  await check('!!'+q('.cp-nav'),false);
  // An invisible BrowserWindow advances compositor animations on capture.
  // Finish the finite entrance transition before saving the preview.
  const settle=()=>run('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())');
  await settle();
  await capture('player');
  await ready(v);
  assert.equal(await guest(v,'location.hostname'),'vk.com');
  assert.equal(await guest(v,'localStorage.getItem("login-test")'),null);
  assert.equal(await guest(v,'document.cookie.includes("login-test=session-A")'),true);
  const wc=await run(q(v)+'.getWebContentsId()');
  await set('.cp-search input','Запись 105');
  await click('.cp-more');
  await check(head,'Запись 105',5000);
  await set('.cp-search input','');
  await click('.cp-row button');
  assert.equal(await guest(v,'window.selectedTrack'),1);
  await guest(v,media);
  await check(q('.cp h2')+'?.textContent','Полярная ночь');
  await group('lists');
  await check(head,'Вечерний город');
  await settle();
  await capture('player-lists');
  await click('.cp-row button');
  await check(head,'Трек из подборки');
  assert.equal(await guest(v,'track.paused'),false);
  await click('.cp [aria-label="Назад к библиотеке"]');
  await check(head,'Вечерний город');
  await group('tracks');
  await check(head,'Полярная ночь');
  await check('!!'+q('.cp-nav'),false);
  const escape=()=>run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
  const fits=()=>check('(()=>{const p=document.querySelector(".cp");return p.offsetWidth===innerWidth&&p.offsetHeight===innerHeight&&p.scrollWidth<=innerWidth&&p.scrollHeight<=innerHeight})()',true);
  await click('.cp-expand');
  await check('!!'+q('.cp.cp-full'),true);
  await wait(260);
  assert.equal(win.isFullScreen(),true);
  await fits();
  await settle();
  await capture('player-full');
  await escape();
  await check('!!'+q('.cp.cp-full'),false);
  await check(q('.cp')+'.open',true);
  await wait(260);
  assert.equal(win.isFullScreen(),false);
  assert.equal(await run(q(v)+'.getWebContentsId()'),wc);
  assert.equal(await guest(v,'track.paused'),false);
  assert.equal(await run('document.querySelector(".cp-panel").textContent.includes("private")'),false);
  await click('.cp-caption .ml-heart');
  await check(q('.cp-caption .ml-heart')+'.getAttribute("aria-pressed")','true');
  await tool('eq');
  await click('.cp-presets button:nth-child(2)');
  await check(q('.cp-eq small')+'?.innerText.includes("обрабатывается")',true);
  await wait(170);
  assert.deepEqual(await guest(v,'filters.map(f=>Math.round(f.gain.value))'),[6,5,3,1,0,0,0,1,1]);
  await settle();
  await capture('player-eq');
  await set('.cp-bands input','-5');
  await wait(250);
  assert.equal(await guest(v,'Math.round(filters[0].gain.value)'),-5);
  await click('.cp-eq [role=switch]');
  await wait(250);
  assert.equal(await guest(v,'filters.every(f=>Math.abs(f.gain.value)<.01)'),true);
  await click('.cp-eq [role=switch]');
  await set('.cp .player-volume input','.37');
  await check(q(v)+'.executeJavaScript("Math.round(track.volume*100)")',37);
  await click('.cp [data-action=next]');
  assert.equal(await guest(v,'window.skipped'),1);
  await click('.cp [data-action=pause]');
  await check(q(v)+'.executeJavaScript("track.paused")',true);
  await check('!!'+q('.cp [data-action=play]'),true);
  // Advance only the isolated preload clock in this temporary guest.
  const fixture=require('electron').webContents.fromId(wc);
  await fixture.executeJavaScriptInIsolatedWorld(999,[{code:
    'const clock=Date.now; Date.now=()=>clock()+360000; true'
  }]);
  await run(q(v)+'.send("chinazes:media-refresh")');
  await wait(240);
  assert.equal(await run('!!'+q('.cp [data-action=play]')),true);
  await fixture.executeJavaScriptInIsolatedWorld(999,[{code:'Date.now=clock;true'}]);
  await run(`(()=>{
    const original=window.fetch;
    window.lookups=[];
    window.fetch=async(url,options)=>{
      if (!String(url).startsWith('https://lrclib.net/api/search?')) return original(url,options);
      const params=new URL(url).searchParams;
      window.lookups.push([Object.fromEntries(params),options.credentials,options.referrerPolicy]);
      return Response.json([{trackName:'Полярная ночь',artistName:'Тестовая дорожка',duration:30,
        syncedLyrics:'[00:00.00]Начало теста\\n[00:09.00]Тестовая метка'}]);
    };
  })()`);
  await guest(v,`document.body.insertAdjacentHTML('afterbegin','<div style="pointer-events:none" data-testid="MusicTrackActionSheet"><button data-testid="OpenLyrics" onclick="window.wrong=true">Текст</button></div>')`);
  await tool('words');
  const native=()=>check('!!'+q('.cp-native webview:is([data-words-painted],:not([data-player^=vk]))'),true,4500);
  await native();
  assert.equal(await guest(v,'window.opened && !window.wrong && window.targetRow===0'),true);
  assert.equal(await guest(v,'!!document.querySelector("[data-chez-words]")'),true);
  assert.equal(await run('document.querySelector(".cp").textContent.includes("Вторая метка")'),false);
  const aligned=()=>check('(()=>{const a=document.querySelector(".cp-native").getBoundingClientRect(),b=document.querySelector(".cp-words-slot").getBoundingClientRect();return b.width>200&&b.height>80&&["x","y","width","height"].every(k=>Math.abs(a[k]-b[k])<2)})()',true);
  await aligned();
  await check('!!'+q('.cp-nav'),false);
  await settle();await capture('player-words');
  await click('.cp-expand');await fits();await aligned();
  await click('.cp-expand');await aligned();
  await guest(v,'navigator.mediaSession.metadata=new MediaMetadata({title:"Горизонт",artist:"Тестовая дорожка"});true');
  await run(q(v)+'.send("chinazes:media-refresh")');
  await check(q('.cp h2')+'?.textContent','Горизонт');
  await check('!!'+q('.cp-native'),false);
  await check(q('.cp-empty b')+'?.innerText','Текст недоступен',4500);
  await guest(v,'navigator.mediaSession.metadata=new MediaMetadata({title:"Полярная ночь",artist:"Тестовая дорожка"});true');
  await run(q(v)+'.send("chinazes:media-refresh")');
  await native();
  await guest(v,'document.querySelector("[data-chez-words]").remove();window.noWords=true');
  await check(q('.cp-empty b')+'?.innerText','Текст недоступен',4200);
  assert.equal(await run('window.lookups.length'),0);
  await settle();await capture('player-lookup');
  await click('.cp-lookup .cp-action');
  await check(q('.cp .ml-lyrics button')+'?.textContent','Начало теста');
  assert.deepEqual(await run('window.lookups'),[[{track_name:'Полярная ночь',artist_name:'Тестовая дорожка'},'omit','no-referrer']]);
  await click('.cp .ml-lyrics button:nth-child(2)');
  await check(q(v)+'.executeJavaScript("Math.round(track.currentTime)")',9);
  await guest(v,`window.noWords=false;
    document.body.insertAdjacentHTML('beforeend','<div class="AudioPlayerMini__action--test" role="button"><span class="vkuiVisuallyHidden__host">Открыть аудиоплеер</span></div>');
    document.querySelector('.AudioPlayerMini__action--test').onclick=()=>{
      const modal=document.createElement('div');
      modal.dataset.testid='AudioPlayerModal';
      modal.innerHTML='<button data-testid="AudioPlayerModal_CloseButton" onclick="this.parentElement.remove()">Закрыть</button>'+
        '<div data-testid="audio-player-bottom-expanded-actions"><button data-testid="lyrics" onclick="window.fromPlayer=true;showWords()">Текст</button></div>';
      document.body.append(modal);
    };true`);
  await click('.cp-lyrics');
  await native();
  assert.equal(await guest(v,'window.fromPlayer'),true);
  async function file(name,value){
    await run('(()=>{const i='+q('.cp input[type=file]')+';const d=new DataTransfer();d.items.add(new File(['+JSON.stringify(value)+'],'+JSON.stringify(name)+'));i.files=d.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()');
  }
  await file('local.txt','Строка А\nСтрока Б');
  await check('!!'+q('.cp-native'),false);
  assert.equal(await guest(v,'!!document.querySelector("[data-chez-words]")'),false);
  assert.equal(await guest(v,'!!document.querySelector("[data-testid=AudioPlayerModal]")'),false);
  await check(q('.cp .ml-lyrics p')+'?.textContent','Строка А');
  await tool('notes');await tool('words');
  await check(q('.cp .ml-lyrics p')+'?.textContent','Строка А');
  await file('test.lrc','[00:00.00]Первая метка\n[00:10.00]Вторая метка');
  await check(q('.cp .ml-lyrics button')+'?.textContent','Первая метка');
  await click('.cp .ml-lyrics button:nth-child(2)');
  await check(q(v)+'.executeJavaScript("Math.round(track.currentTime)")',10);
  await tool('video');
  await click('.cp-video-link summary');
  await set('.cp-video input','https://youtu.be/fixture0001');
  await click('.cp-video form button');
  await click('.cp-video .cp-action');
  await ready('.cp-onstage webview');
  await check(q('.cp-onstage webview')+'.isAudioMuted()',true);
  await guest('.cp-onstage webview',`
    const cinema=document.createElement("div");cinema.id="movie_player";
    const main=document.querySelector("video");main.className="html5-main-video";
    cinema.append(main);document.body.prepend(cinema);
    document.body.insertAdjacentHTML('afterbegin','<aside style="visibility:visible!important"><video></video>Боковая панель</aside>');
    document.body.insertAdjacentHTML('beforeend','<header style="visibility:visible!important">Поиск</header>');
    true`);
  await check(q('.cp-onstage webview')+'.executeJavaScript(\'["aside","header","#movie_player","video.html5-main-video"].map(s=>getComputedStyle(document.querySelector(s)).opacity)\')',['0','0','1','1']);
  await guest('.cp-onstage webview',play.replace("querySelector('video')","querySelector('video.html5-main-video')"));
  await check(q('.cp-onstage webview')+'.executeJavaScript("document.querySelector(\'video.html5-main-video\').paused")',true);
  await check(q('.cp-onstage webview')+'.executeJavaScript("Math.round(document.querySelector(\'video.html5-main-video\').currentTime)")',10);
  await click('.cp [data-action=play]');
  await check(q('.cp-onstage webview')+'.executeJavaScript("document.querySelector(\'video.html5-main-video\').paused")',false);
  await check(q('.cp-onstage webview')+'.executeJavaScript("document.querySelector(\'video.html5-main-video\').currentTime>10.4")',true);
  await click('.cp [data-action=pause]');
  await check(q('.cp-onstage webview')+'.executeJavaScript("document.querySelector(\'video.html5-main-video\').paused")',true);
  assert.equal(await run(q('.cp-onstage webview')+'.isAudioMuted()'),true);
  await click('.cp-video .cp-action');
  await tool('notes');
  const account='vk-acct-'+'a'.repeat(32);
  await set('.cp-panel select',account);
  await check(q('.cp-empty b')+'?.textContent','Войди в VK Музыка');
  await check('!!'+q('.cp-row'),false);
  await click('.cp-browse');
  await ready(web(account));
  assert.equal(await guest(web(account),'localStorage.getItem("login-test")'),null);
  assert.equal(await guest(web(account),'document.cookie.includes("login-test=session-A")'),false);
  await click('.cp-nav button');
  await set('.cp-panel select','vk');
  for (const [id,host] of [['spotify','open.spotify.com'],['yamusic','music.yandex.ru'],['youtube','music.youtube.com']]){
    await tab(id);
    await check(head,{spotify:'За облаками',youtube:'Лунный свет',yamusic:'Маяк'}[id]);
    await group('lists');
    await check(head,id==='yamusic'?'Вечерний город 0':'Вечерний город');
    await click('.cp-row button');
    await check(head,'Трек из подборки');
    await group('tracks');
    await click('.cp-row button');
    await ready(web(id));
    await check(q(web(id))+'.executeJavaScript("window.selectedTrack")',1);
    assert.equal(await guest(web(id),'location.hostname'),host);
    await guest(web(id),id==='youtube'?`(async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=160;canvas.height=90;
      const ctx=canvas.getContext('2d'),stream=canvas.captureStream(15);
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm'});
      const frames=[];
      recorder.ondataavailable=e=>frames.push(e.data);
      const done=new Promise(resolve=>recorder.onstop=resolve);
      recorder.start();
      for(let i=0;i<8;i++){
        ctx.fillStyle='#211423';ctx.fillRect(0,0,160,90);ctx.fillStyle='#ffa398';ctx.fillRect(10*i,20,12,50);
        await new Promise(resolve=>setTimeout(resolve,80));
      }
      recorder.stop();await done;stream.getTracks().forEach(t=>t.stop());
      const m=document.querySelector('video');
      m.loop=true;m.playbackRate=.25;m.src=URL.createObjectURL(new Blob(frames,{type:'video/webm'}));
      await m.play();
    })()`:media);
    await check('!!'+q('.cp [data-action=pause]'),true);
    await check('!!'+q('.cp-nav'),false);
    if(id==='youtube'){
      await guest(web(id),`
        history.pushState(null,'','/watch?v=fixture0001');
        const songs=[...document.querySelectorAll('ytmusic-responsive-list-item-renderer')];
        for(const item of songs)item.style.display='none';
        songs[1].querySelector('button').addEventListener('click',()=>{
          history.replaceState(null,'','/watch?v=fixture0002');
          navigator.mediaSession.metadata=new MediaMetadata({title:'Северный маяк',artist:'Тест'});
        });
        window.showWords=()=>{
          window.opened=true;
          const outer=document.createElement('ytmusic-player-page');
          outer.style='display:block;will-change:transform;overflow:hidden;height:100px;width:260px';
          outer.innerHTML='<ytmusic-description-shelf-renderer style="display:block;overflow:hidden;max-height:110px"><div class="description" style="height:90px;white-space:nowrap;overflow:hidden;max-height:90px;min-width:1500px"></div></ytmusic-description-shelf-renderer>';
          const body=outer.querySelector('.description');
          for(let i=0;i<50;i++){
            const line=document.createElement('p');line.textContent='Строка '+i+' '+ 'Ж'.repeat(95);body.append(line);
          }
          document.body.append(outer);
        };true`);
      await click('.cp-row:nth-child(2) button');
      await check(q(web(id))+'.executeJavaScript("window.selectedTrack")',2);
      await run(q(web(id))+'.send("chinazes:media-refresh")');
      await check(q('.cp h2')+'?.textContent','Северный маяк');
    }
    await tool('words');
    await native();
    assert.equal(await guest(web(id),'window.opened'),true);
    if(id==='youtube'){
      await aligned();
      const scroll=`(()=>{const box=document.querySelector('[data-chez-words]');
        if(!box)return false;
        box.scrollTop=box.scrollHeight;
        const end=box.querySelector('p:last-child').getBoundingClientRect();
        return box.scrollTop>0 && box.scrollWidth<=box.clientWidth+1 && end.bottom<=innerHeight-5 && end.bottom>0 && end.right<=innerWidth+1;
      })()`;
      await check(q(web(id))+'.executeJavaScript('+JSON.stringify(scroll)+')',true,4500);
      await capture('player-yt-bottom');
    }
    await tool('notes');
    await check('!!'+q('.cp-native'),false);
    if(id==='youtube'){
      await tool('video'); await check('!!'+q('.cp-video .cp-action'),true);
      await click('.cp-video .cp-action');
      await check(q('.cp-onstage webview')+'?.getAttribute("data-player")','youtube');
      await check(q(web(id))+'.executeJavaScript(\'getComputedStyle(document.querySelector("video")).visibility\')','visible');
      await tool('notes');
    }
    await check('!!'+q('.cp [data-action=pause]'),true,4000);
    await click('.cp [data-action=pause]');
  }
  await tab('vk');
  await tool('eq');
  await check(q('.cp-bands input')+'.value','-5');
  assert.equal(await run(q(v)+'.getWebContentsId()'),wc);
  await click('.cp [data-action=play]');
  await click('.cp-expand');
  await click('.cp [aria-label="Свернуть плеер"]');
  await check(q('.cp')+'.open',false);
  assert.equal(win.isFullScreen(),false);
  await check(q('.music-bar__title')+'?.textContent','Полярная ночь');
  assert.equal(await guest(v,'track.paused'),false);
  await click('.music-bar__meta');
  await click('.music-bar-popup>.btn');
  await check(q('.cp')+'?.open',true);
  win.setContentSize(1000,640);
  await wait(300);
  await check(q('.cp-panel')+'.scrollHeight<='+q('.cp-panel')+'.clientHeight+1',true);
  await capture('player-compact');
  await click('.cp-expand');
  await check('!!'+q('.cp.cp-full'),true);
  await click('.cp [aria-label="Закрыть плеер"]');
  await check('!!'+q('.cp'),false);
  assert.equal(win.isFullScreen(),false);
  // A page which owns its Web Audio graph must keep just one source.
  await guest(vk,media.replace('await m.play();',`
    window.graph=new AudioContext();
    await graph.resume();
    graph.createMediaElementSource(m).connect(graph.destination);
    await m.play();
  `));
  await click('.dock-player');
  await tool('eq');
  await check(q('.cp-eq small')+'?.innerText.includes("обрабатывается")',true);
  assert.equal(await guest(vk,'filters.length'),9);
  await click('.cp-presets button:nth-child(3)');
  await wait(200);
  assert.equal(await guest(vk,'filters.length'),9);
  await click('.cp [aria-label="Закрыть плеер"]');
  assert.equal(await guest(vk,'track.paused'),false);
  console.log('PASS Chez Player · 4 local sites, accounts, EQ, transport, YouTube Music row switch, lyrics last line, opt-in lookup, TXT/LRC, silent clip progress without sidebars, fullscreen, minimize and close');
  await guest(vk,'track.pause()');
  await require('./player-shared-scenarios.cjs')({win,run,click,guest,check,capture,q,web,media,tab,set,settle});
  await vkLyrics();
  await stage();
};
