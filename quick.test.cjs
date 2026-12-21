const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { createDot } = require('./src/main/chez-dot');
const origin = 'https://chez-test.trycloudflare.com';

test('ngrok lifecycle, origin restriction, reconnect and redacted errors', () => {
  const { createAuth } = require('./src/main/quick-auth');
  const { startNgrok } = require('./src/main/ngrok-tunnel');
  const session = { auth: createAuth('ngrok'), endpoint: { url: 'http://127.0.0.1:4567/mcp' } };
  const url = 'https://chez-test.ngrok-free.dev';
  assert.throws(() => session.auth.setOrigin(url + '.example.org'));
  assert.throws(() => session.auth.setOrigin(origin));
  assert.throws(() => createAuth().setOrigin(url));
  const child = new EventEmitter();
  child.send = ({ addr, authtoken }) => {
    assert.equal(addr, 'http://127.0.0.1:4567');
    assert.equal(authtoken, 'dummy');
  };
  let message;
  startNgrok(
    session,
    'dummy',
    (m) => {
      message = m;
    },
    () => child,
  );
  try {
    child.emit('message', { type: 'url', url });
    assert.equal(session.auth.origin, url);
    assert.equal(session.ready, true);
    child.emit('message', { type: 'status', status: 'closed' });
    assert.equal(session.ready, false);
    child.emit('message', { type: 'status', status: 'connected' });
    assert.equal(session.ready, true);
    child.emit('message', { type: 'error', code: 'ERR_NGROK_123 dummy' });
    assert.doesNotMatch(message, /dummy/);
    child.emit('message', { type: 'error', code: 'ERR_NGROK_9040' });
    assert.match(message, /IP-адреса.*ERR_NGROK_9040/);
    assert.doesNotMatch(message, /Проверь Authtoken/);
  } finally {
    clearTimeout(session.timer);
  }
});
const resource = origin + '/mcp';
const { checkAddress, resolvePublic } = require('./src/main/quick-check');

