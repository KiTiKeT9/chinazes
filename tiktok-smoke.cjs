const { session } = require('electron');
const http = require('node:http');
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({ run, click, check, capture, query: q, tt, ttRoute, base, asset, root }) => {
  const fromFeed = (script) => run(q(tt) + '.executeJavaScript(' + JSON.stringify(script) + ',false)');
  const select = (selector, value) => run(`(()=>{
    const el=${q(selector)};
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(String(value))});
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
  })()`);
  const mode = '[aria-label="Маршрут TikTok"]';
  const save = '.tt-bottom button';
  const feed = '[aria-label="TikTok"]';
  const switcher = '.tt-open';
  const video = 'document.querySelector("video")';
  const paused = () => fromFeed(video+'.paused');
  const hits = [];
  const server = http.createServer((req,res) => {
    hits.push(req.url);
    res.setHeader('content-type','text/html');
    res.end('<title>Via local proxy</title><video></video>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = 'https://www.tiktok.com/';
  const vkSession = session.fromPartition('persist:vk');
  const before = await vkSession.resolveProxy(url);
  try {
    // Use the bundled Xray process with all destinations redirected to the test server.
    const { openXray } = require(asset('src/main/tiktok-engine.js'));
    const { testAccess } = require(asset('src/main/tiktok-route.js'));
    const path = require('node:path');
    const resources = root.endsWith('.asar') ? path.dirname(root) : path.join(root,'resources');
    const controller = new AbortController();
    const engine = await openXray(resources, {
      protocol:'freedom', settings:{ redirect:'127.0.0.1:' + port },
    },controller.signal);
    try {
      const probe = ttRoute.probe;
      await testAccess({
        setProxy: options=>probe.setProxy(options),
        closeAllConnections: ()=>probe.closeAllConnections(),
        resolveProxy: site=>probe.resolveProxy(site),
        fetch: (site,options)=>probe.fetch(base + '/socks',options),
      }, engine.rules, controller.signal);
      assert.ok(hits.includes('/socks'));
      console.log('PASS bundled Xray SOCKS5, isolated health check to loopback');
    } finally {
      controller.abort();
      await engine.ended;
    }
    await click(feed);
    await check(q(tt) + '?.isLoading()', false);
    await wait(520);
    assert.equal(await fromFeed('navigator.userActivation.isActive'), false);
    await fromFeed(`(async()=>{
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d'), stream=canvas.captureStream(15);
      const rec = new MediaRecorder(stream,{mimeType:'video/webm'}), parts=[];
      const done=new Promise(resolve=>rec.onstop=resolve);
      rec.ondataavailable=e=>parts.push(e.data);
      rec.start();
      for(let i=0;i<9;i++){
        ctx.fillStyle=i%2?'blue':'pink';ctx.fillRect(0,0,300,150);
        await new Promise(r=>setTimeout(r,90));
      }
      rec.stop();await done;stream.getTracks().forEach(t=>t.stop());
      const v=document.querySelector('video');
      v.loop=true;v.muted=true;
      window.fixtureClip=new Blob(parts,{type:'video/webm'});
      v.src=URL.createObjectURL(window.fixtureClip);
      await v.play();
    })()`);
    await wait(400);
    assert.equal(await paused(), false);
    await click('[aria-label="VK"]');
    assert.equal(await paused(), true);
    await click(feed);
    await wait(270);
    assert.equal(await paused(), false);
    await fromFeed(video + '.pause()');
    await click('[aria-label="VK"]');
    await click(feed);
    assert.equal(await paused(), true);
    await fromFeed(video + '.play()');
    await click('[aria-label="VK"]');
    await fromFeed(video + '.src=URL.createObjectURL(window.fixtureClip)');
    await wait(250);
    await click(feed);
    await wait(250);
    assert.equal(await paused(), true);
    const mp4 = await fromFeed(`document.querySelector('video').canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')`);
    assert.ok(mp4, 'H.264 and AAC support');
    console.log('PASS real WebM, autoplay, resume, manual pause and recycled player. H.264/AAC:',mp4);
    await click(switcher);
    await check(q(mode) + '?.value', 'shared');
    await click('.tt-bottom input');
    assert.equal(await run("JSON.parse(localStorage.getItem('chinazes:hub-v1')).tiktokAutoplay"),false);
    await fromFeed(video + '.play().catch(()=>{})');
    await wait(120);
    assert.equal(await paused(), true);
    await click('.tt-bottom input');
    await select(mode, 'pool');
    await check(q(save) + '.disabled', true);
    await capture('tt-pool');
    await click('.tt-warn input');
    await check(q(save) + '.disabled', false);
    await select(mode,'local');
    await wait(90);
    await select('.tt-local select', 'http');
    await select('.tt-local input', port);
    await capture('tt-local');
    // No external traffic or credentials. This server represents both check and site.
    ttRoute.check = async (probe, rules, signal) => {
      await probe.setProxy({ mode:'fixed_servers', proxyRules: rules });
      assert.equal(await probe.resolveProxy(url), 'PROXY 127.0.0.1:' + port);
      const res=await probe.fetch(base + '/health', { signal, credentials:'omit' });
      assert.equal(res.status, 200);
      await res.text();
    };
    await click(save);
    await check(q('.tt-settings') + '.dataset.phase', 'ready', 6000);
    await check(q(tt) + '?.getTitle()', 'Via local proxy', 7000);
    await ttRoute.applyGlobal();
    assert.equal(await ttRoute.session.resolveProxy(url), 'PROXY 127.0.0.1:' + port);
    assert.equal(await vkSession.resolveProxy(url), before);
    assert.ok(hits.some(u=>u.endsWith('/health')) && hits.some(u=>u.endsWith('/tiktok')));
    await capture('tt-connected');
    console.log('PASS app selects independent route, requests via local HTTP proxy, VK unchanged, global refresh isolated');
    ttRoute.check = async()=>{throw Error('offline')};
    await click(save);
    await check(q('.tt-settings') + '.dataset.phase','error');
    await check(q(tt) + '===null', true);
    await capture('tt-error');
    await select(mode,'shared');
    await wait(75);
    await click(save);
    await check(q('.tt-settings') + '.dataset.phase','ready');
    await check(q(tt) + '?.getTitle()', '(7) /tiktok', 7000);
    assert.equal(await ttRoute.session.resolveProxy(url), before);
    console.log('PASS failed connection blocks page and explicit return restores shared route');
  } finally {
    server.closeAllConnections();
    server.close();
    ttRoute.shutdown();
  }
};
