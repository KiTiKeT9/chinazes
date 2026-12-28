const path = require('node:path').win32;
const fs = require('node:fs/promises');
const {execFile} = require('node:child_process');

const norm = file => typeof file==='string' && /^[a-z]:\\/i.test(file) ? path.normalize(file).toLowerCase() : '';
const launcher = /^(steam|steamwebhelper|epicgameslauncher|galaxyclient|ubisoftconnect|origin|eadesktop|battle\.net|cmd|explorer|rundll32|powershell|pwsh|wscript|cscript|chrome|msedge|firefox|electron|chinazes|update|unins\d*|crashreportclient|easyanticheat.*|.*launcher)\.exe$/i;
function targets(apps, prefs, readLink) {
  const games = [];
  for (const app of apps) {
    const steam = app.source==='steam' && /^\d+$/.test(app.steamAppId);
    if (!app.id || prefs[app.id]===false) continue;
    if (steam) {
      // Common Steam redists, tools and Wallpaper Engine are not game sessions.
      if (['228980','431960','250820','1070560','1391110','1628350'].includes(String(app.steamAppId)) && !prefs[app.id]) continue;
      const root = norm(app.installDir);
      games.push({id:app.id,name:app.name, steam:String(app.steamAppId),
        dir:root && root.includes('\\steamapps\\common\\') ? root+'\\' : ''});
    } else if (prefs[app.id]===true) {
      let exe = app.path;
      if (/\.lnk$/i.test(exe)) {
        try { exe = readLink(exe).target; } catch { continue; }
      }
      exe = norm(exe);
      if (exe && /\.exe$/i.test(exe) && !launcher.test(path.basename(exe)))
        games.push({id:app.id,name:app.name,exe});
    }
  }
  return games;
}

function matchGames(games, windows, running) {
  const result = [];
  for (const game of games) {
    const matches = windows.filter(w=>{
      const exe = norm(w.exe);
      if (!exe || launcher.test(path.basename(exe))) return false;
      return game.exe ? exe===game.exe : !!game.dir && exe.startsWith(game.dir);
    });
    if (!matches.length && !(game.steam && running.has(game.steam))) continue;
    // No recording if several windows could be the game.
    const window = matches.length===1 ? matches[0] : null;
    result.push({...game, window, focus:matches.some(w=>w.focus)});
  }
  return result.sort((a,b)=>Number(b.focus)-Number(a.focus));
}

function videoWindows() {
  const koffi = require('koffi');
  const user = koffi.load('user32.dll'), kernel = koffi.load('kernel32.dll');
  const top = user.func('uintptr_t __stdcall GetTopWindow(uintptr_t)');
  const next = user.func('uintptr_t __stdcall GetWindow(uintptr_t, uint32_t)');
  const visible = user.func('int __stdcall IsWindowVisible(uintptr_t)');
  const foreground = user.func('uintptr_t __stdcall GetForegroundWindow()');
  const pidOf = user.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t, void*)');
  const open = kernel.func('uintptr_t __stdcall OpenProcess(uint32_t, int, uint32_t)');
  const query = kernel.func('int __stdcall QueryFullProcessImageNameW(uintptr_t, uint32_t, void*, void*)');
  const close = kernel.func('int __stdcall CloseHandle(uintptr_t)');
  function file(pid) {
    // PROCESS_QUERY_LIMITED_INFORMATION. No memory access or injection.
    const h = open(0x1000,0,pid);
    if (!h) return '';
    try {
      const buf = Buffer.alloc(32768), length = Buffer.alloc(4);
      length.writeUInt32LE(buf.length/2);
      return query(h,0,buf,length) ? buf.toString('utf16le',0,length.readUInt32LE()*2) : '';
    } finally { close(h); }
  }
  function owner(hwnd) {
    const data = Buffer.alloc(4);
    pidOf(hwnd,data);
    return data.readUInt32LE();
  }
  return {
    valid(w) { return !!w && owner(w.hwnd)===w.pid && file(w.pid)===w.exe; },
    list() {
      const rows = [], seen = new Set(), paths = new Map(), front = Number(foreground());
      for (let h=Number(top(0)); h && !seen.has(h) && seen.size<4096; h=Number(next(h,2))) {
        seen.add(h);
        if (!visible(h) || next(h,4)) continue;
        const pid = owner(h);
        if (!pid || pid===process.pid) continue;
        if (!paths.has(pid)) paths.set(pid,file(pid));
        if (paths.get(pid)) rows.push({hwnd:h,pid,exe:paths.get(pid),focus:h===front});
      }
      return rows;
    },
  };
}

