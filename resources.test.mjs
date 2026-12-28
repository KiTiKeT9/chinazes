import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {accounts, editAccount, originalService} from './src/renderer/accounts.mjs';
import {gameTarget, lightModels} from './src/renderer/game-profile.mjs';
import {memory, problem, track, decodeGPU} from './src/main/tab-health.js';
import {copies} from './src/main/update-copies.js';
import {previous} from './src/main/rollback.js';

const vk = {id:'vk', name:'VK', url:'https://vk.com', partition:'persist:vk'};
const services = [vk, {id:'tiktok',partition:'persist:tiktok'},{id:'other',custom:true,partition:'persist:custom'}];
function store() {
  let raw;
  return {getItem:()=>raw, setItem:(_,text)=>{raw=text;}};
}
test('accounts keep unique, stable partitions and never accept a stored URL or partition',()=>{
  const storage=store();
  const id=editAccount(services,vk,' Work ',storage);
  const a=accounts(services,storage)[0];
  assert.equal(originalService(id),'vk');
  assert.equal(a.name,'VK · Work');
  assert.notEqual(a.partition,vk.partition);
  assert.throws(()=>editAccount(services,vk,'work',storage));
  assert.equal(editAccount(services,a,'Second',storage),id);
  assert.equal(accounts(services,storage)[0].partition,a.partition);
  storage.setItem('',JSON.stringify([{id,label:'Test',partition:'persist:vk',url:'file:///bad'},{id,label:'dup'},{id:'vk',label:'spoof'},null]));
  assert.deepEqual(accounts(services,storage),[{...a,label:'Test',name:'VK · Test'}]);
  assert.throws(()=>editAccount(services,services[2],'A',storage));
  editAccount(services,a,null,storage);
  assert.deepEqual(accounts(services,storage),[]);
});
test('game target accepts local models only, recommends smaller labeled models first',()=>{
  assert.equal(gameTarget({provider:'openai',model:'mini'}),null);
  assert.equal(gameTarget({provider:'ollama',model:'big:cloud'}),null);
  assert.deepEqual(gameTarget({provider:'strata',model:'apex',apiKey:'discard'}),{provider:'strata',model:'apex'});
  assert.deepEqual(lightModels(['no-size','qwen:32b','model-500M','lm-1.5b','lm-8B-Q4','bad-cloud']),
    ['model-500M','lm-1.5b','lm-8B-Q4','qwen:32b','no-size']);
});
test('free RAM thresholds and dedicated process memory never invent missing readings',()=>{
  assert.equal(memory({total:8*1048576,free:400*1024}).low,true);
  assert.equal(memory({total:64*1048576,free:3*1048576}).low,false);
  const values=decodeGPU('12 1048576\r\n12 2097152\r\n14 0\nmalformed');
  assert.deepEqual([...values],[[12,3],[14,0]]);
  assert.equal(values.get(22),undefined);
});
test('main frame diagnosis ignores subframes and cancelled requests and clears on success',()=>{
  const wc = new EventEmitter(), row = track(wc);
  wc.emit('did-fail-load',{},-105,'','private',false);
  assert.equal(row.problem,null);
  wc.emit('did-fail-load',{},-105,'','private',true);
  assert.equal(row.problem,'dns');
  wc.emit('did-fail-load',{},-3,'','private',true);
  assert.equal(row.problem,'dns');
  assert.doesNotMatch(JSON.stringify(row),/private/);
  wc.emit('did-navigate',{},'private',503);
  assert.equal(row.problem,'server');
  wc.emit('did-navigate',{},'private',200);
  assert.equal(row.problem,null);
  assert.equal(problem(-106),'offline');
  assert.equal(problem(-202),'tls');
  assert.equal(problem(-130),'proxy');
  assert.equal(problem(429),'limit');
});
test('local snapshots retain three readable archives, refuse paths and unavailable OS storage', async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chz-test-copy-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const keys=[];
  const storage={isEncryptionAvailable:()=>true,encryptString:p=>Buffer.from(String(keys.push(p))),decryptString:b=>keys[Number(b)-1]};
  const db=copies(dir,storage);
  const id=await db.save('2.0.10',{text:'secret fixture'});
  assert.deepEqual((await db.read(id)).data,{text:'secret fixture'});
  const file=await fs.readFile(path.join(dir,id));
  assert.equal(file.includes('secret fixture'),false);
  assert.equal(file.includes(keys[0]),false);
  await assert.rejects(db.read('../'+id));
  for(let i=0;i<3;i++)await db.save('2.0.10',{i});
  const list=await db.list();
  assert.equal(list.length,3);
  assert.equal((await db.read(list[0].id)).data.i,2);
  assert.equal(list.some(x=>x.id===id),false);
  storage.isEncryptionAvailable=()=>false;
  await assert.rejects(db.save('2.0.10',{}));
  assert.equal((await db.list()).length,3);
});
test('the recovery target for 2.0.10 is the last public installer',()=>{
  assert.equal(previous('2.0.10').version,'2.0.9');
  assert.equal(previous('2.0.10').bytes,186695007);
});
