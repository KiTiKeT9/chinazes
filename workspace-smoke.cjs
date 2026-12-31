// Run after npm run build with electron workspace-smoke.cjs.
// Isolated partitions and fixture pages, no user accounts or real notifications.
const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('node:path');
const root = process.argv.includes('--packaged')
  ? path.join(__dirname, 'release', process.env.CHINAZES_TEST_BUILD || require('./package.json').version + (process.argv.includes('--work') ? '-work' : ''), 'win-unpacked', 'resources', 'app.asar')
  : __dirname;
const asset = name => path.join(root, name);
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
if (process.argv.includes('--notes')) {
  require('electron').protocol.registerSchemesAsPrivileged([
    { scheme: 'chinazes-note', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
  ]);
}
app.setPath('userData', require('node:fs').mkdtempSync(path.join(app.getPath('temp'), 'workspace-test-')));
const playerTest=process.argv.includes('--chez-player');
if (playerTest) app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('host-resolver-rules', (playerTest?'MAP * 127.0.0.1':'MAP m.vk.com 127.0.0.1') +
  (process.argv.includes('--music') ? ', MAP discord.com 127.0.0.1, MAP www.youtube.com 127.0.0.1' : ''));
if (!process.argv.includes('--tiktok')) app.commandLine.appendSwitch('no-proxy-server');
app
  .whenReady()
  .then(async () => {
    if (!process.argv.includes('--game-panel') && !process.argv.includes('--gaming')) ipcMain.handle('game:configure', () => true);
    if(process.argv.includes('--notes') || process.argv.includes('--game-panel') || process.argv.includes('--updater')){
      const notes=require(asset('src/main/notes.js'))
      notes.init()
      notes.register()
    }
    const server = require('node:http').createServer((req, res) => {
      if(req.url==='/wallpaper.png'){
        res.setHeader('Content-Type','image/png');
        return require('node:fs').createReadStream(path.join(__dirname,'src/renderer/backgrounds/polar.png')).pipe(res);
      }
      res.setHeader('Content-Type', 'text/html');
      res.end('<title>(7) ' + req.url + '</title><textarea></textarea><video></video>');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    for (const id of ['vk', 'youtube', 'tiktok', 'lolka', ...(playerTest ? ['spotify','yamusic','vk-acct-'+'a'.repeat(32)] : []), ...(process.argv.includes('--music') ? ['discord'] : [])]) {
      const ses = session.fromPartition('persist:' + id);
      if (playerTest) ses.protocol.handle('https',request=>require('./player-library-fixture.cjs')(id,request));
      if (process.argv.includes('--tiktok')) await ses.setProxy({ mode: 'direct' });
      ses.setPermissionCheckHandler(() => false);
      ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
      ses.setPreloads([asset('src/main/webview-preload.js')]);
    }
    for (const channel of [
      'plugins:status',
      'app:get-version',
      'app:set-user-agent',
      'proxy:get-config',
      'proxy:get-state',
      ...(process.argv.includes('--updater') ? [] : ['updater:get-auto-update', 'updater:state']),
      'youtube-miniplayer:is-open',
    ])
      ipcMain.handle(channel, () => (channel === 'app:get-version' ? require('./package.json').version : {}));
    let statusReads=0;
    ipcMain.handle('zapret-panel:status',()=>({
      installed:true,guiRunning:true,workerRunning:++statusReads>1,
    }));
    const ai = require(asset('src/main/ai-provider.js'));
    const { PROVIDERS } = require(asset('src/main/ai-models.js'));
    if (process.argv.includes('--work')) {
      const file=path.join(app.getPath('userData'),'ai-routing-config.json');
      const fs=require('node:fs');
      fs.writeFileSync(file,JSON.stringify({enabled:true,rules:{reasoning:{provider:'openai',model:'test-only',apiKey:'legacy-fixture'}}}));
      ai.init();
      assert.ok(!fs.readFileSync(file,'utf8').includes('legacy-fixture'));
      ai.init();
      assert.deepEqual(ai.getRoutingConfig().rules.reasoning,{provider:'openai',model:'test-only',hasKey:true});
      ai.setRoutingConfig({enabled:false,rules:{reasoning:{provider:null}}});
    }
    ai.init();
    ai.register();
    const testContext = process.argv.includes('--context');
    if (!testContext) {
      ipcMain.handle('chez:preferences', () => null);
      ipcMain.handle('chez:region-key', (_, key) => key === '');
      ipcMain.handle('chez:panel', () => ({provider:'ai',hotkey:'F9',prompt:''}));
    }
    const win = new BrowserWindow({
      width: 1120,
      height: 720,
      show: false,
      webPreferences: {
        webviewTag: true,
        backgroundThrottling: false,
        preload: asset('src/main/preload.js'),
      },
    });
    if (playerTest) require(asset('src/main/player-window.js'))(win,{show:false});
    if (playerTest || process.env.CHINAZES_HUB_ONLY || ['--hub','--center','--resources','--live-wallpaper','--notes',
      '--game-panel','--updater','--music','--mixer','--customize','--region','--reactions','--remote'].some(flag=>process.argv.includes(flag))) {
      require(asset('src/main/center.js'))(()=>win);
    }
    const ttRoute = require(asset('src/main/tiktok.js')).installTikTok(
      () => win, require(asset('src/main/adblock.js')).createFilter(), { servers: () => [], global: ses => ses.setProxy({ mode: 'direct' }) },
    );
    const chez = testContext && require(asset('src/main/chez-desktop.js')).installChez(() => win);
    const run = script => win.webContents.executeJavaScript(script).catch(error=>{
      if (playerTest || ['--resources','--customize','--region'].some(flag=>process.argv.includes(flag))) console.error('Failed fixture expression',script.slice(0,180));
      throw error;
    });
    const capture = async (name) => {
      if (!process.env.CHINAZES_CAPTURE) return;
      await win.webContents.capturePage();
      await wait(350);
      const page = await win.webContents.capturePage();
      require('node:fs').writeFileSync(path.join(app.getPath('temp'), 'hub-' + name + '.png'), page.toPNG());
    };
    const query = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
    const click = async (selector, split = false) => {
      await run(
        query(selector) + '.dispatchEvent(new MouseEvent("click",{bubbles:true,shiftKey:' + split + '}))',
      );
      await wait(150);
    };
    const guest = (selector, code) =>
      run(query(selector) + ' .executeJavaScript(' + JSON.stringify(code) + ',true)');
    async function check(expression, expect, timeout = 2800) {
      let result;
      for (const end = Date.now() + timeout; Date.now() < end; ) {
        result = await run(expression);
        if (JSON.stringify(result) === JSON.stringify(expect)) return;
        await wait(100);
      }
      if(playerTest) console.log('Library fixture status',await run(`[document.querySelector('.cp-panel')?.innerText?.slice(0,300),
        ...[...document.querySelectorAll('.cp webview')].map(v=>[v.dataset.kind,v.getURL(),v.offsetWidth,v.offsetHeight])]`));
      assert.deepEqual(result, expect, expression + ' returned ' + JSON.stringify(result));
    }
    const vk = '[data-slot="vk"] webview',
      yt = '[data-slot="youtube"] webview',
      tt = '[data-slot="tiktok"] webview';
    const badge = query('.notif-bell__badge') + '?.textContent || ""';
    const track = query('.music-bar__title') + '?.textContent || ""';
    const ids = '[...document.querySelectorAll("webview")].map(w=>w.getWebContentsId())';
    const base = 'http://m.vk.com:' + server.address().port;
    const local = base.replace('m.vk.com', '127.0.0.1');
    // Real silent PCM exercises the shared native media element in both JS worlds.
    const play = `(async()=>{
    const wav=new ArrayBuffer(240044), data=new DataView(wav);
    for (const [i,word] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
      [...word].forEach((letter,j)=>data.setUint8(i+j,letter.charCodeAt(0)));
    for (const [i,n] of [[4,240036],[16,16],[24,8000],[28,8000],[40,240000]]) data.setUint32(i,n,true);
    for (const [i,n] of [[20,1],[22,1],[32,1],[34,8]]) data.setUint16(i,n,true);
    new Uint8Array(wav,44).fill(128);
    const m=document.querySelector('video');
    m.src=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
    await m.play();
  })()`;
    if (process.argv.includes('--gaming')) {
      await require('./gaming-scenarios.cjs')({win, asset, run, check, query, base});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--game-panel')) {
      await require('./game-panel-scenarios.cjs')({win, asset, run, check, query, local, base, guest, vk, yt, play, open:click});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--splash')) {
      const markup = await require('./splash-scenarios.cjs')({win, asset, run, check, query});
      if (process.env.CHINAZES_CAPTURE) await require('./design-preview/splash/render.cjs')({win, run, markup});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--recovery')) {
      const file=asset('dist/index.html');
      const {once}=require('node:events');
      const recovery=require(asset('src/main/recovery.js')).installRecovery(win,recover=>win.loadFile(file,{query:{recover}}));
      assert.equal(recovery.first,'');
      await win.loadFile(file);
      await run(`localStorage.setItem("chinazes:hidden-services","[]");
        localStorage.setItem("chinazes:palette",'{"motion":false}');
        localStorage.setItem("chinazes:last-url:vk","${base}/vk")`);
      await win.loadFile(file);
      await check('!!document.querySelector("[aria-label=VK]")',true,6000);
      await click('[aria-label=VK]');
      await check('JSON.parse(localStorage.getItem("chinazes:active-panes")).slots[0]','vk');
      const crash=async()=>{
        const loaded=once(win.webContents,'did-finish-load',{signal:AbortSignal.timeout(12000)});
        win.webContents.forcefullyCrashRenderer();
        await loaded;
        await check('!!document.querySelector(".recovery-notice")',true);
      };
      await wait(450);
      await crash();
      await check('!!document.querySelector("[data-slot=vk]")',true);
      await crash();
      await check('!!document.querySelector("[data-slot=vk]")',false);
      await click('.recovery-notice button');
      await check('!!document.querySelector("[data-slot=vk]")',true);
      assert.equal((await run("window.chinazes.diagnostics()")).events.filter(e=>e.kind==='window').length,2);
      assert.equal((await run("window.chinazes.diagnostics('clear')")).events.length,0);
      console.log('PASS two isolated renderer crashes, restore, blank launch, manual recovery, journal cleanup');
      app.exit(0);
      return;
    }
    if (process.argv.includes('--updater')) {
      await require('./updater-scenarios.cjs')({win, asset, run, check, capture, click, query});
      app.exit(0);
      return;
    }
    await win.loadFile(asset('dist/index.html'));
    if (process.argv.includes('--center')) {
      await require('./center-scenarios.cjs').firstLaunch({ win, run, click, check, capture, q: query, asset });
    }
    if (process.argv.includes('--lolka-live')) {
      await check(query('[data-service="lolka"]') + '?.textContent.includes("Lolka")', true, 6000);
      await check(query('.splash') + ' === null', true, 5000);
      await click('[data-service="lolka"]');
      await check(query('[data-service="lolka"]') + '.getAttribute("aria-pressed")', 'true');
      await capture('lolka-picker');
      await click('.pick-save');
      await click('[aria-label="Закрыть управление"]');
      await check(query('[aria-label="Lolka"]') + ' != null', true, 6000);
      await click('[aria-label="Lolka"]');
      const view = '[data-slot="lolka"] webview';
      await check(query(view) + '?.getAttribute("src")', 'https://lolka.app/me');
      await check(query(view) + '.isLoading()', false, 20000);
      await wait(2500);
      const page = await guest(view, '({host:location.hostname,login:/войти|вход|зарегистрироваться|sign in|log in/i.test(document.body.innerText)})');
      console.log('Lolka web client',page);
      assert.equal(page.host, 'lolka.app');
      assert.ok(page.login);
      app.exit(0);
      return;
    }
    await run(
      'Object.entries(' +
        JSON.stringify({
          'chinazes:launch-screen': '0',
          'chinazes:sidebar-order': '["vk","youtube","tiktok"]',
          'chinazes:hidden-services': process.argv.includes('--twilight')?'["lolka","tiktok","steam","google","gmail","twitch","instagram","pinterest","x","yamusic","organizer","zapret"]':'[]',
          'chinazes:notif-sound': '0',
          'chinazes:last-url:vk': playerTest?'https://m.vk.com/vk':base+'/vk',
          ...(playerTest ? {'chinazes:accounts-v1':JSON.stringify([{id:'vk-acct-'+'a'.repeat(32),label:'Тестовый'}])} : {}),
          ...(process.argv.includes('--music') ? {'chinazes:last-url:discord':base.replace('m.vk.com','discord.com')+'/call'} : {}),
          'chinazes:last-url:vk:copy': base + '/copy',
          'chinazes:last-url:tiktok': base + '/tiktok',
          'chinazes:last-url:lolka': local + '/lolka',
          'chinazes:tabs:youtube': JSON.stringify({
            tabs: [{ url: process.argv.includes('--music') ? base.replace('m.vk.com','www.youtube.com')+'/watch?v=video123456&list=private' : local + '/yt' }, { url: local + '/yt2' }],
            activeIndex: 0,
          }),
        }) +
        ').forEach(([k,v])=>localStorage.setItem(k,v))',
    );
    await win.loadFile(asset('dist/index.html'));
    if (process.argv.includes('--tiktok')) {
      await wait(3800);
      await require('./tiktok-smoke.cjs')({run,click,check,capture,query,tt,ttRoute,base,asset,root});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--source-pages')) {
      // Exercise the actual panel IPC guard and the reader bundled into app.asar.
      // The provider and HTTP transport stay offline in this test.
      const service = require(asset('src/main/web-search.js')).getWebSearch();
      const reader = require(asset('src/main/search-pages.js'));
      const research = reader.research;
      service.searchWithUrls = async q => [{ url: 'https://example.org/test', title: q }];
      reader.research = (search, query) => research(search, query, async url => ({url: url.href,
        text:'<html><title>Test update</title><script>ignored</script><p>Patch 1.4.0.0 improves the training interface and resolves an issue with maps.</p></html>'}));
      const result = await run('window.chinazes.ai.search("patch 1.4.0.0")');
      assert.equal(result.checked, 1);
      assert.match(result.results[0].passage,/training interface/);
      assert.doesNotMatch(result.results[0].passage,/ignored/);
      console.log('PASS packaged search IPC, source reader and extraction');
      app.exit(0);
      return;
    }
    if (playerTest) {
      await wait(3400);
      await require('./chez-player-scenarios.cjs')({win,run,click,guest,check,capture,q:query,vk,play});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--music')) {
      await wait(3400);
      await require('./music-scenarios.cjs')({win, run, click, guest, check, capture, query, vk, yt, play, asset});
      app.exit(0);
      return;
    }
    if (process.argv.includes('--mixer')) {
      await wait(3400);
      await click('[aria-label="VK"]');
      await check(query(vk) + '.isLoading()', false);
      await require('./mixer-scenarios.cjs')({ run, click, guest, check, query, vk, play });
      app.exit(0);
      return;
    }
    if(process.env.CHINAZES_HUB_ONLY || process.argv.includes('--hub')){
      require(asset('src/main/panels.js'))(()=>win,false);
      await wait(3400);
      await require('./hub-scenarios.cjs')({win,asset,run,click,guest,check,capture,query,ids,vk,tt,yt,base,local,badge,track});
      app.exit(0);
      return;
    }
    await wait(3800);
    if(process.argv.includes('--customize')){
      await require('./customize-scenarios.cjs')({win,run,click,guest,check,capture,q:query,vk,asset,play});
      app.exit(0);return;
    }
    if(process.argv.includes('--live-wallpaper')){
      await require('./live-wallpaper-smoke.cjs')({win,run,click,check,capture,query});
      app.exit(0);return;
    }
    if(process.argv.includes('--personal')){
      await require('./personal-scenarios.cjs')({win,run,click,guest,check,capture,q:query,ids,vk,yt,tt,asset,ipcMain});
      app.exit(0);return;
    }
    if(process.argv.includes('--dock')){
      await require('./dock-scenarios.cjs')({win,run,click,guest,check,capture,q:query,ids,vk,yt,asset});
      app.exit(0);return;
    }
    if(process.argv.includes('--external')){
      assert.equal(statusReads,0);
      await click('[aria-label="Zapret 2"]');
      await check('Array.from(document.querySelectorAll(".zcard__value"),el=>el.textContent)', ['Обнаружена','Не обнаружен','Запущено']);
      assert.equal(statusReads,1);
      await click('.zapret-panel__header button');
      await check('Array.from(document.querySelectorAll(".zcard__value"),el=>el.textContent)', ['Обнаружена','Запущен','Запущено']);
      await capture('external');
      assert.equal(statusReads,2);
      console.log('PASS manual status only, external GUI and worker shown separately');
      app.exit(0);return;
    }
    if (testContext) {
      await require('./context-scenarios.cjs')({win,run,click,guest,check,capture,query,ids,vk,yt,chez,asset,local,play});
      app.exit(0);
      return;
    }
    await check('document.querySelectorAll("webview").length', 1);
    assert.equal(await guest(vk, 'location.pathname'), '/vk');
    await guest(vk, 'document.querySelector("textarea").value="draft"');
    await click('[aria-label=YouTube]', true);
    await wait(850);
    const guests = await run(ids);
    assert.equal(guests.length, 3);
    await guest(yt, 'window.marker=73');
    for (const button of ['[aria-label=YouTube]', '.pane__swap', '.pane__swap', '.pane__swap']) {
      await click(button);
      await check(ids, guests);
    }
    assert.equal(await guest(vk, 'document.querySelector("textarea").value'), 'draft');
    assert.equal(await guest(yt, 'window.marker'), 73);
    await check(query('.pane--primary') + '.dataset.slot', 'vk');
    await run('window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"2"}))');
    await check(query('.pane--primary') + '.dataset.slot', 'youtube');
    await check(
      query('.pane--primary') +
        '.getBoundingClientRect().left < ' +
        query('.pane--secondary') +
        '.getBoundingClientRect().left',
      true,
    );
    await click('.pane__swap');
    await check(ids, guests);
    console.log('PASS split swap kept all three guests and live state');
    await check(badge, '');
    assert.equal(await guest(yt, 'window.Notification?.__chinazesPatched'), true);
    await run(`window.sounds=0; window.Audio=class extends EventTarget {
    paused=true;getAttribute(){return null}play(){window.sounds++;return Promise.resolve()}pause(){}
  }; localStorage.setItem('chinazes:notif-sound','1')`);
    await guest(yt, 'new Notification("fixture",{silent:true});void 0');
    await check(badge, '1');
    await click('.notif-bell__btn');
    await check('window.sounds', 0);
    await check(query('.notif-row__title') + '.textContent', 'fixture');
    await click('.notif-bell__btn');
    const emit = (title) =>
      guest(
        vk,
        'window.postMessage({__chinazesNotif:true,title:' + JSON.stringify(title) + '},location.origin)',
      );
    await emit('hello');
    await emit('hello');
    await check(badge, '1');
    await click('.notif-bell__btn');
    await emit('second');
    await check('document.querySelectorAll(".notif-row").length', 3);
    await check('window.sounds', 1);
    await check(badge, '');
    await capture('panes');
    await click('.notif-row:last-child');
    await check(query('.pane--primary') + '.dataset.slot', 'youtube');
    await click('.pane__swap');
    await check(ids, guests);
    console.log('PASS initial counter, deduplication, history while open, close');
    // Media fixture below exercises these tabs before closing them.
    await guest(yt, play);
    await check(track, '(7) /yt');
    await click('.music-bar__btn--play');
    await check(query('.music-bar__btn--play') + '.title', 'Воспроизвести');
    await click('.tab-chip--active .tab-chip__close');
    await check(track, '');
    await click('.pane--secondary .pane__close');
    await check(ids, guests.slice(0, 1));
    await click('[aria-label=VK]', true);
    await wait(550);
    const copies = await run(ids);
    assert.equal(copies.length, 2);
    await click('.pane__swap');
    await check(query('.pane--primary') + '.dataset.slot', 'vk:copy');
    await check(ids, copies);
    await click('.pane--primary .pane__close');
    await check(ids, guests.slice(0, 1));
    await click('[aria-label=TikTok]', true);
    await wait(600);
    await guest(tt, 'document.querySelector("video").muted=true;' + play);
    await wait(400);
    await check(track, '');
    await guest(tt, 'document.querySelector("video").muted=false');
    await check(track, '(7) /tiktok');
    await guest(vk, play);
    await check(track, '(7) /vk');
    await guest(tt, 'document.querySelector("video").pause()');
    await check('document.querySelectorAll(".music-bar__more-badge").length', 1);
    await click('.music-bar__art-btn');
    await click('.mbp-row:not(.mbp-row--active) button[title="Сделать активным"]');
    await check(track, '(7) /tiktok');
    await click('.pane--secondary .pane__close');
    await check(track, '(7) /vk');
    await check('document.querySelectorAll(".music-bar__more-badge").length', 0);
    console.log('PASS manual selection, fallback to surviving source');
    await click('[aria-label=TikTok]');
    await wait(650);
    await guest(tt, play);
    await check(track, '(7) /tiktok');
    await click('[aria-label=VK]');
    await check(track, '(7) /vk');
    await check('document.querySelectorAll(".music-bar__more-badge").length', 0);
    await guest(vk, 'document.querySelector("video").remove()');
    await check(track, '');
    console.log('PASS same-service swap, muted media, close, hide and removal');
    await guest(vk, 'document.title="(2) VK"');
    await wait(3400);
    await check(badge, '');
    await guest(vk, 'document.title="(3) VK"');
    await check(badge, '1', 5500);
    console.log('PASS title counter decrease and increase');

    const messages = [{ role: 'user', content: 'hello' }];
    const sent = [];
    global.fetch = async (url, { body, headers }) => {
      const params = JSON.parse(body);
      sent.push({ url, params, headers });
      if (params.stream) return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
      if (url.includes('googleapis.com'))
        return Response.json({ candidates: [{ content: { parts: [{ text: 'one' }, { text: 'two' }] } }] });
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    };
    for (const [id, info] of Object.entries(PROVIDERS)) {
      if (id === 'strata') {
        // No hardcoded fallback. Only the user's detected packs can be selected.
        assert.equal(info.local, true);
        assert.deepEqual(info.models, []);
        assert.equal(info.defaultModel, undefined);
      } else assert.ok(info.models.includes(info.defaultModel), id);
      assert.equal(new URL(info.modelsUrl).protocol, 'https:');
    }
    await run('window.chinazes.ai.setConfig({provider:"openai",model:"old-model",apiKey:"fixture"})');
    ai.setRoutingConfig({ enabled: true, rules: { simple: { provider: 'groq', model: null, apiKey: '' } } });
    await assert.rejects(ai.chat({ messages }), /Добавь ключ/);
    assert.equal(sent.length, 0);
    await click('[aria-label=Settings]');
    await wait(350);
    await run('[...document.querySelectorAll(".modal__seg-btn")].find(b=>b.textContent==="Ассистенты").click()');
    await check('!!document.querySelector(".open-connections")',true);
    await click('.open-connections');
    await check(query('.model-picker select') + '.value', 'old-model');
    await capture('catalog');
    await run(
      '(()=>{const select=document.querySelector(".model-picker select");select.value="gpt-5.4-mini";select.dispatchEvent(new Event("change",{bubbles:true}))})()',
    );
    await click('.ai-test-row button');
    await check(query('.ai-test-msg') + '?.textContent', '✓ ok');
    assert.equal(sent[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(sent[0].params.model, 'gpt-5.4-mini');
    assert.ok(sent[0].params.max_completion_tokens);
    assert.ok(!('temperature' in sent[0].params || 'max_tokens' in sent[0].params));
    const events = [];
    await ai.chatStream(
      { messages, provider: 'openai', model: 'gpt-6.3-astra' },
      { send: (channel, payload) => events.push(payload) },
    );
    assert.equal(events[0].delta, 'ok');
    assert.ok(!('temperature' in sent[1].params));
    assert.equal((await ai.chat({ messages, provider: 'gemini', apiKey: 'test' })).reply, 'onetwo');
    await run('document.querySelector(".model-picker").scrollIntoView({block:"center"})');
    await capture('model');
    console.log('PASS AI settings, saved model, routing isolation and simulated standard / streaming calls');
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
setTimeout(() => app.exit(2), playerTest || process.argv.includes('--long-replay') || process.argv.includes('--live-wallpaper') || process.argv.includes('--personal') || process.argv.includes('--center') || process.argv.includes('--notes') ? 95000 : 50000);
