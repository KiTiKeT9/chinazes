const fs = require('node:fs');
const net = require('node:net');
const dns = require('node:dns/promises');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const ipaddr = require('ipaddr.js');
const pools = require('./free-pools.json');
const { parseSubscription, parseShareLink } = require('./link-parser');
const { XrayEngine } = require('./engines/xray');

// Catalog entries are untrusted. Only use encrypted transports and public
// destinations. Resolve once and pin the IP so the child cannot re-resolve it.
function clean(value) {
  if (typeof value === 'string') return !/[\x00-\x1f\x7f]/.test(value);
  return !value || typeof value !== 'object' || Object.values(value).every(clean);
}

function eligible({ meta, outbound }) {
  const s = outbound?.streamSettings;
  return ['vless', 'vmess', 'trojan'].includes(outbound?.protocol) &&
    ['tls', 'reality'].includes(s?.security) && !s.tlsSettings?.allowInsecure &&
    ['ws','tcp','grpc'].includes(s.network) && typeof meta?.address === 'string' &&
    Number.isInteger(meta.port) && meta.port > 0 && meta.port <= 65535 &&
    clean(outbound);
}

function resolveHost(host, signal, lookup) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    lookup(host, { family: 4 }).then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

async function publicOutbound(link, { lookup = dns.lookup, signal } = {}) {
  const row = parseShareLink(link);
  if (!eligible(row)) throw Error('transport');
  const host = row.meta.address.replace(/^\[|\]$/g, '');
  if (host.includes('%') || host.length > 253) throw Error('address');
  const timeout = AbortSignal.timeout(3500);
  const { address } = net.isIP(host) ? { address: host } :
    await resolveHost(host, signal ? AbortSignal.any([signal, timeout]) : timeout, lookup);
  if (!net.isIP(address) || ipaddr.process(address).range() !== 'unicast') throw Error('address');
  const dest = (row.outbound.settings.vnext || row.outbound.settings.servers)[0];
  dest.address = address;
  return row.outbound;
}

async function catalog(pool, signal) {
  const url = pools.find((p) => p.id === pool)?.url;
  if (!url) throw Error('source');
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Error('catalog');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error('size');
    chunks.push(chunk);
  }
  const entries = parseSubscription(Buffer.concat(chunks).toString('utf8').trim());
  const selected = [];
  const used = new Set();
  // Pick a few distinct candidates, never scan all the servers in a list.
  const first = Math.floor(Math.random() * entries.length);
  for (let i = 0; i < entries.length && selected.length < 4; i++) {
    const { link, meta } = entries[(first + i) % entries.length];
    if (link.length > 4096 || used.has(meta.address) || !eligible(parseShareLink(link))) continue;
    selected.push(link);
    used.add(meta.address);
  }
  return selected;
}

const host = '127.0.0.1';
function allocatePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, host, () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function socksReady(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(300, () => finish(false));
    socket.on('error', () => finish(false));
    socket.once('close', () => resolve(false));
    socket.once('connect', () => socket.write(Buffer.from([5, 1, 0])));
    socket.once('data', (data) => finish(data[0] === 5 && data[1] === 0));
  });
}

// This instance has no global Xray config, shared ports or direct fallback.
async function openXray(resourcesDir, outbound, signal) {
  const binary = new XrayEngine({ resourcesDir }).binaryPath;
  if (!fs.existsSync(binary)) throw Error('binary');
  const port = await allocatePort();
  signal.throwIfAborted();
  const child = spawn(binary, ['run', '-format', 'json', '-c', 'stdin:'], {
    windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'],
  });
  let dead = false;
  const close = () => {
    if (!dead && !child.killed) child.kill();
  };
  signal.addEventListener('abort', close, { once: true });
  const ended = new Promise((resolve) => {
    function done() {
      dead = true;
      signal.removeEventListener('abort', close);
      resolve();
    }
    child.once('error', done);
    child.once('exit', done);
  });
  child.stdin.on('error', close);
  child.stdin.end(JSON.stringify({
    log: { loglevel: 'none' },
    inbounds: [{ listen: host, port, protocol: 'socks', settings: { udp: false, auth: 'noauth' } }],
    outbounds: [outbound],
  }));
  try {
    for (let i = 0; i < 40 && !dead; i++) {
      await delay(75, null, { signal });
      if (await socksReady(port) && !dead) {
        return { rules: 'socks5://' + host + ':' + port, close, ended, alive: () => !dead && !child.killed };
      }
    }
    throw Error('engine');
  } catch (e) {
    close();
    throw e;
  }
}

module.exports = { catalog, publicOutbound, openXray };
