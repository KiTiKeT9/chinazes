const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
module.exports = async ({
  win,
  asset,
  run,
  click,
  guest,
  check,
  capture,
  query,
  ids,
  vk,
  tt,
  yt,
  base,
  local,
  badge,
  track,
}) => {
  const sidebar = (id) => '[aria-label="' + id + '"]';
  const count = (s) => 'document.querySelectorAll(' + JSON.stringify(s) + ').length';
  // Advance the renderer idle deadline only. Actual browser loading and IPC stay real.
  await run(
    'window.originalTimer=window.setTimeout;window.setTimeout=(f,ms,...a)=>originalTimer(f,ms===900000?450:ms,...a);void 0',
  );
  const lolka = '[data-slot="lolka"] webview';
  await click(sidebar('Lolka'));
  await check(query(lolka) + '.getAttribute("partition")', 'persist:lolka');
  await check(query(lolka) + '.isLoading()', false);
  await guest(lolka, 'window.sessionMarker = "unchanged"');
  await wait(3100);
  await click(sidebar('VK'));
  await wait(850);
  await check(count(lolka), 1);
  await check(query(lolka) + '.isAudioMuted()', false);
  await click(sidebar('Lolka'));
  assert.equal(await guest(lolka, 'window.sessionMarker'), 'unchanged');
  await run(`localStorage.setItem('chinazes:keep-audio-bg:lolka','0');
    window.dispatchEvent(new Event('chinazes-prefs-changed'))`);
  await click(sidebar('VK'));
  await check(query(lolka) + '.isAudioMuted()', true);
  console.log('PASS Lolka isolated partition, idle protection, background sound and manual override');
  await click(sidebar('TikTok'));
  await wait(450);
  await guest(tt, 'document.querySelector("textarea").value="unfinished"');
  await click(sidebar('VK'));
  await wait(800);
  assert.equal(await guest(tt, 'document.querySelector("textarea").value'), 'unfinished');
  await click(sidebar('TikTok'));
  await guest(tt, 'document.querySelector("textarea").value="";history.pushState(null,"","/restored")');
  await wait(130);
  await click(sidebar('VK'));
  await check(count(tt), 0);
  await click(sidebar('TikTok'));
  await wait(500);
  assert.equal(await guest(tt, 'location.pathname'), '/restored');
  await run('window.setTimeout=originalTimer;void 0');
  await click(sidebar('VK'));
  console.log('PASS idle unload, draft protection and wake at saved URL');
  const toggleSpaces = () => click('[aria-label="Рабочие пространства"]');
  const input = async (selector, value) =>
    run(
      '(()=>{const el=' +
        query(selector) +
        ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,' +
        JSON.stringify(String(value)) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}))})()',
    );
  await click(sidebar('YouTube'), true);
  await wait(700);
  await click('.tab-chip[title$="/yt2"]');
  await check(query('.tab-chip--active') + '.title', local + '/yt2');
  await toggleSpaces();
  await input('#space-name', 'Работа');
  await click('.hub-save button');
  await check(count('.hub-open'), 1);
  await capture('spaces');
  await toggleSpaces();
  await click('.pane--secondary .pane__close');
  await click(sidebar('TikTok'));
  await toggleSpaces();
  await click('.hub-open');
  await wait(700);
  await check(count('.pane--secondary webview'), 2);
  await check(query('.tab-chip--active') + '.title', local + '/yt2');
  await check(query('.pane--primary') + '.dataset.slot', 'vk');
  console.log('PASS workspace restored both services, tabs and active selection');
  const initial = await run(ids);
  await click('.split-axis');
  await run(
    '(()=>{const s=document.querySelector(".split-size");s.value=70;s.dispatchEvent(new Event("change",{bubbles:true}))})()',
  );
  await check(
    query('.pane--secondary') +
      '.getBoundingClientRect().top > ' +
      query('.pane--primary') +
      '.getBoundingClientRect().bottom',
    true,
  );
  await click('.pane--secondary .pane-focus');
  await check(count('.pane-divider'), 0);
  await click('[aria-pressed=true].pane-focus');
  await check(ids, initial);
  await capture('stack');
  await click('.split-axis');
  await click('.pane--secondary .pane-pop');
  await wait(850);
  const other = require('electron')
    .BrowserWindow.getAllWindows()
    .find((w) => w !== win);
  assert.ok(other, await run(query('.hub-error') + '?.textContent'));
  assert.equal(await other.webContents.executeJavaScript('document.querySelectorAll("webview").length'), 2);
  await check(count('.pane--secondary'), 0);
  await other.webContents.executeJavaScript(`document.querySelector('[title="Поверх всех окон"]').click()`);
  await wait(250);
  assert.ok(other.isAlwaysOnTop(),'pin before slider change');
  await other.webContents.executeJavaScript(`(()=>{
    const slider = document.querySelector('[aria-label="Непрозрачность окна"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'0.7')
    slider.dispatchEvent(new Event('input',{bubbles:true}))
  })()`);
  await wait(250);
  assert.ok(other.isAlwaysOnTop());
  if(process.platform==='win32')assert.ok(Math.abs(other.getOpacity()-0.7)<0.01);
  console.log('PASS native floating window pinning and opacity');
  other.close();
  await check(count('.pane--secondary webview'), 2);
  await wait(650);
  console.log('PASS vertical split, focus, restored guests, detach and return');
  await click('.pane--secondary .pane__close');
  const center = (sel) =>
    run(
      '(()=>{const r=' +
        query(sel) +
        '.getBoundingClientRect();return {x:Math.round(r.x+r.width*.7),y:Math.round(r.y+r.height*.5)}})()',
    );
  await run(query(sidebar('TikTok')) + '.scrollIntoView({block:"center",behavior:"instant"})');
  await wait(350);
  const from = await center(sidebar('TikTok')),
    to = await center('.app__content');
  await check(query(sidebar('TikTok')) + '.contains(document.elementFromPoint(' + from.x + ',' + from.y + '))', true);
  const mouse = (type, point) =>
    win.webContents.sendInputEvent({
      type,
      button: 'left',
      modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
      clickCount: 1,
      ...point,
    });
  await run(query(sidebar('TikTok')) + '.addEventListener("gotpointercapture",e=>window.dragPointer=e.pointerId,{once:true})');
  // Establish hover and pointer capture inside the icon before entering the guest webview.
  win.webContents.sendInputEvent({type:'mouseMove', ...from});
  await wait(120);
  mouse('mouseDown', from);
  await wait(100);
  mouse('mouseMove', {x:from.x+7,y:from.y});
  await wait(80);
  for (let i = 1; i <= 16; i++) {
    mouse('mouseMove', {
      x: Math.round(from.x + ((to.x - from.x) * i) / 16),
      y: Math.round(from.y + ((to.y - from.y) * i) / 16),
    });
    await wait(32);
  }
  await check(query('.zone--right') + '?.dataset.selected', 'true');
  await run(query(sidebar('TikTok')) + '.releasePointerCapture(window.dragPointer)');
  mouse('mouseUp', to);
  await wait(250);
  await check(query('.pane--secondary') + '?.dataset.slot', 'tiktok');
  console.log('PASS sidebar drag to right pane');
  await wait(550);
  const mixer = '[aria-label="Микшер"]';
  const volume = '[data-mix="vk"] input';
  await click(mixer);
  await input(volume, 60);
  await wait(250);
  const gain = () => guest(vk, 'document.querySelector("video").volume');
  assert.equal(await gain(), 0.6);
  await click('[data-mix="vk"] button');
  await check(query(vk) + '.isAudioMuted()', true);
  await click('[data-mix="vk"] button');
  await guest(tt, 'window.postMessage({__chinazesCall:true},location.origin)');
  await wait(300);
  assert.equal(await gain(), 0.15);
  await capture('mixer');
  await guest(tt, 'window.postMessage({__chinazesCall:false},location.origin)');
  await wait(300);
  assert.equal(await gain(), 0.6);
  await click(mixer);
  await toggleSpaces();
  await click('.hub-open');
  await wait(550);
  assert.equal(await gain(), 1);
  console.log('PASS mute, gain, simulated call ducking, workspace volume restore');
  const bell = '.notif-bell__btn';
  const emit = (title) => guest(vk, 'new Notification(' + JSON.stringify(title) + ');void 0');
  await click(bell);
  await click('.alert-dnd input');
  await click(bell);
  await wait(200);
  await emit('silent history');
  await check(badge, '1');
  await click(bell);
  await click('.alert-config');
  await run(
    '(()=>{const s=document.querySelector("[data-alert=vk]");s.value="off";s.dispatchEvent(new Event("change",{bubbles:true}))})()',
  );
  await capture('notifications');
  await click('.alert-dnd input');
  await click(bell);
  await wait(180);
  await emit('blocked');
  await wait(240);
  await check(badge, '');
  await click(bell);
  await check(count('.notif-row'), 1);
  await check(query('.notif-row__title') + '.textContent', 'silent history');
  console.log('PASS do not disturb, per-service block and history');
  await click(bell);
  await run('localStorage.setItem("chinazes:launch-screen","1")');
  await win.loadFile(asset('dist/index.html'));
  await wait(3500);
  await check(count('.hub-start .hub-open'), 1);
  await click('.hub-start .hub-open');
  await wait(750);
  await check(count('.pane--secondary webview'), 2);
  await check(query('.tab-chip--active') + '.title', local + '/yt2');
  await check('JSON.parse(localStorage.getItem("chinazes:hub-v1")).alerts.vk', 'off');
  console.log('PASS launch screen workspace, preference persistence on restart');
};
