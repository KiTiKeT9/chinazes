const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createLocalAI, contextLimit } = require('./src/main/local-ai');
const { readStream, ollamaMessages } = require('./src/main/ai-stream');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'chinazes-local-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const {fitHistory,thinkingFor,hardware}=require('./src/main/strata-chat');
test('Strata counts overflowing history by whole exchanges, preserving role, current message and cacheable prefix',async()=>{
  const history=Array.from({length:40},(_,i)=>({role:i%2?'assistant':'user',content:'текст'.repeat(220)+i}));
  const messages=[{role:'system',content:'role'},...history,{role:'user',content:'Текущий вопрос'}];
  const count=async (url,{body})=>{
    assert.equal(url,'http://127.0.0.1:18082/v1/messages/count_tokens');
    const {messages:parts,system}=JSON.parse(body);
    assert.equal(system,'role');
    assert.equal(parts[0].role,'user');
    return Response.json({input_tokens:parts.length*1000});
  };
  const trim=await fitHistory(messages,'model',32768,count);
  assert.equal(trim.omitted,14);
  assert.deepEqual(trim.messages,[messages[0],...messages.slice(15)]);
  const full=await fitHistory(messages,'model',65536,count);
  assert.deepEqual(full.messages,messages);
  assert.equal(messages.length,42);
  await assert.rejects(fitHistory([messages[0],{role:'user',content:'X'.repeat(50000)}],'model',32768,
    async()=>Response.json({input_tokens:32881})),/не помещается/);
});
test('Strata short histories avoid tokenization and unavailable counters fall back conservatively',async()=>{
  const item={role:'user',content:'small task'};
  const short=await fitHistory([item],'model',65536,()=>assert.fail());
  assert.equal(short.messages[0],item);
  const old={role:'user',content:'abc'.repeat(11000)};
  const result=await fitHistory([old,{role:'assistant',content:'ok'},item],'model',32768,async()=>Response.json({}, {status:404}));
  assert.equal(result.omitted,2);
  assert.deepEqual(result.messages,[item]);
});
test('Strata thinking mode is conservative and keeps full reasoning for complex tasks and images',()=>{
  const plain=[{role:'user',content:'Привет!'}];
  assert.equal(thinkingFor('auto',plain),false);
  assert.equal(thinkingFor('full',plain),true);
  assert.equal(thinkingFor('fast',plain),false);
  assert.equal(thinkingFor('auto',[{role:'user',content:'Привет, проверь код.'}]),true);
  assert.equal(thinkingFor('auto',[{role:'user',content:[{type:'image_url'}]}]),true);
});
test('Strata monitor returns numeric hardware totals only',async()=>{
  const view=await hardware(async()=>Response.json({hardware:{gpu_mem_total:12900,gpu_mem_used:10000,gpu_util:89,ram_total:64000,ram_used:19000},requests:[{text:'private'}]}));
  assert.equal(view.gpuUtil,89);
  assert.equal(view.gpuUsed,10000);
  assert.equal(view.ramTotal,64000);
  assert.ok(!JSON.stringify(view).includes('private'));
});
test('Strata combines split timing and usage events and measures cache and MTP',async()=>{
  const events=[{choices:[{delta:{content:'ok'}}]},{timings:{predicted_per_second:152,prompt_per_second:2350,draft_n:8,draft_n_accepted:6}},{choices:[],usage:{prompt_tokens:200,completion_tokens:2,prompt_tokens_details:{cached_tokens:165}}}];
  const stats=await readStream(new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')).body,{provider:'strata',messages:[],onChunk(){}});
  assert.equal(stats.cached,165);assert.equal(stats.accepted,.75);
  assert.equal(stats.rate,152);assert.equal(stats.prefill,2350);assert.equal(stats.estimatedRate,false);
});
const offline = async () => {
  throw Error('offline');
};
const catalog = () =>
  Response.json({ data: [{ id: 'tiny' }, { id: 'private:cloud' }, { id: 'text-embedding-1' }] });

test('Strata scans complete APEX tiers as one model per pack and survives a restart', async t => {
  const dir = temp(t);
  const root = path.join(dir,'APEX-Nano');
  const write = file => {
    const dest = path.join(root,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,'test');
  };
  const absent = async () => { throw Object.assign(Error('offline'),{cause:{code:'ECONNREFUSED'}}); };
  const settings = {request:absent, strataOptions:{roots:[dir],find:async()=>dir,launch:()=>assert.fail('scan must not launch a process')}};
  const local = createLocalAI(dir,settings);
  write('Nano/trunk40-Nano.gguf');
  write('mmproj-Qwen4-35B-A3B-Uncensored-BF16.gguf');
  assert.deepEqual((await local.list('strata')).models,[]);
  for(const file of ['Nano/PLE-Nano-Q4_0.gguf','expert-profile-40x256.bin','Nano/pack/index.txt',
    'Nano/pack/dense.bin','Nano/pack/native_experts.txt']) write(file);
  for(const file of ['tokenizer.json','chat_template.jinja','vocab.json','merges.txt','token_type.json']) {
    write('Nano/pack/tokenizer/'+file);
  }
  for(const file of ['dense.bin','dense.txt','experts.bin','experts.txt']) write('mtp-q8-runtime/'+file);
  const id = 'qwen4-35b-a3b-ud-iq3_xxs';
  const info = await local.list('strata');
  assert.deepEqual(info.models,[id]);
  assert.equal(info.details[id].vision,true);
  assert.equal(info.details[id].mtp,true);
  assert.equal(info.details[id].context,65536);
  const pack = (await local.strata.discover()).get(id);
  const config = require('./src/main/strata').runConfig(pack,dir);
  assert.equal(config.exe,'component:strata-q4-lite');
  assert.equal(config.args[config.args.indexOf('--max-context')+1],'65536');
  assert.equal(config.args[config.args.indexOf('--kv')+1],'int8');
  assert.equal(config.qwen4_mtp_spec,3);
  assert.equal(config.args[config.args.indexOf('--prefill')+1],'4096');
  await assert.rejects(local.strata.configure({model:id,context:777,thinking:'fast'}),/контекст/);
  await assert.rejects(local.strata.configure({model:'missing',context:65536,thinking:'auto'}),/установленную/);
  await local.strata.configure({model:id,context:131072,thinking:'fast'});
  assert.equal(config.qwen4_mtp_mode,'on');
  assert.ok(config.args.includes('--vision'));
  assert.ok(!JSON.stringify(config).includes('.ps1'));
  await assert.rejects(local.change('strata','load','../unknown'),/не найдена/);
  await assert.rejects(local.ensure('strata',id),/Загрузить/);
  await local.strata.addFolder(path.join(root,'Nano'));
  const restarted = createLocalAI(dir,{request:absent,strataOptions:{roots:[]}});
  assert.deepEqual((await restarted.list('strata')).models,[id]);
  const prefs=(await restarted.list('strata')).details[id];
  assert.equal(prefs.context,131072);
  assert.equal(prefs.thinking,'fast');
  assert.ok(require('./src/main/strata').runConfig(pack,dir,prefs).args.includes('131072'));
});

test('Strata accepts only its own API, does not stop someone else’s server or guess the context',async t=>{
  const request = async () => Response.json({data:[{id:'active',owned_by:'strata',status:{value:'loaded'},context_length:16384}]});
  const local = createLocalAI(temp(t),{request,strataOptions:{roots:[], find:async()=>null}});
  const info = await local.list('strata');
  assert.equal(info.external,true);
  assert.deepEqual(info.loaded,['active']);
  assert.equal(await contextLimit('strata','active',request),16384);
  assert.equal(await contextLimit('strata','other',request),undefined);
  await local.ensure('strata','active');
  await assert.rejects(local.change('strata','unload','active'),/вне Chinazes/);
  await assert.rejects(local.strata.change('restart','active'),/вне Chinazes/);
  assert.equal(await local.strata.metrics('active'),null);
  await assert.rejects(local.ensure('strata','other'),/Загрузить/);
  await assert.rejects(require('./src/main/strata').running(async()=>catalog()),/Порт/);
  await local.close();
});

test('Ollama controls only installed models, supports :latest and rejects concurrent changes',async t=>{
  const writes=[];
  let loaded=false;
  const local=createLocalAI(temp(t),{find:()=>null, request:async(url,opts)=>{
    if (url.endsWith('/api/ps')) return Response.json({models:loaded?[{model:'tiny:latest'}]:[]});
    if (url.endsWith('/api/generate')) {
      assert.equal(opts.redirect,'error');
      assert.equal(opts.method,'POST');
      const body=JSON.parse(opts.body);
      writes.push(body);
      loaded=body.keep_alive!==0;
      return Response.json({done:true});
    }
    return catalog();
  }});
  await assert.rejects(local.change('ollama','load','private:cloud'),/списка/);
  const pending=local.change('ollama','load','tiny');
  assert.throws(()=>local.change('ollama','unload','tiny'),/Дождись/);
  await pending;
  assert.deepEqual((await local.list('ollama')).loaded,['tiny']);
  await local.change('ollama','load','tiny');
  await local.change('ollama','unload','tiny');
  assert.deepEqual(writes,[{model:'tiny',stream:false,keep_alive:-1},{model:'tiny',stream:false,keep_alive:0}]);
});

test('LM Studio loads a catalog key and unloads only its specific running instance', async t=>{
  const writes=[];
  let instances=[];
  const local=createLocalAI(temp(t),{find:()=>null, request:async(url,opts)=>{
    if(url.endsWith('/api/v1/models')) return Response.json({models:[
      {type:'llm', key:'tiny', loaded_instances:instances},{type:'embedding',key:'embed'},
    ]});
    if(opts.method==='POST') {
      writes.push([new URL(url).pathname, JSON.parse(opts.body)]);
      instances=url.endsWith('/load')?[{id:'custom'}]:[];
      return Response.json({instance_id:'custom'});
    }
    return catalog();
  }});
  await local.change('lmstudio_tools','load','tiny');
  assert.deepEqual((await local.list('lmstudio')).loaded,['custom','tiny']);
  instances.push({id:'other'});
  await assert.rejects(local.change('lmstudio','unload','tiny'),/конкретный/);
  instances.pop();
  await local.change('lmstudio','unload','tiny');
  assert.deepEqual(writes,[['/api/v1/models/load',{model:'tiny'}],['/api/v1/models/unload',{instance_id:'custom'}]]);
});

test('Explicit opt-in survives a restart and coalesces LM Studio + Tools and normal launches', async (t) => {
  const dir = temp(t);
  let online = false,
    launches = 0;
  const io = {
    find: (id) => id,
    request: async () => (online ? catalog() : offline()),
    run: async (file, args, opts) => {
      assert.equal(file, 'lmstudio');
      assert.deepEqual(args, ['server', 'start', '--bind', '127.0.0.1', '--port', '1234']);
      assert.equal(opts.windowsHide, true);
      launches++;
      online = true;
    },
  };
  const ai = createLocalAI(dir, io);
  await ai.startup();
  assert.equal(launches, 0);
  assert.throws(() => ai.setAuto('groq', true));
  assert.throws(() => ai.setAuto('ollama', 'false'));
  ai.setAuto('lmstudio_tools', true);
  const next = createLocalAI(dir, io);
  await Promise.all([next.startup(), next.start('lmstudio'), next.ensure('lmstudio_tools')]);
  await next.ensure('lmstudio');
  assert.equal(launches, 1);
  const state = await next.list('lmstudio_tools');
  assert.equal(state.auto, true);
  assert.deepEqual(state.models, ['tiny']);
  next.setAuto('lmstudio', false);
  online = false;
  await next.ensure('lmstudio_tools');
  assert.equal(launches, 1);
});

test('Ollama starts on loopback only and cleans up only its own process', async (t) => {
  let running = false,
    stops = 0;
  const ai = createLocalAI(temp(t), {
    find: () => 'ollama.exe',
    request: async () => (running ? catalog() : offline()),
    launch: (exe, args, options) => {
      assert.equal(exe, 'ollama.exe');
      assert.deepEqual(args, ['serve']);
      assert.equal(options.env.OLLAMA_HOST, '127.0.0.1:11434');
      running = true;
      const proc = new EventEmitter();
      proc.kill = () => {
        stops++;
        proc.emit('exit');
      };
      return proc;
    },
  });
  ai.setAuto('ollama', true);
  await ai.ensure('ollama');
  assert.equal((await ai.list('ollama')).online, true);
  ai.close();
  assert.equal(stops, 1);
  const existing = createLocalAI(temp(t), { request: async () => catalog(), launch: () => assert.fail() });
  await existing.start('ollama');
  existing.close();
});

test('Offline discovery reads downloaded models without launching the API server', async (t) => {
  const root = temp(t);
  const folder = path.join(root, 'manifests', 'registry.ollama.ai', 'library', 'tiny');
  fs.mkdirSync(folder, { recursive: true });
  for (const name of ['latest', 'cloud']) fs.writeFileSync(path.join(folder, name), '{}');
  const ai = createLocalAI(root, {
    root,
    find: (id) => id,
    request: offline,
    run: async (_, args) => {
      assert.deepEqual(args, ['ls', '--llm', '--json']);
      return {
        stdout: JSON.stringify([
          { type: 'llm', modelKey: 'tiny' },
          { type: 'embedding', modelKey: 'other' },
        ]),
      };
    },
  });
  assert.deepEqual((await ai.list('ollama')).models, ['tiny:latest']);
  const state = await ai.list('lmstudio');
  assert.equal(state.online, false);
  assert.deepEqual(state.models, ['tiny']);
  await assert.rejects(
    createLocalAI(root, { request: offline, find: () => null }).start('ollama'),
    /не найдена/,
  );
});

test('Use actual loaded context, never training max; LM Studio native catalog excludes non-chat models', async (t) => {
  const request = async (url) =>
    url.endsWith('/api/v1/models')
      ? Response.json({
          models: [
            {
              type: 'llm',
              key: 'tiny',
              max_context_length: 65536,
              loaded_instances: [{ id: 'custom', config: { context_length: 4096 } }],
            },
            { type: 'embedding', key: 'x' },
            { type: 'llm', key: 'idle', max_context_length: 32768 },
          ],
        })
      : catalog();
  const ai = createLocalAI(temp(t), { request, find: () => null });
  assert.deepEqual((await ai.list('lmstudio')).models, ['custom', 'idle', 'tiny']);
  assert.equal(await contextLimit('lmstudio', 'custom', request), 4096);
  assert.equal(await contextLimit('lmstudio_tools', 'tiny', request), 4096);
  assert.equal(await contextLimit('lmstudio', 'idle', request), undefined);
  assert.equal(
    await contextLimit('ollama', 'a', async () =>
      Response.json({ models: [{ name: 'a:latest', context_length: 8192 }] }),
    ),
    8192,
  );
});

async function stream(provider, events) {
  const text = events.map((e) => (provider === 'ollama' ? '' : 'data: ') + JSON.stringify(e)).join('\r\n');
  const packets = [];
  let clock = 100;
  const body = (async function* () {
    for (const byte of Buffer.from(text)) yield Uint8Array.of(byte);
  })();
  const stats = await readStream(body, {
    provider,
    messages: [{ content: 'Привет' }],
    now: () => (clock += 500),
    onChunk: (p) => packets.push(p),
  });
  return {
    stats,
    answer: packets.map((p) => p.delta).join(''),
    thought: packets.map((p) => p.thought).join(''),
  };
}
test('Ollama native thinking, image conversion, final nanosecond timing and counts', async () => {
  const r = await stream('ollama', [
    { message: { thinking: 'план' } },
    { message: { content: 'да' } },
    { done: true, eval_duration: 500000000, eval_count: 12, prompt_eval_count: 49 },
  ]);
  assert.equal(r.answer, 'да');
  assert.equal(r.thought, 'план');
  assert.equal(r.stats.output, 12);
  assert.equal(r.stats.input, 49);
  assert.equal(r.stats.rate, 24);
  assert.equal(r.stats.estimatedRate, false);
  assert.deepEqual(
    ollamaMessages([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'test' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } },
        ],
      },
    ]),
    [{ role: 'user', content: 'test', images: ['AA=='] }],
  );
});

