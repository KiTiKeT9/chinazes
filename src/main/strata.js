const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { PROVIDERS } = require('./ai-models');
const { defaults, preferences, thinkingFor, fitHistory, hardware } = require('./strata-chat');

const port = Number(new URL(PROVIDERS.strata.baseUrl).port);
const tiers = [
  ['Nano', 'Q4_0', 'iq3_xxs'],
  ['Balanced', 'Q8_0', 'q4_k_xl'],
  ['Quality', 'Q5_0', 'iq4_xs'],
];
const tokenizerFiles = ['tokenizer.json', 'chat_template.jinja', 'vocab.json', 'merges.txt', 'token_type.json'];
const mtpFiles = ['dense.bin', 'dense.txt', 'experts.bin', 'experts.txt'];
const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const terminalRoot = path.join(local, 'Strata', 'terminal');
const visionName = 'mmproj-Qwen4-35B-A3B-Uncensored-BF16.gguf';

async function file(name) {
  const stat = await fs.promises.stat(name).catch(() => null);
  return !!stat?.isFile() && stat.size > 0;
}
async function complete(dir, names) {
  return (await Promise.all(names.map(name => file(path.join(dir, name))))).every(Boolean);
}
async function directories(root) {
  const items = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => []);
  return items.filter(item => item.isDirectory()).map(item => item.name);
}

async function terminal() {
  const versions = (await directories(terminalRoot)).filter(v => /^\d+(\.\d+){1,3}$/.test(v));
  for (const v of ['current', ...versions.sort((a,b) => b.localeCompare(a, 'en', { numeric: true }))]) {
    const dir = path.join(terminalRoot, v);
    if (await complete(dir, ['python/python.exe', 'serve/server.py'])) return dir;
  }
}

function defaultRoots() {
  const roots = [path.join(local, 'Strata', 'install'), path.join(os.homedir(), 'AI', 'Strata'),
    path.join(os.homedir(), 'Models', 'Strata'), path.join(os.homedir(), 'Downloads', 'Strata')];
  if (process.env.STRATA_INSTALL_DIR) roots.unshift(process.env.STRATA_INSTALL_DIR);
  // Check a few known locations per mounted volume, never walk an entire drive.
  if (process.platform === 'win32') {
    let driveType;
    try {
      driveType = require('koffi').load('kernel32.dll').func('uint32_t __stdcall GetDriveTypeW(str16)');
    } catch { /* A manually selected directory still works without native bindings. */ }
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const drive = letter + ':\\';
      if (driveType && driveType(drive) !== 3) continue;
      roots.push(path.join(drive, 'AI', 'Strata'), path.join(drive, 'Strata'), path.join(drive, 'Models', 'Strata'));
    }
  }
  return roots;
}

// APEX releases consist of a trunk, PLE table and an expert pack. Neither the
// projector nor the individual GGUF parts should appear as independent LLMs.
async function inspectApex(dir) {
  if (!await file(path.join(dir, 'expert-profile-40x256.bin'))) return [];
  const result = [];
  for (const [tier, quant, build] of tiers) {
    const pack = path.join(dir, tier, 'pack');
    const trunk = path.join(dir, tier, 'trunk40-' + tier + '.gguf');
    const ple = path.join(dir, tier, 'PLE-' + tier + '-' + quant + '.gguf');
    if (!await file(trunk) || !await file(ple) ||
        !await complete(pack, ['index.txt','dense.bin','native_experts.txt',...tokenizerFiles.map(f=>'tokenizer/'+f)])) continue;
    const mtp = path.join(dir, 'mtp-q8-runtime');
    const projector = path.join(dir, visionName);
    const hasMtp = await complete(mtp, mtpFiles);
    const vision = await file(projector);
    const alias = 'apex-' + tier.toLowerCase();
    const id = hasMtp || vision ? 'qwen4-35b-a3b-ud-' + build : alias;
    result.push({ dir, tier, id, alias, pack, trunk, ple, mtp: hasMtp && mtp, projector: vision && projector,
      label: 'Qwen4 35B A3B Uncensored · APEX ' + tier });
  }
  return result;
}

async function scan(roots) {
  const all = await Promise.all([...new Set(roots)].map(async dir => {
    if (!path.isAbsolute(dir)) return [];
    const folders = await directories(dir);
    if (folders.some(name => tiers.some(([tier]) => tier === name))) {
      const models = await inspectApex(dir);
      if (models.length) return models;
    }
    const children = folders.filter(name => /apex|qwen4/i.test(name)).slice(0, 40);
    return (await Promise.all(children.map(name => inspectApex(path.join(dir, name))))).flat();
  }));
  const packs = new Map();
  for (const model of all.flat()) if (!packs.has(model.id)) packs.set(model.id, model);
  return packs;
}

