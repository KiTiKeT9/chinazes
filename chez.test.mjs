import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, command } from './src/renderer/components/chezCommands.mjs';
import {
  firstProfile,
  newProfile,
  memoryCommand,
  saveFact,
  systemPrompt,
  targetFor,
  usesDot,
  visibleFacts,
} from './src/renderer/components/assistants.mjs';

test('Only explicit memory commands are intercepted', () => {
  assert.deepEqual(memoryCommand('Чез, запомни, что я пишу код'), { text: 'я пишу код' });
  assert.deepEqual(memoryCommand('Что ты обо мне помнишь?'), { list: true });
  assert.equal(memoryCommand('Как запомнить материал?'), null);
  assert.equal(memoryCommand('Запомнил песню?'), null);
  assert.throws(() => saveFact(firstProfile(), ' '.repeat(5)));
  assert.throws(() => saveFact(firstProfile(), 'x'.repeat(501)));
});

test('Memory is bounded, editable, scoped to assistant and project, and can be disabled', () => {
  let profile = saveFact(firstProfile(), 'Люблю музыку');
  assert.throws(() => saveFact(profile, ' люблю музыку '));
  profile = saveFact({ ...profile, project: 'one' }, 'Первый');
  const id = profile.facts[0].id;
  profile = saveFact(profile, 'Изменено', id);
  assert.equal(visibleFacts(profile).length, 2);
  assert.doesNotMatch(systemPrompt(profile, 'Чез', ''), /Первый/);
  profile = { ...profile, project: 'two' };
  assert.deepEqual(
    visibleFacts(profile).map((f) => f.text),
    ['Люблю музыку'],
  );
  for (let i = 0; i < 12; i++) profile = saveFact(profile, 'Факт ' + i);
  const system = systemPrompt(profile, 'Чез', 'Включи музыку');
  assert.match(system, /Люблю музыку/);
  assert.doesNotMatch(system, /Изменено/);
  assert.equal(JSON.parse(system.split('\n').at(-1)).length, 8);
  assert.equal(systemPrompt({ ...profile, memory: false }, 'Чез', ''), 'Чез');
  assert.doesNotMatch(systemPrompt(newProfile(1), 'Чез', 'музыка'), /Люблю|Чез/);
});

test('Library commands recognise Russian titles and an explicit follow-up, not model output',async()=>{
  const launches=[];
  const apps=[{id:'steam:236390',name:'War Thunder'}];
  const api={apps:{list:async()=>({apps}),launch:async id=>{launches.push(id);return true}}};
  const prior=[{role:'user',content:'вар тандер это игра'},{role:'assistant',content:'Попробуй открыть другое приложение.'}];
  assert.match(await command('открой вар тандер',api),/Запускаю War Thunder/);
  assert.match(await command('запусти её на моём пк',api,null,true,prior),/Запускаю War Thunder/);
  assert.match(await command('запусти ее',api,null,false,prior),/отключён/);
  assert.match(await command('запусти её',api,null,true,[{role:'assistant',content:'War Thunder'}]),/Уточни/);
  assert.match(await command('запусти её',api,null,true,[...prior,{role:'user',content:'что такое память?'}]),/Уточни/);
  assert.equal(await command('war thunder',api),null);
  const {librarySuggestion}=await import('./src/renderer/components/chezCommands.mjs');
  assert.equal(await librarySuggestion('war thunder',api,[{role:'assistant',local:true,content:'Не нашла «её на моём пк».'}]),'War Thunder');
  assert.equal(await librarySuggestion('war thunder',api,[{role:'assistant',content:'Не нашла «цель».'}]),null);
  apps.push({id:'another',name:'War Thunder'});
  assert.match(await command('запусти вар тандер',api),/Несколько/);
  assert.deepEqual(launches,['steam:236390','steam:236390']);
});

test('Only the local Strata profile receives its library actions; private notices never enter history',()=>{
  const h=[{role:'user',content:'запусти X',local:true,libraryCommand:true},
    {role:'assistant',content:'Не нашла X',local:true,libraryCommand:true},
    {role:'assistant',content:'private',local:true}];
  assert.equal(buildMessages('роль',h,'уточнение',[],true,true,true).request.length,4);
  assert.equal(buildMessages('роль',h,'уточнение',[],false,true,true).request.length,2);
  assert.equal(buildMessages('роль',h,'уточнение',[],true,true,false).request.length,2);
});

