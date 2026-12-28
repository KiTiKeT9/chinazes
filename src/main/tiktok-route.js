const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseShareLink } = require('./link-parser');
const { publicOutbound, openXray, catalog } = require('./tiktok-engine');
const pools = require('./free-pools.json');

const idOf = (link) => createHash('sha256').update(link).digest('hex');
const entry = 'https://www.tiktok.com/';
const localProxy = (rules) => ({ mode: 'fixed_servers', proxyRules: rules, proxyBypassRules: '<-loopback>' });

function normalize(input, profiles) {
  if (input?.mode === 'shared') return { mode: 'shared' };
  if (input?.mode === 'local' && ['socks5', 'http'].includes(input.protocol) &&
      Number.isInteger(input.port) && input.port > 0 && input.port <= 65535) {
    return { mode: 'local', protocol: input.protocol, port: input.port };
  }
  if (input?.mode === 'saved' && profiles.some((p) => p.id === input.id)) {
    return { mode: 'saved', id: input.id };
  }
  if (input?.mode === 'pool' && input.accept === true && pools.some((p) => p.id === input.pool)) {
    return { mode: 'pool', pool: input.pool, accept: true };
  }
  throw Error('Выбери доступный источник для TikTok.');
}

async function testAccess(probe, rules, signal) {
  await probe.setProxy(localProxy(rules));
  await probe.closeAllConnections();
  signal.throwIfAborted();
  const route = await probe.resolveProxy(entry);
  const expected = rules.replace(/^socks5:\/\//, 'SOCKS5 ').replace(/^http:\/\//, 'PROXY ');
  if (route !== expected) throw Error('route');
  const response = await probe.fetch(entry, {
    method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(7500)]),
  });
  await response.body?.cancel().catch(() => {});
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('site');
}

