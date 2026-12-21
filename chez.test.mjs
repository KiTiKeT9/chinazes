import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages, command } from './src/renderer/components/chezCommands.mjs';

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
