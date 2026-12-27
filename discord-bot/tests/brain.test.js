import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { LocalBrain, IDLE_MS, BrainError } from '../src/brain.js';

function fixture(t, initial = '') {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const changes = [];
  let current = initial;
  const metrics = { live: { state: 'idle', queued: 0 }, time: 300, requests: [] };
  const runtime = {
    list: async () => ({ online: !!current, loaded: current ? [current] : [],
      models: ['q'], external: !!initial }),
    change: async (op, id) => {
      changes.push(op);
      current = op === 'load' ? id : '';
    },
    withChat: async (model, messages, signal, fn) => fn(messages),
    close: async () => {},
  };
  const request = async (url, init) => {
    if (new URL(url).pathname === '/metrics') return Response.json(metrics);
    assert.equal(new URL(url).hostname, '127.0.0.1');
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'q');
    assert.equal(body.chat_template_kwargs.enable_thinking, false);
    assert.equal(body.tools, undefined);
    assert.equal(body.strata_mcp, false);
    return Response.json({ choices: [{ message: { content: '<think>internal</think> Привет!', reasoning_content: 'ignored' } }] });
  };
  const brain = new LocalBrain({ runtime, model: 'q', request });
  t.after(() => brain.close());
  async function advance(ms) {
    t.mock.timers.tick(ms);
    await brain.tail;
  }
  return { changes, brain, advance, metrics, runtime };
}

test('cold load, reset on next answer, unload at exactly five minutes, then load again', async t => {
  const { changes, brain, advance } = fixture(t);
  assert.equal(IDLE_MS, 300_000);
  assert.equal(await brain.ask([]), 'Привет!');
  await advance(299_999);
  await brain.ask([]);
  await advance(299_999);
  assert.deepEqual(changes, ['load']);
  await advance(1);
  assert.deepEqual(changes, ['load', 'unload']);
  await brain.ask([]);
  assert.deepEqual(changes, ['load', 'unload', 'load']);
});

test('never unloads an external model and refuses a different running model', async t => {
  const { changes, brain, advance } = fixture(t, 'q');
  await brain.ask([]);
  await advance(IDLE_MS);
  brain.model = 'other';
  await assert.rejects(brain.ask([]), BrainError);
  assert.deepEqual(changes, []);
});

test('defers unloading during external activity and counts from the last request', async t => {
  const { changes, brain, advance, metrics } = fixture(t);
  await brain.ask([]);
  metrics.live.queued = 1;
  await advance(IDLE_MS);
  metrics.live.queued = 0;
  metrics.requests = [{ time: 240, duration_s: 10 }];
  await advance(15_000);
  assert.deepEqual(changes, ['load']);
  metrics.time = 550;
  await advance(250_000);
  assert.deepEqual(changes, ['load', 'unload']);
});

test('one model job at a time, bounded queue, no unload while generating', async t => {
  const { changes, brain, runtime, advance } = fixture(t);
  const hold = Promise.withResolvers();
  let calls = 0;
  runtime.withChat = async () => { calls++; return hold.promise; };
  const jobs = Array.from({ length: 5 }, () => brain.ask([]));
  assert.throws(() => brain.ask([]), BrainError);
  await tick();
  t.mock.timers.tick(IDLE_MS + 1);
  assert.equal(calls, 1);
  assert.deepEqual(changes, ['load']);
  hold.resolve('ok');
  await Promise.all(jobs);
  assert.equal(calls, 5);
  await advance(IDLE_MS);
  assert.deepEqual(changes, ['load', 'unload']);
});

test('failed generation does not leave the GPU occupied', async t => {
  const { changes, brain, runtime, advance } = fixture(t);
  runtime.withChat = async () => { throw Error('failed'); };
  await assert.rejects(brain.ask([]), /failed/);
  await advance(IDLE_MS);
  assert.deepEqual(changes, ['load', 'unload']);
});
