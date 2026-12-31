const fs = require('node:fs');
const path = require('node:path');

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo,x));
function placement(entry, displays, primary, fixed) {
  if (!entry || ![entry.dx,entry.dy,entry.width,entry.height].every(Number.isFinite)) return {};
  const display = displays.find(d=>String(d.id)===entry.display) || primary;
  const area=display.workArea;
  const width=fixed?.width ?? clamp(Math.round(entry.width),440,area.width);
  const height=fixed?.height ?? clamp(Math.round(entry.height),350,area.height);
  return {width,height,
    x:area.x + clamp(Math.round(entry.dx),0,area.width-width),
    y:area.y + clamp(Math.round(entry.dy),0,area.height-height)};
}

// Store display-relative positions in DIP so a changed monitor order or scale
// cannot strand a window off-screen. Only keep geometry, never page URLs.
function rememberPosition(key,fixed) {
  const {app,screen} = require('electron');
  const file=path.join(app.getPath('userData'),'window-positions.json');
  function read() {
    try {return JSON.parse(fs.readFileSync(file,'utf8')) || {};} catch {return {};}
  }
  const last=read()[key];
  return {
    bounds:placement(last,screen.getAllDisplays(),screen.getPrimaryDisplay(),fixed),
    maximized:last?.maximized,
    watch(win) {
      let timer;
      function save() {
        clearTimeout(timer);
        if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
        try {
          const rect=win.getNormalBounds();
          const display=screen.getDisplayMatching(win.getBounds());
          const entries=read();
          entries[key]={display:String(display.id), dx:rect.x-display.workArea.x,dy:rect.y-display.workArea.y,
            width:rect.width,height:rect.height,maximized:win.isMaximized()};
          fs.writeFileSync(file,JSON.stringify(entries));
        } catch {}
      }
      const later=()=>{clearTimeout(timer); timer=setTimeout(save,400);};
      for (const event of ['resize','move','maximize','unmaximize']) win.on(event,later);
      win.on('close',save);
      win.once('closed',()=>clearTimeout(timer));
    },
  };
}
module.exports={placement,rememberPosition};
