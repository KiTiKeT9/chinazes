const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { promisify } = require('node:util');
const wait = require('node:timers/promises').setTimeout;
const { sceneFile } = require('./desktop-wallpaper');

// Only send the control command to a running, signed Wallpaper Engine installation.
// Neither the renderer nor project.json supplies an executable or command line.
async function runningEngine() {
  const script = String.raw`[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
    $env:PSModulePath = "$PSHOME\Modules"
    foreach ($p in (Get-Process -Name wallpaper32,wallpaper64 -ErrorAction SilentlyContinue)) {
      if ($p.SessionId -ne (Get-Process -Id $PID).SessionId -or !$p.Path) { continue }
      $sig = Get-AuthenticodeSignature -LiteralPath $p.Path
      if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate.Subject -match 'CN=(Skutta Software GmbH|Kristjan Skutta),') {
        @{ exe=$p.Path; pid=$p.Id } | ConvertTo-Json -Compress
        break
      }
    }
    exit 0`;
  const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const { stdout } = await promisify(execFile)(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, timeout: 10000, maxBuffer: 16384,
  });
  const info = JSON.parse(stdout.trim() || 'null');
  if (!info || !/^[a-z]:\\.+\\wallpaper(32|64)\.exe$/i.test(info.exe) || !Number.isInteger(info.pid)) return null;
  return info;
}

function win32() {
  const lib = require('koffi').load('user32.dll');
  const find = lib.func('uintptr_t __stdcall FindWindowW(str16, str16)');
  const pid = lib.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t, void*)');
  const post = lib.func('int __stdcall PostMessageW(uintptr_t,uint32_t,uintptr_t,intptr_t)');
  const style = lib.func('int __stdcall GetWindowLongW(uintptr_t, int)');
  const set = lib.func('int __stdcall SetWindowLongW(uintptr_t, int, int)');
  const place = lib.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32_t)');
  const metric = lib.func('int __stdcall GetSystemMetrics(int)');
  return {
    right: Math.max(10000, metric(76) + metric(78) + 256),
    owned(session) {
      const h = Number(find('WPEOverlappedWallpaper', session.title));
      if (!h || (session.handle && session.handle !== h)) return 0;
      const data = Buffer.alloc(4);
      pid(h, data);
      return data.readUInt32LE() === session.pid ? h : 0;
    },
    prepare(h, width, height) {
      // No frame, taskbar entry, Alt+Tab or activation. Only this extra window is changed.
      set(h, -16, style(h, -16) & ~0xcf0000);
      set(h, -20, (style(h, -20) & ~0x40000) | 0x80 | 0x8000000);
      return place(h, 1, this.right, 100, width, height, 0x30);
    },
    close(h) {
      post(h, 0x10, 0, 0); // WM_CLOSE, never a global Wallpaper Engine stop command
    },
  };
}

function install(handle, getMain) {
  const { app } = require('electron');
  let native, current;
  function stop(session = current) {
    if (!session) return;
    if (session === current) current = null;
    if (session.pid) {
      const h = native.owned(session);
      if (h) native.close(h);
    }
  }
  app.on('before-quit', () => stop());
  const bound = new WeakSet();
  function watch(win) {
    if (bound.has(win)) return;
    bound.add(win);
    const reset = () => {
      if (current?.win === win) stop();
    };
    win.once('closed', reset);
    win.webContents.on('render-process-gone', reset);
    win.webContents.on('did-start-navigation', (_, url, sameDocument, main) => {
      if (main && !sameDocument) reset();
    });
  }
  async function open(session, request) {
    const engine = await runningEngine();
    if (!engine) throw Error('engine');
    const folder = path.dirname(engine.exe);
    const file = await sceneFile(path.join(folder, 'config.json'), request.index, request.version);
    if (!file) throw Error('selection');
    if (session !== current || session.win.isDestroyed()) return;
    native ||= win32();
    const [w, h] = session.win.getContentSize();
    const scale = Math.min(1920 / w, 1080 / h, 1);
    const width = Math.max(2, Math.round(w * scale / 2) * 2);
    const height = Math.max(2, Math.round(h * scale / 2) * 2);
    session.pid = engine.pid;
    // Positive coordinates outside the virtual display avoid a flash on the primary monitor.
    const args = ['-control', 'openWallpaper', '-file', file, '-playInWindow', session.title,
      '-width', String(width), '-height', String(height), '-x', String(native.right), '-y', '100', '-activate', '0'];
    const cmd = execFile(engine.exe, args, { cwd: folder, windowsHide: true, timeout: 8000 }, (err) => {
      if (err) session.failed = true;
    });
    cmd.unref();
    // If cancelled while the CLI is starting, still collect and close the late window.
    for (let i = 0; i < 100; i++) {
      const handle = native.owned(session);
      if (handle) {
        session.handle = handle;
        if (current !== session) return stop(session);
        if (!native.prepare(handle, width, height)) throw Error('window');
        return { source: 'window:' + handle + ':0' };
      }
      if (session.failed) break;
      await wait(i < 20 ? 25 : 100);
    }
    throw Error('timeout');
  }
  handle('wallpaper-live', async (request) => {
    const { key, action } = request || {};
    if (process.platform !== 'win32' || typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) return false;
    if (action === 'stop') {
      if (current?.key === key) stop();
      return true;
    }
    if (action === 'check') return current?.key === key && !!current.handle && !!native.owned(current);
    if (action !== 'start') return false;
    stop();
    const win = getMain();
    watch(win);
    const session = { key, win, title: 'Chinazes-' + randomUUID() };
    current = session;
    try {
      return await open(session, request);
    } catch (e) {
      stop(session);
      return { error: e.message === 'engine' ? 'Запусти Wallpaper Engine и повтори попытку.'
        : e.message === 'selection' ? 'Обнови фон, чтобы загрузить текущую сцену.'
        : 'Не удалось открыть сцену в Wallpaper Engine.' };
    }
  });
}
module.exports = { install };
