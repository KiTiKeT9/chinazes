// Standalone Dot settings preview without loading the user's regular profile.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { installChez } = require('./src/main/chez-desktop');
app.setPath('userData', path.join(app.getPath('appData'), 'Chinazes-Quick-Preview'));
let win;
installChez(() => win);
app.on('window-all-closed', () => app.quit());
app
  .whenReady()
  .then(async () => {
    win = new BrowserWindow({
      width: 470,
      height: 820,
      show: false,
      frame: false,
      transparent: true,
      webPreferences: {
        preload: path.resolve(__dirname, 'src/main/preload.js'),
        contextIsolation: true,
        sandbox: true,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    await win.loadFile(path.resolve(__dirname, 'dist/index.html'), {
      hash: 'chez',
      query: { portrait: '1' },
    });
    await win.webContents.executeJavaScript(`(async()=>{
    for(const name of ['Настройки','ChatGPT Dot','Локальный сервер','ngrok']){
      for(let i=0;i<30;i++){
        const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent===name);
        if(button){button.click();break;}
        await new Promise(resolve=>setTimeout(resolve,60));
      }
    }
  })()`);
    win.show();
    console.log(
      'ngrok settings visible:',
      await win.webContents.executeJavaScript("document.body.innerText.includes('Authtoken ngrok')"),
    );
  })
  .catch(() => app.exit(1));
