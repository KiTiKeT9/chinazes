// Isolated profile, no microphone or speaker output. Only --strata-live uses a real local endpoint.
const { app, ipcMain, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;
const appRoot=process.argv.includes('--packaged')?path.join(__dirname,'release',process.env.CHINAZES_TEST_BUILD||'chez-voices','win-unpacked','resources','app.asar'):__dirname;
const ai = require(path.join(appRoot,'src/main/ai-provider'));
const speech = require(path.join(appRoot,'src/main/chez-tts'));
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'chinazes-voice-')));
const requests = [],
  spoken = [],
  claims = [];
const strataLive = process.argv.includes('--strata-live');
const nativeFetch = global.fetch;
let offline = false;
global.fetch = async (url, options) => {
  if (strataLive) {
    assert.ok(url.startsWith('http://127.0.0.1:18082/v1/') || url==='http://127.0.0.1:18082/metrics');
    return nativeFetch(url, options);
  }
  const local = url.startsWith('http://localhost:');
  if (url.endsWith('/api/ps')) return Response.json({ models: [] });
  if (url.endsWith('/api/v1/models'))
    return Response.json({
      models: [
        { key: 'qwen-test', loaded_instances: [{ id: 'qwen-test', config: { context_length: 4096 } }] },
      ],
    });
  if (url.endsWith('/models')) {
    assert.ok(local);
    return Response.json({
      data: [{ id: 'qwen-test' }, { id: 'remote:cloud' }, { id: 'text-embedding-demo' }],
    });
  }
  requests.push({ url, options, ...JSON.parse(options.body) });
  if (local && offline) throw Error('offline');
  const delta = { content: local ? 'Локальный ответ' : 'Разовый ответ' };
  const packets = [
    { choices: [{ delta: { reasoning_content: 'Проверка гипотезы' } }] },
    { choices: [{ delta }] },
    { choices: [], usage: { prompt_tokens: 483, completion_tokens: 87 }, stats: { tokens_per_second: 22.6 } },
  ];
  return new Response(
    packets.map((p) => 'data: ' + JSON.stringify(p) + '\n\n').join('') + 'data: [DONE]\n\n',
  );
};
app
  .whenReady()
  .then(async () => {
    session.defaultSession.setPermissionRequestHandler((_wc, _type, callback) => callback(false));
    ai.init();
    ai.register();
    ai.setRoutingConfig({ enabled: true, rules: { simple: { provider: 'groq', model: 'routed' } } });
    const window = new BrowserWindow({
      show: false,
      width: 410,
      height: 690,
      frame: false,
      webPreferences: { preload: path.join(appRoot,'src/main/preload.js'), backgroundThrottling: false },
    });
    const c = window.webContents;
    c.setAudioMuted(true);
    const run = (expr) => c.executeJavaScript(expr);
    const voices = await speech.voices(c);
    ipcMain.handle('chez:panel', () => ({
      bound: true,
      provider: 'dot',
      hotkey: 'F9',
      prompt: 'private prompt',
    }));
    ipcMain.handle('chez:voices', () => voices);
    const neural=process.argv.includes('--piper');
    const silero=process.argv.includes('--silero')?require(path.join(appRoot,'src/main/chez-silero')):null;
    const piper=require(path.join(appRoot,'src/main/chez-piper'));
    const voiceRoot=path.join(app.getPath('appData'),'chinazes','voices');
    const previewed=[];
    ipcMain.handle('chez:voice-catalog',()=>({silero:silero?.catalog(voiceRoot),packs:neural?piper.catalog(voiceRoot):[],speechkit:false}));
    ipcMain.handle('chez:voice-preview',async(_,id,engine,rate,expression)=>{
      if(silero&&engine==='silero'){
        const result=await silero.voice(c,voiceRoot,id,'Ого, у нас получилось! Спасибо, что ты рядом. Хочешь попробовать ещё?',rate,expression);
        if(result){
          const data=Buffer.from(result.pcm,'base64');
          previewed.push({id,expression,hz:result.sampleRate,length:data.length,hash:require('node:crypto').createHash('sha256').update(data).digest('hex')});
        }
        return result;
      }
      if(!neural||engine!=='piper')return null;
      console.log('Piper test',id,engine,rate);
      const result=await piper.voice(c,voiceRoot,id,'Привет! Я Чез. Как тебе мой голос?',rate);
      if(result)previewed.push([result.sampleRate,Buffer.from(result.pcm,'base64').length]);
      return result;
    });
    ipcMain.handle('chez:preferences', () => ({ provider:'dot', prompt:'', hotkey:'F9' }));
    ipcMain.handle('chez:dot-status', () => ({ available: false }));
    ipcMain.handle('chez:claim', (_e, on) => claims.push(on));
    ipcMain.handle('chez:speak', (_e, text, name, engine, rate, expression) => {
      spoken.push({ text, name, engine, rate, expression });
      if(silero&&engine==='silero')return silero.voice(c,voiceRoot,name,text,rate,expression);
      return { pcm: Buffer.alloc(16000 * 2 * 20).toString('base64'), cues: [] };
    });
    ipcMain.handle('chez:stop-speech', () => {});
    const q = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
    async function check(expr, timeout = 5500) {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        if (await run('Boolean(' + expr + ')')) return;
        await wait(80);
      }
      throw Error(
        'Timeout ' +
          expr +
          ' ' +
          (await run('document.body.innerText')) +
          ' ' +
          JSON.stringify({ claims, spoken, requests: requests.map((r) => r.messages.at(-1)) }),
      );
    }
    const visible = (text) => check('document.body.innerText.includes(' + JSON.stringify(text) + ')');
    async function click(selector) {
      const el = q(selector);
      await check(el + ' && !' + el + '.disabled');
      await run(el + '.click()');
      await wait(80);
    }
    async function input(selector, value) {
      await check(q(selector));
      await run(
        '(()=>{const el=' +
          q(selector) +
          ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
          JSON.stringify(value) +
          ');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
      );
      await wait(80);
    }
    await c.loadFile(path.join(appRoot,'dist/index.html'), { hash: 'chez' });
    if (silero) {
      assert.ok(silero.catalog(voiceRoot).installed);
      await click('.voice-profile');
      await input('[aria-label="Синтез речи"]','silero');
      await check(q('.silero-voices button')+'.getAttribute("aria-pressed")==="true"');
      await click('[aria-label="Аниме"] button:nth-child(2)');
      await run(q('.silero-voices')+'.scrollIntoView({block:"center",behavior:"instant"})');
      await c.capturePage();c.invalidate();await wait(400);
      fs.writeFileSync(path.join(app.getPath('temp'),'chinazes-silero-preview.png'),(await c.capturePage()).toPNG());
      for(const [i,id] of ['baya','kseniya','xenia','mio','aki','yuna'].entries()){
        const group=i<3?'Голос Silero':'Аниме';
        await click('[aria-label="'+group+'"] button:nth-child('+(i%3+1)+')');
        if(i===5){
          await input('[aria-label="Интонация"]','gentle');
          await input('[aria-label="Выразительность"]','80');
        }
        await click('.voice-demo');
        for(let n=0;n<400&&previewed.length<=i;n++)await wait(75);
        assert.equal(previewed[i]?.id,id);
        assert.equal(previewed[i]?.hz,48000);
        assert.ok(previewed[i]?.length>30000);
        await check(q('.voice-demo')+'.textContent.includes("Остановить")');
        await click('.voice-demo');
      }
      assert.equal(new Set(previewed.map(p=>p.hash)).size,6);
      assert.deepEqual(previewed[4].expression,{mood:'auto',strength:65});
      assert.deepEqual(previewed[5].expression,{mood:'gentle',strength:80});
      await click('.as-primary');
      await check(q('.voice-profile'));
      await run('[...document.querySelectorAll("button")].find(b=>b.textContent==="Проба голоса").click()');
      for(let i=0;i<50&&!spoken.length;i++)await wait(75);
      assert.equal(spoken[0]?.name,'yuna');
      assert.deepEqual(spoken[0]?.expression,{mood:'gentle',strength:80});
      await click('.voice-profile');
      await check(q('[aria-label="Синтез речи"]')+'.value==="silero"');
      await check(q('[aria-label="Интонация"]')+'.value==="gentle"');
      await check(q('[aria-label="Выразительность"]')+'.value==="80"');
      await check(q('[aria-label="Аниме"] button:nth-child(3)')+'.getAttribute("aria-pressed")==="true"');
      silero.dispose(c);
      console.log('PASS Silero, six distinct 48 kHz previews, stop, saved expression in profile and chat');
      app.exit(0);return;
    }
    if (neural) {
      assert.ok(piper.catalog(voiceRoot).find(v=>v.id==='irina')?.installed);
      await click('.voice-profile');
      await input('[aria-label="Синтез речи"]','piper');
      await check(q('[aria-label="Голос"]')+'.value==="irina"');
      await check(q('.voice-demo')+'.textContent.includes("Послушать")');
      await run(q('.voice-options')+'.scrollIntoView({block:"start",behavior:"instant"})');
      await c.capturePage();c.invalidate();await wait(400);
      fs.writeFileSync(path.join(app.getPath('temp'),'chinazes-piper-preview.png'),(await c.capturePage()).toPNG());
      await click('.voice-demo');
      for(let i=0;i<160&&!previewed.length;i++)await wait(75);
      assert.equal(previewed[0]?.[0],22050,'real neural audio');
      assert.ok(previewed[0][1]>30000);
      await click('.voice-demo');
      await input('[aria-label="Синтез речи"]','speechkit');
      await check(q('.voice-cloud'));
      assert.equal(await run(q('.voice-demo')+'.disabled'),true);
      await input('[aria-label="Синтез речи"]','piper');
      await click('.as-primary');
      await check(q('.voice-profile'));
      await click('.voice-profile');
      await check(q('[aria-label="Синтез речи"]')+'.value==="piper"');
      piper.dispose(c);
      console.log('PASS Piper preview, local PCM, stop, SpeechKit key guard, saved voice',previewed);
      app.exit(0);return;
    }
    if (strataLive) {
      const bridge = 'window.chinazes.ai';
      const state = () => run(bridge + '.listLocalModels("strata")');
      const start = await state();
      assert.ok(!start.online && start.models.length && start.installed, 'Requires a stopped Strata APEX installation');
      const model = start.models[0];
      const picker = '.model-picker select';
      const shot = async (name) => {
        if (!process.env.CHINAZES_CAPTURE) return;
        await c.capturePage();
        await run(q('.as-source') + '.scrollIntoView({block:"start",behavior:"instant"})');
        c.invalidate();
        await wait(300);
        const file = path.join(app.getPath('temp'), 'chinazes-strata-' + name + '.png');
        fs.writeFileSync(file, (await c.capturePage()).toPNG());
        console.log(file);
      };
      await click('.voice-profile');
      await check(q('.as-form option[value="strata"]'));
      await click('.as-source__modes button:nth-child(2)');
      await check(q('.as-source select')+'.value==="strata"');
      await check(q('.model-picker option[value='+JSON.stringify(model)+']'));
      if(start.models.length>1) await input(picker,model);
      await check(q(picker)+'.value==='+JSON.stringify(model));
      assert.equal(await run(q('.model-picker option[value="__custom"]')), null);
      await shot('disk');
      await click('.local-power');
      await check(q('.local-service[data-state="loaded"]'),185000);
      try {
        assert.ok((await state()).loaded.includes(model));
        assert.equal((await state()).details[model].activeContext,65536);
        await check(q('.strata-monitor meter'),10000);
        await shot('ready');
        await click('.strata-choice [data-value="fast"]');
        await check(q('.strata-choice [data-value="fast"][aria-pressed="true"]'));
        await click('.as-form .as-primary');
        await visible('Локально · ' + model);
        await input('.ai-chat-textarea', 'Ответь только словом готово.');
        await click('.chez-send');
        await check(q('.ai-stats')+'?.innerText.includes("Кэш")',60000);
        await check(q('.ai-stats')+'?.innerText.includes("Чтение")');
        assert.equal(await run(q('.ai-reasoning')),null);
        await click('.strata-toggle');
        await check(q('.strata-monitor meter'),10000);
        await check(q('.ai-chat-textarea')+'.getBoundingClientRect().bottom < innerHeight+1');
        await click('.strata-choice [data-value="full"]');
        await click('.strata-choice [data-value="131072"]');
        await check(q('.strata-apply button'));
        assert.equal((await state()).details[model].activeContext,65536);
        await click('.strata-apply button');
        await check(q('.model-quick')+'?.disabled===false && '+q('.strata-toggle')+'?.textContent.includes("128K")',190000);
        assert.equal((await state()).details[model].activeContext,131072);
        await check(q('.strata-monitor meter'),10000);
        if(process.env.CHINAZES_CAPTURE) {
          await c.capturePage();
          c.invalidate();
          await wait(450);
          fs.writeFileSync(path.join(app.getPath('temp'),'chinazes-strata-chat.png'), (await c.capturePage()).toPNG());
        }
        await click('.strata-toggle');
        await click('.voice-profile');
        await check(q(picker)+'.value==='+JSON.stringify(model));
        await check(q('.local-service[data-state="loaded"]'));
        await click('.as-form .as-primary');
        await check(q('.model-quick[data-loaded="true"]'));
        await click('.model-quick');
        await check(q('.model-quick[data-loaded="false"]'), 25000);
        assert.equal((await state()).details[model].context,131072);
        assert.equal((await state()).online, false);
        console.log('PASS Strata live: 64K, monitor, fast mode, chat, 128K restart, profile save, unload');
      } finally {
        if ((await state()).online) await run(bridge+'.localServer("strata","unload",'+JSON.stringify(model)+')');
      }
      app.exit(0);
      return;
    }
    if (process.argv.includes('--profiles')) {
      await require('./profile-scenarios.cjs')({
        ai,
        app,
        c,
        run,
        q,
        input,
        click,
        check,
        visible,
        requests,
        offline: () => {
          offline = true;
        },
      });
      return;
    }
    await run("window.chinazes.ai.setConfig({provider:'groq',model:'cloud-test',apiKey:'fixture'})");
    await click('.voice-profile');
    await check(q('.as-form option[value="ollama"]'));
    await input('.as-form select', 'ollama');
    await visible('Доступно моделей · 1');
    await input('.as-form select', 'lmstudio');
    await check(q('.model-picker option[value="qwen-test"]'));
    await input('.model-picker select', 'qwen-test');
    await run("window.chinazes.ai.localServer('lmstudio','auto',true)");
    assert.equal((await run("window.chinazes.ai.listLocalModels('lmstudio_tools')")).auto, true);
    await run("window.chinazes.ai.localServer('lmstudio','auto',false)");
    const toggle = async (text) => {
      await run(
        '[...document.querySelectorAll(".voice-options label")].find(l=>l.textContent.includes(' +
          JSON.stringify(text) +
          ')).querySelector("input").click()',
      );
      await wait(60);
    };
    await toggle('разовый запрос');
    await toggle('Ждать фразу');
    await input('[aria-label="Фраза активации"]', 'привет');
    await toggle('Прерывать озвучку');
    await input('.voice-pair label:last-child select', '550');
    if (voices.length) await input('[aria-label="Голос"]', voices[0]);
    assert.ok(await run(q('.as-manager') + '.scrollWidth<=' + q('.as-manager') + '.clientWidth+1'));
    if (process.env.CHINAZES_CAPTURE) {
      await c.capturePage();
      await check('Math.abs(document.querySelector(".ai-chat-panel").getBoundingClientRect().left)<2');
      await run(q('.voice-pair') + '.scrollIntoView({block:"center"})');
      c.invalidate();
      await wait(300);
      const shot = path.join(app.getPath('userData'), 'voice.png');
      fs.writeFileSync(shot, (await c.capturePage()).toPNG());
      console.log(shot);
    }
    if (process.env.CHINAZES_CAPTURE) {
      await c.capturePage();
      await run(q('.local-service') + '.scrollIntoView({block:"center"})');
      c.invalidate();
      await wait(300);
      fs.writeFileSync(path.join(app.getPath('userData'), 'server.png'), (await c.capturePage()).toPNG());
    }
    await click('.as-form .as-primary');
    await visible('Локально · qwen-test');
    const send = async (text) => {
      await input('.ai-chat-textarea', text);
      await click('.chez-send');
    };
    await send('Локальный вопрос');
    await visible('Локальный ответ');
    await visible('Контекст 570');
    await visible('22,6 ток/с');
    await click('.ai-reasoning summary');
    await visible('Проверка гипотезы');
    if (process.env.CHINAZES_CAPTURE) {
      await c.capturePage();
      await run(q('.ai-stats') + '.scrollIntoView({block:"nearest"})');
      c.invalidate();
      await wait(300);
      const shot = path.join(app.getPath('userData'), 'stats.png');
      fs.writeFileSync(shot, (await c.capturePage()).toPNG());
      console.log(shot);
    }
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'http://localhost:1234/v1/chat/completions');
    assert.equal(requests[0].options.redirect, 'error');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer local');
    assert.equal(requests[0].model, 'qwen-test');
    offline = true;
    await send('Проверка сбоя');
    await visible('В облако ничего не отправлено');
    await click('.cloud-open');
    await visible('Проверка сбоя');
    assert.equal(requests.length, 2);
    assert.ok(requests[1].url.startsWith('http://localhost:'));
    assert.ok(!JSON.stringify(requests[1].messages).includes('Проверка гипотезы'));
    await click('.cloud-confirm');
    await visible('Разовый ответ');
    assert.equal(requests.length, 3);
    assert.equal(requests[2].model, 'cloud-test');
    assert.deepEqual(requests[2].messages, [{ role: 'user', content: 'Проверка сбоя' }]);
    console.log(
      'PASS: local discovery, pinned route over Dot, offline failure, confirmed one-off cloud payload',
    );
    offline = false;
    if (!voices.length) {
      console.log('SKIP: no Windows Russian voice for synthetic microphone');
      return;
    }
    const pcm = async (line) => Buffer.from((await speech.synthesize(c, line, voices[0])).pcm, 'base64');
    const first = Buffer.concat([
      await pcm('Добрый вечер'),
      Buffer.alloc(64000),
      await pcm('Привет, как дела?'),
    ]);
    const stop = await pcm('Стоп');
    await run('window.clips=' + JSON.stringify([first, stop].map((b) => b.toString('base64'))));
    await run(
      '(' +
        function () {
          window.streams = [];
          window.audio = [];
          window.levels = [];
          window.duck = new BroadcastChannel('chinazes:voice-duck');
          window.duck.onmessage = (e) => levels.push(e.data.on);
          navigator.mediaDevices.getUserMedia = async () => {
            const ctx = new AudioContext({ sampleRate: 16000 });
            audio.push(ctx);
            const dest = ctx.createMediaStreamDestination();
            streams.push(dest.stream);
            const clip = clips.shift();
            if (clip) {
              const samples = new Int16Array(Uint8Array.from(atob(clip), (v) => v.charCodeAt(0)).buffer);
              const source = ctx.createBufferSource();
              source.buffer = ctx.createBuffer(1, samples.length, 16000);
              source.buffer.copyToChannel(
                Float32Array.from(samples, (v) => v / 32768),
                0,
              );
              source.connect(dest);
              await ctx.resume();
              source.start(ctx.currentTime + 0.7);
            }
            return dest.stream;
          };
        }.toString() +
        ')()',
    );
    c.send('chez:mic', 'toggle');
    await check('streams.length>=1', 45000);
    await check('streams.length>=2', 17000);
    assert.equal(requests.length, 4);
    assert.equal(requests.at(-1).messages.at(-1).content, 'как дела');
    assert.ok(!JSON.stringify(requests.at(-1).messages).includes('Проверка сбоя'));
    assert.equal(spoken[0].name, voices[0]);
    assert.equal(spoken[0].text, 'Локальный ответ');
    await check('streams.length>=3', 9500);
    await check('levels.includes(true) && levels.at(-1)===false');
    await click('.ai-chat-voice');
    await check('streams.every(s=>!s.active)');
    assert.deepEqual(claims, [true, false]);
    assert.equal(requests.length, 4);
    console.log(
      'PASS: SAPI -> synthetic audio -> Vosk, wake phrase, speech interruption, resume, ducking and release',
    );
  })
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
