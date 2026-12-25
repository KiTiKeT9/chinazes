const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
module.exports = async ({ win, run, click, guest, check, capture, q, ids, vk, yt, tt, asset, ipcMain }) => {
  const exists = (s, v = true) => check('!!' + q(s), v, 5000);
  const rect = (s) => run(q(s) + '.getBoundingClientRect().toJSON()');
  const input = async (s, value) => {
    await run(
      '(()=>{const el=' +
        q(s) +
        ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(value) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))})()',
    );
    await wait(100);
  };
  const key = async (code, shift = false) => {
    await run(
      'window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,code:' +
        JSON.stringify(code) +
        ',shiftKey:' +
        shift +
        '}))',
    );
    await wait(220);
  };
  const close = async () => {
    await click('.modal .modal__close');
    await check('!!' + q('.modal'), false, 5000);
  };
  const home = () => click('.dock-home');
  let note = '',
    game = '';
  ipcMain.handle('notes:add', (_, payload) => {
    note = payload.text;
    return { id: 'test' };
  });
  ipcMain.handle('apps:list', () => ({ apps: [{ id: 'fixture', name: 'Space Test Game' }] }));
  ipcMain.handle('apps:launch', (_, id) => {
    game = id;
    return true;
  });
  await guest(vk, 'document.querySelector("textarea").value="draft"');
  const primary = await run(q(vk) + '.getWebContentsId()');
  await home();
  await input('.dashboard textarea', 'test note');
  await click('[aria-label="Сохранить в заметки"]');
  assert.equal(note, 'test note');
  await click('.dash-top button:last-child');
  await click('[data-widget-toggle=weather]');
  await click('[data-widget-toggle=player]');
  await click('[data-widget=clock] [aria-label="Сдвинуть вправо"]');
  const grid = '.dash-edit button:not([data-widget-toggle])';
  await click(grid);
  await exists('.dash-empty');
  await run(
    `(()=>{const dt=new DataTransfer();dt.setData('application/x-hub-card','clock');const slots=document.querySelectorAll('.dash-empty');slots[slots.length-1].dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))})()`,
  );
  await check('Number(' + q('[data-widget=clock]') + '.style.gridRow)>1', true);
  await click(grid);
  await click('.dash-top button:last-child');
  await check(q('.dash-cards article') + '.dataset.widget', 'note');
  await run(
    `(()=>{const fetch=window.fetch;window.fetch=async(url,...args)=>String(url).startsWith("https://geocoding-api.open-meteo.com/")?Response.json({results:[{id:999,name:"Казань",country:"Россия",latitude:55.8,longitude:49}]}):String(url).startsWith("https://api.open-meteo.com/")?Response.json({current:{temperature_2m:-4,weather_code:71}}):fetch(url,...args)})()`,
  );
  await input('[aria-label=Город]', 'Казань');
  await click('[aria-label="Найти город"]');
  await click('.cities button');
  await check(q('[data-widget=weather] strong') + '?.textContent', '-4°');
  await capture('personal-home');
  await click('[data-widget=weather] .dash-row button');
  await click('[data-widget=weather]>button');
  await key('KeyK');
  await exists('.quick-find');
  await input('.quick-find input', 'space test');
  await click('.quick-find button');
  assert.equal(game, 'fixture');
  await key('KeyK');
  await input('.quick-find input', 'Таймер на 15');
  await click('.quick-find button');
  await check(q('.ai-chat-textarea') + '?.value', 'Таймер на 15 минут');
  await click('[aria-label="Закрыть чат"]');
  await wait(450);
  await key('KeyK');
  await input('.quick-find input', 'ютуб');
  await click('.quick-find button', true);
  await exists(yt);
  await wait(700);
  await click('.tab-chip__close');
  await check('document.querySelectorAll(".tab-chip__close").length', 0);
  await key('KeyT', true);
  await check('document.querySelectorAll(".tab-chip__close").length', 2);
  await key('KeyK');
  await input('.quick-find input', '/yt2');
  await capture('personal-find');
  await click('.quick-find button');
  await check(q('.tab-chip--active') + '.title.endsWith("/yt2")', true);
  console.log('PASS widgets, city fixture, quick note, Ctrl+K, alias, game, inactive tab and Ctrl+Shift+T');
  const layouts = 'button[aria-label="Расположение окон"]';
  await click(layouts);
  await click('[data-shape="5"]');
  await input('[aria-label="Панель 3"]', 'tiktok');
  await input('[aria-label="Панель 4"]', 'lolka');
  await capture('personal-layout');
  await click('.layout-apply');
  await exists(tt);
  await wait(650);
  const visible = 'document.querySelectorAll(".pane:not(.pane--background)").length';
  await check(visible, 4);
  const boxes = async (n) => {
    const r = [];
    for (let i = 0; i < n; i++) r.push(await rect('[data-cell="' + i + '"]'));
    for (const a of r) {
      assert.ok(a.width > 160 && a.height > 105, JSON.stringify(r));
      for (const b of r)
        if (a !== b)
          assert.ok(
            a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1,
            JSON.stringify(r),
          );
    }
  };
  await boxes(4);
  const area = await rect('.app__content');
  const resize = async (selector, x, y) => {
    const r = await rect(selector);
    const from = { x: Math.round(r.x + r.width * 0.25), y: Math.round(r.y + r.height * 0.25) };
    const to = { x: Math.round(area.x + area.width * x), y: Math.round(area.y + area.height * y) };
    for (const [type, point] of [
      ['mouseMove', from],
      ['mouseDown', from],
      ['mouseMove', to],
      ['mouseUp', to],
    ]) {
      win.webContents.sendInputEvent({
        type,
        ...point,
        button: 'left',
        clickCount: 1,
        modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
      });
      await wait(85);
    }
  };
  await resize('.pane-divider', 0.56, 0.25);
  await resize('.grid-divider', 0.25, 0.58);
  const resized = await rect('[data-cell="0"]');
  assert.ok(
    Math.abs(resized.width / area.width - 0.56) < 0.02 &&
      Math.abs(resized.height / area.height - 0.58) < 0.02,
    JSON.stringify({ area, resized }),
  );
  await boxes(4);
  const spaces = () => click('[aria-label="Рабочие пространства"]');
  await spaces();
  await input('#space-name', 'Четыре');
  await click('.hub-save button');
  await spaces();
  await capture('personal-grid');
  const before = await run(ids);
  await click('[data-cell="3"] .pane-focus');
  await check(visible, 1);
  await click('[data-cell="3"] .pane-focus');
  await check(visible, 4);
  await click('.pane__swap');
  await check(ids, before);
  await click('.pane__swap');
  await click('[data-cell="2"] .pane__close');
  await check(visible, 3);
  await boxes(3);
  await key('KeyT', true);
  await check(visible, 4);
  await boxes(4);
  for (const i of [3, 4, 1]) {
    await click(layouts);
    await click('[data-shape="' + i + '"]');
    await click('.layout-apply');
    await boxes(i === 1 ? 2 : 3);
  }
  await spaces();
  await click('.hub-open');
  await check(visible, 4);
  await boxes(4);
  const reopened = await rect('[data-cell="0"]');
  assert.ok(
    Math.abs(reopened.width - resized.width) < 2 && Math.abs(reopened.height - resized.height) < 2,
    JSON.stringify({ resized, reopened }),
  );
  assert.equal(await run(q(vk) + '.getWebContentsId()'), primary);
  assert.equal(await guest(vk, 'document.querySelector("textarea").value'), 'draft');
  console.log('PASS four panels, focus, swap, undo, three-panel layouts and retained draft');
  await click('.dock-handle');
  await click('.dock-pref .feature-toggle input');
  await close();
  await wait(1100);
  const [w, h] = await run('[innerWidth,innerHeight]');
  assert.ok((await rect('.sidebar')).top >= h - 2, JSON.stringify(await rect('.sidebar')));
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.floor(w / 2), y: h - 4 });
  await check(q('.sidebar') + '.getBoundingClientRect().bottom<=innerHeight+1', true, 2600);
  for (const [side, x, y, hidden, shown] of [
    ['left', 4, h / 2, 'right<=1', 'left>=0'],
    ['right', w - 4, h / 2, 'left>=innerWidth-1', 'right<=innerWidth+1'],
    ['top', w / 2, 4, 'bottom<=1', 'top>=0'],
  ]) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.floor(w / 2), y: Math.floor(h / 2) });
    await click('.dock-handle');
    await click('.dock-positions [data-edge=' + side + ']');
    await close();
    await check(q('.sidebar') + '.getBoundingClientRect().' + hidden, true, 3200);
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.floor(x), y: Math.floor(y) });
    await check(q('.sidebar') + '.getBoundingClientRect().' + shown, true, 3200);
  }
  await home();
  await exists('.dashboard');
  await click('[aria-label=Settings]');
  await click('.modal__seg-btn:last-child');
  await input('[aria-label="Скругление углов"]', 30);
  await input('[aria-label="Отступы"]', 25);
  await run(`(async()=>{
  const cv=document.createElement("canvas");cv.width=240;cv.height=144;const c=cv.getContext("2d");
  const stream=cv.captureStream(12), recorder=new MediaRecorder(stream,{mimeType:'video/webm'}), chunks=[];
  const done=new Promise(resolve=>recorder.onstop=resolve);recorder.ondataavailable=e=>chunks.push(e.data);recorder.start();
  for(let i=0;i<6;i++){c.fillStyle='hsl('+(220+i*12)+' 60% 36%)';c.fillRect(0,0,240,144);await new Promise(r=>setTimeout(r,100))}
  recorder.stop();await done;stream.getTracks().forEach(t=>t.stop());
  const el=document.querySelector('[aria-label="Выбрать видеофон"]'),dt=new DataTransfer();dt.items.add(new File(chunks,'fixture.webm',{type:'video/webm'}));el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));
 })()`);
  await exists('.look-preview video');
  await close();
  await check(q('.app') + '.dataset.scene', 'movie');
  await check(q('.scene-video') + '.muted', true);
  if (!(await run("document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches")))
    await check(q('.scene-video') + '.paused', false);
  await home();
  await check(q('.scene-video') + '.paused', true);
  await win.loadFile(asset('dist/index.html'));
  await wait(3200);
  await check(q('.app') + '.dataset.scene', 'movie');
  await check(q('.app') + '.dataset.hideDock', 'true');
  await home();
  await check(q('.dash-cards article') + '.dataset.widget', 'note');
  await check('getComputedStyle(' + q('.app') + ').getPropertyValue("--panel-radius")', '30px');
  await click('[aria-label=Settings]');
  await click('.modal__seg-btn:last-child');
  await click('.video-choose button:last-child');
  await exists('.scene-video', false);
  console.log('PASS dock hide/reveal, custom spacing, local video import, pause, restart and deletion');
};
