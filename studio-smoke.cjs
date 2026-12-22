const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
const { app } = require('electron');
module.exports = async function ({
  run,
  click,
  check,
  capture,
  q,
  fill,
  send,
  requests,
  prefs,
  ready,
  exists,
  chez,
}) {
  const visible = (text) =>
    check('document.body.innerText.includes(' + JSON.stringify(text) + ')', true, 5500);
  const studio = async (key) => {
    await click('.studio-open');
    await exists('.studio');
    if (key) await click('[data-tab="' + key + '"]');
  };
  const back = () => click('.ai-chat-panel__header button:nth-last-child(2)');
  const fit = async () =>
    assert.ok(await run(q('.studio') + '.scrollWidth<=' + q('.studio') + '.clientWidth+1'));
  await run('localStorage.setItem("chinazes:workspaces",JSON.stringify([{id:"books",name:"Учёба"}]))');
  await send('Запомни, что люблю шахматы');
  await ready();
  await studio();
  await fit();
  await wait(1200);
  await capture('studio-chez');
  await click('[data-option="orbit"]');
  await click('[data-option="mint"]');
  await click('[data-option="ears"]');
  await wait(850);
  await capture('studio-orbit');
  await check('!!' + q('.st-stage canvas') + '.getContext("webgl2")', true);
  await click('.st-save');
  await ready();
  await studio('skills');
  await click('[data-skill="notes"]');
  await click('[data-skill="scripts"]');
  await click('[data-skill="documents"]');
  await fit();
  await capture('studio-skills');
  await back();
  await send('Создай заметку: закрытая команда');
  await visible('отключён навык');
  assert.equal(requests.length, 0);
  await fill('.ai-chat-textarea', '');
  await studio('skills');
  await click('[data-use="scripts"]');
  await click('.st-preview');
  await exists('[role="alert"]');
  await fill(
    '[aria-label="Сценарий"]',
    JSON.stringify({ version: 1, name: 'Звук', steps: ['Громкость ВК 23%', 'Громкость ВК 56%'] }),
  );
  await click('.st-store');
  await visible('Сценарий сохранён');
  await click('.st-preview');
  await click('.st-run');
  await check(prefs + '.mixer?.vk?.volume', 23, 3500);
  await click('.st-stop');
  await visible('Остановлено.');
  await wait(1350);
  await check(prefs + '.mixer.vk.volume', 23);
  await click('.st-preview');
  await click('.st-run');
  await visible('Выполнено шагов · 2');
  await check(prefs + '.mixer.vk.volume', 56);
  await click('[data-tab="journal"]');
  await visible('Остановлен');
  assert.doesNotMatch(await run(q('.studio') + '.innerText'), /закрытая команда/);
  console.log('PASS permissions, action log, stop and finish scenarios');
  await click('[data-tab="skills"]');
  await click('[data-use="documents"]');
  await run(
    '(()=>{const drop=new DataTransfer();drop.items.add(new File(["тест документа"],"file.md"));const field=document.querySelector(".studio input[type=file]");field.files=drop.files;field.dispatchEvent(new Event("change",{bubbles:true}))})()',
  );
  await visible('file.md');
  assert.equal(requests.length, 0);
  await click('.st-submit');
  await ready();
  assert.match(JSON.stringify(requests[0]), /тест документа/);
  assert.doesNotMatch(JSON.stringify(requests[0]), /шахматы/);
  await send('Обычная реплика');
  assert.doesNotMatch(JSON.stringify(requests[1]), /тест документа|Результат 1/);
  await click('.as-title');
  await click('.as-form .as-primary');
  await click('.as-form .as-tools button:nth-child(2)');
  await click('.as-form .as-primary');
  await ready();
  await studio('skills');
  await check(q('[data-skill="notes"]') + '.checked', true);
  await back();
  await click('.as-title');
  await click('.as-pick');
  await ready();
  await studio('links');
  await run(
    '(()=>{const field=document.querySelector(".st-bind").parentElement.querySelectorAll("select")[1];field.selectedIndex=2;field.dispatchEvent(new Event("change",{bubbles:true}))})()',
  );
  await click('.st-bind');
  await click('.st-fact');
  await click('.st-review');
  await visible('люблю шахматы');
  await click('.st-copy');
  await visible('Скопировано фактов · 1');
  await click('.studio .st-row input[type=checkbox]:not(.st-fact)');
  await back();
  await send('Я изучаю испанский');
  await exists('.st-remember');
  await click('.st-remember');
  await visible('Память · 2');
  await run(
    'localStorage.setItem("chinazes:space-current","books");window.dispatchEvent(new Event("chinazes:space"))',
  );
  await exists('.st-switch');
  await click('.st-switch');
  await visible('Проект · Учёба');
  await visible('Память · 1');
  console.log('PASS document preview, no replay, profile isolation, transfer and workspace binding');
  let companion;
  app.once('browser-window-created', (_, w) => {
    companion = w;
    w.show = () => {};
  });
  await chez.show();
  const other = (s) => companion.webContents.executeJavaScript(s);
  for (let i = 0; i < 70; i++) {
    if (await other('!!document.querySelector(".chez-start:enabled")')) break;
    await wait(100);
  }
  await other('document.querySelector(".studio-open").click()');
  await wait(350);
  await other(`(()=>{
    const select=document.querySelector('[aria-label="Частота реплик"]');
    select.value="5";
    select.dispatchEvent(new Event("change",{bubbles:true}));
    const start=document.querySelector('input[type=time]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(start,'09:00');
    start.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await wait(150);
  assert.ok(
    await other(
      'document.querySelector(".studio").scrollWidth<=document.querySelector(".studio").clientWidth+1',
    ),
  );
  await other('document.querySelector(".st-save").click()');
  await wait(400);
  await other('document.querySelector(".chez-start").click()');
  await wait(1800);
  assert.ok(
    await other(
      '!!document.querySelector(".chez-walk canvas") && !document.body.innerText.includes("Загружаюсь")',
    ),
  );
  console.log('PASS companion walk for custom profile');
  const previous = requests.length;
  // Advance the test window only. No user data, system clock or microphone.
  await other('window.testTime=Date.now; Date.now=()=>window.testTime()+15000;void 0');
  await run('window.signals=new BroadcastChannel("chinazes:character");window.signals.postMessage("music")');
  await wait(350);
  assert.match(await other('document.body.innerText'), /Потанцуем/);
  await other('Date.now=()=>window.testTime()+310000;void 0');
  await run('window.signals.postMessage("apps");window.signals.close()');
  await wait(350);
  assert.match(await other('document.body.innerText'), /Здорово/);
  for (let i = 0; i < 110; i++) {
    if (await other('document.body.innerText.includes("Как проходит твой день")')) break;
    await wait(100);
  }
  assert.match(await other('document.body.innerText'), /Как проходит твой день/);
  assert.equal(requests.length, previous);
  console.log('PASS music and app reactions, timed conversation starter without API calls');
};
