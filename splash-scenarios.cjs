const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async function testSplash({win, asset, run, check, query}) {
  const page = asset('dist/index.html');
  const present = query('.splash') + ' !== null';
  const version = require('./package.json').version;
  async function launch(width, height, first = false) {
    win.setContentSize(width, height);
    await win.loadFile(page);
    await check(query(first ? '.service-picker' : '.launch-screen') + ' !== null', true);
    await check(query('.titlebar__brand-icon') + '?.naturalWidth', 256);
    if (await run("matchMedia('(prefers-reduced-motion: reduce)').matches")) {
      assert.equal(await run(present), false);
      return;
    }
    assert.equal(await run(query('.splash__version') + '?.textContent'), 'Версия ' + version);
    assert.equal(await run(query('.splash__status') + '?.textContent.includes("первый запуск")'), first);
    assert.equal(await run(`(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const p = rect('.splash__portrait'), c = rect('.splash__copy');
      return c.left > 0 && c.right < p.left + p.width * 0.18 &&
        c.top > 0 && c.bottom < innerHeight && p.width === p.height;
    })()`), true);
    return run(query('.splash') + '.outerHTML');
  }
  const first = await launch(1000, 640, true);
  if (first) {
    const started = Date.now();
    const timing = await run(`document.querySelector('.splash').getAnimations()[0].effect.getComputedTiming().endTime`);
    assert.equal(Math.round(timing), 3600);
    await wait(2500);
    assert.equal(await run(`getComputedStyle(document.querySelector('.splash')).opacity`), '1');
    await check(present, false, 2100);
    console.log('Splash visible for', Date.now() - started, 'ms after the first frame check');
  }
  assert.equal(await run('!!document.querySelector(".pick-save")'), true);
  await run('localStorage.setItem("chinazes:hidden-services","[]")');
  const markup = await launch(1440, 810);
  await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
  await check(present, false, 500);
  await run('localStorage.setItem("chinazes:appearance:v1",JSON.stringify({glass:false}))');
  await launch(1720, 720);
  await run(query('.splash') + '?.click()');
  await check(present, false, 500);
  await check(query('.sidebar__avatar') + '?.naturalWidth > 0', true);
  for (const [power, motion] of [['balanced', false], ['eco', true], ['game', true]]) {
    await run(`localStorage.setItem('chinazes:hub-v1', JSON.stringify({power:'${power}'}));
      localStorage.setItem('chinazes:palette', JSON.stringify({motion:${motion}}))`);
    await win.loadFile(page);
    await check(query('.launch-screen') + ' !== null', true);
    assert.equal(await run(present), false);
  }
  console.log('PASS startup, version, avatar, first launch, both themes, skip and low-motion profiles');
  return markup;
};