const token = (content) => ({ choices: [{ delta: { content } }] });
test('LM Studio SSE separates split leading tags, trailing usage, ordinary examples and streamed fields', async () => {
  const r = await stream('lmstudio', [
    ...[' <thi', 'nk>а', 'б</th', 'ink>ответ', ' <think>пример'].map(token),
    {
      usage: {
        prompt_tokens: 501,
        completion_tokens: 41,
        completion_tokens_details: { reasoning_tokens: 19 },
      },
    },
  ]);
  assert.equal(r.answer, 'ответ <think>пример');
  assert.equal(r.thought, 'аб');
  assert.equal(r.stats.input, 501);
  assert.equal(r.stats.output, 41);
  assert.equal(r.stats.reasoning, 19);
  assert.equal(r.stats.estimatedRate, true);
  const other = await stream('lmstudio', [
    { choices: [{ delta: { reasoning_content: 'идея' } }] },
    token('готово'),
  ]);
  assert.equal(other.answer, 'готово');
  assert.equal(other.thought, 'идея');
  assert.equal(other.stats.estimatedOutput, true);
  assert.equal(other.stats.estimatedInput, true);
  assert.equal((await stream('lmstudio', [token('ok')])).stats.rate, undefined);
  await assert.rejects(stream('ollama', [{ error: 'bad model' }]), /bad model/);
});
