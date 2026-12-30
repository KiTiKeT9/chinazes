const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createHash} = require('node:crypto');
const {installResume} = require('./src/main/resume');
const url = new URL('https://github.com/KiTiKeT9/chinazes/releases/download/v2.0.14/Chinazes-Setup-2.0.14.exe');
const payload = Buffer.from('Chinazes-integration-test');
const sha512 = createHash('sha512').update(payload).digest('base64');
const headers = size=>({'content-length':String(size)});

async function fixture(t) {
  const root=await fs.mkdtemp(join(tmpdir(),'cz-resume-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dest=join(root,'pending','temp.exe');
  await fs.mkdir(join(root,'pending'));
  const part=join(root,'chinazes-resume',Buffer.from(sha512,'base64').toString('hex')+'.part');
  const transfer=async (fetch,options={})=>{
    const executor={download(){throw Error('unexpected native download')}};
    installResume(executor,{fetch});
    return executor.download(url,dest,{sha512,...options});
  };
  const seed=async data=>{
    await fs.mkdir(join(root,'chinazes-resume'),{recursive:true});
    await fs.writeFile(part,data);
  };
  return {dest,part,transfer,seed};
}

test('premature EOF survives pending cleanup, next executor resumes and verifies before handoff',async t=>{
  const {part,dest,transfer}=await fixture(t);
  const split=9;
  await assert.rejects(transfer(()=>new Response(payload.subarray(0,split),{headers:headers(payload.length)})),/interrupted/);
  assert.deepEqual(await fs.readFile(part),payload.subarray(0,split));
  await assert.rejects(fs.stat(dest),{code:'ENOENT'});
  const progress=[];
  await transfer((href,{headers:h})=>{
    assert.equal(h.Range,'bytes=9-');
    return new Response(payload.subarray(split),{status:206,headers:{...headers(payload.length-split),
      'content-range':'bytes 9-'+(payload.length-1)+'/'+payload.length}});
  },{onProgress:p=>progress.push(p)});
  assert.equal(progress.at(-1).percent,100);
  assert.equal(progress.at(-1).transferred,payload.length);
  assert.deepEqual(await fs.readFile(dest),payload);
  await assert.rejects(fs.stat(part),{code:'ENOENT'});
});

test('server ignores range, no duplicate prefix',async t=>{
  const {dest,transfer,seed}=await fixture(t);
  await seed('old');
  await transfer(()=>new Response(payload));
  assert.deepEqual(await fs.readFile(dest),payload);
});

test('416 validates a complete partial, otherwise retries from zero',async t=>{
  const {dest,transfer,seed}=await fixture(t);
  for (const data of [payload,'invalid']) {
    await seed(data);
    let count=0;
    await transfer((href,{headers})=>{
      count++;
      if(count===1)return new Response(null,{status:416});
      assert.equal(headers.Range,undefined);
      return new Response(payload);
    });
    assert.equal(count,data===payload?1:2);
    assert.deepEqual(await fs.readFile(dest),payload);
    await fs.unlink(dest);
  }
});

test('invalid range and checksum fail closed, HTTP throttling retains prefix',async t=>{
  const {part,dest,transfer,seed}=await fixture(t);
  await seed('abc');
  await assert.rejects(transfer(()=>new Response('',{status:429})),/429/);
  assert.equal(await fs.readFile(part,'utf8'),'abc');
  await assert.rejects(transfer(()=>new Response('x',{status:206,headers:{'content-range':'bytes 2-2/3'}})),/range/);
  await assert.rejects(transfer(()=>new Response('corrupt')),/SHA512/);
  for (const file of [part,dest])await assert.rejects(fs.stat(file),{code:'ENOENT'});
});

test('unrelated hosts, blockmaps, missing digest and private requests use native executor',async()=>{
  const executor={download:async()=>'native'};
  installResume(executor,{fetch:()=>assert.fail()});
  for (const [source,options] of [[url,{}],[url,{sha512,headers:{Authorization:'private'}}],
    [new URL(url+'.blockmap'),{sha512}],[new URL(url.href.replace('github.com','other.test')),{sha512}]])
    assert.equal(await executor.download(source,'',options),'native');
});
