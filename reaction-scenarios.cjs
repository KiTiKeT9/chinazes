const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({run, click, guest, check, capture, q, vk, requests, ready, exists, fill, send, play}) => {
  const action = q('.chez') + '?.dataset.reaction || ""';
  const prefs = 'JSON.parse(localStorage.getItem("chinazes:hub-v1"))';
  const settings = async () => {
    await click('.cc-open');
    await click('[data-section=lab]');
    await exists('.chez-initiative');
  };
  const close = () => click('[aria-label="Закрыть управление"]');
  const chat = async () => { await click('.dock-ai'); await ready(); };
  const pause = () => guest(vk,'window.track.pause()');
  const music = play.replace("const m=document.querySelector('video');",
    "const m=window.track=new Audio();navigator.mediaSession.metadata=new MediaMetadata({title:'Silent fixture',artist:'Local test'});");

  // Only the hidden test renderer uses noon, independent of the machine's quiet hours.
  await run('Date.prototype.getHours=()=>12;Object.defineProperty(document,"hidden",{value:false,configurable:true});void 0');
  await run('window.chinazes.ai.setConfig({provider:"openai",apiKey:"fake-test",model:"test-only"})');
  await click('[aria-label=VK]');
  await check(q(vk)+'?.isLoading()',false);
  await settings();
  await click('[data-pace=off]');
  await check(q('.chez-initiative input')+'.disabled',true);
  await check(prefs+'.chezInitiative','off');
  await close();
  await chat();
  await guest(vk,music);
  await check(q('.music-bar__title')+'?.textContent','Silent fixture',5000);
  await wait(1400);
  await check(action,'');
  await check('!!'+q('.chez-suggestion'),false);
  await pause();
  await send('Привет');
  await check(action,'wave');
  await ready();
  await send('У меня не получилось');
  await check(action,'support');
  await ready();
  console.log('PASS direct emotions while unsolicited conversation and music are off');

  await click('.dock-ai');
  await settings();
  await click('[data-pace=lively]');
  await check(prefs+'.chezInitiative','lively');
  await check(q('.chez-initiative input')+'.disabled',false);
  await capture('chez-initiative');
  await close();
  await chat();
  const count = requests.length;
  await guest(vk,play);
  await wait(1550);
  await check(action,'');
  await guest(vk,"document.querySelector('video').pause()");
  await guest(vk,'window.track.play()');
  await check(action,'dance',5000);
  await exists('.chez-suggestion');
  await capture('chez-music');
  await pause();
  await check(action,'');
  await guest(vk,'window.track.play()');
  await wait(1500);
  await check(action,'');
  assert.equal(requests.length,count);
  console.log('PASS video excluded, VK audio, stop on pause, cooldown and zero extra requests');

  await click('.studio-open');
  await exists('[data-trait=music]');
  await click('[data-trait=music]');
  await click('[data-trait=emotions]');
  await click('.st-save');
  await ready();
  await exists('.chez-face');
  await send('Спасибо!');
  await ready();
  await check(action,'');
  await run('window.sig=new BroadcastChannel("chinazes:character");window.sig.postMessage("music");window.sig.close()');
  await wait(400);
  await check(action,'');
  await click('.studio-open');
  await check(q('[data-trait=emotions]')+'.checked',false);
  await check(q('[data-trait=music]')+'.checked',false);
  console.log('PASS per-profile switches, saved 2D mode and muted reactions');
};
