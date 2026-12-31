// Only the main renderer can request fullscreen. Preserve fullscreen that
// another feature had already entered before the player opened.
module.exports = function installPlayerWindow(win,options) {
  const page = win.webContents;
  const closeMini = require('./player-mini')(win,options);
  let owned = false;
  function release() {
    if (!owned || win.isDestroyed()) return;
    owned = false;
    win.setFullScreen(false);
  }
  page.ipc.on('window:player-fullscreen', (event, enabled) => {
    if (event.senderFrame !== page.mainFrame || typeof enabled !== 'boolean') return;
    if (!enabled) return release();
    if (!win.isFullScreen()) {
      owned = true;
      win.setFullScreen(true);
    }
  });
  win.on('leave-full-screen', () => {
    if (!owned) return;
    owned = false;
    if (!page.isDestroyed()) page.send('chez:player-restored');
  });
  page.on('did-start-navigation', (_, url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) {release();closeMini();}
  });
  page.on('render-process-gone', release);
  page.on('render-process-gone', closeMini);
  win.once('closed', closeMini);
};