// All session changes are serialized. A superseded connection can never mark a
// newer route ready or reset the user's global connection.
class TikTokRoute {
  constructor({ session, probe, resourcesDir, userDataDir, global, servers, emit,
    start = openXray, check = testAccess, getPool = catalog }) {
    Object.assign(this, { session, probe, resourcesDir, global, servers, emit, start, check, getPool });
    this.file = path.join(userDataDir, 'tiktok-route.json');
    this.tail = Promise.resolve();
    this.clients = new Set();
    this.sessions = new Set([session]);
    this.profile = { mode: 'shared' };
    if (fs.existsSync(this.file)) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.profile = normalize(saved, this.profiles());
      } catch {
        this.profile = { mode: 'missing' };
      }
    }
    this.phase = this.shared ? 'ready' : 'idle';
  }

  get shared() { return this.profile.mode === 'shared'; }
  get allowed() { return this.phase === 'ready'; }
  profiles() {
    return (this.servers() || []).filter((s) => typeof s.link === 'string').map(({ meta, link }) =>
      ({ id: idOf(link), name: String(meta?.name || meta?.protocol || 'Xray').slice(0, 84) }));
  }
  status() {
    return { profile: this.profile, phase: this.phase, message: this.message || '', host: this.host || '' };
  }
  change(phase, message = '') {
    this.phase = phase;
    this.message = message;
    this.emit(this.status());
  }
  queue(fn) {
    const result = this.tail.then(fn);
    this.tail = result.catch(() => {});
    return result;
  }
  forSessions(action) {
    return Promise.all([...this.sessions].map(action));
  }
  // Additional logins share the selected route, never the default site's cookies.
  addAccount(ses) {
    return this.queue(async()=>{
      if (this.sessions.has(ses)) return;
      if (this.shared) await this.global(ses);
      else if (this.allowed) {
        await ses.setProxy(localProxy(this.currentRules));
        await ses.closeAllConnections();
      }
      this.sessions.add(ses);
    });
  }
  applyGlobal() {
    if (!this.shared) return Promise.resolve();
    return this.queue(async () => {
      if (this.shared) await this.forSessions(s=>this.global(s));
    });
  }
  refreshProfiles() {
    if (this.profile.mode !== 'saved' || this.profiles().some(p => p.id === this.profile.id)) return;
    this.cancel();
    this.change('error', 'Сохранённый профиль недоступен. Выбери другой источник.');
    this.queue(() => this.forSessions(s=>s.closeAllConnections())).catch(() => {});
  }
  cancel() {
    clearTimeout(this.idle);
    this.controller?.abort();
    this.controller = null;
    this.host = '';
  }
  shutdown() {
    this.cancel();
    this.phase = 'idle';
  }
  deferClose() {
    clearTimeout(this.idle);
    if (!this.clients.size && !this.shared) {
      this.idle = setTimeout(() => {
        this.cancel();
        this.change('idle');
        this.queue(() => this.forSessions(s=>s.closeAllConnections())).catch(() => {});
      }, 45000);
      this.idle.unref();
    }
  }
  open(key) {
    clearTimeout(this.idle);
    this.clients.add(key);
    if (this.phase === 'idle') this.connect();
    return this.status();
  }
  release(key) {
    this.clients.delete(key);
    this.deferClose();
  }
  save(input) {
    const profile = normalize(input, this.profiles());
    // Persist only the catalog name / local port / hash of an existing profile.
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(profile), 'utf8');
    fs.renameSync(this.file + '.tmp', this.file);
    this.profile = profile;
    this.connect();
    return this.status();
  }
  async candidates(profile, signal) {
    if (profile.mode === 'missing') throw Error('missing');
    if (profile.mode === 'local') return [null];
    if (profile.mode === 'pool') {
      try { return await this.getPool(profile.pool, signal); }
      catch { throw Error('catalog'); }
    }
    const row = this.servers()?.find((s) => s.link && idOf(s.link) === profile.id);
    if (!row) throw Error('missing');
    return [row.link];
  }
  connect() {
    this.cancel();
    const profile = this.profile;
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    this.change('connecting', 'Проверяю подключение…');
    this.queue(async () => {
      signal.throwIfAborted();
      await this.forSessions(s=>s.closeAllConnections());
      if (profile.mode === 'shared') {
        await this.forSessions(s=>this.global(s));
        if (!signal.aborted) this.change('ready');
        return;
      }
      const links = await this.candidates(profile, signal);
      if (!links.length) throw Error('empty');
      for (const [index, link] of links.entries()) {
        signal.throwIfAborted();
        if (links.length > 1) this.change('connecting', 'Проверяю узел ' + (index + 1) + ' из ' + links.length);
        let engine;
        try {
          let rules = profile.protocol + '://127.0.0.1:' + profile.port;
          if (link) {
            const outbound = profile.mode === 'pool' ? await publicOutbound(link, { signal }) : parseShareLink(link).outbound;
            signal.throwIfAborted();
            engine = await this.start(this.resourcesDir, outbound, signal);
            rules = engine.rules;
          }
          await this.check(this.probe, rules, signal);
          signal.throwIfAborted();
          await this.forSessions(s=>s.setProxy(localProxy(rules)));
          await this.forSessions(s=>s.closeAllConnections());
          signal.throwIfAborted();
          if (engine && !engine.alive()) throw Error('stopped');
          this.host = link ? parseShareLink(link).meta.address : '127.0.0.1:' + profile.port;
          this.currentRules = rules;
          this.change('ready');
          engine?.ended.then(() => {
            if (!signal.aborted) {
              this.change('error', 'Xray остановился. Подключись повторно.');
              this.forSessions(s=>s.closeAllConnections()).catch(() => {});
            }
          });
          return;
        } catch (error) {
          engine?.close();
          if (error.message === 'binary') throw error;
          signal.throwIfAborted();
        }
      }
      throw Error('unreachable');
    }).catch((error) => {
      if (signal.aborted) return;
      const messages = {
        missing: 'Сохранённый профиль недоступен. Выбери другой источник.',
        catalog: 'Не удалось загрузить список с GitHub. Выбери другой источник или попробуй позже.',
        empty: 'Нет подходящих узлов. Попробуй другой список.',
        binary: 'В сборке отсутствует Xray.',
        unreachable: 'TikTok не ответил через этот маршрут. Проверь источник или повтори попытку.',
      };
      this.change('error', messages[error.message] || 'Не удалось настроить маршрут. Проверь источник.');
    }).finally(() => {
      if (!signal.aborted) this.deferClose();
    });
    return this.status();
  }
}

module.exports = { TikTokRoute, normalize, testAccess };
