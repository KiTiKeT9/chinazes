const path = require('node:path');
const fs = require('node:fs');
const {spawn,execFile} = require('node:child_process');

function gpuSensor() {
  // Read only NVML telemetry. No driver tuning or privileged service.
  const nv = require('koffi').load(path.join(process.env.SystemRoot,'System32','nvml.dll'));
  const init = nv.func('int nvmlInit_v2()');
  const end = nv.func('int nvmlShutdown()');
  const device = nv.func('int nvmlDeviceGetHandleByIndex_v2(uint32_t, _Out_ uintptr_t *)');
  const utilization = nv.func('int nvmlDeviceGetUtilizationRates(uintptr_t, void*)');
  const temp = nv.func('int nvmlDeviceGetTemperature(uintptr_t, uint32_t, void*)');
  const memory = nv.func('int nvmlDeviceGetMemoryInfo(uintptr_t, void*)');
  const handle = [0];
  if (init()) throw Error('NVML');
  if (device(0,handle)) { end(); throw Error('GPU'); }
  const h=handle[0];
  return {
    close:end,
    sample(){
      const load=Buffer.alloc(8), degrees=Buffer.alloc(4), bytes=Buffer.alloc(24);
      const hasMemory=memory(h,bytes)===0;
      const mb = offset=>Math.round(Number(bytes.readBigUInt64LE(offset))/1048576);
      return {
        load:utilization(h,load)===0 ? load.readUInt32LE() : null,
        temp:temp(h,0,degrees)===0 ? degrees.readUInt32LE() : null,
        used:hasMemory ? mb(16) : null,
        total:hasMemory ? mb(0) : null,
      };
    },
  };
}

function frameCounter(pid) {
  let fields, pending='', last=0;
  const samples=new Map();
  function line(text) {
    const row=text.trim().split(',');
    if (row.includes('ProcessID')) {
      fields=['ProcessID','SwapChainAddress','MsBetweenPresents'].map(key=>row.indexOf(key));
      return;
    }
    if (!fields || +row[fields[0]]!==pid) return;
    const chain=row[fields[1]], ms=Number(row[fields[2]]);
    if (!(ms>0 && ms<2000)) return;
    const frames=samples.get(chain) || [];
    if (!frames.length && samples.size>=32) samples.delete(samples.keys().next().value);
    frames.push({at:Date.now(),ms});
    if (frames.length>360) frames.shift();
    samples.set(chain,frames);
    last=Date.now();
  }
  return {
    push(chunk) {
      const rows=(pending+chunk).split('\n');
      pending=rows.pop().slice(-4096);
      rows.forEach(line);
    },
    read() {
      const since=Date.now()-2000;
      if (last<since) return null;
      const frames=[...samples.values()].map(list=>list.filter(f=>f.at>=since)).sort((a,b)=>b.length-a.length)[0];
      if (!frames?.length) return null;
      const value=1000*frames.length / frames.reduce((sum,f)=>sum+f.ms,0);
      return value<3000 ? Math.round(value) : null;
    },
  };
}
function presentMonitor(pid) {
  const root=process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files';
  const exe=['NVIDIA Corporation/FrameViewSDK/bin/PresentMon_x64.exe','Intel/PresentMon/PresentMon.exe',
    'PresentMon/PresentMon.exe'].map(file=>path.join(root,file)).find(file=>fs.existsSync(file));
  if (!exe || !Number.isSafeInteger(pid) || pid<=0) return null;
  const counter=frameCounter(pid);
  const session='Chinazes-'+process.pid+'-'+pid+'-'+Date.now();
  const child=spawn(exe,['--process_id',String(pid),'--output_stdout','--v1_metrics','--no_console_stats',
    '--no_track_input','--no_track_gpu','--no_track_display','--session_name',session,'--terminate_on_proc_exit'],
    {windowsHide:true,stdio:['ignore','pipe','ignore']});
  let done=false;
  child.on('error',()=>{done=true;});
  child.on('exit',()=>{done=true;});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',counter.push);
  return {
    read:()=>done?null:counter.read(),
    reason:()=>done?'PresentMon не запустился или недоступен.':'Жду кадры игры от PresentMon.',
    close(){
      if (done) return;
      // Target our private trace by name. Never stop another program's trace.
      execFile(exe,['--session_name',session,'--terminate_existing_session'],
        {windowsHide:true,timeout:3000},()=>{if(!done)child.kill();});
    },
  };
}

function performanceStats() {
  let samples=0, total=0, peak=null;
  return {add({fps,temp}) {
    if (Number.isFinite(fps)) {samples++;total+=fps;}
    if (Number.isFinite(temp)) peak=Math.max(peak || 0,temp);
    return {average:samples?Math.round(total/samples):null, peak};
  }};
}
module.exports={gpuSensor,frameCounter,presentMonitor,performanceStats};
