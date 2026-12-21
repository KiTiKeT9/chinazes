const http = require('node:http');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { once } = require('node:events');
const { Webhook } = require('standardwebhooks');
const { DotEvents } = require('./dot-events');

// Streamable HTTP, stateless mode. Replies are JSON. Async notifications
// use the separate signed webhook protocol, not an open SSE connection.
async function listen(events, onRequest = () => {}, publicAuth = null) {
  const token = randomBytes(32).toString('hex');
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        Allow: 'POST',
      });
      res.end(JSON.stringify(value));
    };
    if (publicAuth) {
      try {
        if (!(await publicAuth.handle(req, res))) return;
      } catch {
        return send(400);
      }
    } else {
      const auth = Buffer.from(req.headers['x-chez-bridge'] || '');
      if (
        req.url !== '/mcp' ||
        req.headers.host !== '127.0.0.1:' + server.address()?.port ||
        req.headers.origin ||
        auth.length !== token.length ||
        !timingSafeEqual(auth, Buffer.from(token))
      )
        return send(403);
    }
    if (req.method !== 'POST') return send(405);
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415);
    let id = null;
    const error = (code, message, data) => send(200, { jsonrpc: '2.0', id, error: { code, message, data } });
    let message;
    try {
      const chunks = [];
      let size = 0;
      for await (const data of req) {
        size += data.length;
        if (size > 256 * 1024) return send(413);
        chunks.push(data);
      }
      message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return error(-32700, 'Parse error');
    }
    if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string')
      return error(-32600, 'Invalid request');
    if (message.id === undefined && message.method.startsWith('notifications/')) return send(202);
    if (!['number', 'string'].includes(typeof message.id)) return error(-32600, 'Invalid request id');
    id = message.id;
    try {
      const result = await events.rpc(message.method, message.params);
      onRequest(message.method);
      send(200, { jsonrpc: '2.0', id, result });
    } catch (e) {
      const known = [-32601, -32602, -32015].includes(e.code);
      if (message.method === 'events/subscribe') onRequest('subscribe-failed', e.code);
      if (known) return error(e.code, e.message, e.data);
      error(-32603, 'MCP request failed');
    }
  });
  server.maxConnections = 24;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/mcp',
    token,
    close() {
      events.close();
      server.close();
      server.closeAllConnections();
    },
  };
}

// A closed loop for the in-app diagnostic. No real tunnel, saved credentials,
// external DNS, speech or user conversation is involved.
async function diagnostic() {
  const secret = 'whsec_' + randomBytes(32).toString('base64');
  const delivery = { mode: 'webhook', secret, url: 'https://test.chatgpt.com/unused' };
  const params = { name: 'chez.message', arguments: {}, delivery };
  const text = 'Локальная проверка Чез';
  const echo = 'Ответ получен';
  const received = [];
  const events = new DotEvents({
    owner: 'local-test',
    persist: () => {},
    wait: 4000,
    submit: async (_, raw, h) => {
      const msg = new Webhook(secret).verify(raw, h);
      if (msg.type === 'verification') return { status: 200, challenge: msg.challenge };
      received.push(msg);
      return { status: 202 };
    },
  });
  const server = await listen(events);
  async function rpc(method, params) {
    const res = await fetch(server.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Chez-Bridge': server.token },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(3000),
    });
    const { result, error } = await res.json();
    if (error) throw new Error('RPC error');
    return result;
  }
  try {
    await rpc('initialize', { protocolVersion: '2025-11-25' });
    await rpc('events/list');
    await rpc('events/subscribe', params);
    const turn = events.ask('test', text);
    if (received[0]?.data.text !== text) return false;
    await rpc('tools/call', {
      name: 'chez_reply',
      arguments: { request_id: received[0].data.request_id, text: echo },
    });
    await rpc('events/unsubscribe', params);
    return (await turn).reply === echo && !events.active;
  } finally {
    server.close();
  }
}

module.exports = { listen, diagnostic };
