// Run only in the isolated Chez Player smoke profile. No service requests.
const assert=require('node:assert/strict');

module.exports=async({run,click,guest,check,capture,q,media,tool,ready,v,tab})=>{
  const web=code=>guest(v,code);
  const close=()=>click('.cp [aria-label="Закрыть плеер"]');
  const toggle='.cp-auto-lookup input';
  const open=async()=>{
    await click('.dock-player');
    await tab('vk');
    await ready(v);
    await check(q('.cp-row b')+'?.innerText','Полярная ночь',6500);
    await click('.cp-row:nth-child(2) button');
    await web(media.replace('Полярная ночь','Горизонт'));
    await check(q('.cp h2')+'?.textContent','Горизонт');
  };
  await open();
  const wc=await run(q(v)+'.getWebContentsId()');
  await run(`(()=>{
    const original=window.fetch;
    window.lookups=[];
    window.fetch=async(url,options)=>{
      if (!String(url).startsWith('https://lrclib.net/api/search?')) return original(url,options);
      const params=Object.fromEntries(new URL(url).searchParams);
      window.lookups.push([params,options.credentials,options.referrerPolicy]);
      return Response.json([{trackName:params.track_name,artistName:params.artist_name,duration:30,plainLyrics:'Метка '+params.track_name}]);
    };
  })()`);
  // Expanding the mini-player silently fails. The matching row still works.
  await web(`document.body.insertAdjacentHTML('afterbegin','<div class="AudioPlayerMini__action--test" role="button" onclick="window.tried=true">Открыть аудиоплеер</div>');true`);
  await tool('words');
  await check('!!'+q('.cp-native webview[data-words-painted]'),true,6000);
  assert.equal(await web('window.tried && window.targetRow===1 && !window.wrong'),true);
  await tool('notes');
  assert.equal(await web('getComputedStyle(document.body).pointerEvents'),'auto');
  assert.equal(await web('getComputedStyle(document.body).opacity'),'1');
  // Another variant has a working expand button but a dead lyrics button.
  // Close only the modal we opened and retry through this track's actions.
  await web(`
    document.querySelector('[data-testid=lyrics-container]').remove();
    window.targetRow=null;
    document.querySelector('.AudioPlayerMini__action--test').onclick=()=>{
      const player=document.createElement('div');
      player.dataset.testid='AudioPlayerModal';
      player.innerHTML='<button data-testid="AudioPlayerModal_CloseButton" onclick="this.parentElement.remove()">Закрыть</button>'+
        '<button aria-label="Перейти к тексту песни" onclick="window.deadClicks=(window.deadClicks||0)+1">T</button>';
      document.body.append(player);
    };true`);
  await tool('words');
  await check('!!'+q('.cp-native webview[data-words-painted]'),true,7500);
  assert.equal(await web('window.deadClicks===1 && window.targetRow===1 && !document.querySelector("[data-testid=AudioPlayerModal]")'),true);
  await tool('notes');
  await web(`
    document.querySelector('[data-testid=lyrics-container]').remove();
    document.querySelector('.AudioPlayerMini__action--test').remove();
    // Desktop VK puts the title above a hashed content element. The status
    // has accessibility text while loading. No song words leave the guest.
    const topPlayer=document.createElement('div');
    topPlayer.setAttribute('role','button');
    topPlayer.ariaLabel='Аудиоплеер';
    topPlayer.ariaExpanded='false';
    topPlayer.textContent='VK';
    document.body.prepend(topPlayer);
    window.desktopToggles=0;
    topPlayer.onclick=()=>{
      window.desktopToggles++;
      if(topPlayer.ariaExpanded==='true'){
        topPlayer.ariaExpanded='false';
        document.querySelector('#controls')?.remove();
        return;
      }
      topPlayer.ariaExpanded='true';
      const controls=document.createElement('div');
      controls.id='controls';
      controls.setAttribute('role','dialog');
      controls.innerHTML='<button onclick="window.wrong=true"><svg class="vkuiIcon--skip_forward_24"></svg></button>'+
        '<button id="open-text"><svg class="vkuiIcon--text_tt_outline_24"></svg><span>Показать текст</span></button>';
      document.body.append(controls);
      controls.querySelector('#open-text').onclick=()=>{
        const dialog=document.createElement('div');
        dialog.className='vkitInternalModalBox';
        dialog.style.cssText='transform:translateX(400px);transition:transform 1s;will-change:transform';
        dialog.setAttribute('role','dialog');
        dialog.innerHTML='<div role="button" onclick="this.parentElement.remove()"><svg class="vkuiIcon--cancel_20"></svg>Закрыть</div>'+
          '<div><h2>Горизонт</h2></div><div class="randomName"><span role="status">Подождите</span></div>'+
          '<div><svg class="vkuiIcon--skip_back_24"></svg></div>';
        document.body.append(dialog);
        setTimeout(()=>{dialog.children[2].innerHTML=window.noDesktopWords?
          '<div><svg class="vkuiIcon--illustration_lyrics_56h"></svg>У этого трека пока нет текста</div>':
          '<p>Метка 1</p><p>Метка 2</p>';},850);
      };
    };true`);
  await run(`(()=>{
    window.masked=false;
    window.frameObserver=new MutationObserver(()=>{
      const view=document.querySelector('.cp-native webview:not([data-words-painted])');
      const cover=view?.nextElementSibling;
      if(cover?.matches('.cp-words-cover') && getComputedStyle(cover).display==='flex' &&
         cover.clientWidth>=view.clientWidth && cover.clientHeight>=view.clientHeight)window.masked=true;
    });
    window.frameObserver.observe(document.querySelector('.cp-main'),{childList:true,subtree:true,attributes:true});
  })()`);
  await tool('words');
  await check('!!'+q('.cp-native webview[data-words-painted]'),true,5500);
  assert.equal(await run('window.frameObserver.disconnect();window.masked'),true);
  assert.equal(await run('getComputedStyle('+q('.cp-words-cover')+').display'),'none');
  assert.equal(await web('getComputedStyle(document.querySelector("[data-audio-id]")).visibility'),'hidden');
  assert.equal(await web('document.querySelector("[data-chez-words]").getBoundingClientRect().left'),0);
  assert.equal(await web('document.querySelector("[data-chez-words]")?.className'), 'randomName');
  assert.equal(await web('document.querySelectorAll("[data-chez-words] p").length'),2);
  await tool('notes');
  await web('window.noDesktopWords=true');
  assert.equal(await web('!document.querySelector(".vkitInternalModalBox") && window.desktopToggles===2 && !window.wrong'),true);
  await tool('words');
  await check(q('.cp-words-empty b')+'?.innerText','В VK у этого трека пока нет текста',5500);
  assert.equal(await run('window.lookups.length'),0);
  assert.equal(await web('!document.querySelector(".vkitInternalModalBox") && window.desktopToggles===4 && !window.wrong'),true);
  await tool('notes');
  await web(`
    document.querySelector('[aria-label="Аудиоплеер"]').remove();
    window.menu=i=>{
      window.targetRow=i;
      const sheet=document.createElement('div');
      sheet.dataset.testid='MusicTrackActionSheet';
      sheet.innerHTML='<button onclick="window.wrong=true">Микс по треку</button><button onclick="window.wrong=true">Удалить</button><button onclick="this.parentElement.remove()">Закрыть</button>';
      document.body.append(sheet);
    };true`);
  await tool('words');
  await check(q('.cp-words-empty b')+'?.innerText','В меню VK нет кнопки «Текст»',5000);
  await capture('player-vk-missing');
  assert.equal(await web('!window.wrong && !document.querySelector("[data-testid=MusicTrackActionSheet]")'),true);
  assert.equal(await run(q(toggle)+'.checked'),false);
  assert.equal(await run('window.lookups.length'),0);
  await click('.cp-open-vk');
  await check('!!'+q('.cp-nav'),true);
  await click('.cp-nav button');
  await check('!!'+q(toggle),true,5000);
  assert.equal(await run(q(v)+'.getWebContentsId()'),wc);
  assert.equal(await run('window.lookups.length'),0);
  await click(toggle);
  await check(q('.cp .ml-lyrics p')+'?.textContent','Метка Горизонт');
  await web('navigator.mediaSession.metadata=new MediaMetadata({title:"Огни у реки",artist:"Тестовая дорожка"});true');
  await run(q(v)+'.send("chinazes:media-refresh")');
  await check(q('.cp .ml-lyrics p')+'?.textContent','Метка Огни у реки',6000);
  assert.deepEqual(await run('window.lookups'),['Горизонт','Огни у реки'].map(track_name=>[
    {track_name,artist_name:'Тестовая дорожка'},'omit','no-referrer']));
  assert.equal(await web('window.targetRow===4 && !window.wrong'),true);
  await close();
  await open();
  await web('window.menu=()=>{};true');
  await tool('words');
  await check(q(toggle)+'?.checked',false,5000);
  await close();
  console.log('PASS VK lyrics · stuck mini, correct track menu, no button, original page, opt-in fallback, track change and session reset');
};
