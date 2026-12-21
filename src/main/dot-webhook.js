const https = require('node:https');
const dns = require('node:dns');
const ipaddr = require('ipaddr.js');
const { Webhook } = require('standardwebhooks');

// This connector only accepts ChatGPT callbacks, never arbitrary webhook targets.
function destination(address) {
  const url = new URL(address);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !/(^|\.)(openai\.com|chatgpt\.com)$/.test(url.hostname)
  )
    throw new Error('invalid_url');
  return url;
}

function isPublic(address) {
  const ip = ipaddr.parse(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3));
}

// Supply checked addresses directly to the TLS socket. A second DNS lookup
// between validation and connection could resolve to a different address.
function lookup(hostname, options, done) {
  dns.lookup(hostname, { all: true, family: options.family || 0 }, (err, list) => {
    if (err || !list.length || list.some(({ address }) => !isPublic(address)))
      return done(new Error('invalid_address'));
    if (options.all) return done(null, list);
    done(null, list[0].address, list[0].family);
  });
}

async function post(address, body, headers, signal) {
  const url = destination(address);
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        lookup,
        agent: false,
        headers,
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (data) => {
          size += data.length;
          if (size > 16384) return res.destroy(new Error('invalid_response'));
          chunks.push(data);
        });
        res.on('end', () => {
          let challenge;
          try {
            challenge = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.challenge;
          } catch {}
          resolve({ status: res.statusCode, challenge });
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
function signedRequest(sub, id, body) {
  const now = new Date();
  const keys = [sub.secret];
  if (sub.old && sub.rotateUntil > Date.now()) keys.push(sub.old);
  return {
    'content-type': 'application/json',
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(now.getTime() / 1000)),
    'webhook-signature': keys.map((key) => new Webhook(key).sign(id, now, body)).join(' '),
    'X-MCP-Subscription-Id': sub.id,
  };
}
module.exports = { destination, isPublic, post, signedRequest };
