const { app, dialog, ipcMain } = require('electron');
const wait = require('node:timers/promises').setTimeout;
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
module.exports = async ({ win, run, click, guest, check, capture, q, ids, vk, yt, asset, requests }) => {
  const field = async (sel, value) => {
    await run(
      '(()=>{const e=' +
        q(sel) +
        ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,' +
        JSON.stringify(value) +
        ');e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));})()',
    );
    await wait(100);
  };
  const close = () => click('button[aria-label="Закрыть управление"]'),
    menu = () => click('.cc-open');
  const page = (k) => click('[data-section=' + k + ']');
  const has = (s, v = true) => check('!!' + q(s), v, 4600);
  const shot = async (k) => {
    await wait(200);
    await capture('next-' + k);
  };
  const content = (s) => q(s) + '?.textContent';
  const note = 'local fixture 42';
  const filePath = path.join(app.getPath('userData'), 'testing.chz');
  const { unseal } = require(asset('src/main/archive.js'));
  const testApps = [{ id: 'test', name: 'Lumina', source: 'manual' }];
  ipcMain.handle('apps:list', () => ({ apps: testApps }));
  ipcMain.handle('apps:folders:get', () => []);
  ipcMain.handle('apps:launch', (_, id) => {
    assert.equal(id, 'test');
    win.webContents.send('center:event', {
      kind: 'start',
      id,
      name: 'Lumina',
      steam: false,
      automatic: false,
    });
    return true;
  });
  dialog.showSaveDialog = async () => ({ filePath });
  dialog.showOpenDialog = async () => ({ filePaths: [filePath] });
  await guest(vk, 'document.querySelector("textarea").value="draft"');
  await click('[aria-label=YouTube]', true);
  await wait(950);
  const before = await run(ids);
  // Pin only the hint assertion to daytime, even on overnight CI.
  await run('window.realHour = Date.prototype.getHours; Date.prototype.getHours=()=>12;void 0');
  await click('.dock-ai');
  await has('.chez-suggestion');
  await click('.chez-suggestion button');
  await run('Date.prototype.getHours=window.realHour;delete window.realHour');
  await check(q('.ai-chat-textarea') + '.value', 'Поменяй панели местами');
  assert.equal(requests.length,0);
  await field('.ai-chat-textarea','');
  await click('.dock-ai');
  await has('.ai-chat-panel', false);
  await has('.app__equalizer');
  await menu();
  await has('.cc-shell');
  await click('.cc-intro button');
  await shot('desk');
  await page('style');
  await click('.cc-gallery button:nth-child(3)');
  await check(q('.app') + '.dataset.scene', 'dawn');
  await shot('style');
  await click('.theme-editor button');
  await field('[aria-label="Подсветка от обоев"]', '44');
  await has('.ambient-light',false);
  await run(q('.theme-editor')+'.scrollIntoView({block:"center"})');
  await shot('theme-editor');
  await click('.theme-editor .cc-primary');
  await has('.ambient-light');
  await check(q('.ambient-light')+'.style.opacity','0.44');
  console.log('PASS isolated theme preview and ambient lighting');
  await click('.frame-editor summary');
  await click('.frame-editor .cc-swatch');
  await check(q('[data-slot=vk]') + '.dataset.styled', 'yes');
  await check(q('[data-slot=youtube]') + '.hasAttribute("data-styled")', false);
  await run(q('.frame-editor') + '.scrollIntoView({block:"center"})');
  await shot('frames');
  await click('.cc-form > .cc-chips:first-child button:last-child');
  await field('[placeholder="Название темы"]', 'Игры');
  await click('form.cc-line button');
  await check('JSON.parse(localStorage.getItem("chinazes:themes"))[0].theme.panels.vk.color','#ccbaff');
  await page('system');
  await has('.cc-truncate');
  await click('.cc-chips button:last-child');
  await check(q('.app') + '.dataset.power', 'eco');
  await has('.app__equalizer',false);
  await shot('system');
  await page('events');
  await field('[aria-label="Текст напоминания"]', 'Обсудить новую версию');
  await field('[aria-label="Дата и время"]', '2030-03-05T14:30');
  await click('.cc-plan button');
  await has('[aria-label="Удалить напоминание"]');
  await run(
    'window.dispatchEvent(new CustomEvent("chinazes-notification",{detail:{serviceId:"vk",serviceName:"VK",payload:{title:"Команда проекта",body:"Встречаемся завтра в 14:30"}}}))',
  );
  await wait(2000);
  await shot('events');
  await page('backup');
  const store = (op) =>
    run(
      'new Promise((resolve,reject)=>{const r=indexedDB.open("chinazes-assistants");r.onsuccess=()=>{const tx=r.result.transaction(["chats","profiles"],"readwrite");const chats=tx.objectStore("chats");const profiles=tx.objectStore("profiles");tx.onabort=()=>reject(tx.error);' +
        op +
        '}})',
    );
  await store(
    'chats.put({messages:[{role:"user",content:"History sample"}],revision:1},["chez",""]);tx.oncomplete=()=>resolve(true)',
  );
  await run('window.chinazes.notes.add({text:' + JSON.stringify(note) + '})');
  const enter = async () => field('[aria-label="Пароль копии"]', 'demo-chinazes-passphrase');
  await enter();
  await field('[aria-label="Повтор пароля"]', 'demo-chinazes-passphrase');
  await click('.cc-form .cc-primary');
  await check(content('[role=status]'), 'Зашифрованная копия сохранена.', 6000);
  assert.ok(fs.existsSync(filePath));
  assert.ok(!fs.readFileSync(filePath).includes(note));
  const { data } = await unseal(fs.readFileSync(filePath), 'demo-chinazes-passphrase');
  assert.equal(data.hub.power, 'eco');
  assert.equal(data.hub.resume, true);
  assert.ok(
    data.chats.some(([key, row]) => key[0] === 'chez' && row.messages?.[0]?.content === 'History sample'),
  );
  await shot('vault');
  await click('.cc-chips button:nth-child(2)');
  await enter();
  await click('.cc-form .cc-primary');
  await check(content('.cc-form .cc-primary'), 'Применить выбранные данные', 6000);
  await click('.cc-form .cc-primary');
  await check(content('.cc-form [role=status]') + '?.includes("Готово")', true, 4600);
  assert.equal((await run('window.chinazes.notes.list()')).length, 1);
  const restored = await store(
    'const all=profiles.getAll();all.onsuccess=()=>{const copy=all.result.find(p=>p.name.endsWith("· копия"));if(!copy)return resolve(null);const entry=chats.get([copy.id,""]);entry.onsuccess=()=>resolve([copy.launch,entry.result?.messages?.[0]?.content])}',
  );
  assert.deepEqual(restored, [false, 'History sample']);
  console.log('PASS metrics, session preference, themes, reminders, archive export and import');
  await close();
  await run(q('.tab-chip') + '.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))');
  await field('[aria-label="Имя группы"]', 'Проект');
  await run(q('.group-edit') + '.requestSubmit()');
  await check(content('.group-label'), 'Проект');
  await click('.tab-axis');
  await check(q('.service--tabbed') + '.dataset.vertical', 'true');
  await run(`(() => {
    const [a,b]=document.querySelectorAll('.tabs .tab-chip:not(.tab-chip--new)');
    const dataTransfer = new DataTransfer();
    for (const [el,kind] of [[a,'dragstart'],[b,'dragover'],[b,'drop'],[a,'dragend']])
      el.dispatchEvent(new DragEvent(kind,{bubbles:true,dataTransfer}));
  })()`);
  await check('!!document.querySelectorAll(".tabs .tab-chip")[1].querySelector(".group-label")', true);
  await click('.group-label');
  await click('.group-edit .cc-chips button:first-child');
  await check(q('.tabs .tab-chip') + '.dataset.pinned','true');
  assert.deepEqual(await run(ids), before);
  await shot('tabs');
  await click('.tab-axis');
  const rect = (s) => run(q(s) + '.getBoundingClientRect().toJSON()');
  const a = await rect('.pane-grip'),
    b = await rect('[data-cell="1"]');
  for (const [type, r] of [
    ['mouseMove', a],
    ['mouseDown', a],
    ['mouseMove', b],
    ['mouseUp', b],
  ]) {
    win.webContents.sendInputEvent({
      type,
      button: 'left',
      clickCount: 1,
      modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
      x: Math.round(r.x + r.width / 2),
      y: Math.round(r.y + r.height / 2),
    });
    await wait(100);
  }
  await check(q('[data-cell="0"]') + '.dataset.slot', 'youtube');
  await check(ids, before);
  assert.equal(await guest(vk, 'document.querySelector("textarea").value'), 'draft');
  await click('[data-cell="1"] .pane-focus');
  await check(q('[data-cell="1"] .pane-focus') + '.getAttribute("aria-pressed")', 'true');
  await win.loadFile(asset('dist/index.html'));
  await wait(4000);
  await check(q('[data-cell="0"]') + '.dataset.slot', 'youtube');
  await has(vk);
  await check(q('[data-cell="1"] .pane-focus') + '?.getAttribute("aria-pressed")', 'true');
  await click('[data-cell="1"] .pane-focus');
  await check(content('.group-label'), 'Проект');
  console.log('PASS real drag without reload, resume on restart and persisted tab groups');
  await check(q('.tabs .tab-chip') + '.dataset.pinned','true');
  await run(
    'new Promise(resolve=>{const r=indexedDB.open("chinazes-assistants");r.onsuccess=()=>{const tx=r.result.transaction("profiles","readwrite");const s=tx.objectStore("profiles");const req=s.get("chez");req.onsuccess=()=>{for(const id of ["chez","code"])s.put({...req.result,id,name:id==="chez"?"Чез":"Кодер",specialty:id==="code"?"code":"",provider:"ollama",model:"test-only",skills:{search:true}})};tx.oncomplete=()=>resolve(true)}})',
  );
  await menu();
  await page('lab');
  await wait(350);
  await field('[aria-label="Задание"]', 'Проверь пример кода');
  await shot('lab');
  await click('fieldset button.cc-primary');
  await check('document.querySelectorAll(".cc-main pre").length', 2);
  assert.equal(requests.length, 2);
  assert.ok(requests[1].messages[1].content.includes('Результат 1'));
  await guest(
    yt,
    'document.body.insertAdjacentHTML("beforeend","<ytd-transcript-segment-renderer><div class=segment-text>Тестовое видео</div></ytd-transcript-segment-renderer>")',
  );
  await click('.cc-chips button:nth-child(2)');
  await click('fieldset .cc-line button');
  await check(q('[aria-label="Данные"]') + '.value', 'Тестовое видео');
  await page('desk');
  await click('.cc-shortcuts button:last-child');
  await has('.cc-tile');
  await click('.cc-tile-tools button');
  await click('.cc-tile-tools button:last-child');
  await click('.cc-game input');
  // Set a fresh draft after the explicit reload in the resume test.
  await guest(vk, 'document.querySelector("textarea").value="draft"');
  const normalHub = await run('localStorage.getItem("chinazes:hub-v1")');
  await field('[aria-label="Добавить вкладку игры"]', 'vk');
  await field('[aria-label="Добавить вкладку игры"]', 'youtube');
  await field('[aria-label="Добавить громкость игры"]','vk');
  await field('[aria-label="В игре · VK"]','0');
  await field('[aria-label="Добавить громкость игры"]','youtube');
  await field('[aria-label="В игре · YouTube"]','35');
  await click('.game-profile input[type=checkbox]');
  // Isolate model lifecycle from any real server on the developer's PC.
  const unloaded=[];
  let external=false;
  ipcMain.removeHandler('ai:list-local-models');
  ipcMain.removeHandler('ai:local-server');
  ipcMain.handle('ai:list-local-models',(_,provider)=>provider==='strata'
    ? {ok:true,models:['heavy'],loaded:['heavy'],external} : {ok:true,models:[]});
  ipcMain.handle('ai:local-server',(_,provider,action,model)=>unloaded.push([provider,action,model]));
  await click('.game-profile label:last-child input');
  await run(q('.game-profile')+'.scrollIntoView({block:"center"})');
  await shot('game');
  await click('.cc-game .cc-primary');
  await check(q('.app') + '.dataset.power', 'game');
  assert.deepEqual(unloaded,[['strata','unload','heavy']]);
  external=true;
  await has('.quiet-mark');
  await check(q(vk)+'.isAudioMuted()',true);
  await check(q('[data-slot=vk]')+'.dataset.cell','0');
  assert.equal(await run('localStorage.getItem("chinazes:hub-v1")'),normalHub);
  assert.deepEqual(await run('JSON.parse(localStorage.getItem("chinazes:playbook")).test.volumes'),{vk:0,youtube:35});
  await click('.cc-game .cc-primary');
  await check(q('.app') + '.dataset.power', 'eco');
  await check(q(vk)+'.isAudioMuted()',false);
  await has('.quiet-mark',false);
  assert.equal(await run('localStorage.getItem("chinazes:hub-v1")'),normalHub);
  assert.equal(await guest(vk,'document.querySelector("textarea").value'),'draft');
  console.log('PASS game profile tabs, temporary mute and DND, normal settings and VK draft preserved');
  console.log('PASS team handoff, subtitle preview, favorites, automatic game mode and recovery');
  await click('.cc-game .cc-primary');
  await has('.quiet-mark');
  win.webContents.send('center:event',{kind:'exit',id:'test'});
  await has('.quiet-mark',false);
  assert.equal(unloaded.length,1,'an external model must remain untouched');
  await check('JSON.parse(localStorage.getItem("chinazes:playbook")).test.sessions',2);
  console.log('PASS optional VRAM preparation, external model retained and session totals');
  await click('.game-poster button');
  await run(`window.dispatchEvent(new Event('cc-hide-library'))`);
  await wait(400);
  const moveTab = async (from,to)=>run(`(()=>{
    const tab=document.querySelector('[data-slot="'+${JSON.stringify(from)}+'"] .tab-chip--active');
    const dest=document.querySelector('[data-slot="'+${JSON.stringify(to)}+'"]');
    const dataTransfer=new DataTransfer();
    for(const type of ['dragstart','dragover','drop','dragend']){
      (type==='dragstart'||type==='dragend'?tab:dest).dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer}));
    }
  })()`);
  const countTabs = slot => 'document.querySelectorAll(\'[data-slot="'+slot+'"] .tab-chip:not(.tab-chip--new)\').length';
  const originalCount=await run(countTabs('youtube'));
  assert.ok(originalCount>=2);
  await moveTab('youtube','vk');
  await check(countTabs('youtube'),originalCount-1);
  await check(countTabs('youtube:copy'),1);
  await check(q('[data-slot="youtube:copy"]')+'.dataset.cell','0');
  await moveTab('youtube:copy','youtube');
  await check(countTabs('youtube'),originalCount);
  assert.equal(await guest(vk,'document.querySelector("textarea").value'),'draft');
  console.log('PASS tab transfer, service isolation, original panel retained, last tab copied');
};

