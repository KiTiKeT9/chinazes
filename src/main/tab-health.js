const {execFile} = require('node:child_process');
const path = require('node:path');
function memory(info) {
  const total = Math.round(info.total / 1024);
  const free = Math.round(info.free / 1024);
  return {total, free, low: total > 0 && free < Math.min(2048, Math.max(512,total * 0.1))};
}

function problem(code) {
  if (code === -3 || !code) return null;
  if ([-105,-137,-803].includes(code)) return 'dns';
  if ([-130,-111,-127].includes(code)) return 'proxy';
  if (code === -106) return 'offline';
  if (code === -7 || code === -118) return 'timeout';
  if (code <= -200 && code >= -299 || code === -107) return 'tls';
  if (code === 401 || code === 403) return 'access';
  if (code === 429) return 'limit';
  if (code >= 500) return 'server';
  return code >= 400 || code < 0 ? 'page' : null;
}

function track(wc) {
  const status = {started:0, problem:null, downloads:0};
  wc.on('did-start-navigation',(_,url,inPage,main)=>{
    if (main && !inPage) {status.started = Date.now(); status.problem=null;}
  });
  wc.on('did-navigate',(_,url,code)=>{status.problem=problem(code);});
  wc.on('did-fail-load',(_,code,msg,url,main)=>{
    if (main && code!==-3) status.problem=problem(code);
  });
  wc.on('did-stop-loading',()=>{ status.started=0; });
  wc.on('render-process-gone',(_,details)=>{status.problem=details.reason==='oom'?'oom':'crash';});
  return status;
}

// Sum dedicated bytes over adapters for the same OS process. Absence of a
// process is not zero usage. Never divide the shared GPU process among tabs.
function decodeGPU(text) {
  const bytes = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d+) (\d+)$/.exec(line.trim());
    if (m) bytes.set(+m[1],(bytes.get(+m[1])||0)+Number(m[2]));
  }
  return new Map([...bytes].map(([pid,n])=>[pid,Math.ceil(n/1048576)]));
}
let sampled = 0, pending = false, values = new Map();
function videoMemory() {
  if (process.platform !== 'win32') return values;
  if (!pending && Date.now()-sampled>15000) {
    pending = true;
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const script = "Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Property Name,DedicatedUsage -ErrorAction Stop | ForEach-Object { if ($_.Name -match '^pid_(\\d+)_' -and $null -ne $_.DedicatedUsage) { $Matches[1] + ' ' + $_.DedicatedUsage } }";
    execFile(exe,['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:12000,maxBuffer:512*1024}, (err,out)=>{
        values = err ? new Map() : decodeGPU(out);
        pending = false;
        sampled = Date.now();
      });
  }
  return Date.now()-sampled>30000 ? new Map() : values;
}
module.exports = {memory,problem,track,decodeGPU,videoMemory};
