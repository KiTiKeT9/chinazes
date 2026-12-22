const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({ ai, app, c, run, q, input, click, check, visible, requests, offline }) => {
  const dir = app.getPath('userData');
  const file = path.join(dir, 'ai-config.json');
  const shot = async (name, selector) => {
    if (!process.env.CHINAZES_CAPTURE) return;
    await c.capturePage();
    await run(q(selector) + '.scrollIntoView({block:"center"})');
    c.invalidate();
    await wait(300);
    const target = path.join(dir, name + '.png');
    fs.writeFileSync(target, (await c.capturePage()).toPNG());
    console.log(target);
  };
  const submit = () => click('.as-form .as-primary');
  const source = '.as-source select';
  const model = '.model-picker select';
  const send = async (line) => {
    await input('.ai-chat-textarea', line);
    await click('.chez-send');
    await check(q('.as-title') + ' && !' + q('.as-title') + '.disabled');
  };
  // Legacy default and additional provider stored separately in old installations.
  fs.writeFileSync(file, JSON.stringify({ provider: 'groq', apiKey: 'mock-global', model: 'default-test' }));
  ai.init();
  await run(
    'localStorage.setItem("chinazes:ai-keys-per-provider",JSON.stringify({mistral:"mock-secondary"}))',
  );
  await click('.voice-profile');
  await click('.as-source__modes button:last-child');
  assert.equal(await run('localStorage.getItem("chinazes:ai-keys-per-provider")'), null);
  assert.ok((await run('window.chinazes.ai.providers()')).mistral.hasKey);
  await input(source, 'openai');
  await input(model, 'gpt-5.4-nano');
  await submit();
  await visible('Добавь ключ');
  assert.equal(requests.length, 0);
  await input('.as-source input[type=password]', 'mock-chez');
  await submit();
  await visible('Облако · gpt-5.4-nano');
  await send('Первый вопрос');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer mock-chez');
  assert.equal(requests[0].model, 'gpt-5.4-nano');
  assert.equal(requests[0].url, 'https://api.openai.com/v1/chat/completions');
  await click('.as-title');
  await submit();
  await click('.as-tools button:nth-child(2)');
  await click('.as-source__modes button:nth-child(2)');
  await input(source, 'lmstudio');
  await check(q('.model-picker option[value="qwen-test"]'));
  await input(model, 'qwen-test');
  await shot('coder', '.as-source');
  await submit();
  await visible('Локально · qwen-test');
  await send('Вопрос Кодеру');
  assert.equal(requests[1].model, 'qwen-test');
  assert.equal(requests[1].options.headers.Authorization, 'Bearer local');
  assert.doesNotMatch(JSON.stringify(requests[1].messages), /Первый вопрос|mock-chez/);
  assert.deepEqual(await run('window.chinazes.ai.getConfig()'), {
    provider: 'groq',
    model: 'default-test',
    hasKey: true,
  });
  await run('window.chinazes.ai.setConfig({provider:"mistral",model:"different-global"})');
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /mock-(global|secondary|chez)/);
  const serialized = await run(
    'new Promise(resolve=>{const req=indexedDB.open("chinazes-assistants");req.onsuccess=()=>{const all=req.result.transaction("profiles").objectStore("profiles").getAll();all.onsuccess=()=>{resolve(JSON.stringify(all.result));req.result.close()}}})',
  );
  assert.doesNotMatch(serialized, /mock-|apiKey|encryptedKeys/);
  ai.init();
  await c.loadFile('dist/index.html', { hash: 'chez' });
  await visible('Локально · qwen-test');
  await click('.as-title');
  await visible('OpenAI · gpt-5.4-nano');
  await visible('LM Studio · qwen-test');
  await shot('profiles', '.as-card');
  await click('[aria-label="Изменить профиль Чез"]');
  await check(q(model) + '?.value==="gpt-5.4-nano"');
  await shot('cloud', '.as-source');
  await submit();
  await visible('Облако · gpt-5.4-nano');
  await send('Ещё один вопрос');
  assert.equal(requests[2].options.headers.Authorization, 'Bearer mock-chez');
  assert.equal(requests[2].model, 'gpt-5.4-nano');
  await run('window.chinazes.ai.setConnection("openai","")');
  await send('Проверка без ключа');
  await visible('Не настроен ключ для OpenAI');
  assert.equal(requests.length, 3);
  await click('.as-title');
  await click('[aria-label="Изменить профиль Кодер"]');
  await check(q(model) + '?.value==="qwen-test"');
  await submit();
  await visible('Локально · qwen-test');
  offline();
  await send('Ошибка сервера');
  await visible('В облако ничего не отправлено');
  assert.equal(requests.length, 4);
  assert.equal(requests[3].url, 'http://localhost:1234/v1/chat/completions');
  console.log(
    'PASS profile model isolation, encrypted migration, Dot precedence, restart, key removal and offline failure',
  );
};