module.exports.firstLaunch = async ({ win, run, click, check, capture, q, asset }) => {
  const count = (selector) => 'document.querySelectorAll(' + JSON.stringify(selector) + ').length';
  await check(count('.service-picker'), 1, 6000);
  await wait(3500);
  await check(count('.cc-shell'), 0);
  await check(q('.pick-save') + '.disabled', true);
  for (const id of ['vk', 'youtube', 'spotify']) await click('.pick-grid [data-service="' + id + '"]');

  // A failed save must leave the picker active so the user can retry.
  await run(`(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== 'chinazes:hidden-services') return save.call(this, key, value);
      Storage.prototype.setItem = save;
      throw new DOMException('Test', 'QuotaExceededError');
    };
  })()`);
  await click('.pick-save');
  await check(count('.service-picker [role=alert]'), 1);
  await check(count('.cc-shell'), 0);
  await click('.pick-save');
  await check(count('.service-picker'), 0);
  await check(count('.launch-screen__card'), 3);
  await check(count('.cc-shell [data-section=desk][aria-pressed=true]'), 1);
  await check(q('.cc-main header h2') + '.textContent', 'Сеанс и окна');
  await check(q('.cc-intro button') + '.getAttribute("aria-pressed")', 'false');
  await capture('first-center');
  await click('[aria-label="Закрыть управление"]');
  await check(count('.cc-shell'), 0);
  await click('.launch-manage');
  await click('.pick-grid [data-service="spotify"]');
  await click('.pick-save');
  await check(count('.launch-screen__card'), 2);
  await check(count('.cc-shell'), 0);
  await win.loadFile(asset('dist/index.html'));
  await check(count('.launch-screen__card'), 2, 7000);
  await check(count('.service-picker, .cc-shell'), 0);
  await click('.cc-open');
  await check(count('.cc-shell'), 1);
  await click('[aria-label="Закрыть управление"]');
  console.log('PASS first selection, save retry, home, edit and restart without reopening, manual access');
};