test('Speech leaves the transcript intact and drops emoji sequences, bullets, punctuation and source markup',async()=>{
  const {speechChunks}=await import('./src/renderer/components/spokenText.mjs');
  assert.deepEqual(speechChunks('👩🏾‍💻 **Привет**, Чез! 👋🏻\n- [Страница](https://site.com/a)\n🇷🇺\n, :smile: 💗\n:)'),['Привет Чез! Страница.']);
  assert.deepEqual(speechChunks('🏳️‍🌈 🙂 .... ,,,, 🥳 1️⃣'),[]);
  assert.deepEqual(speechChunks('Вар Тандер, 23% и 11%'),['Вар Тандер 23 процента и 11 процентов']);
  const line='Пример про видеопамять. '.repeat(60).trim();
  const chunks=speechChunks(line);
  assert.ok(chunks.every(part=>part.length<=210));
  assert.equal(chunks.join(' '),line);
});

test('Silero keeps intonation and normalizes letters and digits before chunking',async()=>{
  const {speechChunks}=await import('./src/renderer/components/spokenText.mjs');
  const speech=t=>speechChunks(t,210,true);
  assert.deepEqual(speech('Чез, запусти **Qwen4**! 😊 23% и 11%.'),
    ['Чез, запусти квен четыре! двадцать три процента и одиннадцать процентов.']);
  assert.deepEqual(speech('Привет,,, 😄 как дела?!'),['Привет, как дела?']);
  assert.deepEqual(speech('Около 22001. 3,14 и 1.2.'),['Около двадцать две тысячи один. три целых четырнадцать сотых и одна целая две десятых.']);
  assert.deepEqual(speech('🤔, :smile: ,,,, 👩🏾‍💻'),[]);
  assert.ok(speech('А теперь Qwen4, 256000. '.repeat(20)).every(p=>p.length<=210&&!/[a-z0-9]/i.test(p)));
});

test('Silero does not start a missing pack or accept an arbitrary speaker',async()=>{
  const api=await import('./src/main/chez-silero.js');
  const root='./not-installed-test';
  assert.equal(api.catalog(root).installed,false);
  assert.deepEqual(api.catalog(root).speakers.map(s=>s.id),['baya','kseniya','xenia','mio','aki','yuna']);
  assert.equal(await api.voice(null,root,'baya','Привет!',1),null);
  assert.equal(await api.voice(null,root,'../other','Привет!',1),null);
});

test('Automatic intonation distinguishes support, joy and questions in the same answer',async()=>{
  const {emotionOf,voicePlan}=await import('./src/main/chez-prosody.js');
  assert.equal(emotionOf('У нас получилось!'),'joyful');
  assert.equal(emotionOf('Не получилось!'),'calm');
  assert.equal(emotionOf('Я рядом.'),'gentle');
  assert.equal(emotionOf('Неужели?'),'surprised');
  assert.equal(emotionOf('Начнём?'),'curious');
  const plan=voicePlan('aki','У нас получилось! Попробуем ещё? Я рядом.',1);
  assert.equal(plan.id,'baya');
  assert.equal(plan.phrases.length,3);
  assert.ok(plan.phrases[0].rate>plan.phrases[1].rate);
  assert.ok(plan.phrases[0].pause<plan.phrases[1].pause);
  assert.equal(plan.phrases.at(-1).pause,0);
  assert.ok(plan.phrases.every(p=>p.focus===null));
  assert.equal(voicePlan('mio','Это просто здорово!',1).phrases[0].focus,'здорово');
  assert.ok(plan.colour>1);
});

test('Silero keeps a neutral choice and bounds expressive controls',async()=>{
  const {voicePlan}=await import('./src/main/chez-prosody.js');
  const t='Получилось! Попробуем ещё?';
  const plain=voicePlan('kseniya',t,0.88,{mood:'neutral'});
  assert.deepEqual(plain.phrases,[{text:t,pitch:0,rate:88,pause:0,focus:null}]);
  assert.deepEqual(voicePlan('kseniya',t,0.88,{strength:0}),plain);
  assert.equal(voicePlan('__proto__',t,1),null);
  assert.deepEqual(voicePlan('yuna',t,100,{mood:'constructor',strength:500}),voicePlan('yuna',t,1,{strength:100}));
  assert.ok(voicePlan('mio',t,1,{mood:'calm'}).phrases[0].rate<voicePlan('mio',t,1,{mood:'joyful'}).phrases[0].rate);
});

