const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {targets,matchGames,createWatcher}=require('./src/main/game-watch.js');
const {frameCounter,performanceStats}=require('./src/main/game-metrics.js');

const steam={id:'steam:2',steamAppId:'2',source:'steam',name:'Orbit',installDir:'D:\\Steam\\steamapps\\common\\Orbit'};
const direct={id:'shortcut:1',source:'shortcut',name:'Racing',path:'C:\\Games\\Start.lnk'};
const app={hwnd:10,pid:100,exe:'C:\\Racing\\Racing.exe',focus:true};
const link=()=>({target:app.exe});

test('match Steam library directory or registry, direct shortcut by exact path only',()=>{
  const games=targets([steam,direct],{[direct.id]:true},link);
  const win={exe:steam.installDir+'\\Bin\\Game.exe',hwnd:2,pid:34};
  assert.deepEqual(matchGames(games,[app,win],new Set()).map(x=>x.id),[direct.id,steam.id]);
  assert.equal(matchGames(games,[],new Set(['2']))[0].window,null);
  assert.equal(matchGames(games,[{...win,exe:steam.installDir+'2\\Bin\\Game.exe'}],new Set()).length,0);
  assert.equal(matchGames(games,[{...app,exe:'C:\\Other\\Racing.exe'}],new Set()).length,0);
  assert.equal(matchGames(games,[app,{...app,hwnd:12}],new Set())[0].window,null);
  assert.equal(targets([steam,direct],{[steam.id]:false},link).length,0);
  assert.equal(targets([direct],{[direct.id]:true},()=>({target:'C:\\Apps\\Steam.exe'})).length,0);
});

test('manual stop suppresses repeat start, new instance and delayed exit',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'watch-'));
  const cache=path.join(dir,'apps-cache.json');
  await fs.writeFile(cache,JSON.stringify({apps:[direct]}));
  const events=[];
  let running=true;
  const w=createWatcher({cache,readLink:link,windows:{list:()=>running?[app]:[],valid:()=>true},
    changed:()=>{},started:()=>events.push('start'),ended:()=>events.push('exit')});
  t.after(async()=>{w.close();await fs.unlink(cache);await fs.rmdir(dir);});
  const config={external:true,tracked:{[direct.id]:true}};
  await w.sync(config);
  await w.sync({...config,active:{id:direct.id,external:true,session:1}});
  await w.sync(config);
  await w.check();
  assert.deepEqual(events,['start']);
  running=false;
  await w.check();
  running=true;
  await w.check();
  await w.sync({...config,active:{id:direct.id,external:true,session:2}});
  running=false;
  await w.check();
  assert.deepEqual(events,['start','start']);
  await w.check();
  assert.deepEqual(events,['start','start','exit']);
});

test('PresentMon CSV frames from matching process and primary swap chain only',()=>{
  const c=frameCounter(11);
  assert.equal(c.read(),null);
  c.push('Application,ProcessID,SwapChainAddress,MsBetweenPresents\r\nGame,12,A,50\nGame,11,B,100\nGame,11,A,1');
  c.push('0.0\r\nGame,11,A,10\nGame,11,A,0\n');
  assert.equal(c.read(),100);
  const s=performanceStats();
  s.add({fps:100,temp:60});s.add({fps:null,temp:70});
  assert.deepEqual(s.add({fps:80,temp:63}),{average:90,peak:70});
});

test('VP8 ring evicts whole groups, respects byte and time limits and writes WebM cues',async()=>{
  const {replayBuffer}=await import('./src/renderer/replay.mjs');
  for (const seconds of [30,60,90,120]) {
    const ring=replayBuffer(seconds);
    assert.throws(()=>ring.export(800,600));
    for (let i=0;i<3200;i++) ring.add({key:i%20===0,ms:50*i,data:new Uint8Array([0x99])});
    assert.ok(ring.duration()<=seconds && ring.duration()>seconds-1);
    const file=ring.export(800,600);
    const bytes=Buffer.from(await file.arrayBuffer());
    assert.equal(bytes.readUInt32BE(),0x1a45dfa3);
    assert.ok(bytes.includes('V_VP8'));
    assert.ok(bytes.includes(Buffer.from([0x1c,0x53,0xbb,0x6b])));
  }
  const ring=replayBuffer(30,8);
  ring.add({key:true,ms:0,data:new Uint8Array(4)});
  ring.add({key:false,ms:500,data:new Uint8Array(5)});
  assert.throws(()=>ring.export(640,400));
  ring.add({key:false,ms:800,data:new Uint8Array(1)});
  assert.equal(ring.duration(),0);
});
