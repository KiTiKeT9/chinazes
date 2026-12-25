// Opt-in. Requires a running Wallpaper Engine with a moving Scene project on the first monitor.
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
module.exports = async ({ win, run, click, check, capture, query: q }) => {
  const scene = q('.app > .scene-art .scene-live');
  const toggle = '.desk-live-toggle';
  const fps = scene + '?.srcObject?.getVideoTracks()[0]?.getSettings()?.frameRate';
  async function ready(rate) {
    try {
      await check(fps, rate, 25000);
      await check(scene + '.readyState >= 2', true);
    } catch (error) {
      console.log(await run(q('.desk-wall') + '?.innerText'));
      throw error;
    }
  }
  try {
    await click('.dock-home');
    await click('.cc-open');
    await click('[data-section="style"]');
    await check(q('[data-source="engine"]') + '?.disabled', false);
    await click('[data-source="engine"]');
    await check(q(toggle) + '?.checked', false, 10000);
    await click(toggle);
    await ready(30);
    await run(q('.desk-live') + '.scrollIntoView({block:"center"})');
    await capture('live-settings');
    const result = await run(`(async () => {
      const v = ${scene};
      const c = document.createElement('canvas');
      c.width = 160; c.height = 90;
      const ctx = c.getContext('2d', {willReadFrequently: true});
      const sample = () => {
        ctx.drawImage(v,0,0,160,90);
        return ctx.getImageData(0,0,160,90).data;
      };
      const before = sample(), count = v.getVideoPlaybackQuality().totalVideoFrames;
      await new Promise(resolve => setTimeout(resolve,1200));
      const after = sample();
      return { size: [v.videoWidth,v.videoHeight],
        audio: v.srcObject.getAudioTracks().length,
        frames: v.getVideoPlaybackQuality().totalVideoFrames - count,
        changed: before.filter((n,i) => Math.abs(n-after[i])>3).length };
    })()`);
    console.log('Live frames', result);
    assert.equal(result.audio, 0);
    assert.ok(result.changed > 30 && result.frames > 2);
    await click('[aria-label="Закрыть управление"]');
    await ready(30);
    await capture('live-home');
    await click('.cc-open');
    await click('[data-section="style"]');
    await click('.desk-rate button:first-child');
    await ready(15);
    // Load the saved cover and resume the stream without opening any settings.
    await win.loadURL(win.webContents.getURL());
    await ready(15);
    await check(scene + '.currentTime > 0.25', true);
    console.log('PASS live scene and FPS restored on startup');
    await click('.cc-open');
    await click('[data-section="style"]');
    await check(q(toggle) + '?.checked', true);
    await click('.desk-rate button:last-child');
    await ready(60);
    console.log('PASS scene motion, no audio, 15 / 30 / 60 FPS');
    await click('[data-section="system"]');
    await click('.cc-chips button:nth-child(3)');
    await check(q('.app') + '.dataset.power', 'game');
    await check(scene + '===null', true);
    await check(q('.app') + '.dataset.scene', 'desktop');
    await click('.cc-chips button:nth-child(2)');
    await click('[data-section="style"]');
    await ready(60);
    await run(scene + '.srcObject.getVideoTracks()[0].stop()');
    await check(q('.desk-retry') + '!=null', true, 6500);
    await check(scene + '===null', true);
    await check(q('.desk-thumb img') + '?.complete', true);
    await click('.desk-retry');
    await ready(60);
    win.center();
    win.showInactive();
    win.webContents.setBackgroundThrottling(true);
    await check('document.hidden', false);
    await wait(400);
    win.minimize();
    await check('document.hidden', true, 5000);
    await check(scene + '===null', true, 5000);
    win.restore();
    win.focus();
    await wait(700);
    await check('document.hidden', false);
    await ready(60);
    console.log('PASS minimize, stop, restore');
    await click(toggle);
    await check(scene + '===null', true);
    await check(q('.desk-thumb img') + '?.complete', true);
    console.log('PASS game pause, resume, fallback on lost stream, retry and opt-out');
  } finally {
    win.webContents.setBackgroundThrottling(false);
    await win.loadURL('about:blank');
    await wait(350);
  }
};
