const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({ win, run, click, guest, check, capture, q, ids, vk, yt, asset }) => {
  const rect = (sel) => run(q(sel) + '.getBoundingClientRect().toJSON()');
  const edge = (side) => check(q('.app') + '.dataset.dock', side);
  const close = async () => {
    await click('.modal .modal__close');
    await wait(420);
  };
  const setSide = (side) => click('.dock-positions [data-edge=' + side + ']');
  const pinned = (sel) => check('!!' + q('.sidebar__nav [data-icon=' + sel + ']'), true);
  const openMore = () => click('[aria-label="Другие инструменты"]');
  const zoom = '[aria-label="Масштаб страниц"].hub-trigger';
  const screen = () => run('[innerWidth,innerHeight]');
  const assertMenu = async () => {
    await openMore();
    const r = await rect('.dock-tools');
    const [w, h] = await screen();
    assert.ok(r.left >= 0 && r.right <= w && r.top >= 0 && r.bottom <= h, JSON.stringify(r));
    await check(
      '[...document.querySelectorAll(".dock-tools span")].every(s=>s.scrollWidth<=s.clientWidth+1)',
      true,
    );
  };
  const drag = async (side, cancel = false) => {
    const [w, h] = await screen();
    const g = await rect('.dock-handle');
    const from = { x: Math.round(g.x + g.width / 2), y: Math.round(g.y + g.height / 2) };
    await check('!!document.elementFromPoint(' + from.x + ',' + from.y + ')?.closest(".dock-handle")', true);
    const to = {
      x: side === 'right' ? w - 30 : side === 'left' ? 30 : Math.floor(w / 2),
      y: side === 'top' ? 30 : side === 'bottom' ? h - 30 : Math.floor(h / 2),
    };
    const mouse = (type, p) =>
      win.webContents.sendInputEvent({
        type,
        button: 'left',
        clickCount: 1,
        modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
        ...p,
      });
    win.webContents.sendInputEvent({ type: 'mouseMove', ...from });
    await wait(95);
    mouse('mouseDown', from);
    await wait(100);
    mouse('mouseMove', { x: from.x + 8, y: from.y });
    await wait(100);
    mouse('mouseMove', to);
    await check(q('.dock-guide [data-current=true]') + '?.dataset.edge', side);
    if (cancel) await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
    mouse('mouseUp', to);
    await wait(260);
    await check('!!' + q('.dock-guide'), false);
    if (!cancel) await edge(side);
  };

  await edge('bottom');
  const initial = await rect(vk);
  await click('.expand-workspace');
  const big = await rect(vk);
  assert.ok(big.width > initial.width && big.height > initial.height + 60);
  await click('.expand-workspace');
  await click('[aria-label="YouTube"]', true);
  await wait(800);
  const guests = await run(ids);
  await guest(vk, 'document.querySelector("textarea").value="draft"');
  await guest(yt, 'window.marker=57');
  const left = await rect(vk),
    right = await rect(yt);
  await click('.expand-workspace');
  assert.ok((await rect(vk)).height > left.height + 60);
  assert.ok((await rect(yt)).height > right.height + 60);
  await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
  await check(q('.expand-workspace') + '.getAttribute("aria-pressed")', 'false');
  await click(zoom);
  const scale = (sel) => 'Math.round(' + q(sel) + '.getZoomFactor()*100)';
  await click('[data-zoom="0"] button:last-child');
  await check(scale(vk), 110);
  await check(scale(yt), 100);
  await click('[data-zoom="-1"] button:last-child');
  await check(scale(vk), 120);
  await check(scale(yt), 110);
  await capture('dock-zoom');
  await click('[data-zoom="-1"] button:nth-child(2)');
  await check(scale(vk), 100);
  await check(scale(yt), 100);
  await click(zoom);
  await click('.pane--secondary .pane-focus');
  assert.ok((await rect(yt)).width > right.width * 1.7);
  await click('.pane--secondary .pane-focus');
  await check(ids, guests);
  console.log('PASS enlarge one and both, focus, separate and combined page zoom with reset');

  await assertMenu();
  await capture('dock-tools');
  await click('.dock-tools button[title="Настроить панель"]');
  await check('!!' + q('.dock-positions'), true);
  await click('[data-pin=vk]');
  await check('!!' + q('.sidebar__nav [data-icon=vk]'), false);
  await setSide('left');
  await wait(480);
  await capture('dock-settings');
  await check(
    'Array.from(document.querySelectorAll(".modal__seg-btn")).every(b=>b.scrollWidth<=b.clientWidth+1)',
    true,
  );
  await close();
  await check(ids, guests);
  await click('.dock-home');
  await check('!!' + q('.launch-screen__card[title="VK"]'), true);
  await click('.dock-home');
  await wait(380);
  await drag('bottom', true);
  await edge('left');
  await drag('right');
  await drag('top');
  await drag('bottom');
  await drag('left');
  await check(ids, guests);
  assert.equal(await guest(vk, 'document.querySelector("textarea").value'), 'draft');
  assert.equal(await guest(yt, 'window.marker'), 57);
  console.log('PASS native mouse drag, cancel, unpin still on home, same webviews and draft retained');

  win.setContentSize(1000, 640);
  await wait(350);
  await click('[aria-label="AI Chat"]');
  await wait(850);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    await click('.dock-handle');
    await setSide(side);
    await click('.size-grid .size-card:last-child');
    await close();
    await edge(side);
    const r = await rect('.sidebar'),
      body = await rect('.app__content'),
      chat = await rect('.ai-chat-panel');
    assert.ok(
      chat.left > body.right && Math.abs(chat.top - body.top) < 2 && Math.abs(chat.bottom - body.bottom) < 2,
      JSON.stringify({ side, r, body, chat }),
    );
    const [w, h] = await screen();
    assert.ok(
      r.top >= 0 && r.left >= 0 && r.right <= w + 1 && r.bottom <= h + 1,
      JSON.stringify({ side, r }),
    );
    if (side === 'left') assert.ok(r.right < body.left);
    if (side === 'right') assert.ok(r.left > chat.right);
    if (side === 'top') assert.ok(r.bottom < body.top);
    if (side === 'bottom') assert.ok(r.top > body.bottom);
    const horizontal = ['top', 'bottom'].includes(side);
    const prop = horizontal ? 'scrollLeft' : 'scrollTop';
    await click('.dock-next');
    await check(q('.sidebar__nav') + '.' + prop + '>0', true);
    await assertMenu();
    await capture('dock-' + side);
    await openMore();
  }
  await check(ids, guests);
  await click('[aria-label="AI Chat"]');
  await wait(700);
  await click('.dock-handle');
  await setSide('right');
  await click('.size-card:nth-child(2)');
  await click('.dock-pref-head button:last-child');
  await check('document.querySelectorAll(".sidebar__nav .tab").length', 0);
  await click('[data-pin=youtube]');
  await pinned('youtube');
  await close();
  await click('.dock-home');
  await capture('dock-home');
  await click('[data-pin-home=vk]');
  await pinned('vk');
  await click('[data-pin-home=vk]');
  await check('!!' + q('.sidebar__nav [data-icon=vk]'), false);
  await check(ids, guests);
  await win.loadFile(asset('dist/index.html'));
  await wait(2400);
  await edge('right');
  await pinned('youtube');
  await check('document.querySelectorAll(".sidebar__nav .tab").length', 1);
  await check('!!' + q(vk), true);
  console.log('PASS all four edges, compact window, chat, toolbar bounds, overflow, selection and restart');
  await click('.dock-home');
  await click('.launch-screen__card[title=VK]', true);
  const copy = '[data-slot="vk:copy"] webview';
  await check('!!' + q(copy), true);
  await wait(600);
  await click(zoom);
  await click('[data-zoom="-1"] button:last-child');
  await check(scale(vk), 110);
  await check(scale(copy), 110);
  await check('document.querySelectorAll(".zoom-line").length', 1);
  await click('[data-zoom="-1"] button:last-child');
  await check(scale(vk), 120);
  await check(scale(copy), 120);
  await click('[data-zoom="-1"] button:nth-child(2)');
  await check(scale(vk), 100);
  await check(scale(copy), 100);
  console.log('PASS shared zoom for two copies of the same site');
  await click(zoom);
  await click('.dock-home');
  for (const id of ['vk', 'telegram', 'spotify']) await click('[data-pin-home=' + id + ']');
  win.setContentSize(1360, 1080);
  await wait(470);
  const pin = '[data-pin-home=vk]';
  const button = await rect(pin);
  const pos = { x: Math.round(button.x + button.width / 2), y: Math.round(button.y + button.height / 2) };
  win.webContents.sendInputEvent({ type: 'mouseMove', ...pos });
  await check('getComputedStyle(' + q(pin) + ').opacity', '1');
  await check('!!document.elementFromPoint(' + pos.x + ',' + pos.y + ')?.closest("' + pin + '")', true);
  await capture('dock-pinned');
  for (const expected of ['false', 'true']) {
    for (const type of ['mouseDown', 'mouseUp']) {
      win.webContents.sendInputEvent({ type, ...pos, button: 'left', clickCount: 1 });
    }
    await check(q(pin) + '.getAttribute("aria-pressed")', expected);
  }
  await pinned('vk');
  console.log('PASS hover and native pin/unpin on home');
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 10, y: 10 });
  await assertMenu();
  await capture('dock-pinned-menu');
};
