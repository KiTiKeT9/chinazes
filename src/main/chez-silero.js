const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createInterface } = require('node:readline');
const manifest = require('./chez-silero-win64.json');
const exec = promisify(execFile);
const { speakers, voicePlan } = require('./chez-prosody');
const directory = root => path.join(root, 'silero-ru-v5_6');
const files = ['python.exe', 'python312.zip', 'packages/torch/_C.cp312-win_amd64.pyd', 'packages/torch/lib/torch_cpu.dll'];
function ready(dir) {
  return fs.statSync(path.join(dir, 'v5_6_ru.pt'), {throwIfNoEntry:false})?.size === manifest.model.size &&
    files.every(name => fs.statSync(path.join(dir,name), {throwIfNoEntry:false})?.size > 0);
}
function catalog(root) {
  return { speakers, installed:ready(directory(root)), supported:process.platform==='win32' && process.arch==='x64' };
}

// The Windows runtime and CPU wheels stay inside this voice pack. Nothing is
// added to PATH, a global Python installation or the user's package cache.
async function fetchFile(item, dest, request) {
  const res = await request(item.url, {signal:AbortSignal.timeout(300000)});
  if (!res.ok || !res.body) throw Error('Загрузка не удалась.');
  let size = 0;
  const hash = createHash('sha256');
  await pipeline(res.body, new Transform({transform(buf, _, done) {
    size += buf.length;
    if (size > item.size) return done(Error('Неверный размер файла.'));
    hash.update(buf);
    done(null,buf);
  }}), fs.createWriteStream(dest,{flags:'wx'}));
  if (size !== item.size || hash.digest('hex') !== item.sha256)
    throw Error('Не удалось проверить пакет Silero.');
}
function start(dir) {
  // Electron can read source inside app.asar, the embedded interpreter cannot.
  const script = fs.readFileSync(path.join(__dirname,'chez-silero.py'),'utf8');
  return spawn(path.join(dir,'python.exe'), [
    '-I','-u','-X','utf8','-c',script,path.join(dir,'v5_6_ru.pt'),manifest.model.sha256,
  ], {cwd:dir, windowsHide:true, stdio:['pipe','pipe','ignore']});
}
const downloads = new Map();
async function download(root, request=fetch) {
  const target = directory(root);
  if (!catalog(root).supported) throw Error('Для этого пакета нужна Windows x64.');
  if (ready(target)) return;
  await fs.promises.mkdir(root,{recursive:true});
  const tmp = await fs.promises.mkdtemp(path.join(root,'fetch-silero-'));
  const dir = path.join(tmp,'pack');
  const packages = path.join(dir,'packages');
  const archive = path.join(tmp,'part.zip');
  const tar = path.join(process.env.SystemRoot,'System32','tar.exe');
  let stage = 'Загрузка';
  try {
    await fs.promises.mkdir(packages,{recursive:true});
    for (const item of [manifest.python,...manifest.wheels]) {
      stage = 'Загрузка с '+new URL(item.url).hostname;
      await fetchFile(item,archive,request);
      stage = 'Распаковка';
      await exec(tar,['-xf',archive,'-C',item===manifest.python?dir:packages],{windowsHide:true,timeout:120000});
      await fs.promises.unlink(archive);
    }
    await fs.promises.writeFile(path.join(dir,'python312._pth'),'python312.zip\n.\npackages\n');
    stage = 'Загрузка с models.silero.ai';
    await fetchFile(manifest.model,path.join(dir,'v5_6_ru.pt'),request);
    stage = 'Проверка голосов';
    if (!ready(dir)) throw Error();
    await new Promise((resolve,reject)=>{
      const check = start(dir);
      const timeout = setTimeout(()=>check.kill(),60000);
      check.on('error',reject);
      check.on('close',code=>{clearTimeout(timeout);code===0?resolve():reject(Error());});
      check.stdin.on('error',()=>{});
      check.stdin.end();
    });
    stage = 'Установка';
    if (fs.existsSync(target)) await fs.promises.rename(target,path.join(tmp,'incomplete'));
    await fs.promises.rename(dir,target);
  } catch {
    if(stage==='Проверка голосов') throw Error('Не удалось запустить Silero на этом компьютере.');
    throw Error(stage+' не удалась. Проверь подключение, свободное место и повтори установку Silero.');
  } finally {
    await fs.promises.rm(tmp,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
function install(root) {
  if (!downloads.has(root)) downloads.set(root,download(root).finally(()=>downloads.delete(root)));
  return downloads.get(root);
}

const workers = new Map();
function dispose(sender,onlyPending=false) {
  const slot = workers.get(sender);
  if (!slot || (onlyPending && !slot.resolve)) return;
  workers.delete(sender);
  clearTimeout(slot.timeout);
  sender.removeListener('destroyed',slot.close);
  slot.resolve?.(null);
  slot.child.kill();
}
function voice(sender,root,id,text,speed,options) {
  const plan=voicePlan(id,text,speed,options);
  if (!plan || !ready(directory(root))) return Promise.resolve(null);
  dispose(sender,true);
  let slot = workers.get(sender);
  if (!slot) {
    const child = start(directory(root));
    const close = ()=>{if(workers.get(sender)===slot)dispose(sender);};
    slot = {child,close};
    workers.set(sender,slot);
    sender.once('destroyed',close);
    child.on('error',close);
    child.stdin.on('error',close);
    child.on('close',close);
    createInterface({input:child.stdout}).on('line',line=>{
      if (workers.get(sender)!==slot || !slot.resolve) return;
      let pcm;
      try { pcm=JSON.parse(line); } catch { close();return; }
      clearTimeout(slot.timeout);
      slot.resolve(pcm?{pcm,sampleRate:48000,cues:[]}:null);
      slot.resolve=null;
      slot.timeout=setTimeout(close,90000);
    });
  }
  clearTimeout(slot.timeout);
  return new Promise(resolve=>{
    slot.resolve=resolve;
    slot.timeout=setTimeout(slot.close,55000);
    slot.child.stdin.write(JSON.stringify(plan)+'\n');
  });
}
module.exports={catalog,install,download,voice,dispose};
