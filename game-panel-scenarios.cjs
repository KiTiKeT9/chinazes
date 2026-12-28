const assert = require('node:assert/strict');
const {app, globalShortcut} = require('electron');
const wait = require('node:timers/promises').setTimeout;

module.exports = async function testGame({win,asset,run,check,query,local,base,guest,vk,yt,play,open}) {
  let opened = 0;
  let musicLink;
  const detached = require(asset('src/main/panels.js'))(() => win, false, url=>{musicLink=url;});
  const panel = require(asset('src/main/game-overlay.js')).installOverlay(win, () => { opened++; }, detached);
  await win.loadFile(asset('dist/index.html'));
  await run('localStorage.setItem("chinazes:hidden-services","[]");localStorage.setItem("chinazes:palette",JSON.stringify({motion:false}))');
  await run(`localStorage.setItem('chinazes:last-url:vk','${base}/vk');
    localStorage.setItem('chinazes:tabs:youtube',JSON.stringify({tabs:[{url:'${local}/yt'}],activeIndex:0}))`);
  await win.loadFile(asset('dist/index.html'));
  await check('!!document.querySelector(".launch-screen")', true);
  await open('[aria-label="VK"]');
  await check(query(vk) + '?.isLoading()', false);
  await open('[aria-label="YouTube"]',true);
  await check(query(yt) + '?.isLoading()', false);
  const vkTrack = play.replace("const m=document.querySelector('video');", `
    const m=window.testAudio=new Audio();
    window.audioGraph=new AudioContext();
    await audioGraph.resume();
    audioGraph.createMediaElementSource(m).connect(audioGraph.destination);
    navigator.mediaSession.metadata=new MediaMetadata({title:'Полярная ночь',artist:'Тестовый трек'});
  `).replace('await m.play();', `
    // Two different silent WAV files. A metadata change without a new
    // currentSrc and advancing media clock must not pass the queue test.
    const short=wav.slice(0,160044), header=new DataView(short);
    header.setUint32(4,160036,true);
    header.setUint32(40,160000,true);
    const urls=[m.src, URL.createObjectURL(new Blob([short],{type:'audio/wav'}))];
    window.queueIndex=0;
    window.actions=[];
    async function jump(index, action) {
      actions.push(action);
      queueIndex=index;
      m.src=urls[index];
      await m.play();
      navigator.mediaSession.metadata=new MediaMetadata({title:index?'Следующий трек':'Полярная ночь',artist:'Тестовый трек'});
    }
    window.usingTrack = index => m.currentSrc===urls[index] && !m.paused && m.currentTime>0 && m.duration===(index?20:30);
    navigator.mediaSession.setActionHandler('nexttrack',()=>jump(1,'session.next'));
    navigator.mediaSession.setActionHandler('previoustrack',()=>jump(0,'session.prev'));
    window.useVkQueue = () => {
      const queue={getAudioIds:row=>[row[1],row[0]],
        list:Array.from({length:10},(_,i)=>[i+1,42,'private-test-url',['Полярная ночь','Следующий трек'][i] || 'Альбом '+i,'Тестовый трек',i?20:30])};
      window.playerAdapter={player:{
        getPlaylistQueue:()=>queue,
        getCurrentId:()=>'42_'+(queueIndex+1),
        getCurrentAudioIndex:()=>queueIndex,
        canRepeat:0,
        repeat(){this.canRepeat=(this.canRepeat+1)%3;},
        shuffle(){this.shuffled=!this.shuffled;},
        play(id){return jump(id==='42_2'?1:0,'pick:'+id);},
        getPosition:()=>m.currentTime,
        seek:async value=>{ await new Promise(resolve=>setTimeout(resolve,80)); actions.push('seek'); m.currentTime=value; },
        next:()=>jump(1,'next'),
        prev:()=>m.currentTime>5 ? (m.currentTime=0) : jump(0,'prev')
      }};
    };
    await m.play();
  `);
  await guest(vk,vkTrack);
  assert.equal(await guest(vk,'testAudio.isConnected'),false);
  await check(query('.music-bar__title') + '?.textContent','Полярная ночь');
  const config = key => run('window.chinazes.game.configure(' + JSON.stringify(key) + ',{notes:true,ai:true})');
  assert.equal(await config('Ctrl+X'),false);
  const key = 'Ctrl+Shift+F11';
  if (!globalShortcut.isRegistered(key)) {
    const bound = await config(key);
    if (bound) assert.ok(globalShortcut.isRegistered(key));
    assert.equal(await config(''),true);
    assert.ok(!globalShortcut.isRegistered(key));
  }
  assert.ok(await run('window.chinazes.game.toggle()'));
  const overlay = script => panel().webContents.executeJavaScript(script);
  const see = async (script) => {
    for(let i=0;i<60;i++) {
      if(await overlay('!!(' + script + ')')) return;
      await wait(80);
    }
    throw Error('Game panel missing ' + script + ' · ' + await overlay('document.body.innerText'));
  };
  const click = selector => overlay(query(selector) + '.click()');
  const setVolume = (percent, target = overlay) => target(`(()=>{
    const input=document.querySelector('[aria-label="Громкость плеера"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${percent/100});
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  const expectVolume = async percent => {
    await see('document.querySelector(".player-volume output")?.textContent==="'+percent+'%"');
    await check(query('.music-bar__vol input')+'?.valueAsNumber',percent/100);
    await check(query(vk)+'.executeJavaScript("testAudio.volume")',percent/100);
  };
  await see('document.body.innerText.includes("Тестовый трек") && document.querySelectorAll(".sources button").length===2');
  await see('document.querySelector(".playing-from").innerText.includes("VK")');
  await see('Number(document.querySelector(".timeline input")?.max)===30');
  await setVolume(26);
  await expectVolume(26);
  await setVolume(37, run);
  await expectVolume(37);
  assert.equal(await overlay('document.querySelector(".player").scrollHeight<=document.querySelector(".player").clientHeight+1'),true);
  await wait(260);
  assert.ok(panel().isAlwaysOnTop());
  assert.equal(await overlay('typeof window.chinazes'), 'undefined');
  if (process.env.CHINAZES_CAPTURE) {
    await wait(240);
    const shot = await panel().webContents.capturePage();
    require('node:fs').writeFileSync(require('node:path').join(app.getPath('temp'),'hub-game.png'),shot.toPNG());
  }
  await click('[aria-label="Пауза"]');
  await see('document.querySelector("[aria-label=Воспроизвести]")');
  assert.equal(await guest(vk,'testAudio.paused'),true);
  await click('[aria-label="Воспроизвести"]');
  await see('document.querySelector("[aria-label=Пауза]")');
  assert.equal(await guest(vk,'testAudio.paused'),false);
  await click('.volume-toggle');
  await expectVolume(0);
  await click('[aria-label="Следующий"]');
  await see('document.querySelector(".player h1").textContent==="Следующий трек"');
  const playing = index => check(query(vk) + '.executeJavaScript("usingTrack(' + index + ')")', true);
  await playing(1);
  await expectVolume(0);
  await click('.volume-toggle');
  await expectVolume(37);
  await click('[aria-label="Предыдущий"]');
  await playing(0);
  await expectVolume(37);
  console.log('PASS two-way volume sync, mute across track change and restore');
  assert.deepEqual(await guest(vk,'actions'),['session.next','session.prev']);
  await guest(vk,'useVkQueue(); actions.length=0');
  await click('[aria-label="Следующий"]');
  await playing(1);
  await see('Number(document.querySelector(".timeline input")?.max)===20');
  await guest(vk,'testAudio.currentTime=12');
  await click('[aria-label="Предыдущий"]');
  await playing(0);
  await see('Number(document.querySelector(".timeline input")?.max)===30');
  assert.deepEqual(await guest(vk,'actions'),['next','seek','prev']);
  await open('.music-bar__btn[title="Следующий"]');
  await playing(1);
  await open('.music-bar__btn[title="Предыдущий"]');
  await playing(0);
  assert.deepEqual(await guest(vk,'actions.slice(-2)'),['next','prev']);
  await see('!!document.querySelector(".pm-queue")');
  const cover = require('electron').nativeImage.createFromPath(require('node:path').join(__dirname,'src/renderer/backgrounds/polar.png'))
    .resize({width:200}).toJPEG(85).toString('base64');
  await guest(vk,`navigator.mediaSession.metadata.artwork=[{src:'data:image/jpeg;base64,${cover}'}];void 0`);
  await see('document.querySelector(".now-playing .track-art")?.naturalWidth===200');
  const musicCommand=action=>run(`(()=>{
    const detail={intent:{action:'${action}'}};
    window.dispatchEvent(new CustomEvent('chinazes:music-command',{detail}));
    return detail.answer;
  })()`);
  assert.match(await musicCommand('status'),/Полярная ночь/);
  await musicCommand('pause');
  await see('document.querySelector("[aria-label=Воспроизвести]")');
  await musicCommand('play');
  await playing(0);
  await click('.pm-repeat');
  await see('document.querySelector(".pm-repeat").ariaLabel==="Повтор очереди"');
  await click('.pm-shuffle');
  await see('document.querySelector(".pm-shuffle").ariaPressed==="true"');
  await overlay(`(()=>{
    const input=document.querySelector('.timeline input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, 9.5);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await check(query(vk) + '.executeJavaScript("testAudio.currentTime>=9.5 && testAudio.currentTime<15")',true);
  if (process.env.CHINAZES_CAPTURE) {
    await wait(300);
    const shot = await panel().webContents.capturePage();
    require('node:fs').writeFileSync(require('node:path').join(app.getPath('temp'),'hub-cover.png'),shot.toPNG());
  }
  await click('.pm-queue');
  await see('document.querySelectorAll(".pq-list button").length===6');
  if (process.env.CHINAZES_CAPTURE) {
    const shot = await panel().webContents.capturePage();
    require('node:fs').writeFileSync(require('node:path').join(app.getPath('temp'),'hub-queue.png'),shot.toPNG());
  }
  await click('.pq-pages button:last-child');
  await see('document.querySelectorAll(".pq-list button").length===4');
  await overlay(`(()=>{
    const input=document.querySelector('.pq-head input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, 'следующий');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await see('document.querySelectorAll(".pq-list button").length===1');
  await click('.pq-list button');
  await playing(1);
  assert.equal(await guest(vk,'actions.at(-1)'),'pick:42_2');
  await open('.music-bar__meta');
  await check('!!document.querySelector(".music-bar-popup .pm-queue")',true);
  await open('.music-bar-popup .pm-queue');
  await check('document.querySelectorAll(".music-bar-popup .pq-list button").length',6);
  if (process.env.CHINAZES_CAPTURE) {
    await win.webContents.capturePage();
    await wait(400);
    const shot=await win.webContents.capturePage();
    const popup=await run(`(()=>{
      const box = document.querySelector('.music-bar-popup');
      const r=document.querySelector('.music-bar-popup .pq-list button:first-child').getBoundingClientRect();
      return {opacity:getComputedStyle(box).opacity,hit:!!document.elementFromPoint(r.x+15,r.y+10)?.closest('.pq-list')};
    })()`);
    assert.deepEqual(popup,{opacity:'1',hit:true});
    require('node:fs').writeFileSync(require('node:path').join(app.getPath('temp'),'hub-bar2.png'),shot.toPNG());
  }
  await open('.music-bar-popup .pq-list button:first-child');
  await playing(0);
  await open('.music-bar__meta');
  await click('.pm-queue');
  console.log('PASS overlay seek, VK shuffle, repeat, pagination, search, track selection from both players');
  // A track ending during the asynchronous seek must not skip two entries.
  await guest(vk,`actions.length=0; testAudio.currentTime=11;
    playerAdapter.player.seek = () => playerAdapter.player.next(); void 0;`);
  await click('[aria-label="Предыдущий"]');
  await playing(1);
  assert.deepEqual(await guest(vk,'actions'),['next']);
  // With no queue API or registered handler only touch the music controls.
  await guest(vk,`
    window.playerAdapter=undefined;
    navigator.mediaSession.setActionHandler('previoustrack',null);
    const carousel=document.createElement('button');
    carousel.ariaLabel='Предыдущая карточка';
    carousel.onclick=()=>actions.push('carousel');
    const player=document.createElement('div');
    player.className='AudioPlayerMini__action--fixture';
    const back=document.createElement('button');
    back.ariaLabel='Предыдущая песня';
    back.onclick=()=>actions.push('player.prev');
    player.append(back);
    document.body.append(carousel,player);`);
  await click('[aria-label="Предыдущий"]');
  await check(query(vk) + '.executeJavaScript("actions.join()")','next,player.prev');
  await see('document.querySelector(".playing-from")?.innerText.includes("Переключаем")');
  console.log('PASS VK queue and Media Session, next/previous, actual audio source, clock and position >5s');
  await guest(yt,play);
  await see('document.querySelectorAll(".sources button:enabled").length===2');
  await click('.sources [data-service="youtube"]');
  await see('document.querySelector(".playing-from").innerText.includes("YouTube")');
  await setVolume(16);
  await check(query(yt)+'.executeJavaScript(\'document.querySelector("video").volume\')',0.16);
  assert.equal(await guest(vk,'testAudio.volume'),0.37);
  await click('[aria-label="Пауза"]');
  await see('document.querySelector("[aria-label=Воспроизвести]")');
  assert.equal(await guest(vk,'testAudio.paused'),false);
  assert.equal(await guest(yt,'document.querySelector("video").paused'),true);
  await click('.source-head button:first-of-type');
  await see('document.querySelector(".playing-from").innerText.includes("VK")');
  await open('.pane--secondary .pane__close');
  await see('document.querySelectorAll(".sources button").length===1 && document.querySelector(".playing-from")?.innerText.includes("VK")');
  await guest(vk,'testAudio.pause(); testAudio.removeAttribute("src"); testAudio.load()');
  await see('!document.querySelector(".transport") && document.body.innerText.includes("Нет трека")');
  console.log('PASS detached VK Audio, routed Web Audio, metadata, transport, selection and removal');
  // The guest becomes eligible for background playback after 3s of use.
  await wait(1000);
  await open('[aria-label="YouTube"]');
  await see('document.querySelectorAll(".sources button").length===2');
  await guest(vk,`navigator.mediaSession.metadata=new MediaMetadata({title:'Радио'});
    window.radio=new AudioContext();
    window.station=radio.createGain();
    const create=radio.createGain.bind(radio);
    radio.createGain=()=>window.master=create();
    station.connect(radio.destination);
    radio.resume();
    navigator.mediaSession.playbackState='playing';
    navigator.mediaSession.setActionHandler('pause',()=>navigator.mediaSession.playbackState='paused');`);
  await click('.source-head button:last-child');
  assert.equal(await guest(vk,'testAudio.readyState'),0);
  await see('document.querySelector(".player h1").textContent==="Радио" && !document.querySelector(".timeline") && document.body.innerText.includes("в фоне")');
  await setVolume(23);
  await check(query(vk)+'.executeJavaScript("Math.round(master.gain.value*100)")',23);
  await click('[aria-label="Пауза"]');
  await see('document.querySelector("[aria-label=Воспроизвести]")');
  assert.equal(await guest(vk,'navigator.mediaSession.playbackState'),'paused');
  await guest(vk,'navigator.mediaSession.playbackState="none";radio.close().then(()=>true)');
  await see('!document.querySelector(".transport")');
  await open('[aria-label="VK"]',true);
  await open('.pane--secondary .pane-pop');
  await see('document.body.innerText.includes("VK · в окне")');
  const remote = code => detached.get('vk').webContents.executeJavaScript(
    'document.querySelector("webview").executeJavaScript(' + JSON.stringify(code) + ',true)');
  await wait(650);
  await remote(vkTrack);
  await see('document.querySelector(".playing-from")?.innerText.includes("VK · в окне")');
  await setVolume(29);
  await see('document.querySelector(".player-volume output")?.textContent==="29%"');
  await wait(200);
  assert.equal(await remote('testAudio.volume'),0.29);
  await click('[aria-label="Пауза"]');
  await see('document.querySelector("[aria-label=Воспроизвести]")');
  assert.equal(await remote('testAudio.paused'), true);
  assert.equal(await detached.get('vk').webContents.executeJavaScript(
    'window.chinazes.panels.musicSite("https://vk.com/audio-42_13")'),true);
  assert.equal(musicLink,'https://vk.com/audio-42_13');
  detached.get('vk').close();
  await see('!document.body.innerText.includes("VK · в окне") && !document.querySelector(".transport")');
  console.log('PASS background VK stream without duration, detached window controls and cleanup');
  await click('nav button:nth-child(2)');
  await overlay(`const area=document.querySelector("textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(area,"Проверка из игры");
    area.dispatchEvent(new Event('input',{bubbles:true}))`);
  await click('.memo button');
  await see('document.querySelector(".memo p")?.textContent === "Проверка из игры"');
  assert.equal(await run('window.chinazes.notes.list().then(rows=>rows[0].text)'), 'Проверка из игры');
  await click('nav button:nth-child(3)');
  await see('document.querySelector("webview")');
  await wait(320);
  await overlay(`document.querySelector("webview").loadURL('${local}/example')`);
  await see('document.querySelector("webview").getURL().endsWith("/example")');
  await click('nav button:last-child');
  await wait(300);
  assert.equal(opened,1);
  assert.equal(panel(),null);
  console.log('PASS overlay, hotkey, media, notes, browser and Chez handoff');
};
