const path=require('node:path');
const fs=require('node:fs');
const names=['marina','jane','omazh','filipp','ermil','zahar'];
async function speechKit(text,voice,speed,key,signal,request=fetch){
  if(!names.includes(voice)||!key)throw Error('Проверь ключ SpeechKit и выбор голоса.');
  const res=await request('https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize',{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),
    headers:{Authorization:'Api-Key '+key,'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({lang:'ru-RU',format:'lpcm',sampleRateHertz:'48000',text,voice,speed:String(speed)})
  });
  if(!res.ok)throw Error('SpeechKit · HTTP '+res.status);
  const audio=Buffer.from(await res.arrayBuffer());
  if(!audio.length||audio.length%2||audio.length>12000000)throw Error('Некорректное аудио.');
  return {pcm:audio.toString('base64'),sampleRate:48000,cues:[]};
}
function keyFile(){
  return path.join(require('electron').app.getPath('userData'),'speechkit-key.bin');
}
function save(key){
  if(key===null){fs.rmSync(keyFile(),{force:true});return;}
  if(typeof key!=='string'||!/^[-\w.]{12,240}$/.test(key.trim()))throw Error('Проверь ключ сервисного аккаунта.');
  const {safeStorage}=require('electron');
  if(!safeStorage.isEncryptionAvailable()||(process.platform==='linux' && safeStorage.getSelectedStorageBackend?.()==='basic_text'))
    throw Error('Недоступно защищённое хранилище.');
  fs.writeFileSync(keyFile(),safeStorage.encryptString(key.trim()),{mode:0o600});
}
function read(){
  try{return require('electron').safeStorage.decryptString(fs.readFileSync(keyFile()));}catch{return '';}
}
module.exports={speechKit,save,read};
