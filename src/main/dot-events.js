const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { destination, post, signedRequest } = require('./dot-webhook');

const name = 'chez.message';
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const inputSchema = object({
  request_id: { type: 'string', description: 'Exact request_id of the incoming chez.message event.' },
  text: { type: 'string', minLength: 1, maxLength: 16000, description: 'Plain text, suitable for speech.' },
});
const event = {
  name,
  delivery: ['webhook'],
  inputSchema: object({}),
  payloadSchema: inputSchema,
  description:
    'New text message from the owner of the private Chinazes desktop companion. Use chez_reply with the same request_id to answer in the app.',
};
const replyTool = {
  name: 'chez_reply',
  title: 'Ответить в Чез',
  inputSchema,
  description:
    'Use to return one plain text answer to a pending chez.message in the owner’s Chinazes chat. The app can read it aloud. Cannot start new conversations or execute commands.',
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
const toolResult = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
const hash = (text) => createHash('sha256').update(text).digest('hex');
function validSecret(s) {
  if (typeof s !== 'string' || !/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/.test(s)) return false;
  const raw = s.slice(6);
  const bytes = Buffer.from(raw, 'base64');
  const encoded = bytes.toString('base64');
  return bytes.length >= 24 && bytes.length <= 64 && (encoded === raw || encoded.replace(/=+$/, '') === raw);
}
const ttl = 24 * 60 * 60 * 1000;
const fail = (code, message, data) => {
  throw Object.assign(new Error(message), { code, data });
};
function checkSubscription(params) {
  const { arguments: args = {}, delivery, ttlMs } = params;
  if (
    params.name !== name ||
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    Object.keys(args).length ||
    delivery?.mode !== 'webhook' ||
    typeof delivery.url !== 'string' ||
    delivery.url.length > 4096 ||
    (ttlMs != null && (!Number.isSafeInteger(ttlMs) || ttlMs <= 0))
  )
    fail(-32602, 'Invalid subscription');
  try {
    destination(delivery.url);
  } catch {
    fail(-32015, 'Invalid callback', { reason: 'invalid_url' });
  }
}

// Single-owner endpoint. A second destination cannot take over an active
// conversation. The owner is the configured private tunnel, never a renderer field.
class DotEvents {
  constructor({ owner, subscription, persist, submit = post, wait = 180000, retryDelay = 1000 }) {
    this.owner = owner;
    this.sub = subscription;
    this.persist = persist;
    this.submit = submit;
    this.wait = wait;
    this.retryDelay = retryDelay;
    this.recent = new Map();
    this.lifetime = new AbortController();
    this.queue = Promise.resolve();
  }
  get active() {
    return !this.lifetime.signal.aborted && this.sub?.owner === this.owner && this.sub.expires > Date.now();
  }
  // Serialize subscription changes across the asynchronous verification round trip.
  change(params, remove) {
    const next = this.queue.then(() => this.update(params, remove));
    this.queue = next.catch(() => {});
    return next;
  }
  async update(params, remove) {
    checkSubscription(params);
    const { url, secret } = params.delivery;
    const id = 'sub_' + hash(JSON.stringify([this.owner, url, name, {}])).slice(0, 40);
    if (remove) {
      if (this.sub?.id === id) this.revoke();
      return {};
    }
    if (!validSecret(secret)) fail(-32602, 'Invalid signing secret');
    if (this.active && this.sub.id !== id) fail(-32602, 'Only one active Dot subscription is allowed');
    const previous = this.sub?.id === id ? this.sub : undefined;
    const sub = { id, owner: this.owner, url, secret, verifiedAt: previous?.verifiedAt };
    if (previous && previous.secret !== secret) {
      sub.old = previous.secret;
      sub.rotateUntil = Date.now() + 300000;
    } else if (previous?.rotateUntil > Date.now()) {
      sub.old = previous.old;
      sub.rotateUntil = previous.rotateUntil;
    }
    if (!this.active || previous?.secret !== secret || !(sub.verifiedAt > Date.now() - 300000)) {
      const challenge = randomBytes(32).toString('base64url');
      const body = JSON.stringify({ type: 'verification', challenge });
      const headers = signedRequest(sub, 'msg_' + randomUUID(), body);
      let result;
      try {
        result = await this.submit(url, body, headers, this.lifetime.signal);
      } catch (err) {
        fail(-32015, 'Cannot verify callback', {
          reason: err.name === 'TimeoutError' ? 'timeout' : 'connection_failed',
        });
      }
      const echo = Buffer.from(typeof result.challenge === 'string' ? result.challenge : '');
      if (
        result.status < 200 ||
        result.status >= 300 ||
        echo.length !== challenge.length ||
        !timingSafeEqual(echo, Buffer.from(challenge))
      )
        fail(-32015, 'Invalid challenge', { reason: 'challenge_failed' });
      sub.verifiedAt = Date.now();
    }
    this.lifetime.signal.throwIfAborted();
    sub.expires = Date.now() + Math.min(params.ttlMs ?? ttl, ttl);
    this.persist(sub);
    this.sub = sub;
    return { id, refreshBefore: new Date(sub.expires).toISOString(), cursor: null, truncated: false };
  }
  revoke() {
    this.sub = null;
    this.cancel(null, 'Подписка Dot отключена. Подпишись ещё раз в ChatGPT.');
    this.persist(null);
  }
  async rpc(method, params = {}) {
    this.lifetime.signal.throwIfAborted();
    if (!params || typeof params !== 'object' || Array.isArray(params)) fail(-32602, 'Invalid params');
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: ['2025-03-26', '2025-06-18', '2025-11-25'].includes(params.protocolVersion)
            ? params.protocolVersion
            : '2025-11-25',
          capabilities: { events: {}, tools: {} },
          serverInfo: { name: 'chinazes-chez', version: '1.0.0' },
        };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: [replyTool] };
      case 'events/list':
        return { events: [event] };
      case 'events/subscribe':
        return this.change(params, false);
      case 'events/unsubscribe':
        return this.change(params, true);
      case 'tools/call':
        if (params.name !== replyTool.name) fail(-32602, 'Unknown tool');
        return this.reply(params.arguments);
      default:
        fail(-32601, 'Method not found');
    }
  }
  reply(args) {
    const id = args?.request_id;
    const answer = args?.text;
    if (
      typeof id !== 'string' ||
      typeof answer !== 'string' ||
      !answer.trim() ||
      answer.length > 16000 ||
      Object.keys(args).length !== 2
    )
      return toolResult('Invalid reply.', true);
    if (this.recent.has(id))
      return this.recent.get(id) === hash(answer)
        ? toolResult('Already delivered.')
        : toolResult('An answer was already accepted.', true);
    if (!this.active || this.pending?.id !== id) return toolResult('Unknown or closed request.', true);
    if (this.recent.size >= 64) this.recent.delete(this.recent.keys().next().value);
    this.recent.set(id, hash(answer));
    this.pending.finish({ reply: answer.trim() });
    return toolResult('Delivered to Chinazes.');
  }
  ask(sender, text) {
    if (!this.active) return { error: 'Нет активной подписки. Проверь подключение Dot в настройках Чез.' };
    if (this.pending) return { error: 'Dot уже отвечает в другом окне Чез.' };
    if (typeof text !== 'string' || !text.trim() || text.length > 16000)
      return { error: 'Введи сообщение до 16 000 символов.' };
    const id = randomUUID(),
      controller = new AbortController();
    const payload = {
      eventId: 'evt_' + randomUUID(),
      name,
      timestamp: new Date().toISOString(),
      data: { request_id: id, text },
      cursor: null,
    };
    return new Promise((resolve) => {
      const finish = (result) => {
        if (this.pending?.id !== id) return;
        this.pending = null;
        clearTimeout(timer);
        controller.abort();
        resolve(result);
      };
      const timer = setTimeout(
        () =>
          finish({ error: 'Dot не ответил за 3 минуты. Проверь в ChatGPT, ожидает ли он подтверждения.' }),
        this.wait,
      );
      this.pending = { id, sender, finish };
      this.deliver(payload, controller.signal).catch(() =>
        finish({ error: 'Не удалось доставить сообщение Dot. Проверь связь и подписку.' }),
      );
    });
  }
  async deliver(payload, signal) {
    const body = JSON.stringify(payload);
    const id = this.sub.id;
    for (let i = 0; i < 3; i++) {
      if (i) await delay(this.retryDelay * 2 ** (i - 1), null, { signal });
      signal.throwIfAborted();
      if (!this.active || this.sub.id !== id) throw new Error('expired');
      const headers = signedRequest(this.sub, payload.eventId, body);
      const { status } = await this.submit(this.sub.url, body, headers, signal).catch(() => ({
        status: 503,
      }));
      signal.throwIfAborted();
      if (status >= 200 && status < 300) return;
      if (status === 410) {
        this.revoke();
        return;
      }
      if (status < 500 && status !== 429 && status !== 408) break;
    }
    throw new Error('delivery failed');
  }
  cancel(sender, error = 'Ожидание ответа Dot отменено.') {
    if (this.pending && (sender === null || this.pending.sender === sender)) this.pending.finish({ error });
  }
  close() {
    this.lifetime.abort();
    this.cancel(null, 'Подключение Dot остановлено.');
  }
}

module.exports = { DotEvents };
