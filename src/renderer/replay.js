import {encodeReplay} from './replay.mjs';
let recorder;
const state = window.replay.state;
window.replay.onCommand(async command=>{
  if (command==='save') {
    try {
      const file = await recorder.save();
      state({bytes:new Uint8Array(await file.arrayBuffer())});
    } catch { state({empty:true}); }
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{
      chromeMediaSource:'desktop',chromeMediaSourceId:command.source,maxWidth:1280,maxHeight:720,maxFrameRate:24,
    }}});
    const track = stream.getVideoTracks()[0];
    recorder = await encodeReplay(track,command.seconds,elapsed=>state({elapsed}),()=>state({error:true}));
  } catch {
    stream?.getTracks().forEach(t=>t.stop());
    state({error:true});
  }
});
window.addEventListener('pagehide',()=>recorder?.stop());
