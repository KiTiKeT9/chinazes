const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Webhook } = require('standardwebhooks');
const { DotEvents } = require('./src/main/dot-events');
const { destination, isPublic } = require('./src/main/dot-webhook');
const { diagnostic, listen } = require('./src/main/dot-server');

test('Region diagnosis uses no credentials and distinguishes other 403 responses', async () => {
  const { regionBlocked } = require('./src/main/dot-health');
  for (const [status, code, blocked] of [[403, 'unsupported_country_region_territory', true],
    [403, 'permission_denied', false], [401, 'invalid_api_key', false]]) {
    let options;
    const result = await regionBlocked(async (_, init) => {
      options = init;
      return Response.json({error: {code}}, {status});
    });
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    assert.equal(result, blocked);
  }
});

test('Dot rejects local readiness when the tunnel gets 403, then recovers', () => {
  const { pollHealth } = require('./src/main/dot-health');
  const metrics = [
    'commands_poll_cycles_total 29', 'commands_poll_errors_total 29',
    'commands_poll_last_successful_timestamp_seconds 0',
    'http_client_request_duration_seconds_count{http_route="/v1/tunnels/example/poll",http_response_status_code="403"} 29'
  ].join('\n');
  const failed = pollHealth(metrics);
  assert.equal(failed.rejected, true);
  assert.equal(pollHealth(metrics, failed).ready, false);
  assert.equal(pollHealth(metrics.replace('cycles_total 29','cycles_total 30')
    .replace('seconds 0','seconds 500'), failed, 501000).ready, true);
});

test('Mouse4 and Mouse5 trigger once per press and stop on release of the binding', async () => {
  const { watchMouse } = require('./src/main/chez-mouse');
  const wait = require('node:timers/promises').setTimeout;
  for (const [key, code] of [['Mouse4', 5], ['Mouse5', 6]]) {
    let down = false, calls = 0;
    const stop = watchMouse(key, () => calls++, vk => down && vk === code ? -32768 : 0);
    try {
      down = true;
      await wait(60);
      assert.equal(calls, 1);
      down = false;
      await wait(40);
      down = true;
      await wait(40);
      assert.equal(calls, 2);
      down = false;
      await wait(35);
    } finally { stop(); }
    down = true;
    await wait(40);
    assert.equal(calls, 2);
  }
});

