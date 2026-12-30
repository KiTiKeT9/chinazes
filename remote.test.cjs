const {test} = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const {RemoteServer, safeName, link, sameNetwork, MAX_FILE} = require('./src/main/remote/server');
const player = require('./src/main/remote/player');

const loopback={address:'127.0.0.1',netmask:'255.0.0.0'};
async function fixture(t,bridge) {
  const server = new RemoteServer({networks:()=>[loopback],bridge});
  t.after(()=>server.stop());
  await server.start(loopback.address);
  const {origin,ticket,server:listener}=server.session;
  const ca=new (require('node:crypto').X509Certificate)(listener._sharedCreds.context.getCertificate()).toString();
  let token;
  function post(path, data={}, extra={}, method='POST') {
    const binary=Buffer.isBuffer(data);
    const headers={Origin:origin,'Content-Type':binary?'application/octet-stream':'application/json',
      Authorization:'Bearer '+(token||''),...extra};
    return new Promise((resolve,reject)=>{
      const req=https.request(origin+path,{method,headers,ca,agent:false,servername:'',checkServerIdentity:(_,cert)=>require('node:tls').checkServerIdentity(loopback.address,cert)},res=>{
        const chunks=[];
        res.on('data',c=>chunks.push(c));
        res.on('end',()=>{
          const text=Buffer.concat(chunks).toString();
          const json=res.headers['content-type']?.includes('application/json');
          resolve({status:res.statusCode,headers:res.headers,body:json?JSON.parse(text):text});
        });
      });
      req.on('error',reject);
      req.end(method==='GET'?undefined:binary ? data : JSON.stringify(data));
    });
  }
  async function pair() {
    const res=await post('/pair',{ticket});
    assert.equal(res.status,200);
    token=res.body.token;
    assert.match(token,/^[a-zA-Z0-9_-]{43}$/);
    assert.match(res.body.code,/^\d{6}$/);
    assert.equal(res.body.code,server.status().code);
    return res.body.code;
  }
  return {server,post,pair,ticket,origin};
}
test('Remote limits the interface, network, client URLs and filenames',async()=>{
  const server=new RemoteServer({networks:()=>[loopback]});
  await assert.rejects(server.start('0.0.0.0'));
  assert.equal(server.status().phase,'off');
  const network={address:'10.114.2.3',netmask:'255.255.255.0'};
  assert.equal(sameNetwork('10.114.2.252',network),true);
  for (const addr of ['10.114.3.1','127.0.0.1','::1','0.0.0.0','invalid']) assert.equal(sameNetwork(addr,network),false);
  assert.equal(safeName('..\\../con.txt'),'file.bin');
  assert.equal(safeName('D:\\fakepath\\проект.txt'),'проект.txt');
  assert.equal(safeName('.bad:thing. '),'bad_thing');
  for (const url of ['file:///C:/demo','javascript:alert(1)','https://user:key@example.org','data:text/html,abc','steam://run/7']) {
    assert.throws(()=>link(url));
  }
  assert.equal(link('https://example.org'),'https://example.org/');
});
test('Remote requires matching host, origin, ticket, desktop approval and bearer',async t=>{
  const {server,post,pair,ticket,origin}=await fixture(t);
  const html=await post('/',{}, {},'GET');
  assert.equal(html.status,200);
  assert.equal(html.headers['cache-control'],'no-store');
  assert.match(html.headers['content-security-policy'],/frame-ancestors 'none'/);
  assert.ok(!html.body.includes(ticket));
  assert.equal((await post('/server.js',{}, {},'GET')).status,403);
  assert.equal((await post('/pair',{ticket},{Host:'example.org'})).status,403);
  assert.equal((await post('/pair',{ticket},{Origin:'https://example.org'})).status,403);
  assert.equal((await post('/pair',{ticket},{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post('/pair',{ticket:'wrong'})).status,401);
  assert.equal((await post('/state')).status,401);
  const code=await pair();
  assert.equal((await post('/pair',{ticket})).status,401);
  assert.deepEqual((await post('/state')).body,{phase:'pending',code});
  assert.equal((await post('/player',{action:'next'})).status,403);
  assert.equal((await post('/chat',{text:'Hi'})).status,403);
  assert.throws(()=>server.approve('0000000'));
  server.approve(code);
  assert.equal((await post('/state',{}, {Authorization:'Bearer fake'})).status,401);
  const state=(await post('/state')).body;
  assert.equal(state.phase,'active');
  assert.ok(state.stats.total>0);
  for (const field of ['token','ticket','permissions','code','ip','fingerprint','qr']) assert.ok(!(field in state));
  assert.equal((await post('/chat',{text:'Hi'})).status,403);
  assert.equal((await post('/file',Buffer.from('x'))).status,403);
  assert.equal((await post('/link',{url:origin})).status,403);
  assert.equal((await post('/launch',{key:'demo'})).status,403);
  assert.equal((await post('/chat',{text:'x'.repeat(20000)})).status,413);
  server.stop();
  assert.equal(server.status().phase,'off');
  await assert.rejects(post('/state'));
});
test('Remote enforces transfer sizes, one incoming item and revocation',async t=>{
  const {server,post,pair}=await fixture(t);
  server.approve(await pair());
  server.configure({files:true});
  const upload=await post('/file',Buffer.from('hello'),{'X-File-Name':encodeURIComponent('../мир.txt')});
  assert.equal(upload.status,200);
  assert.equal(server.status().inbox.name,'мир.txt');
  assert.equal(server.status().inbox.size,5);
  assert.equal((await post('/link',{url:'https://example.org'})).status,409);
  server.session.inbox=null;
  assert.equal((await post('/file',Buffer.from(''),{'Content-Length':MAX_FILE+1})).status,413);
  assert.equal((await post('/link',{url:'file:///C:/demo'})).status,400);
  server.transfer(server.session,{name:'out.txt',data:Buffer.from('world')});
  const {outbox}= (await post('/state')).body;
  assert.equal(outbox.data,undefined);
  assert.equal((await post('/download',{id:'../out.txt'})).status,403);
  assert.equal((await post('/download',{id:outbox.id})).body,'world');
  server.configure({});
  assert.ok(!server.status().outbox);
  assert.equal((await post('/download',{id:outbox.id})).status,403);
});
test('Remote only uses opted-in games, isolates chat, and aborts on revocation',async t=>{
  const calls=[];
  const {server,post,pair}=await fixture(t,(type,value,signal)=>{
    calls.push({type,value,signal});
    if (type==='launch') return {ok:true};
    if (value.at(-1).content==='wait') return new Promise(resolve=>signal.addEventListener('abort',()=>resolve(null)));
    return {answer:'hello'};
  });
  server.approve(await pair());
  server.configure({chat:true,games:[{id:'local:id',key:'key',name:'Game'}]});
  assert.deepEqual((await post('/state')).body.games,[{key:'key',name:'Game'}]);
  assert.equal((await post('/launch',{key:'local:id'})).status,403);
  assert.equal((await post('/launch',{key:'key',id:'wrong'})).status,200);
  assert.equal(calls[0].value,'local:id');
  assert.equal((await post('/launch',{key:'key'})).status,429);
  assert.equal((await post('/chat',{text:'Hi',role:'system',provider:'fake'})).status,200);
  assert.deepEqual(calls[1].value[0],{role:'user',content:'Hi'});
  const pending=post('/chat',{text:'wait'});
  for(let i=0;i<50&&!server.session.chat;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal((await post('/chat',{text:'busy'})).status,409);
  server.configure({});
  assert.equal((await pending).status,403);
  assert.ok(calls.at(-1).signal.aborted);
  assert.deepEqual((await post('/state')).body.turns,[]);
  server.session.expires=Date.now()-1;
  assert.equal((await post('/state')).status,401);
});
test('Remote media commands target an existing source and support a limited set of actions',()=>{
  const map=new Map([[11,{owner:11,sources:[{id:'vk',name:'VK',track:{title:'A',duration:12,artwork:'private'}}]}]]);
  const sent=[];
  const api=player(map,()=>[{webContents:{id:11,send:(...args)=>sent.push(args)}}],()=>{});
  const [item]=api.snapshot();
  assert.ok(!JSON.stringify(item).includes('private'));
  const {key}=item;
  assert.equal(api.command({key:'vk',action:'play'}),false);
  assert.equal(api.command({key,action:'choose'}),false);
  assert.equal(api.command({key,action:'volume',value:1.1}),false);
  assert.equal(api.command({key,action:'seek',time:13}),false);
  assert.equal(api.command({key,action:'seek',time:10}),true);
  assert.deepEqual(sent[0],['game:control',{id:'vk',action:'seek',time:10}]);
  for(const action of ['play','pause','prev','next']) assert.equal(api.command({key,action}),true);
  map.clear();
  assert.equal(api.command({key,action:'next'}),false);
});

test('Remote drops the authenticated phone and stops the server after sign out', async t=>{
  const {server,post,pair}=await fixture(t);
  server.approve(await pair());
  assert.equal((await post('/disconnect')).status,200);
  assert.equal(server.status().phase,'off');
  await assert.rejects(post('/state'));
});

test('Remote rejects a cancelled startup and an expired confirmation', async t=>{
  const {server,post,pair}=await fixture(t);
  const code=await pair();
  server.session.expires=Date.now()-1;
  assert.throws(()=>server.approve(code));
  assert.equal((await post('/state')).status,401);
  server.stop();
  const start=server.start(loopback.address);
  server.stop();
  await assert.rejects(start);
  assert.equal(server.status().phase,'off');
});

test('Multiple devices share the player but keep their own sessions and transfers',async t=>{
  const {RemoteDevices}=require('./src/main/remote/devices');
  const pool=new RemoteDevices({networks:()=>[loopback]});
  t.after(()=>pool.stop());
  const events=[];
  pool.bindPlayer({enabled:value=>events.push(value)});
  const connect=async()=>{
    await pool.start(loopback.address,{chat:true,files:true});
    const s=pool.session;
    s.code='123456'; s.phase='pending'; s.label='Phone';
    pool.current.approve(s.code);
    assert.equal(s.expires,null);
    assert.equal(s.timer,null);
    return pool.selected;
  };
  const a=await connect();
  pool.current.transfer(pool.session,{name:'one.txt',data:Buffer.from('test')});
  const b=await connect();
  assert.equal(pool.status().devices.length,2);
  assert.ok(!pool.status().outbox);
  pool.select(a);
  assert.equal(pool.status().outbox.name,'one.txt');
  pool.session.lastSeen-=90000;
  assert.equal(pool.status().devices[0].online,false);
  pool.configure({chat:false,files:false});
  assert.ok(!pool.status().outbox);
  pool.current.stop();
  assert.equal(pool.selected,b);
  assert.equal(pool.session.permissions.chat,false);
  assert.deepEqual(events,[true]);
  pool.stop();
  assert.deepEqual(events,[true,false]);
  assert.equal(pool.status().devices.length,0);
});
