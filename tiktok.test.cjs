const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setImmediate: tick } = require('node:timers/promises');
const { TikTokRoute, normalize, testAccess } = require('./src/main/tiktok-route');
const { publicOutbound } = require('./src/main/tiktok-engine');
const { createFilter } = require('./src/main/adblock');

const link = (address, tls = 'tls') => 'vless://test-id@' + address + ':443?type=tcp&security=' + tls + '#Edge';
const pool = { mode:'pool', pool:'mahdibland', accept:true };
const local = { mode:'local', protocol:'socks5', port:19001 };
const shared = { mode:'shared' };
const testProfile = { link:link('example.invalid'), meta:{name:'Example'} };

function fixture(t, overrides = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chinazes-tt-'));
  const changes = [], proxies = [], engines = [];
  const options = {
    userDataDir, resourcesDir:'', servers:()=>[testProfile], probe:{},
    session:{ closeAllConnections:async()=>{}, setProxy:async cfg=>proxies.push(cfg.proxyRules) },
    emit:s=>changes.push(s), global:async()=>proxies.push('global'),
    getPool:async()=>[link('1.1.1.1'),link('8.8.8.8')],
    check:async()=>{},
    async start(dir,outbound,signal) {
      let alive = true, close;
      const ended = new Promise(resolve=>{close=()=>{ alive=false; resolve(); };});
      const engine = { close, ended, alive:()=>alive, rules:'socks5://127.0.0.1:' + (12000+engines.length) };
      engines.push(engine);
      signal.addEventListener('abort', close, {once:true});
      return engine;
    },
    ...overrides,
  };
  function restart(opts = {}) {
    const route = new TikTokRoute({...options,...opts});
    t.after(()=>route.shutdown());
    return route;
  }
  t.after(()=>fs.rmSync(userDataDir,{recursive:true,force:true}));
  return { route:restart(), changes, proxies, engines, restart };
}

test('a second TikTok login follows the same connection in its own session', async t=>{
  const {route, proxies}=fixture(t);
  route.save(local);
  await route.tail;
  const extra=[];
  const account={setProxy:async settings=>extra.push(settings.proxyRules), closeAllConnections:async()=>{}};
  await route.addAccount(account);
  assert.equal(extra[0],proxies[0]);
  assert.equal(route.sessions.size,2);
  await route.addAccount(account);
  assert.equal(extra.length,1);
  route.save({...local,port:19002});
  await route.tail;
  assert.match(extra[1],/19002/);
  route.save(shared);
  await route.tail;
  assert.deepEqual(proxies.slice(-2),['global','global']);
});

async function settle(route) {
  await route.tail;
  await tick();
}

test('only known catalogs with opt-in, saved references and loopback ports can be set', () => {
  for (const input of [null, {mode:'direct'}, {...pool,accept:1}, {...pool,pool:'https://example.invalid'},
    {mode:'saved',id:'absent'}, {...local,protocol:'file'}, ...[0, -1, 65536, 1.1, '8080'].map(port=>({...local,port}))]) {
    assert.throws(()=>normalize(input,[]));
  }
  assert.deepEqual(normalize({...local,host:'example.invalid',password:'secret'},[]),local);
  assert.deepEqual(normalize(pool,[]),pool);
});

test('catalog rejects insecure transports and non-public addresses and pins a single DNS result',async()=>{
  for (const ip of ['127.0.0.1','10.0.0.5','169.254.169.254','192.168.1.10','[::1]','[::ffff:127.0.0.1]']) {
    await assert.rejects(publicOutbound(link(ip)),/address/);
  }
  await assert.rejects(publicOutbound(link('1.1.1.1','none')),/transport/);
  await assert.rejects(publicOutbound(link('1.1.1.1').replace('#','&sni=bad%0d%0aheader#')),/transport/);
  await assert.rejects(publicOutbound(testProfile.link,{lookup:async()=>({address:'127.0.0.1'})}),/address/);
  const outbound = await publicOutbound(testProfile.link,{lookup:async()=>({address:'1.1.1.1'})});
  assert.equal(outbound.settings.vnext[0].address,'1.1.1.1');
  assert.equal(outbound.streamSettings.tlsSettings.serverName,'example.invalid');
  const controller=new AbortController();
  const pending=publicOutbound(testProfile.link,{lookup:()=>new Promise(()=>{}),signal:controller.signal});
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
});