const signingKey = () => 'whsec_' + randomBytes(32).toString('base64');
const params = () => ({
  name: 'chez.message',
  arguments: {},
  delivery: { mode: 'webhook', url: 'https://test.chatgpt.com/unused', secret: signingKey() },
});
function service(options = {}) {
  const calls = [];
  const data = params();
  const events = new DotEvents({
    owner: 'local',
    persist: () => {},
    wait: 1000,
    retryDelay: 1,
    submit: async (url, body, h) => {
      const event = new Webhook(data.delivery.secret).verify(body, h);
      calls.push({ event, h });
      return { status: 200, challenge: event.challenge };
    },
    ...options,
  });
  return { events, calls, data };
}
test('Dot local HTTP diagnostic checks a complete offline exchange', async () => {
  assert.equal(await diagnostic(), true);
});
test('MCP listener is private and cannot be invoked from web content', async (t) => {
  const { events } = service();
  const server = await listen(events);
  t.after(() => server.close());
  const post = (headers) =>
    fetch(server.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: '{}',
    });
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ 'X-Chez-Bridge': server.token, origin: 'https://example.com' })).status, 403);
  assert.equal((await post({ 'X-Chez-Bridge': server.token })).status, 200);
});
test('Callback requires a verified public OpenAI destination', async () => {
  for (const url of [
    'http://chatgpt.com/',
    'https://openai.com.example.com',
    'https://test@api.openai.com',
    'https://chatgpt.com:444/',
    'https://127.0.0.1/',
  ])
    assert.throws(() => destination(url));
  for (const address of [
    '127.0.0.1',
    '10.1.1.1',
    '169.254.1.1',
    '::1',
    '::ffff:127.0.0.1',
    'fe80::1',
    'fc00::1',
    '2001:db8::1',
  ])
    assert(!isPublic(address));
  assert(isPublic('8.8.8.8'));
  const { events, data } = service({ submit: async () => ({ status: 200, challenge: 'mismatch' }) });
  await assert.rejects(events.rpc('events/subscribe', data), { code: -32015 });
  assert.equal(events.active, false);
  data.delivery.secret = 'whsec_YWJj';
  await assert.rejects(events.rpc('events/subscribe', data), { code: -32602 });
  data.arguments.unexpected = true;
  await assert.rejects(events.rpc('events/subscribe', data), { code: -32602 });
});
test('An answer goes only to its own request and only once', async () => {
  const { data, events, calls } = service();
  const sub = await events.rpc('events/subscribe', data);
  const pending = events.ask('panel', 'Привет');
  const { event, h } = calls.at(-1);
  assert.equal(event.name, 'chez.message');
  assert.equal(h['webhook-id'], event.eventId);
  assert.equal(h['X-MCP-Subscription-Id'], sub.id);
  assert.deepEqual(event.data, { text: 'Привет', request_id: event.data.request_id });
  const reply = { request_id: event.data.request_id, text: 'Ответ' };
  assert(events.reply({ ...reply, request_id: 'unknown' }).isError);
  assert((await events.ask('other', 'Привет')).error);
  events.cancel('other');
  assert(!events.reply(reply).isError);
  assert.equal((await pending).reply, 'Ответ');
  assert(!events.reply(reply).isError);
  assert(events.reply({ ...reply, text: 'Изменение' }).isError);
  const second = events.ask('panel', 'Второй вопрос');
  const other = calls.at(-1).event.data.request_id;
  events.cancel('panel');
  assert((await second).error);
  assert(events.reply({ ...reply, request_id: other }).isError);
});
test('Subscription refresh, key rotation, TTL, second receiver and revocation', async () => {
  const { events, calls, data } = service();
  const first = await events.rpc('events/subscribe', data);
  const refreshed = await events.rpc('events/subscribe', { ...data, ttlMs: 3000 });
  assert.equal(first.id, refreshed.id);
  assert(Date.parse(refreshed.refreshBefore) <= Date.now() + 3000);
  assert.equal(calls.length, 1);
  const other = params();
  other.delivery.url += '-different';
  await assert.rejects(events.rpc('events/subscribe', other));
  const old = data.delivery.secret;
  data.delivery.secret = signingKey();
  assert.equal((await events.rpc('events/subscribe', data)).id, first.id);
  const pending = events.ask('panel', 'Тест');
  const { event, h } = calls.at(-1);
  assert(new Webhook(old).verify(JSON.stringify(event), h));
  await events.rpc('events/unsubscribe', other);
  assert(events.active);
  await events.rpc('events/unsubscribe', data);
  await events.rpc('events/unsubscribe', data);
  assert((await pending).error && !events.active);
  assert((await events.ask('panel', 'Тест')).error);
});
test('Transient failures preserve the event ID, a gone receiver is removed', async () => {
  const ids = [];
  const { events, data } = service({
    submit: async (_, raw) => {
      const body = JSON.parse(raw);
      if (body.challenge) return { status: 200, challenge: body.challenge };
      ids.push(body.eventId);
      return { status: ids.length === 1 ? 503 : 410 };
    },
  });
  await events.rpc('events/subscribe', data);
  assert((await events.ask('panel', 'Привет')).error);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert(!events.active);
});
test('An expired subscription cannot send a fresh message', async () => {
  const { events, data, calls } = service();
  await events.rpc('events/subscribe', data);
  events.sub.expires = Date.now() - 1;
  assert((await events.ask('panel', 'Привет')).error);
  assert.equal(calls.length, 1);
});
test('Waiting for Dot is bounded even when the event is accepted', async () => {
  const { events, data } = service({ wait: 10 });
  await events.rpc('events/subscribe', data);
  assert((await events.ask('panel', 'Тест')).error);
  assert.equal(events.pending, null);
});
