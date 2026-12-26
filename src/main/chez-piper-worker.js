// Isolate the native runtime from Electron's main process.
const path=require('node:path');
const {OfflineTts}=require('sherpa-onnx-node');
let previous,tts;
process.parentPort.on('message',({data:{dir,id,text,speed}})=>{
  try {
    if(previous!==dir){
      const vits={model:path.join(dir,'ru_RU-'+id+'-medium.onnx'), tokens:path.join(dir,'tokens.txt'),
        dataDir:path.join(dir,'espeak-ng-data')};
      tts=new OfflineTts({model:{vits,numThreads:3,debug:false,provider:'cpu'},maxNumSentences:1});
      previous=dir;
    }
    // Electron forbids the external ArrayBuffer that sherpa returns by default.
    const {samples,sampleRate}=tts.generate({text,sid:0,speed,enableExternalBuffer:false});
    if(!samples.length||!sampleRate) throw Error();
    const pcm=Buffer.allocUnsafe(samples.length*2);
    for(let i=0;i<samples.length;i++)pcm.writeInt16LE(Math.round(Math.min(1,Math.max(-1,samples[i]))*32767),i*2);
    process.parentPort.postMessage({pcm:pcm.toString('base64'),sampleRate,cues:[]});
  }catch{process.parentPort.postMessage(null);}
});
process.parentPort.postMessage({ready:true});
