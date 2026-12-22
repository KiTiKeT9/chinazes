const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createLocalAI, contextLimit } = require('./src/main/local-ai');
const { readStream, ollamaMessages } = require('./src/main/ai-stream');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'chinazes-local-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const offline = async () => {
  throw Error('offline');
};
const catalog = () =>
  Response.json({ data: [{ id: 'tiny' }, { id: 'private:cloud' }, { id: 'text-embedding-1' }] });

test('Explicit opt-in survives a restart and coalesces LM Studio + Tools and normal launches', async (t) => {
  const dir = temp(t);
  let online = false,
    launches = 0;
  const io = {
    find: (id) => id,
    request: async () => (online ? catalog() : offline()),
    run: async (file, args, opts) => {
      assert.equal(file, 'lmstudio');
      assert.deepEqual(args, ['server', 'start', '--bind', '127.0.0.1', '--port', '1234']);
      assert.equal(opts.windowsHide, true);
      launches++;
      online = true;
    },
  };
  const ai = createLocalAI(dir, io);
  await ai.startup();
  assert.equal(launches, 0);
  assert.throws(() => ai.setAuto('groq', true));
  assert.throws(() => ai.setAuto('ollama', 'false'));
  ai.setAuto('lmstudio_tools', true);
  const next = createLocalAI(dir, io);
  await Promise.all([next.startup(), next.start('lmstudio'), next.ensure('lmstudio_tools')]);
  await next.ensure('lmstudio');
  assert.equal(launches, 1);
  const state = await next.list('lmstudio_tools');
  assert.equal(state.auto, true);
  assert.deepEqual(state.models, ['tiny']);
  next.setAuto('lmstudio', false);
  online = false;
  await next.ensure('lmstudio_tools');
  assert.equal(launches, 1);
});

test('Ollama starts on loopback only and cleans up only its own process', async (t) => {
  let running = false,
    stops = 0;
  const ai = createLocalAI(temp(t), {
    find: () => 'ollama.exe',
    request: async () => (running ? catalog() : offline()),
    launch: (exe, args, options) => {
      assert.equal(exe, 'ollama.exe');
      assert.deepEqual(args, ['serve']);
      assert.equal(options.env.OLLAMA_HOST, '127.0.0.1:11434');
      running = true;
      const proc = new EventEmitter();
      proc.kill = () => {
        stops++;
        proc.emit('exit');
      };
      return proc;
    },
  });
  ai.setAuto('ollama', true);
  await ai.ensure('ollama');
  assert.equal((await ai.list('ollama')).online, true);
  ai.close();
  assert.equal(stops, 1);
  const existing = createLocalAI(temp(t), { request: async () => catalog(), launch: () => assert.fail() });
  await existing.start('ollama');
  existing.close();
});

test('Offline discovery reads downloaded models without launching the API server', async (t) => {
  const root = temp(t);
  const folder = path.join(root, 'manifests', 'registry.ollama.ai', 'library', 'tiny');
  fs.mkdirSync(folder, { recursive: true });
  for (const name of ['latest', 'cloud']) fs.writeFileSync(path.join(folder, name), '{}');
  const ai = createLocalAI(root, {
    root,
    find: (id) => id,
    request: offline,
    run: async (_, args) => {
      assert.deepEqual(args, ['ls', '--llm', '--json']);
      return {
        stdout: JSON.stringify([
          { type: 'llm', modelKey: 'tiny' },
          { type: 'embedding', modelKey: 'other' },
        ]),
      };
    },
  });
  assert.deepEqual((await ai.list('ollama')).models, ['tiny:latest']);
  const state = await ai.list('lmstudio');
  assert.equal(state.online, false);
  assert.deepEqual(state.models, ['tiny']);
  await assert.rejects(
    createLocalAI(root, { request: offline, find: () => null }).start('ollama'),
    /не найдена/,
  );
});

