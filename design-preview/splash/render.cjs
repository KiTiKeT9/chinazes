const fs = require('node:fs');
const path = require('node:path');
const wait = require('node:timers/promises').setTimeout;
module.exports = async function preview({win, run, markup}) {
  if (!markup) throw Error('Animations disabled');
  const html = `<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8">
<title>Chinazes · Превью запуска</title>
<link rel="icon" href="../../src/renderer/chinazes.png">
<link rel="stylesheet" href="../../src/renderer/components/splash.css">
<style>
body { margin: 0; background: #150910; user-select: none; cursor: pointer }
.again { height: 100vh; display: grid; place-items: center; color: #ffb5a2; font: 600 18px 'Segoe UI', sans-serif }
</style></head>
<body title="Нажми, чтобы повторить анимацию">
<div class="again">Нажми, чтобы повторить заставку</div>
${markup}
<script>
function replay() {
  const scene = document.querySelector('.splash');
  scene.replaceWith(scene.cloneNode(true));
}
document.addEventListener('click', replay);
document.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') replay() });
</script></body></html>`;
  const page=path.join(__dirname, 'preview.html');
  fs.writeFileSync(page,html);
  await win.loadFile(page);
  for(const [w,h,file,t] of [[1440,810,'launch',880],[1720,720,'wide',880],[1000,640,'first-run',880],[1152,720,'blink',638]]) {
    win.setContentSize(w,h);
    await run(`replay();
      if(${file==='first-run'}) document.querySelector('.splash__status').textContent = 'Готовим первый запуск';
      else document.querySelector('.splash__status').textContent = 'Открываем рабочее пространство';
      document.querySelector('.splash').getAnimations({subtree:true}).forEach(a => {
        a.pause(); a.currentTime = ${t};
      })`);
    await win.webContents.capturePage();
    await wait(210);
    const shot=await win.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname,file+'.png'),shot.toPNG());
  }
}
