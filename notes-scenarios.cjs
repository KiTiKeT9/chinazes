const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
const path = require('node:path');
const fs = require('node:fs');
module.exports = async ({ win, run, click, check, capture, q, asset }) => {
  const count = (s) => 'document.querySelectorAll(' + JSON.stringify(s) + ').length';
  const field = async (sel, value) => {
    await run(
      '(()=>{const el=' +
        q(sel) +
        ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(value) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}))})()',
    );
    await wait(70);
  };
  const label = (s) => '[aria-label="' + s + '"]';
  const draft = label('Новая заметка'),
    search = label('Поиск по заметкам');
  const add = async (text) => {
    await field(draft, text);
    await click('.nt-save');
    await check(q(draft) + '.value', '');
  };
  const paste = async (selector) =>
    run(
      '(()=>{const t=new DataTransfer();t.setData("text/plain","Вставка");' +
        q(selector) +
        '.dispatchEvent(new ClipboardEvent("paste",{clipboardData:t,bubbles:true,cancelable:true}))})()',
    );
  await click('.dock-home');
  if (process.argv.includes('--desktop-video')) {
    const { app, ipcMain } = require('electron');
    const { readDesktop } = require(asset('src/main/desktop-wallpaper.js'));
    const folder = app.getPath('userData');
    const config = path.join(folder, 'config.json');
    const file = path.join(folder, 'background.webm');
    const data = await run(`(async()=>{
      const canvas=document.createElement('canvas')
      const stream=canvas.captureStream(12)
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm'}),chunks=[]
      const done=new Promise(r=>recorder.onstop=r)
      recorder.ondataavailable=e=>chunks.push(e.data)
      recorder.start()
      for(let i=0;i<8;i++){
        const ctx=canvas.getContext('2d')
        ctx.fillStyle=['indigo','pink'][i%2]
        ctx.fillRect(0,0,300,150)
        await new Promise(r=>setTimeout(r,110))
      }
      recorder.stop();await done;stream.getTracks().forEach(t=>t.stop())
      return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
    })()`);
    fs.writeFileSync(file, Buffer.from(data));
    fs.writeFileSync(
      config,
      JSON.stringify({
        user: { general: { wallpaperconfig: { selectedwallpapers: { Monitor0: { file } } } } },
      }),
    );
    ipcMain.removeHandler('center:wallpaper');
    ipcMain.handle('center:wallpaper', (_e, req) => readDesktop(req, { config }));
    await click('.cc-open');
    await click('[data-section="style"]');
    await click('[data-source="engine"]');
    await check(q('.desk-thumb video') + '?.videoWidth', 300, 8000);
    await click(label('Закрыть управление'));
    await check(q('.scene-video') + '?.muted', true);
    await check(q('.scene-video') + '?.loop', true);
    await click('.cc-open');
    await click('[data-section="style"]');
    await click('.desk-remove');
    await check(q('.app') + '.dataset.scene', 'dusk');
    await click(label('Закрыть управление'));
    await wait(450);
    console.log('PASS Wallpaper Engine video project via local WebM fixture');
  }
  if (process.argv.includes('--desktop-local')) {
    const show = async () => {
      await click('.cc-open');
      await click('[data-section="style"]');
      await check(q('[data-source="windows"]') + '?.disabled', false, 6000);
    };
    const status = (src) => q('[data-source="' + src + '"]') + '?.getAttribute("aria-pressed")';
    await show();
    await capture('desktop-options');
    for (const source of ['windows', 'engine']) {
      await click('[data-source="' + source + '"]');
      try {
        await check(status(source), 'true', 15000);
      } catch (e) {
        console.log(await run(q('.desk-wall') + '.innerText'));
        throw e;
      }
      await check(q('.app') + '.dataset.scene', 'desktop');
      await check(q('.desk-thumb img') + '?.naturalWidth>0', true, 5000);
      await check(q('.desk-wall label input') + '.checked', false);
      console.log('PASS desktop import', source, await run(q('.desk-wall strong+small') + '.innerText'));
    }
    await click('.desk-wall label input');
    await win.loadFile(asset('dist/index.html'));
    await check(q('.app') + '.dataset.scene', 'desktop', 5500);
    await wait(3600);
    await show();
    await check(status('engine'), 'true');
    await check(q('.desk-wall label input') + '.checked', true);
    await check(q('.desk-wall [role=alert]') + '===null', true);
    await click('.desk-remove');
    await check(q('.app') + '.dataset.scene', 'dusk');
    await click(label('Закрыть управление'));
    await click('.dock-home');
    await wait(350);
    console.log('PASS persisted wallpaper, sync switch and removal');
  }
  await click(label('Notes'));
  await check(count('.nt-empty strong'), 1);
  await capture('notes-empty');
  await paste(search);
  await paste(draft);
  await wait(200);
  await check(count('.note-card'), 0);
  await add('https://example.org/design/inspiration');
  await add('В пятницу обсудить макеты с командой и выбрать два варианта для тестирования.');
  const png = fs.readFileSync(path.join(__dirname, 'src/renderer/backgrounds/polar.png'));
  await run(
    '(()=>{const d=new DataTransfer();const f=new File([Uint8Array.from(atob(' +
      JSON.stringify(png.toString('base64')) +
      '),c=>c.charCodeAt(0))],"Северное сияние.png",{type:"image/png"});d.items.add(f);d.setData("text/plain","alt");document.dispatchEvent(new ClipboardEvent("paste",{clipboardData:d,bubbles:true,cancelable:true}));})()',
  );
  await check(count('.note-card'), 3, 6000);
  await check(q('.nt-media img') + '?.naturalWidth>0', true, 5000);
  const items = await run('window.chinazes.notes.list()');
  assert.equal(items.length, 3);
  assert.equal(items[0].category, 'Фото');
  assert.ok(fs.readFileSync(items[0].file).equals(png));
  await click('.nt-preview');
  await check(count('.nt-preview-full[open]'), 1);
  await click(label('Закрыть просмотр'));
  await check(count('.notes-panel'), 1);
  await add('Идея для главной\nПодбирать цвет кнопок под фон рабочего стола.');
  await capture('notes-list');
  await click('.nt-views ' + label('Сетка'));
  await capture('notes-grid');
  await field(search, 'несуществующая');
  await check(count('.nt-empty strong'), 1);
  await click(label('Очистить поиск'));
  await field(search, 'командой');
  await check(count('.note-card'), 1);
  await click(label('Действия с заметкой'));
  await click('.note-card .nt-subrow button');
  await field(label('Название заметки'), 'Встреча');
  await run(q('.note-card form') + '.requestSubmit()');
  await check(q('.note-card strong') + '?.textContent', 'Встреча');
  await click(label('Управление категориями'));
  await field(label('Новая категория'), 'Работа');
  await click(label('Добавить категорию'));
  await check(count('.nt-tabs button'), 6);
  await click('.nt-manager form button:last-child');
  await click('.note-card .nt-tag');
  await click('.note-card .nt-subrow button:last-child');
  await check(q('.note-card .nt-tag') + '.textContent', 'Работа');
  await click(label('Очистить поиск'));
  await click('.nt-tabs button:last-child');
  await check(count('.note-card'), 1);
  await click(label('Действия с заметкой'));
  await click('.note-card .nt-danger');
  await check(count('.note-card'), 1);
  await click('.note-card .nt-danger');
  await check(count('.note-card'), 0);
  await click('.nt-tabs button:first-child');
  await click(label('Закрыть заметки'));
  await wait(400);
  await click(label('Notes'));
  await check(count('.notes-list[data-grid=true] .note-card'), 3);
  win.setContentSize(920, 560);
  await wait(400);
  await check(q('.notes-list') + '.scrollWidth<=' + q('.notes-list') + '.clientWidth', true);
  await check(q('.notes-panel') + '.scrollHeight<=' + q('.notes-panel') + '.clientHeight', true);
  await capture('notes-small');
  console.log(
    'PASS notes, paste isolation, image bytes and preview, list, grid, rename, search, tags, deletion, compact size',
  );
};