// Construct a data-only run config. Do not execute launchers from a model folder.
function runConfig(pack, cwd, prefs = defaults) {
  const args = ['--pack', pack.pack, '--native', pack.trunk, '--native-dense-gguf', pack.trunk,
    '--ple-gguf', pack.ple, '--expert-profile', path.join(pack.dir, 'expert-profile-40x256.bin'),
    '--expert-cache', 'auto', '--prefill', '4096', '--vram-reserve-mib', '512', '--kv', 'int8',
    '--spec', '2', '--max-context', String(preferences(prefs).context)];
  const config = { exe: 'component:strata-q4-lite', args, cwd, tokenizer: path.join(pack.pack, 'tokenizer'),
    arch: 'qwen4exp_q4_lite', model_name: pack.id, fit_max_tokens: true, port };
  if (pack.alias !== pack.id) config.aliases = [pack.alias];
  if (pack.mtp) Object.assign(config, { qwen4_mtp: pack.mtp, qwen4_mtp_mode: 'on', qwen4_mtp_spec: 3 });
  if (pack.projector) {
    args.push('--vision');
    config.vision = { exe: 'component:strata-q4-lite/strata-vision', mmproj: pack.projector, model: pack.trunk,
      gpu: false, threads: Math.min(16, os.availableParallelism()), max_tokens: 1024 };
  }
  return config;
}