test('Quick address uses a public DNS result only after local lookup fails', async () => {
  const host = new URL(origin).hostname;
  const answer = (data, name = host) => ({ type: 1, data, name });
  const addresses = await resolvePublic(host, async () =>
    Response.json({
      Status: 0,
      Answer: [
        answer('127.0.0.1'),
        answer('192.168.1.2'),
        answer('1.1.1.1', 'wrong.example'),
        answer('104.16.230.132', host + '.'),
      ],
    }),
  );
  assert.deepEqual(addresses, ['104.16.230.132']);
  const read = async (url, ip) => {
    assert.equal(url, origin);
    if (!ip) throw Object.assign(Error(), { code: 'ENOTFOUND' });
    return 'ok';
  };
  assert.equal(await checkAddress(origin, read, async () => addresses), 'public');
  assert.equal(await checkAddress(origin, read, async () => []), 'dns');
  assert.equal(await checkAddress(origin, async () => 'edge'), 'edge');
  assert.equal(await checkAddress(origin, async () => 'ok'), 'ok');
  for (const [code, result] of [
    ['ABORT_ERR', 'timeout'],
    ['ECONNRESET', 'network'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls'],
  ]) {
    assert.equal(
      await checkAddress(origin, async () => {
        throw Object.assign(Error(), { code });
      }),
      result,
    );
  }
  assert.equal(await checkAddress('https://other.example', async () => 'ok'), 'failed');
});

test('Quick Tunnel: start, pair with PKCE, subscribe, answer, disconnect', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'chez-quick-test-'));
  let endpoint,
    killed = false,
    event;
  const dot = createDot(
    { app: { getPath: () => dir } },
    {
      spawnClient(binary, args, options) {
        assert.match(binary, /cloudflared\.exe$/);
        assert.equal(options.env.CONTROL_PLANE_API_KEY, undefined);
        endpoint = args.at(-1);
        const child = Object.assign(new EventEmitter(), {
          stdout: new PassThrough(),
          stderr: new PassThrough(),
          kill() {
            killed = true;
          },
        });
        child.stderr.write('INF | ' + origin + ' |\nINF Registered tunnel connection\n');
        return child;
      },
      submit: async (_, body) => {
        const payload = JSON.parse(body);
        if (payload.type === 'verification') return { status: 200, challenge: payload.challenge };
        event = payload;
        return { status: 202 };
      },
    },
  );
  t.after(() => {
    dot.stop();
    fs.rmSync(path.join(dir, 'chez-quick-mode'), { force: true });
    fs.rmdirSync(dir);
  });
  await dot.configure('quick');
  await new Promise((resolve) => setImmediate(resolve));
  const state = dot.status();
  assert.equal(state.error, '');
  assert.equal(state.publicUrl, resource);
  assert.equal(state.connected, true);
  assert.equal(state.ready, false);
  assert.equal(await require('./src/main/quick-check').checkLocal(origin, endpoint + '/mcp'), true);
  function call(route, body, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        endpoint + route,
        { method: body ? 'POST' : 'GET', headers: { host: new URL(origin).host, ...headers } },
        (res) => {
          let text = '';
          res.on('data', (data) => (text += data));
          res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
        },
      );
      req.on('error', reject);
      req.end(body);
    });
  }
  const denied = await call('/mcp', '{}');
  assert.equal(denied.status, 401);
  assert.equal(
    denied.headers['www-authenticate'],
    'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp", scope="chez"',
  );
  assert.equal((await call('/.well-known/oauth-authorization-server')).status, 200);
  assert.equal(
    (await call('/register', JSON.stringify({ redirect_uris: ['https://example.com/'] }))).status,
    400,
  );
  const redirect_uri = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const client_id = JSON.parse(
    (await call('/register', JSON.stringify({ redirect_uris: [redirect_uri] }))).text,
  ).client_id;
  const verifier = randomBytes(32).toString('base64url');
  const q = new URLSearchParams({
    resource,
    client_id,
    redirect_uri,
    response_type: 'code',
    state: 'test',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const form = await call('/authorize?' + q);
  const nonce = form.text.match(/name="nonce" value="([^"]+)"/)[1];
  const pair = (pin) => call('/authorize', new URLSearchParams({ nonce, pin }).toString(), { origin });
  assert.equal((await pair('bad')).status, 403);
  const result = await pair(dot.pairing());
  assert.equal(result.status, 303);
  const code = new URL(result.headers.location).searchParams.get('code');
  const exchange = (code_verifier) =>
    call(
      '/token',
      new URLSearchParams({
        resource,
        client_id,
        redirect_uri,
        code,
        code_verifier,
        grant_type: 'authorization_code',
      }).toString(),
    );
  assert.equal((await exchange('bad')).status, 400);
  const access = JSON.parse((await exchange(verifier)).text).access_token;
  assert.equal((await exchange(verifier)).status, 400);
  assert.equal(dot.status().ready, true);
  const rpc = async (method, params = {}) => {
    const response = await call('/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), {
      authorization: 'Bearer ' + access,
      'content-type': 'application/json',
    });
    assert.equal(response.status, 200);
    return JSON.parse(response.text).result;
  };
  assert.equal((await rpc('events/list')).events[0].name, 'chez.message');
  await rpc('events/subscribe', {
    name: 'chez.message',
    delivery: {
      mode: 'webhook',
      url: 'https://test.chatgpt.com/unused',
      secret: 'whsec_' + randomBytes(32).toString('base64'),
    },
  });
  assert.equal(dot.status().available, true);
  const reply = dot.ask({}, 'hello');
  await new Promise((resolve) => setImmediate(resolve));
  await rpc('tools/call', {
    name: 'chez_reply',
    arguments: { request_id: event.data.request_id, text: 'ok' },
  });
  assert.equal((await reply).reply, 'ok');
  await dot.configure('stop-quick');
  assert.equal(killed, true);
  assert.equal(dot.status().running, false);
  assert.equal(dot.pairing(), '');
  assert.equal(fs.existsSync(path.join(dir, 'chez-dot.bin')), false);
});