test('probe rejects direct and mismatched routes, never sends cookies or follows redirects', async()=>{
  const rules='socks5://127.0.0.1:1080';
  let resolved, calls=0, ok=true;
  const probe={
    setProxy:async cfg=>assert.equal(cfg.proxyRules,rules),
    closeAllConnections:async()=>{}, resolveProxy:async()=>resolved,
    async fetch(url,opts){
      calls++;
      assert.equal(url,'https://www.tiktok.com/');
      assert.equal(opts.credentials,'omit');
      assert.equal(opts.redirect,'manual');
      return { ok, headers:new Headers({'content-type':'text/html'}) };
    }
  };
  const check=()=>testAccess(probe,rules,new AbortController().signal);
  for (resolved of ['DIRECT','PROXY 127.0.0.1:1080','SOCKS5 127.0.0.1:8080']) await assert.rejects(check(),/route/);
  assert.equal(calls,0);
  resolved='SOCKS5 127.0.0.1:1080';
  await check();
  ok=false;
  await assert.rejects(check(),/site/);
  assert.equal(calls,2);
});

test('a saved profile restores lazily after restart, without a second copy of the key or silent fallback',async t=>{
  const { route, restart, proxies, engines } = fixture(t);
  const { id }=route.profiles()[0];
  route.save({mode:'saved',id,link:testProfile.link});
  await settle(route);
  assert.deepEqual(JSON.parse(fs.readFileSync(route.file,'utf8')), {mode:'saved',id});
  route.shutdown();
  const again=restart();
  assert.equal(again.allowed,false);
  assert.equal(again.phase,'idle');
  again.open('a');
  again.open('b');
  await settle(again);
  assert.equal(again.allowed,true);
  assert.equal(engines.length,2);
  again.release('a');
  assert.equal(again.clients.size,1);
  assert.ok(engines[1].alive());
  again.servers=()=>[];
  again.refreshProfiles();
  await settle(again);
  assert.equal(again.allowed,false);
  assert.equal(engines[1].alive(),false);
  again.shutdown();
  const missing=restart({servers:()=>[]});
  missing.open('c');
  await settle(missing);
  assert.equal(missing.phase,'error');
  assert.equal(missing.allowed,false);
  await missing.applyGlobal();
  assert.ok(!proxies.includes('global'));
});

test('tries another catalog entry after a failed check and blocks when its process exits',async t=>{
  let attempts=0;
  const { route, engines, proxies }=fixture(t,{ check:async()=>{if(++attempts===1)throw Error('offline');} });
  route.open('a');
  route.save(pool);
  await settle(route);
  assert.equal(engines[0].alive(),false);
  assert.deepEqual(proxies,[engines[1].rules]);
  assert.equal(route.phase,'ready');
  engines[1].close();
  await tick();
  assert.equal(route.phase,'error');
  assert.equal(route.allowed,false);
  await route.applyGlobal();
  assert.equal(proxies.length,1);
  route.save(shared);
  await settle(route);
  assert.equal(route.allowed,true);
  assert.equal(proxies.at(-1),'global');
});

test('global changes do not wait for TikTok and obsolete checks cannot overwrite a new connection',async t=>{
  let finish;
  const { route, proxies, changes }=fixture(t,{check:()=>new Promise(resolve=>{finish=resolve;})});
  route.save(local);
  await tick();
  assert.equal(route.phase,'connecting');
  await route.applyGlobal();
  assert.deepEqual(proxies,[]);
  route.save(shared);
  finish();
  await settle(route);
  assert.deepEqual(proxies,['global']);
  assert.deepEqual(changes.filter(s=>s.phase==='ready').map(s=>s.profile.mode),['shared']);
});

test('the TikTok request guard remains installed with ad filtering disabled or reattached',async t=>{
  let handler;
  const { route }=fixture(t,{ check:async()=>{throw Error('down');} });
  const filter=createFilter();
  const ses={webRequest:{onBeforeRequest:(_,fn)=>{handler=fn;}}};
  filter.attach(ses,false,()=>route.allowed);
  filter.attach(ses,false);
  const blocked=()=>new Promise(done=>handler({url:'https://www.tiktok.com/',resourceType:'mainFrame'},r=>done(r.cancel)));
  assert.equal(await blocked(),false);
  route.save(local);
  assert.equal(await blocked(),true);
  await settle(route);
  assert.equal(route.phase,'error');
  assert.equal(await blocked(),true);
  route.save(shared);
  await settle(route);
  assert.equal(await blocked(),false);
});
