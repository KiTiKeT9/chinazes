const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({ run, click, guest, check, query, vk }) => {
  const read = code => guest(vk, code);
  await click('[aria-label="Микшер"]');
  const slider = async value => {
    await run(`(() => {
      const input = document.querySelector('[data-mix="vk"] input');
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
};