test('Use actual loaded context, never training max; LM Studio native catalog excludes non-chat models', async (t) => {
  const request = async (url) =>
    url.endsWith('/api/v1/models')
      ? Response.json({
          models: [
            {
              type: 'llm',
              key: 'tiny',
              max_context_length: 65536,
              loaded_instances: [{ id: 'custom', config: { context_length: 4096 } }],
            },
            { type: 'embedding', key: 'x' },
            { type: 'llm', key: 'idle', max_context_length: 32768 },
          ],
        })
      : catalog();
  const ai = createLocalAI(temp(t), { request, find: () => null });
  assert.deepEqual((await ai.list('lmstudio')).models, ['custom', 'idle', 'tiny']);
  assert.equal(await contextLimit('lmstudio', 'custom', request), 4096);
  assert.equal(await contextLimit('lmstudio_tools', 'tiny', request), 4096);
  assert.equal(await contextLimit('lmstudio', 'idle', request), undefined);
  assert.equal(
    await contextLimit('ollama', 'a', async () =>
      Response.json({ models: [{ name: 'a:latest', context_length: 8192 }] }),
    ),
    8192,
  );
});

async function stream(provider, events) {
  const text = events.map((e) => (provider === 'ollama' ? '' : 'data: ') + JSON.stringify(e)).join('\r\n');
  const packets = [];
  let clock = 100;
  const body = (async function* () {
    for (const byte of Buffer.from(text)) yield Uint8Array.of(byte);
  })();
  const stats = await readStream(body, {
    provider,
    messages: [{ content: 'Привет' }],
    now: () => (clock += 500),
    onChunk: (p) => packets.push(p),
  });
  return {
    stats,
    answer: packets.map((p) => p.delta).join(''),
    thought: packets.map((p) => p.thought).join(''),
  };
}
test('Ollama native thinking, image conversion, final nanosecond timing and counts', async () => {
  const r = await stream('ollama', [
    { message: { thinking: 'план' } },
    { message: { content: 'да' } },
    { done: true, eval_duration: 500000000, eval_count: 12, prompt_eval_count: 49 },
  ]);
  assert.equal(r.answer, 'да');
  assert.equal(r.thought, 'план');
  assert.equal(r.stats.output, 12);
  assert.equal(r.stats.input, 49);
  assert.equal(r.stats.rate, 24);
  assert.equal(r.stats.estimatedRate, false);
  assert.deepEqual(
    ollamaMessages([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'test' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } },
        ],
      },
    ]),
    [{ role: 'user', content: 'test', images: ['AA=='] }],
  );
});

const token = (content) => ({ choices: [{ delta: { content } }] });
test('LM Studio SSE separates split leading tags, trailing usage, ordinary examples and streamed fields', async () => {
  const r = await stream('lmstudio', [
    ...[' <thi', 'nk>а', 'б</th', 'ink>ответ', ' <think>пример'].map(token),
    {
      usage: {
        prompt_tokens: 501,
        completion_tokens: 41,
        completion_tokens_details: { reasoning_tokens: 19 },
      },
    },
  ]);
  assert.equal(r.answer, 'ответ <think>пример');
  assert.equal(r.thought, 'аб');
  assert.equal(r.stats.input, 501);
  assert.equal(r.stats.output, 41);
  assert.equal(r.stats.reasoning, 19);
  assert.equal(r.stats.estimatedRate, true);
  const other = await stream('lmstudio', [
    { choices: [{ delta: { reasoning_content: 'идея' } }] },
    token('готово'),
  ]);
  assert.equal(other.answer, 'готово');
  assert.equal(other.thought, 'идея');
  assert.equal(other.stats.estimatedOutput, true);
  assert.equal(other.stats.estimatedInput, true);
  assert.equal((await stream('lmstudio', [token('ok')])).stats.rate, undefined);
  await assert.rejects(stream('ollama', [{ error: 'bad model' }]), /bad model/);
});
