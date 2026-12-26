const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);
const {pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');

const packs={
  irina:['Ирина','1fc0f54e5e084fe287c07909f2f6e0ba6d857864cf800e3ab80286a4e8233008'],
  dmitri:['Дмитрий','c86d0803737de13d441923ff3b3f309482fab8d7af3ec85949942809eb9a3660'],
  ruslan:['Руслан','0690b1cad01f86e8db9ba988af24898bdc1af774e23cb2e46b9c730269b6fd83'],
  denis:['Денис','efa4c18e0b5e32b81d1b6df36b9d312831e5d545200e27848ef926a4cd930300'],
};
function pack(id){
  if(typeof id!=='string'||!Object.hasOwn(packs,id)) throw Error('Выбери голос Piper.');
  return 'vits-piper-ru_RU-'+id+'-medium';
}
function ready(dir,id){
  return ['tokens.txt','ru_RU-'+id+'-medium.onnx','espeak-ng-data/ru_dict'].every(name=>{
    const file=fs.statSync(path.join(dir,name),{throwIfNoEntry:false});
    return file?.isFile()&&file.size>0;
  });
}
function catalog(root){
  return Object.keys(packs).map(id=>({id,name:packs[id][0],installed:ready(path.join(root,pack(id)),id)}));
}
const downloads=new Map();
async function download(root,id,request=fetch){
  const name=pack(id);
  const target=path.join(root,name);
  if(ready(target,id))return;
  await fs.promises.mkdir(root,{recursive:true});
  const tmp=await fs.promises.mkdtemp(path.join(root,'fetch-'));
  try {
    const archive=path.join(tmp,'model.tar.bz2');
    const url='https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/'+name+'.tar.bz2';
    const res=await request(url,{signal:AbortSignal.timeout(180000)});
    if(!res.ok||!res.body) throw Error('Загрузка не удалась.');
    let bytes=0;
    const hash=createHash('sha256');
    await pipeline(res.body,new Transform({transform(buf,_,done){
      bytes+=buf.length;
      if(bytes>70000000) return done(Error('Неверный размер пакета.'));
      hash.update(buf);done(null,buf);
    }}),fs.createWriteStream(archive,{flags:'wx'}));
    if(hash.digest('hex')!==packs[id][1])throw Error('Не удалось проверить пакет.');
    const tar=path.join(process.env.SystemRoot,'System32','tar.exe');
    await exec(tar,['-xf',archive,'-C',tmp],{windowsHide:true,timeout:60000});
    const from=path.join(tmp,name);
    if(!ready(from,id))throw Error('Пакет голоса неполный.');
    if(fs.existsSync(target))await fs.promises.rename(target,path.join(tmp,'incomplete'));
    await fs.promises.rename(from,target);
  }catch{throw Error('Не удалось установить голос. Проверь подключение к GitHub и свободное место.');}
  finally{await fs.promises.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
}
function install(root,id){
  pack(id);
  if(!downloads.has(id))downloads.set(id,download(root,id).finally(()=>downloads.delete(id)));
  return downloads.get(id);
}

const workers=new Map();
function voice(sender,root,id,text,speed){
  const dir=path.join(root,pack(id));
  if(!ready(dir,id))return Promise.resolve(null);
  let slot=workers.get(sender);
  if(!slot){
    const worker=require('electron').utilityProcess.fork(path.join(__dirname,'chez-piper-worker.js'),[],
      {serviceName:'Chinazes · Piper',stdio:'ignore'});
    slot={worker};
    workers.set(sender,slot);
    const destroy=()=>dispose(sender);
    sender.once('destroyed',destroy);
    worker.on('exit',()=>{
      sender.removeListener('destroyed',destroy);
      clearTimeout(slot.timeout);
      if(workers.get(sender)===slot)workers.delete(sender);
      slot.resolve?.(null);
    });
    worker.on('message',data=>{
      if(workers.get(sender)!==slot)return;
      if(data?.ready){slot.ready=true;slot.send?.();slot.send=null;return;}
      clearTimeout(slot.timeout);
      slot.resolve?.(data);
      slot.resolve=null;
      slot.timeout=setTimeout(destroy,90000);
    });
  }
  clearTimeout(slot.timeout);
  return new Promise(resolve=>{
    slot.resolve=resolve;
    slot.timeout=setTimeout(()=>dispose(sender),45000);
    const send=()=>slot.worker.postMessage({dir,id,text,speed});
    if(slot.ready)send();else slot.send=send;
  });
}
function dispose(sender,onlyPending=false){
  const slot=workers.get(sender);
  if(!slot||onlyPending&&!slot.resolve)return;
  workers.delete(sender);
  clearTimeout(slot.timeout);
  slot.resolve?.(null);
  slot.worker.kill();
}
module.exports={catalog,install,voice,dispose,download};
