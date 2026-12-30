const assert = require('node:assert/strict');
const wait = require('node:timers/promises').setTimeout;

module.exports = async ({win,run,click,guest,check,capture,q,vk,asset,play}) => {
  const close=()=>click('button[aria-label="Закрыть управление"]');
  const get=key=>'JSON.parse(localStorage.getItem("chinazes:'+key+'"))';
  const has=(s,v=true)=>check('!!'+q(s),v,4600);
  const field=async(s,v)=>{
    await run('(()=>{const e='+q(s)+';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,'+
      JSON.stringify(v)+');for(const type of ["input","change"]) e.dispatchEvent(new Event(type,{bubbles:true}))})()');
    await wait(100);
  };
  const drag=async(s,dx,dy)=>{
    await run(q(s)+'.scrollIntoView({block:"center",behavior:"instant"})');
    await wait(100);
    const r=await run(q(s)+'.getBoundingClientRect().toJSON()');
    const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
    assert.ok(await run('document.elementFromPoint('+x+','+y+')?.closest('+JSON.stringify(s)+')!==null'),s);
    const send=(type,a,b)=>win.webContents.sendInputEvent({type,x:x+a,y:y+b,button:'left',clickCount:1,
      modifiers:type==='mouseUp'?[]:['leftButtonDown']});
    send('mouseMove',0,0);
    await wait(80);
    send('mouseDown',0,0);
    await wait(80);
    send('mouseMove',dx,dy);
    await wait(90);
    send('mouseUp',dx,dy);
    await wait(200);
  };
  await click('[aria-label=VK]');
  await check(q(vk)+'.isLoading()',false);
  await guest(vk,'document.querySelector("textarea").value="draft"');
  await guest(vk,play);
  const id=await run(q(vk)+'.getWebContentsId()');
  await click('.cc-open');
  await has('.stream-setting input');
  await capture('stream-setting');
  await click('.stream-setting input');
  await has('.stream-cover');
  await close();
  await check('getComputedStyle('+q('[data-slot=vk] .pane__body')+').visibility','hidden');
  await check(get('hub-v1')+'.dnd',false);
  const position=await guest(vk,'document.querySelector("video").currentTime');
  await wait(300);
  assert.ok(await guest(vk,'document.querySelector("video").currentTime') > position);
  await run('window.dispatchEvent(new CustomEvent("chinazes-notification",{detail:{serviceId:"vk",payload:{title:"test",body:"private"}}}))');
  await capture('stream');
  await click('.stream-badge');
  await has('.stream-cover',false);
  await has('.notif-bell__badge',false);
  assert.equal(await run(q(vk)+'.getWebContentsId()'),id);
  assert.equal(await guest(vk,'document.querySelector("textarea").value'),'draft');
  console.log('PASS privacy cover, prior DND, notification suppression, unchanged VK guest, playback and draft');
  await click('.cc-open');
  await click('[data-section=style]');
  await click('.cc-chips button:nth-child(4)');
  await has('.community-stage');
  await capture('community');
  const data=require('./community/themes.json');
  data.themes[0].name='Обновлённая тема';
  await run('window.realFetch=window.fetch;window.fetch=(url,options)=>url.endsWith("/community/themes.json")?Promise.resolve(Response.json('+
    JSON.stringify(data)+')):window.realFetch(url,options);void 0');
  await click('.theme-community .cc-line button');
  await check(q('.community-stage h2')+'.textContent',data.themes[0].name);
  await run('window.fetch=window.realFetch;void 0');
  await click('.community-stage button');
  await check(get('palette')+'.effect','stars');
  await check(get('appearance:v1')+'.scene','polar');
  await check(get('appearance:v1')+'.snowDensity',92);
  await field('[aria-label="Скорость эффекта"]',150);
  await field('[aria-label="Густота эффекта"]',73);
  await field('[aria-label="Анимация значков"]','pulse');
  await check(get('palette')+'.speed',150);
  await check(get('palette')+'.icons','pulse');
  await check(get('appearance:v1')+'.snowDensity',73);
  await run(q('.motion-studio')+'.scrollIntoView({block:"center",behavior:"instant"})');
  await capture('motion');
  await close();
  console.log('PASS bundled catalog, simulated GitHub refresh, theme application and motion controls');
  await click('.dock-home');
  await has('.dash-top');
  await click('.dash-top button:last-child');
  await click('.dash-edit button:last-of-type');
  await has('.widget-canvas');
  await capture('before-canvas');
  const clock='[data-widget=clock]', boxes=get('widget-size')+'.boxes?.clock';
  await drag(clock+' .wc-move',25,24);
  await check(boxes+'?.y',24);
  await drag(clock+' .wc-size',30,20);
  await check(boxes+'.h',188);
  await run(q(clock+' .wc-size')+'.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true,shiftKey:true}))');
  await check(boxes+'.h',189);
  await capture('canvas');
  await run('window.saveAnchor=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.layoutExport=fetch(this.href).then(r=>r.text())};void 0');
  await click('.wc-actions button:nth-child(2)');
  const exported=JSON.parse(await run('window.layoutExport'));
  await run('HTMLAnchorElement.prototype.click=window.saveAnchor;void 0');
  assert.deepEqual(Object.keys(exported).sort(),['boxes','format','items']);
  assert.deepEqual(Object.keys(exported.boxes.note).sort(),['h','w','x','y']);
  await click('.wc-actions button:first-child');
  await check(q(clock)+'.style.height','168px');
  await run('(()=>{const input='+q('.wc-actions input')+';const dt=new DataTransfer();dt.items.add(new File(['+
    JSON.stringify(JSON.stringify(exported))+'],"desk.json"));input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await check(boxes+'.h',189);
  console.log('PASS geometry-only export, reset and layout import');
  await click('.dash-top button:last-child');
  await win.loadFile(asset('dist/index.html'));
  await has('.dock-home');
  if (!(await run('!!'+q('.widget-canvas')))) await click('.dock-home');
  await check(q(clock)+'?.style.height','189px');
  await check(get('palette')+'.speed',150);
  await check(get('palette')+'.icons','pulse');
  win.setSize(780,640);
  await has('.splash',false);
  await wait(350);
  await check('document.querySelectorAll(".widget-canvas article").length',3);
  await check(q('.space-switch .hub-trigger')+'.getBoundingClientRect().right <= '+q('.cc-open')+'.getBoundingClientRect().left',true);
  await check('[...document.querySelectorAll(".widget-canvas article")].every(e=>e.offsetLeft+e.offsetWidth<=e.parentElement.clientWidth+1)',true);
  await capture('small');
  await click('.cc-open');
  await click('[data-section=style]');
  await click('.cc-chips button:nth-child(4)');
  await check(q('.community-stage h2')+'.textContent',data.themes[0].name);
  await check(q('.community-stage')+'.scrollWidth<='+q('.community-stage')+'.clientWidth+1',true);
  await capture('small-gallery');
  console.log('PASS pointer drag, resize, keyboard adjustment, persistence after restart');
  await electronResume(asset);
};

// Use Electron's own HTTP stack against an isolated loopback fixture.
async function electronResume(asset) {
  const {net,app}=require('electron');
  const fs=require('node:fs/promises');
  const path=require('node:path');
  const data=Buffer.alloc(50000,117);
  const sha512=require('node:crypto').createHash('sha512').update(data).digest('base64');
  const root=path.join(app.getPath('userData'),'download-test');
  const file=path.join(root,'pending','temp.exe');
  const part=path.join(root,'chinazes-resume',Buffer.from(sha512,'base64').toString('hex')+'.part');
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.mkdir(path.dirname(part),{recursive:true});
  await fs.writeFile(part,data.subarray(0,100));
  let range;
  const server=require('node:http').createServer((req,res)=>{
    range=req.headers.range;
    res.writeHead(206,{'Content-Length':49900,'Content-Range':'bytes 100-49999/50000'});
    res.end(data.subarray(100));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const executor={download(){throw Error('wrong executor')}};
    require(asset('src/main/resume.js')).installResume(executor,{
      fetch:(_,init)=>net.fetch('http://127.0.0.1:'+server.address().port+'/fixture',init),
    });
    await executor.download(new URL('https://github.com/KiTiKeT9/chinazes/releases/download/v2.0.14/Chinazes-Setup-2.0.14.exe'),file,{sha512});
    assert.equal(range,'bytes=100-');
    assert.deepEqual(await fs.readFile(file),data);
    console.log('PASS Electron HTTP 206 resumed installer with SHA512 on loopback');
  } finally {server.close();}
}
