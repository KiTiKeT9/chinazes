// Isolated Electron test. No global keys, live desktop frames or external model calls.
const assert=require('node:assert/strict');
const {app,screen,desktopCapturer,globalShortcut,ipcMain,nativeImage}=require('electron');
const wait=require('node:timers/promises').setTimeout;
const fs=require('node:fs');
const path=require('node:path');
module.exports=async({win,run,click,check,capture,q,requests,ready,exists,fill,chez})=>{
  const key='Ctrl+Alt+R';
  const keys=new Map();
  let active=null, draws=0, lists=0;
  const noShow=()=>{};
  win.show=noShow;
  win.focus=noShow;
  const flush=async target=>{
    for(let i=0;i<3;i++) {
      target.webContents.invalidate();
      await target.webContents.capturePage();
      await wait(180);
    }
  };
  const register=(k,cb)=>{
    if(k==='Ctrl+Alt+T'||keys.has(k))return false;
    keys.set(k,cb);
    return true;
  };
  globalShortcut.register=register;
  globalShortcut.unregister=k=>keys.delete(k);
  assert.equal(globalShortcut.register,register);
  // Freeze a synthetic panel rendered by the test window, never the user's desktop.
  await run('(()=>{const el=document.createElement("section");el.id="sample";el.style.cssText="position:fixed;inset:0;z-index:999999;background:linear-gradient(130deg,#142137,#433452);display:grid;place-items:center;color:#fff;font:500 22px Segoe UI";el.innerHTML='+
    JSON.stringify('<div style="width:54%;border-radius:18px;border:1px solid #fff3;padding:34px;background:#1a2138"><small style="font-size:14px;color:#90d3d9">STORAGE</small><h2 style="margin:10px 0">Download paused</h2>Free up 2 GB of disk space to continue.</div>')+
    ';document.body.appendChild(el)})()');
  await flush(win);
  const frame=(await win.webContents.capturePage()).resize({width:1600,height:1000});
  assert.equal(frame.isEmpty(),false);
  await run('document.querySelector("#sample").remove()');
  const getSources=async opts=>{
    assert.deepEqual(opts.types,['screen']);
    draws++;
    const display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    return [{display_id:String(display.id),thumbnail:frame}];
  };
  desktopCapturer.getSources=getSources;
  assert.equal(desktopCapturer.getSources,getSources);
  ipcMain.removeHandler('ai:screen-list');
  ipcMain.handle('ai:screen-list',()=>{lists++;return [];});
  ipcMain.on('privacy:streamer',(_,enabled)=>{win.streamer=enabled;if(enabled)chez.suspendPrivateTools();});
  app.on('browser-window-created',(_,w)=>{
    w.setBounds=()=>w.setContentSize(1000,625);
    w.focus=noShow;
    w.show=()=>{active=w;};
    w.once('closed',()=>{if(active===w)active=null;});
    w.webContents.on('console-message',(_,level,message)=>{if(level>=2) console.log('Selector',message.slice(0,200));});
  });
  const poll=async (test,label)=>{
    for(let i=0;i<100;i++){if(test())return;await wait(65);}
    assert.fail(label);
  };
  const pick=()=>poll(()=>!!active,'Selector did not open');
  const input=code=>active.webContents.executeJavaScript(code);
  const move=async(type,x,y)=>{
    active.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1,
      modifiers:type==='mouseUp'?[]:['leftButtonDown']});
    await wait(70);
  };
  const drag=async(x,y,X,Y)=>{
    await move('mouseMove',x,y);
    await move('mouseDown',x,y);
    await move('mouseMove',X,Y);
    await move('mouseUp',X,Y);
  };
  const select=async name=>{
    await run('(()=>{const el='+q('.region-setting select')+';el.value='+JSON.stringify(name)+';el.dispatchEvent(new Event("change",{bubbles:true}))})()');
    await wait(150);
  };
  const close=()=>click('button[aria-label="Закрыть управление"]');
  await run('window.chinazes.ai.setConfig({provider:"openai",apiKey:"fake-test",model:"vision-fixture"})');
  assert.equal(keys.size,0);
  assert.equal(await run('window.chinazes.chez.regionKey("Alt+F4")'),false);
  await click('.cc-open');
  await click('[data-section=lab]');
  await exists('.region-setting select');
  await select('Ctrl+Alt+T');
  await exists('.region-setting [role=alert]');
  await select(key);
  assert.ok(keys.has(key));
  await capture('region-settings');
  await close();
  assert.equal(draws,0);
  console.log('PASS opt-in, occupied shortcut and registration');
  const cancel=keys.get(key)();
  await pick();
  active.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
  await cancel;
  assert.equal(active,null);
  assert.equal(requests.length,0);
  await check('!!'+q('.ai-chat-panel'),false);
  const pending=keys.get(key)();
  await pick();
  await keys.get(key)();
  assert.equal(draws,2);
  const [width,height]=await input('[innerWidth,innerHeight]');
  assert.ok(Math.abs(width-1000)<=1 && Math.abs(height-625)<=1);
  const dim=(start,end,source,display)=>Math.round(end*source/display)-Math.round(start*source/display);
  const selectedSize={width:dim(200,810,1600,width),height:dim(210,445,1000,height)};
  await drag(800,425,200,200);
  assert.equal(await input('document.querySelector("#measure").textContent'),dim(200,800,1600,width)+' × '+dim(200,425,1000,height));
  await drag(450,240,450,250);
  assert.equal(await input('document.querySelector("#box").style.top'),'210px');
  await drag(800,435,810,445);
  assert.equal(await input('document.querySelector("#measure").textContent'),selectedSize.width+' × '+selectedSize.height);
  if (process.env.CHINAZES_CAPTURE) {
    await flush(active);
    fs.writeFileSync(path.join(app.getPath('temp'),'hub-region-selector.png'),(await active.webContents.capturePage()).toPNG());
  }
  const pos=await input('document.querySelector("#translate").getBoundingClientRect().toJSON()');
  assert.ok(pos.height>0 && pos.y+pos.height<=height);
  const tx=Math.round(pos.x+pos.width/2),ty=Math.round(pos.y+pos.height/2);
  await move('mouseMove',tx,ty);
  await move('mouseDown',tx,ty);
  await move('mouseUp',tx,ty);
  await pending;
  await exists('.region-review .wd-preview');
  assert.equal(lists,0);
  assert.equal(requests.length,0);
  await check('!!'+q('.wd-review input[type=checkbox]'),false);
  await check(q('.wd-review textarea')+'.value.startsWith("Переведи")',true);
  await check(q('.wd-review .as-primary')+'.textContent','Отправить в облако');
  await flush(win);
  await capture('region-preview');
  await click('.wd-review .as-primary');
  await ready();
  assert.equal(requests.length,1);
  assert.equal(requests[0].model,'vision-fixture');
  assert.equal(requests[0].messages.length,2);
  const parts=requests[0].messages[1].content;
  assert.equal(parts.length,2);
  assert.match(parts[0].text,/Переведи/);
  const image=nativeImage.createFromDataURL(parts[1].image_url.url);
  assert.deepEqual(image.getSize(),selectedSize);
  console.log('PASS Escape, reverse drag, move and resize, preview before request, one cropped attachment');
  await fill('.ai-chat-textarea','Черновик');
  await click('.wd-screen');
  await exists('.region-pick');
  await click('.region-pick');
  await click('.region-pick');
  await wait(1100);
  assert.equal(draws,2);
  await click('.region-pick');
  await pick();
  await input('document.querySelector("#stage").dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,code:"Space"}))');
  await input('document.querySelector("#explain").click()').catch(()=>{});
  await exists('.region-review .wd-preview');
  await check(q('.wd-review textarea')+'.value.includes("объясни")',true);
  await click('.region-modes button:last-child');
  await check(q('.wd-review textarea')+'.value.startsWith("Переведи")',true);
  await click('.wd-review .as-tools button:last-child');
  await ready();
  await check(q('.ai-chat-textarea')+'.value','Черновик');
  await click('[aria-label="Закрыть чат"]');
  await wait(450);
  assert.equal(requests.length,1);
  console.log('PASS countdown, keyboard selection, prompt switch, cancel and retained draft');
  await win.reload();
  await wait(3800);
  await poll(()=>keys.has(key),'Binding not restored');
  await click('.cc-open');
  await click('.stream-setting input');
  await check('!!'+q('.stream-badge'),true);
  await poll(()=>!keys.has(key),'Key active in streamer mode');
  await close();
  await click('.stream-badge');
  await poll(()=>keys.has(key),'Key not restored after leaving streamer mode');
  await click('.cc-open');
  await click('[data-section=lab]');
  await select('');
  assert.ok(!keys.has(key));
  console.log('PASS persisted binding, streamer suspension and explicit unbind');
};
