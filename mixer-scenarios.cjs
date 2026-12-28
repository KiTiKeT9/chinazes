const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({ run, click, guest, check, query, vk, play }) => {
  const read = code => guest(vk, code);
  await click('[aria-label="Микшер"]');
  const slider = async (value, selector = '[data-mix="vk"] input') => {
    await run(`(() => {
      const input = ${query(selector)};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, '${value}');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await wait(330);
  };
  await read(`(async () => {
    window.track = new Audio();
    track.volume = 0.8;
    window.ctx = new AudioContext();
    await ctx.resume();
    window.player = ctx.createGain();
    const original = ctx.createGain.bind(ctx);
    ctx.createGain = () => window.output = original();
    if (player.connect(ctx.destination) !== ctx.destination) throw Error('connect chaining');
    player.disconnect(ctx.destination);
    player.connect(ctx.destination);
    window.element = document.querySelector('video');
    element.volume = 0.5;
  })()`);
  await slider(50);
  const levels = () => read('[track.volume, element.volume, window.output?.gain.value].map(x=>Math.round(100*x))');
  assert.deepEqual(await levels(), [40, 25, 50]);
  await read(`track.volume=0.6; window.late=new Audio(); late.volume=0.3;
    window.detached=document.createElement('audio');
    detached.play().catch(()=>{}); detached.volume=0.4; void 0`);
  await wait(170);
  assert.deepEqual(await read('[track,late,detached].map(x=>Math.round(x.volume*100))'), [30,15,20]);
  await read('ctx.createMediaElementSource(element).connect(player); void 0');
  await slider(25);
  assert.deepEqual(await levels(), [15, 50, 25], 'apply gain only once to Web Audio sources');
  await click('[data-mix="vk"] button');
  await check(query(vk) + '.isAudioMuted()', true);
  await click('[data-mix="vk"] button');
  await check(query(vk) + '.isAudioMuted()', false);
  await slider(0);
  await check(query(vk) + '.isAudioMuted()', true);
  await slider(100);
  await check(query(vk) + '.isAudioMuted()', false);
  assert.deepEqual(await levels(), [60, 50, 100]);
  await read('ctx.close().then(()=>true)');
  console.log('PASS VK detached players, new tracks, native volume, Web Audio, mute and reset');

  // Use real media events and silent PCM. VK may pre-create a second player
  // before the user moves the slider, or replace the source on the same one.
  await slider(50);
  await click('[aria-label="Микшер"]');
  await read(play.replace("const m=document.querySelector('video');", `
    const m=window.song=new Audio();
    const preloaded=new Audio();
    window.starts=[];
    let number=1;
    const url=()=>URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
    preloaded.src=url();
    function title(){navigator.mediaSession.metadata=new MediaMetadata({title:'Test '+number});}
    title();
    async function advance(){
      song.pause();
      number++;
      if(number===2) window.song=preloaded;
      else if(number===3) song.src=url();
      else window.song=new Audio(url());
      title();
      song.volume=1;
      song.addEventListener('playing',()=>starts.push(Math.round(song.volume*100)),{once:true});
      song.onended=advance;
      await song.play();
      if(number===3) song.volume=1; // Some players restore defaults after play resolves.
    }
    window.playerAdapter={player:{getCurrentId:()=>String(number),next:advance}};
  `));
  const title = query('.music-bar__title') + '?.textContent';
  const player = '[aria-label="Громкость плеера"]';
  const next = () => click('.music-bar__btn[title="Следующий"]');
  const volume = () => read('Math.round(song.volume*100)');
  await check(title, 'Test 1');
  await slider(0.24, player);
  assert.equal(await volume(), 12);
  await next();
  await check(title, 'Test 2');
  assert.equal(await volume(), 12, 'next track must keep the player level × mixer');
  await read('song.currentTime=song.duration-0.18');
  await check(title, 'Test 3', 4500);
  assert.equal(await volume(), 12, 'automatic advance on the same player');
  await check(query(player)+'?.valueAsNumber', 0.24);
  await slider(0, player);
  await next();
  await check(title, 'Test 4');
  assert.deepEqual(await read('starts'), [12,12,0], 'level at playback start');
  await slider(0.38, player);
  assert.equal(await volume(), 19);
  await read(`(async()=>{
    window.musicContext=new AudioContext();
    await musicContext.resume();
    const make=musicContext.createGain.bind(musicContext);
    musicContext.createGain=()=>window.master=make();
    musicContext.createMediaElementSource(song).connect(musicContext.destination);
  })()`);
  assert.equal(await volume(), 38, 'routed audio uses the slider before the mixer');
  assert.equal(await read('master.gain.value'), 0.5);
  await click('[aria-label="Микшер"]');
  await slider(100);
  assert.equal(await volume(), 38, 'restoring the mixer must not erase the player level');
  assert.equal(await read('Math.round(master.gain.value*100)'), 100);
  // A deliberate adjustment on the page itself must still work in both directions.
  await read(`(()=>{
    const range=document.createElement('input');
    range.type='range';
    range.style='position:fixed;inset:0 auto auto 0;width:200px;height:40px;margin:0';
    range.oninput=()=>{song.volume=range.valueAsNumber/100};
    document.body.append(range);
  })()`);
  const view = require('electron').webContents.fromId(await run(query(vk)+'.getWebContentsId()'));
  for (const x of [154,62]) {
    for (const type of ['mouseDown','mouseUp'])
      view.sendInputEvent({type, x, y:20, button:'left', clickCount:1});
    await wait(250);
    const chosen = await read('document.querySelector("input").valueAsNumber');
    assert.ok(x>100 ? chosen>60 : chosen<40);
    assert.equal(await volume(), chosen);
  }
  const chosen = await volume();
  await next();
  await check(title, 'Test 5');
  assert.equal(await volume(), chosen, 'retain the most recent site slider setting');
  await read('song.pause(); musicContext.close().then(()=>true)');
  console.log('PASS manual and automatic track changes, preloaded and reused audio, zero volume and independent mixer');
};
