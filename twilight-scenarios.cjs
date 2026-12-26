const wait = require('node:timers/promises').setTimeout;
const { app, webContents, shell, session, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
module.exports = async function ({
  win,
  run,
  click,
  guest,
  check,
  capture,
  q,
  ids,
  vk,
  yt,
  asset,
  local,
  exists,
  ready,
  send,
}) {
  const guests = await run(ids);
  const settings = async () => {
    await click('[aria-label=Settings]');
    await click('.modal__seg-btn:last-child');
    await exists('.look');
    await wait(750);
  };
  const scene = (id) => check(q('.app') + '.dataset.scene', id);
  await scene('dusk');
  await click('[aria-label="Главная"]');
  await exists('.launch-screen');
  await settings();
  await check(q('[data-snow=auto]') + '.getAttribute("aria-pressed")', 'true');
  await click('[data-snow=off]');
  await check('!!' + q('.snowfall'), false);
  await click('[data-snow=on]');
  await exists('.look-preview .snowfall');
  await check('getComputedStyle(' + q('.snowfall') + ').pointerEvents', 'none');
  await run(q('.snow-settings') + '.scrollIntoView({block:"center"})');
  await wait(420);
  await capture('winter-settings');
  await click('.modal .modal__close');
  await check('!!' + q('.modal'), false, 5000);
  await wait(450);
  const snow = q('.twilight > .snowfall');
  await check(snow + '?.clientHeight === innerHeight', true);
  const pixels = () =>
    run(
      '(()=>{const c=' +
        snow +
        ';return c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(n=>n!==0)})()',
    );
  await capture('twilight-home');
  assert.equal(await pixels(), true);
  // Electron suspends the display clock in a hidden test window. Step it deterministically.
  const exerciseAnimation = await run(`(() => {
    const canvas = ${snow};
    const original = Object.getOwnPropertyDescriptor(document, 'hidden');
    const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
    const queue = new Map();
    let sequence = 0;
    function step() {
      const callbacks = [...queue.values()];
      queue.clear();
      for (const cb of callbacks) cb(performance.now() + 100);
    }
    function visibility(hidden) {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    try {
      window.requestAnimationFrame = callback => { queue.set(--sequence,callback); return sequence };
      window.cancelAnimationFrame = id => id < 0 ? queue.delete(id) : cancel.call(window,id);
      visibility(false);
      const first = canvas.toDataURL();
      step();
      const moving = first !== canvas.toDataURL();
      visibility(true);
      const frozen = canvas.toDataURL();
      step();
      return [moving === !matchMedia('(prefers-reduced-motion: reduce)').matches, frozen === canvas.toDataURL()];
    } finally {
      window.requestAnimationFrame = request;
      window.cancelAnimationFrame = cancel;
      if (original) Object.defineProperty(document, 'hidden', original);
      else delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    }
  })()`);
  assert.deepEqual(exerciseAnimation, [true, true]);
  await check(ids, guests);
  await click('[aria-label="AI Chat"]');
  await ready();
  await send('Который час?');
  await exists('.ai-msg--assistant');
  await wait(450);
  await capture('twilight-small');
  win.setContentSize(1480, 906);
  await wait(350);
  await capture('twilight-chat');
  await click('[aria-label=VK]');
  await check(ids, guests);
  await check(snow + '.clientHeight === ' + q('.titlebar') + '.clientHeight', true);
  await click('.expand-workspace');
  await check('!!' + snow, false);
  await click('.expand-workspace');
  await check(
    q('.pane--primary') +
      '.getBoundingClientRect().right < ' +
      q('.ai-chat-panel') +
      '.getBoundingClientRect().left',
    true,
  );
  await run(
    q('.chat-divider') + '.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true}))',
  );
  await check(q('.chat-divider') + '.getAttribute("aria-valuenow")', '37');
  // Real mouse input also triggers the document-level outside-click handler.
  const grab = await run(`(() => {
    const r = document.querySelector('.chat-divider span').getBoundingClientRect();
    return {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2)};
  })()`);
  const dragChat = (type, dx) => win.webContents.sendInputEvent({
    type, x: grab.x + dx, y: grab.y, button: 'left', clickCount: 1,
    modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
  });
  dragChat('mouseDown', 0);
  await check('!!document.querySelector(".resizing-chat")', true);
  for (let n = 1; n <= 12; n++) dragChat('mouseMove', -10 * n);
  await check(q('.ai-chat-panel') + '.offsetWidth > window.innerWidth * .42', true);
  dragChat('mouseUp', -120);
  await check('!!document.querySelector(".resizing-chat")', false);
  await check('Number(localStorage.getItem("chinazes:chat-width")) > 42', true);
  await check(ids, guests);
  console.log('PASS drag Chez divider without closing the panel or reloading the guest');
  await click('[aria-label=YouTube]', true);
  await exists('.pane--secondary');
  await capture('twilight-split');
  await click('.pane__swap');
  await check(q('.pane--primary') + '.dataset.slot', 'youtube');
  await click('.pane__swap');
  await click('.pane--secondary .pane__close');
  await click('[aria-label="AI Chat"]');
  await wait(1100);
  await click('[aria-label="Главная"]');
  await settings();
  await capture('twilight-backgrounds');
  await click('[data-scene="polar"].look-swatch');
  await scene('polar');
  await click('[data-scene="dawn"].look-swatch');
  await scene('dawn');
  const upload = (bad) =>
    run(
      '(async()=>{const f=document.querySelector(".look input[type=file]");const d=new DataTransfer();const blob=' +
        (bad
          ? '"bad"'
          : 'await (await fetch(document.querySelector(".look-swatch").style.backgroundImage.slice(5,-2))).blob()') +
        ';d.items.add(new File([blob],"test.png",{type:"image/png"}));f.files=d.files;f.dispatchEvent(new Event("change",{bubbles:true}));})()',
    );
  await upload(true);
  await exists('.look [role=alert]');
  await scene('dawn');
  await upload(false);
  await scene('custom');
  await click('.look-mode button:last-child');
  await check('!!' + q('.twilight'), false);
  await check('!!' + q('.snowfall'), false);
  await click('.look-mode button:first-child');
  await scene('custom');
  await win.loadFile(asset('dist/index.html'));
  await wait(3600);
  await scene('custom');
  await settings();
  await check(q('[data-snow=on]') + '.getAttribute("aria-pressed")', 'true');
  await click('[data-snow=off]');
  await click('.modal .modal__close');
  await wait(500);
  await check('!!' + q('.snowfall'), false);
  console.log(
    'PASS seasonal default, snow preview, canvas, guests, expanded mode, classic theme and saved switch',
  );
  await settings();
  await click('.look input[type=file]+.look-row div button:last-child');
  await scene('dusk');
  await check('!!' + q('.look-swatch[data-scene=custom]'), false);
  const search = session.fromPartition('assistant-browser');
  let searched = false;
  search.webRequest.onBeforeRequest({ urls: ['https://www.google.com/*'] }, (details, cb) => {
    if (new URL(details.url).searchParams.get('q') === 'горы') searched = true;
    cb({ redirectURL: local + '/fake-search' });
  });
  await click('.look-web button');
  await exists('.look-browser webview');
  await check(q('.look-browser webview') + '.getURL()', local + '/fake-search', 5000);
  await run(
    '(()=>{const field=' +
      q('.look-browser form input') +
      ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"горы");field.dispatchEvent(new Event("input",{bubbles:true}));})()',
  );
  await click('.look-browser form button:last-child');
  for (let i = 0; !searched && i < 30; i++) await wait(100);
  assert.ok(searched);
  await click('.look-web button');
  await run(
    '(async()=>{const blob=await (await fetch(document.querySelector(".look-swatch").style.backgroundImage.slice(5,-2))).blob();const data=new DataTransfer();data.items.add(new File([blob],"paste.png",{type:"image/png"}));window.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data}));})()',
  );
  await scene('custom');
  await click('.look input[type=file]+.look-row div button:last-child');
  await scene('dusk');
  console.log('PASS embedded image search (local redirect), clipboard image paste');
  console.log(
    'PASS wallpaper import, validation, persistence, removal, workspace, chat, pane resizing and classic mode',
  );
  await click('.modal .modal__close');
  await wait(650);
  const guestView = webContents.fromId(await run(q(vk) + '.getWebContentsId()'));
  const { wallpaperMenu, readPicture } = require(asset('src/main/wallpaper-menu.js'));
  let menu;
  wallpaperMenu(
    guestView,
    () => win,
    (items) => {
      menu = items;
    },
  );
  await guest(
    vk,
    '(async()=>{const i=new Image();i.style="width:100%;height:100%;object-fit:cover;position:fixed;inset:0";i.src="/wallpaper.png";document.body.replaceChildren(i);await i.decode();})()',
  );
  await wait(550);
  for (const type of ['mouseDown', 'mouseUp'])
    guestView.sendInputEvent({ type, x: 70, y: 65, button: 'right', clickCount: 1 });
  for (let i = 0; !menu && i < 30; i++) await wait(100);
  assert.equal(menu?.[0].label, 'Установить как фон Chinazes');
  await menu[0].click();
  await scene('custom');
  await check('!!' + q('.look-notice'), true);
  await assert.rejects(readPicture(guestView.session, 'file:///forbidden.png'));
  await assert.rejects(readPicture(guestView.session, local + '/html'));
  console.log(
    'PASS real webview picture context menu, successful HTTP image import, non-image and file scheme rejected',
  );
  const fixtures = path.join(app.getPath('userData'), 'Избранное и игры');
  fs.mkdirSync(fixtures);
  for (const name of ['Одна игра', 'Вторая-игра']) {
    assert.ok(
      shell.writeShortcutLink(path.join(fixtures, name + '.lnk'), 'create', {
        target: process.execPath,
        args: name,
      }),
    );
  }
  fs.writeFileSync(
    path.join(fixtures, 'Epic.url'),
    '[InternetShortcut]\nURL=com.epicgames.launcher://apps/Foo?action=launch',
  );
  fs.writeFileSync(path.join(fixtures, 'Страница.url'), '[InternetShortcut]\nURL=https://example.org');
  require(asset('src/main/apps-scanner.js')).register({ dirs: [fixtures], steamLibrary: async () => [] });
  await click('[aria-label="Другие инструменты"]');
  await click('[aria-label="Apps"]');
  await click('.apps-launcher__head button[title^="Найти"]');
  await check('document.querySelectorAll(".app-tile").length', 3, 10000);
  const library = await run('window.chinazes.apps.list()');
  assert.equal(new Set(library.apps.map((a) => a.id)).size, 3);
  assert.ok(library.apps.some((a) => a.icon?.startsWith('file:///')));
  const extra = path.join(app.getPath('userData'), 'Отдельная папка');
  fs.mkdirSync(extra);
  fs.writeFileSync(path.join(extra, 'Ubisoft.url'), '[InternetShortcut]\nURL=uplay://launch/1234/0');
  const originalDialog = dialog.showOpenDialog;
  try {
    dialog.showOpenDialog = async () => ({ filePaths: [extra] });
    await click('.apps-launcher__head button[title^="Выбрать дополнительную"]');
    await check('document.querySelectorAll(".app-tile").length', 4);
    await click('.apps-launcher__head button[title^="Найти"]');
    await check(q('.apps-path span') + '.textContent', extra);
    await click('.apps-path button');
    await check('document.querySelectorAll(".app-tile").length', 3);
    assert.ok(fs.existsSync(path.join(extra, 'Ubisoft.url')));
  } finally {
    dialog.showOpenDialog = originalDialog;
  }
  await wait(650);
  await capture('twilight-library');
  await run(
    '(()=>{const field=' +
      q('.apps-launcher__search') +
      ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"вторая игра");field.dispatchEvent(new Event("input",{bubbles:true}));})()',
  );
  await check('document.querySelectorAll(".app-tile").length', 1);
  await check(q('.app-tile__name') + '.textContent', 'Вторая-игра');
  await capture('twilight-games');
  console.log(
    'PASS real Windows shortcuts, unique IDs and icons, cache, game URL filtering and launcher search',
  );
};