test('Cloud voice transmits only the selected phrase with explicit credentials, not the dialogue',async()=>{
  const {speechKit}=await import('./src/main/chez-speechkit.js');
  const signal=new AbortController().signal;
  const result=await speechKit('Привет','marina',1,'test',signal,async(url,opts)=>{
    assert.equal(url,'https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize');
    assert.equal(opts.headers.Authorization,'Api-Key test');
    assert.equal(opts.body.get('text'),'Привет');
    assert.equal(opts.body.get('voice'),'marina');
    assert.equal(opts.redirect,'error');
    return new Response(Buffer.alloc(64));
  });
  assert.equal(result.sampleRate,48000);
  await assert.rejects(speechKit('Текст','marina',1,'',signal,()=>assert.fail()),/ключ/);
});

test('Pinned models never fall through to another cloud provider', async () => {
  const p = { ...newProfile(1), provider: 'groq', model: 'test' };
  assert.deepEqual(targetFor(p, { provider: 'gemini' }), { provider: 'groq', model: 'test' });
  assert.equal(usesDot({ id: 'chez', provider: 'openai' }, true), false);
  assert.equal(usesDot({ id: 'chez', provider: '' }, true), true);
  assert.equal(usesDot(p, true), false);
  assert.deepEqual(targetFor(p, { provider: 'groq' }), { provider: 'groq', model: 'test' });
  assert.equal(targetFor({ ...p, provider: 'ollama' }, { provider: 'groq' }).provider, 'ollama');
  assert.deepEqual(targetFor(newProfile(), {}), {});
  assert.match(await command('Открой YouTube', {}, null, false), /отключён/);
});

test('Recent context excludes Dot replies and local actions', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ role: 'user', content: String(i) }));
  history.push(
    { role: 'assistant', dot: true, content: 'private' },
    { role: 'user', local: true, content: 'private' },
  );
  const { request } = buildMessages('role', history, 'current', []);
  assert.equal(request.length, 26);
  assert.equal(request[1].content, '16');
  assert.doesNotMatch(JSON.stringify(request), /private/);
});

test('Latest question is included exactly once, local commands stay local', () => {
  const { request } = buildMessages(
    'system',
    [{ role: 'user', local: true, content: 'Открой сайт' }],
    'Привет',
    [],
  );
  assert.deepEqual(request, [
    { role: 'system', content: 'system' },
    { role: 'user', content: 'Привет' },
  ]);
});
test('Single image is a multimodal array', () => {
  const { user } = buildMessages('', [], '', [{ base64: 'data:image/png;base64,AAAA' }]);
  assert.equal(user.content[0].type, 'image_url');
});
test('Local actions use exact library matches or HTTPS only', async () => {
  const calls = [];
  const api = {
    apps: { list: async () => ({ apps: [{ id: 7, name: 'Game' }] }), launch: (id) => calls.push(id) },
    chez: { site: (url) => calls.push(url) },
  };
  await command('Чез, открой YouTube', api);
  await command('Запусти Game', api);
  await command('Открой file:///x', api);
  await command('Запусти Ga', api);
  assert.deepEqual(calls, ['https://youtube.com', 7]);
  assert.equal(await command('Как дела?', api), null);
});

