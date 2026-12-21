const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');
const random = () => randomBytes(32).toString('base64url');
const same = (a, b) =>
  !!a &&
  !!b &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
const client = 'https://chatgpt.com/oauth/client.json';

async function read(req) {
  let size = 0;
  const data = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > 16384) throw Error('Body too large');
    data.push(chunk);
  }
  return Buffer.concat(data).toString();
}

// A single, temporary ChatGPT connection. No browser sessions, password storage or refresh grants.
function validOrigin(value, provider) {
  if (typeof value !== 'string') return false;
  if (provider === 'ngrok')
    return /^https:\/\/[a-z0-9-]+\.(?:ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))$/.test(value);
  return /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(value);
}
function createAuth(provider = 'cloudflare') {
  let origin = '',
    code,
    token;
  const clients = new Map([[client, [callback]]]);
  const pending = new Map();
  let pin = randomBytes(15).toString('base64url');
  function live() {
    return !!token && token.expires > Date.now();
  }
  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://chatgpt.com",
    );
    function send(status, value) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
      return false;
    }
    const fail = (error = 'invalid_request') => send(400, { error });
    if (!origin || req.headers.host !== new URL(origin).host) return send(403);
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return send(403);
    const path = url.pathname;
    const resource = origin + '/mcp';
    const scopes = ['chez'];
    if (
      req.method === 'GET' &&
      ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource'].includes(path)
    )
      return send(200, {
        resource,
        authorization_servers: [origin],
        scopes_supported: scopes,
        bearer_methods_supported: ['header'],
      });
    if (req.method === 'GET' && path === '/.well-known/oauth-authorization-server')
      return send(200, {
        issuer: origin,
        authorization_endpoint: origin + '/authorize',
        token_endpoint: origin + '/token',
        registration_endpoint: origin + '/register',
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
        code_challenge_methods_supported: ['S256'],
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code'],
        token_endpoint_auth_methods_supported: ['none'],
        scopes_supported: scopes,
      });
    if (path === '/mcp') {
      if (!live() || !same(req.headers.authorization, 'Bearer ' + token.access)) {
        res.setHeader(
          'WWW-Authenticate',
          'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp", scope="chez"',
        );
        return send(401, { error: 'invalid_token' });
      }
      return true;
    }
    if (path === '/register' && req.method === 'POST') {
      if (clients.size >= 32) return send(429);
      const { redirect_uris } = JSON.parse(await read(req));
      if (
        !Array.isArray(redirect_uris) ||
        !redirect_uris.length ||
        !redirect_uris.every(
          (r) =>
            typeof r === 'string' &&
            (r === callback || /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(r)),
        )
      )
        return fail('invalid_redirect_uri');
      const client_id = random();
      clients.set(client_id, redirect_uris);
      return send(201, {
        client_id,
        redirect_uris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code'],
        response_types: ['code'],
      });
    }
    if (path === '/authorize' && req.method === 'GET') {
      const q = Object.fromEntries(url.searchParams);
      if (
        live() ||
        !pin ||
        !clients.get(q.client_id)?.includes(q.redirect_uri) ||
        q.response_type !== 'code' ||
        !q.state ||
        q.code_challenge_method !== 'S256' ||
        !/^[\w-]{43}$/.test(q.code_challenge || '') ||
        q.resource !== resource ||
        (q.scope && q.scope !== 'chez')
      )
        return fail();
      for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
      if (pending.size >= 32) return send(429);
      const nonce = random();
      pending.set(nonce, { ...q, expires: Date.now() + 300000 });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Чез · ChatGPT</title>' +
          '<h1>Подключить ChatGPT к Чез</h1><p>Разрешить подписку на сообщения и ответы в Чез на 8 часов. Продолжай, только если сам начал подключение в ChatGPT.</p>' +
          '<form method="post" action="/authorize"><input type="hidden" name="nonce" value="' +
          nonce +
          '">' +
          '<label>Код из настроек Чез <input type="password" name="pin" autocomplete="off" required></label> <button>Разрешить</button></form></html>',
      );
      return false;
    }
    if (req.method !== 'POST' || !['/authorize', '/token'].includes(path)) return send(404);
    const fields = new URLSearchParams(await read(req));
    if (path === '/authorize') {
      const q = pending.get(fields.get('nonce'));
      if (
        req.headers.origin !== origin ||
        !q ||
        q.expires < Date.now() ||
        !same(fields.get('pin'), pin) ||
        live()
      )
        return send(403, { error: 'access_denied' });
      pending.clear();
      pin = '';
      code = { ...q, value: random(), expires: Date.now() + 90000 };
      const next = new URL(q.redirect_uri);
      next.searchParams.set('code', code.value);
      next.searchParams.set('state', q.state);
      next.searchParams.set('iss', origin);
      res.writeHead(303, { Location: next.href });
      res.end();
      return false;
    }
    const verifier = fields.get('code_verifier') || '';
    if (
      !code ||
      code.expires < Date.now() ||
      fields.get('grant_type') !== 'authorization_code' ||
      !same(fields.get('code'), code.value) ||
      fields.get('client_id') !== code.client_id ||
      fields.get('redirect_uri') !== code.redirect_uri ||
      fields.get('resource') !== resource ||
      !/^[\w.~\-]{43,128}$/.test(verifier) ||
      !same(createHash('sha256').update(verifier).digest('base64url'), code.code_challenge)
    )
      return fail('invalid_grant');
    code = null;
    token = { access: random(), expires: Date.now() + 28800000 };
    return send(200, { access_token: token.access, token_type: 'Bearer', scope: 'chez', expires_in: 28800 });
  }
  return {
    handle,
    live,
    get pin() {
      return pin;
    },
    get origin() {
      return origin;
    },
    get expired() {
      return (!!token && !live()) || (!!code && Date.now() > code.expires);
    },
    setOrigin(value) {
      if (origin || !validOrigin(value,provider)) throw Error('Invalid origin');
      origin = value;
    },
  };
}
module.exports = { createAuth, validOrigin };
