const https = require('node:https');
const http = require('node:http');
const { isIPv4 } = require('node:net');
const { isPublic } = require('./dot-webhook');
const {validOrigin}=require('./quick-auth');

async function resolvePublic(host, request = fetch) {
  const res = await request('https://1.1.1.1/dns-query?type=A&name=' + encodeURIComponent(host), {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(3500),
    redirect: 'error',
  });
  if (!res.ok) throw Error('DNS unavailable');
  const data = await res.json();
  if (data.Status !== 0) return [];
  return (data.Answer || [])
    .filter((a) => a.type === 1 && a.name?.replace(/\.$/, '') === host && isIPv4(a.data) && isPublic(a.data))
    .map((a) => a.data);
}

// Keep the original hostname for SNI, certificate verification and HTTP Host.
function challenge(origin, ip, localUrl) {
  const transport = localUrl ? http : https;
  return new Promise((resolve, reject) => {
    const request = transport.request(
      localUrl || origin + '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: new URL(origin).host },
        agent: false,
        family: 4,
        signal: AbortSignal.timeout(localUrl ? 2500 : 25000),
        lookup: ip
          ? (_, opts, done) => (opts.all ? done(null, [{ address: ip, family: 4 }]) : done(null, ip, 4))
          : undefined,
      },
      (res) => {
        res.on('error', reject);
        // The real MCP route must challenge anonymous clients with this exact issuer.
        const expected =
          'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp", scope="chez"';
        if (res.statusCode === 401 && res.headers['www-authenticate'] === expected) resolve('ok');
        else if (res.statusCode === 530) resolve('edge');
        else if (res.statusCode === 502) resolve('gateway');
        else resolve('http-' + res.statusCode);
        res.destroy();
      },
    );
    request.on('error', reject);
    request.end('{}');
  });
}

function classify(error) {
  if (['ABORT_ERR', 'ETIMEDOUT'].includes(error.code)) return 'timeout';
  if (['ECONNRESET', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'].includes(error.code)) return 'network';
  if (/CERT|SSL|TLS/.test(error.code || '')) return 'tls';
  return 'failed';
}

async function checkLocal(origin, endpoint) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(endpoint)) return false;
  try {
    return (await challenge(origin, undefined, endpoint)) === 'ok';
  } catch {
    return false;
  }
}

async function checkAddress(origin, read = challenge, resolve = resolvePublic) {
  if (!validOrigin(origin,'cloudflare') && !validOrigin(origin,'ngrok')) return 'failed';
  try {
    return await read(origin);
  } catch (e) {
    if (!['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(e.code)) return classify(e);
  }
  let addresses;
  try {
    addresses = await resolve(new URL(origin).hostname);
  } catch {
    return 'dns';
  }
  if (!addresses.length) return 'dns';
  try {
    const result = await read(origin, addresses[0]);
    return result === 'ok' ? 'public' : result;
  } catch (e) {
    return classify(e);
  }
}
module.exports = { checkAddress, resolvePublic, checkLocal };