function steamRunning() {
  return new Promise(resolve=>{
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows','System32','reg.exe');
    execFile(exe,['query','HKCU\\Software\\Valve\\Steam\\Apps','/s','/v','Running','/reg:64'],
      {windowsHide:true,timeout:4500,maxBuffer:2*1024*1024}, (err,out)=>{
        const ids = new Set();
        for (const match of (out || '').matchAll(/\\Apps\\(\d+)\s+Running\s+REG_DWORD\s+0x1\b/gi)) ids.add(match[1]);
        resolve(err && err.killed ? null : ids);
      });
  });
}

function createWatcher({cache,readLink,started,ended,changed,windows=videoWindows(),steam=steamRunning}) {
  let prefs={}, external=false, active=null, known=[], found=null;
  let previous = new Set(), muted=new Set(), misses=0, revision=0, checking=false, refresh=true, proposed='';
  let stamp=0, tick, closed=false;
  async function check() {
    if (closed || checking || (!active && !external)) return;
    checking=true;
    const run = revision;
    try {
      const modified = await fs.stat(cache).then(s=>s.mtimeMs,()=>0);
      if (modified !== stamp || refresh) {
        const items = modified ? JSON.parse(await fs.readFile(cache,'utf8')).apps : [];
        if (closed || run!==revision) return;
        known=targets(items || [],prefs,readLink);
        stamp=modified;
        refresh=false;
      }
      const relevant = external ? known : known.filter(g=>g.id===active?.id);
      const running = relevant.some(g=>g.steam) ? await steam() : new Set();
      if (closed || run!==revision || !running) return;
      const playing = matchGames(relevant, relevant.length ? windows.list() : [], running);
      const current = playing.find(g=>g.id===active?.id);
      for (const id of muted) if (!playing.some(g=>g.id===id)) muted.delete(id);
      if (current) {
        misses=0;
        found=active.session;
        if (current.window?.hwnd !== tick?.hwnd || current.window?.pid !== tick?.pid || current.window?.exe!==tick?.exe) {
          tick=current.window;
          changed(tick);
        }
      } else if (active) {
        if (tick) {tick=null;changed(null);}
        if ((found===active.session || active.external) && ++misses===2) {
          ended(active);
          found=null;
        }
      }
      if (!active && external && !proposed) {
        const next = playing.find(g=>!muted.has(g.id) && (!previous.has(g.id) || g.focus)) ||
          playing.find(g=>!muted.has(g.id));
        if (next) {
          proposed=next.id;
          started(next);
        }
      }
      previous=new Set(playing.map(g=>g.id));
    } catch { /* Retry a transient read or a library update on the next poll. */ }
    finally { checking=false; }
  }
  const timer = setInterval(check,4000);
  timer.unref();
  return {
    sync(config) {
      if (active?.session!==config.active?.session) {
        if (active && previous.has(active.id)) muted.add(active.id);
        misses=0;
        found=null;
        tick=null;
        changed(null);
      }
      if (JSON.stringify(prefs)!==JSON.stringify(config.tracked)) refresh=true;
      prefs=config.tracked;
      external=config.external;
      active=config.active;
      proposed='';
      revision++;
      return check();
    },
    valid: w=>windows.valid(w),
    check,
    close(){closed=true; clearInterval(timer);},
  };
}
module.exports={targets,matchGames,videoWindows,steamRunning,createWatcher};