async function running(request) {
  try {
    const res = await request(PROVIDERS.strata.baseUrl + '/models', { redirect:'error', signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      const { data } = await res.json();
      const model = data?.find(m => m?.owned_by === 'strata' && m.id && m.status?.value === 'loaded' &&
        (!m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')));
      if (model) return model;
    }
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return null;
  }
  throw Error('Порт ' + port + ' занят или Strata не отвечает. Проверь запущенный сервер.');
}

function createStrata(userData, { roots = defaultRoots(), find = terminal, launch = spawn,
  request = (...args) => fetch(...args) } = {}) {
  const folderFile = path.join(userData, 'strata-folders.json');
  let folders = [];
  try {
    folders = JSON.parse(fs.readFileSync(folderFile, 'utf8')).filter(p => typeof p === 'string' && path.isAbsolute(p)).slice(0, 20);
  } catch {}
  const discover = () => scan([...folders, ...roots]);
  const prefsFile=path.join(userData,'strata-models.json');
  const saved=new Map();
  try {
    for(const [id,row] of Object.entries(JSON.parse(fs.readFileSync(prefsFile,'utf8')))) {
      try {saved.set(id,preferences(row));} catch {}
    }
  } catch {}
  const getPrefs=id=>saved.get(id)||defaults;
  let owned, pending, closed = false, activeRequests=0;
  async function configure({model,context,thinking}={}) {
    const prefs=preferences({context,thinking});
    if (typeof model!=='string'||!(await discover()).has(model)) throw Error('Выбери установленную модель Strata.');
    if (pending || closed) throw Error('Дождись завершения операции Strata.');
    fs.mkdirSync(userData,{recursive:true});
    const next=new Map(saved).set(model,prefs);
    fs.writeFileSync(prefsFile+'.tmp',JSON.stringify(Object.fromEntries(next)));
    fs.renameSync(prefsFile+'.tmp',prefsFile);
    saved.set(model,prefs);
  }

  async function addFolder(dir) {
    if (tiers.some(([tier]) => tier === path.basename(dir))) dir = path.dirname(dir);
    if (!(await scan([dir])).size) throw Error('Не найден комплект APEX. Выбери его папку с файлами trunk, PLE и pack.');
    const next = [dir, ...folders.filter(p => p !== dir)].slice(0, 20);
    await fs.promises.mkdir(userData, { recursive: true });
    await fs.promises.writeFile(folderFile, JSON.stringify(next), 'utf8');
    folders = next;
  }

  async function list() {
    const [packs, cwd, live] = await Promise.all([discover(), find(), running(request).catch(e=>({error:e.message}))]);
    const models = [...packs.keys()];
    if (live?.id && !packs.has(live.id)) models.push(live.id);
    const details = Object.fromEntries([...packs].map(([id,p]) => [id, {
      name:p.label, vision:!!p.projector, mtp:!!p.mtp, ...getPrefs(id), folder:p.dir,
      activeContext:live?.id===id ? live.context_length||owned?.context : undefined,
    }]));
    return { ok:true, installed:!!cwd, online:!!live?.id, loaded:live?.id ? [live.id] : [], models, details,
      external:!!live?.id && live.id !== owned?.id, busyAction:pending?.action, error:live?.error ||
        (!cwd && !live?.id ? 'Установи Strata Terminal с движком q4_lite.' : '') };
  }

  async function stop(instance) {
    if (!instance || owned !== instance) return;
    // Strata drains when the app closes its end of the owner pipe.
    instance.child.stdin.end();
    const timer = setTimeout(() => {
      if (owned === instance) instance.child.kill();
    }, 12000);
    try { await instance.exited; } finally { clearTimeout(timer); }
  }

  async function operate(action, model) {
    if (action === 'unload' || action === 'restart') {
      if(activeRequests) throw Error('Сначала дождись завершения ответа Strata.');
      if (!owned || owned.id !== model) throw Error('Эта модель запущена вне Chinazes. Останови её в исходной программе.');
      if(action==='restart' && !(await discover()).has(model)) throw Error('Файлы Strata не найдены.');
      await stop(owned);
      if(action==='unload') return;
    }
    const pack = (await discover()).get(model);
    if (!pack) throw Error('Модель не найдена. Обнови список Strata.');
    const cwd = await find();
    if (!cwd) throw Error('Strata Terminal не установлен.');
    const live = await running(request);
    if (live?.id === model) return;
    if (live || owned) throw Error('Сначала выгрузи активную модель Strata.');
    const dir = path.join(userData, 'strata');
    await fs.promises.mkdir(dir, {recursive:true});
    const config = path.join(dir, 'run-' + randomBytes(10).toString('hex') + '.json');
    await fs.promises.writeFile(config, JSON.stringify(runConfig(pack, cwd, getPrefs(model))), {flag:'wx',mode:0o600});
    const cleanup = () => fs.promises.unlink(config).catch(()=>{});
    if (closed) { await cleanup(); throw Error('Chinazes закрывается'); }
    const env = { ...process.env, PYTHONUTF8:'1', PYTHONNOUSERSITE:'1', STRATA_NO_ACQUIRE:'1',
      STRATA_OWNER_ATTEST_KEY:randomBytes(32).toString('hex') };
    delete env.PYTHONPATH;
    delete env.PYTHONHOME;
    let child;
    try {
      child = launch(path.join(cwd,'python','python.exe'), ['-u',path.join(cwd,'serve','server.py'),
        '--engine','strata','--config',config,'--host','127.0.0.1','--port',String(port),
        '--offline','--owner-fd','0','--shutdown-timeout','5'],
        {cwd, env, windowsHide:true, stdio:['pipe','ignore','pipe']});
    } catch { await cleanup(); throw Error('Не удалось запустить Strata Terminal.'); }
    let tail = '';
    child.stderr.on('data', data=>{tail = (tail+data).slice(-4096);});
    child.stdin.on('error',()=>{});
    const instance = {id:model, child, context:getPrefs(model).context};
    owned = instance;
    instance.exited = new Promise(resolve=>{
      child.once('error', ()=>{ tail += ' Не удалось запустить Strata.'; });
      child.once('close', ()=>{
        if (owned === instance) owned = null;
        cleanup().finally(resolve);
      });
    });
    try {
      const end = Date.now()+180000;
      while (Date.now()<end && owned === instance && !closed) {
        const state = await running(request).catch(()=>null);
        if (state?.id === model && owned === instance) return;
        await wait(700);
      }
      const reason = /out of memory|cudaErrorMemoryAllocation|not enough memory/i.test(tail)
        ? 'Не хватает памяти. Выгрузи другие модели.' : 'Проверь файлы модели, свободную память и движок q4_lite.';
      throw Error('Strata не загрузила модель. ' + reason);
    } catch (e) {
      await stop(instance);
      throw e;
    }
  }

  return {
    list, addFolder, discover, configure,
    async metrics(model) {
      if (!owned || owned.id!==model || pending) return null;
      return hardware(request);
    },
    async withChat(model, messages, signal, execute) {
      const active=await this.ensure(model);
      if(pending||closed) throw Error('Дождись завершения операции Strata.');
      activeRequests++;
      try {
        const limit=active.context_length||owned?.context;
        const {messages:history,omitted}=await fitHistory(messages,model,limit,request,signal);
        const mode=getPrefs(model).thinking;
        const thinking=thinkingFor(mode,history);
        return await execute(history, {chat_template_kwargs:{enable_thinking:thinking}}, {limit,omitted,thinking});
      } finally {activeRequests--;}
    },
    change(action, model) {
      if (!['load','unload','restart'].includes(action) || typeof model !== 'string') throw Error('Неизвестная команда Strata.');
      if (pending) throw Error('Дождись завершения операции Strata.');
      const task = operate(action, model).finally(()=>{ pending=null; });
      pending = { action, task };
      return task;
    },
    async ensure(model) {
      await pending?.task;
      const active = await running(request);
      if (!active || active.id !== model) throw Error('В профиле ассистента выбери Strata и нажми «Загрузить».');
      return active;
    },
    close() { closed=true; return stop(owned); },
  };
}
module.exports = { createStrata, runConfig, scan, running };