test('Walking voice commands only trigger in the desktop mode', async () => {
  const moves = [];
  for (const phrase of ['Чез, помаши!', 'прыгни', 'поклонись', 'потанцуй', 'стой', 'иди дальше']) {
    assert(await command(phrase, {}, (name) => moves.push(name)));
    assert.equal(await command(phrase, {}), null);
  }
  assert.deepEqual(moves, ['wave', 'jump', 'bow', 'dance', 'stay', 'resume']);
});
test('Strata can use over 24 eligible messages without forwarding Dot or private events',()=>{
  const rows=Array.from({length:36},(_,n)=>({role:n%2?'assistant':'user',content:String(n),device:true}));
  rows.push({role:'assistant',content:'private',local:true},{role:'assistant',content:'dot',dot:true});
  const dynamic=buildMessages('role',rows,'next',[],true,true,true);
  assert.equal(dynamic.request.length,38);
  assert.equal(dynamic.request[1].content,'0');
  assert.equal(buildMessages('role',rows,'next',[],true).request.length,26);
  assert.equal(buildMessages('role',rows,'next',[]).request.length,2);
});
test('Conversation retains prior answers and uses the new system prompt', () => {
  const turns = [
    { role: 'user', content: 'Я Саша' },
    { role: 'assistant', content: 'Привет!' },
  ];
  const { request } = buildMessages('Отвечай кратко', turns, 'Как меня зовут?', []);
  assert.equal(request[0].content, 'Отвечай кратко');
  assert.deepEqual(request.slice(1, 3), turns);
  assert.equal(request.at(-1).content, 'Как меня зовут?');
});
test('Companion respects work area offsets and never covers the taskbar', async () => {
  const { fit } = await import('./src/main/chez-walk.js');
  const area = { x: -1920, y: 20, width: 1920, height: 1040 };
  const bounds = { x: 1000, y: 2000, width: 300, height: 406 };
  assert.deepEqual(fit(area, bounds), { ...bounds, x: -300, y: 654 });
  assert.deepEqual(fit(area, { ...bounds, x: -2020, y: 0 }), { ...bounds, x: -1920, y: 20 });
});
test('Hotkey picker accepts function keys and modified physical keys', async () => {
  const { validKey } = await import('./src/main/chez-desktop.js');
  for (const key of ['Ctrl+Shift+F8', 'F9', 'Alt+Shift+Space', 'Ctrl+Alt+V']) assert(validKey(key));
  for (const key of ['A', 'Space', 'Ctrl', 'F25', 'Shift+A', '']) assert(!validKey(key));
});

import { mouthAt, createBlink } from './src/renderer/components/chezFace.mjs';
test('Lips follow the synthesis clock, including bilabial closures and pauses', () => {
  const cues = [
    { ms: 30, id: 21 },
    { ms: 125, id: 2 },
    { ms: 330, id: 8 },
    { ms: 475, id: 0 },
  ];
  assert.equal(mouthAt(cues, 0)[0], 0);
  assert.equal(mouthAt(cues, 35)[0], 0);
  assert.equal(mouthAt(cues, 170)[0], 1);
  assert(mouthAt(cues, 340)[1] < mouthAt(cues, 170)[1]);
  assert.equal(mouthAt(cues, 500)[0], 0);
});
test('Blink closes, holds and reopens without a frame-rate dependency', () => {
  const blink = createBlink(() => 0.5);
  assert.equal(blink(0), 0);
  assert.equal(blink(1.99), 1);
  assert(blink(2.07) > 0);
  assert.equal(blink(2.15), 0);
});

test('The shipped 3D head has a clear silhouette below the jaw and a separate headset', async () => {
  const { readFileSync } = await import('node:fs');
  const { Raycaster, Vector3 } = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');

  // Load the exported triangles without depending on a browser image decoder.
  const data = readFileSync(new URL('./src/renderer/chez.glb', import.meta.url));
  const size = data.readUInt32LE(12);
  const sceneData = JSON.parse(data.toString('utf8', 20, 20 + size));
  for (const mat of sceneData.materials) delete mat.pbrMetallicRoughness.baseColorTexture;
  const header = Buffer.from(JSON.stringify(sceneData));
  assert(header.length <= size);
  data.fill(32, 20, 20 + size);
  header.copy(data, 20);
  const { scene } = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    '',
  );
  scene.updateMatrixWorld(true);
  const face = scene.getObjectByName('Face');
  const mic = scene.getObjectByName('MicBoom');
  assert(face.isMesh && mic.isMesh && face !== mic);
  assert.equal(mic.parent, face.parent);
  assert.notEqual(scene.getObjectByName('Throat').parent, face.parent);

  // Parallel rays from the profile must hit the chin and throat on either
  // side of the opening. The opening itself must be free of triangles.
  function profile(height, depth) {
    const ray = new Raycaster(new Vector3(1, (1770 - height) / 1000, depth / 1000), new Vector3(-1, 0, 0));
    return ray.intersectObject(scene, true).map((hit) => hit.object.name);
  }
  assert(profile(257, 90).includes('Face'));
  assert(profile(275, 5).includes('Throat'));
  for (const z of [57, 70, 83, 96]) {
    assert.deepEqual(profile(276, z), []);
  }
  // With the jaw at rest the tip of the microphone sits in front of the cheek.
  const forward = new Raycaster(new Vector3(0.041, 1.77 - 0.237, 1), new Vector3(0, 0, -1));
  const hits = forward.intersectObject(scene, true);
  const distance = (name) => hits.find((hit) => hit.object.name === name).distance;
  assert(distance('Face') - distance('MicTip') > 0.01);
});
