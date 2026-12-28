import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaKeys, playerCommand} from './src/main/player-keys.js';
import {gameApps, gameMix, applyProfile} from './src/renderer/game-profile.mjs';

test('media keys are opt-in, follow the live source and release only owned registrations', () => {
  const handlers = new Map(), players = new Map(), commands = [], states = [];
  const shortcuts = {
    register(key,handler) {
      if (key === 'MediaPreviousTrack') return false;
      assert.equal(handlers.has(key), false);
      handlers.set(key,handler);
      return true;
    },
    unregister(key) { assert.ok(handlers.delete(key)); },
  };
  const keys = mediaKeys(shortcuts, players, (w,c)=>commands.push([w,c.id,c.action]), status=>states.push(status));
  keys.update(true);
  assert.equal(handlers.size,0);
  players.set(1,{owner:1, activeId:'vk',sources:[{id:'vk',track:{paused:false}}]});
  players.set(2,{owner:2, activeId:'youtube',detached:true,sources:[{id:'youtube',track:{paused:true}}]});
  keys.update(false);
  assert.equal(handlers.size,0);
  keys.update(true);
  keys.update(true);
  handlers.get('MediaPlayPause')();
  keys.select({owner:2,id:'youtube'});
  handlers.get('MediaPlayPause')();
  players.delete(2);
  keys.update(true);
  handlers.get('MediaNextTrack')();
  assert.deepEqual(commands,[[1,'vk','pause'],[2,'youtube','play'],[1,'vk','next']]);
  players.clear();
  keys.update(true);
  assert.equal(handlers.size,0);
  assert.deepEqual(states,['busy','idle']);
});

test('overlay accepts only validated media actions and small queue queries', ()=>{
  const id='vk';
  for (const value of [-0.01, 1.01, Infinity, NaN, '0', null, undefined])
    assert.equal(playerCommand({id,action:'volume',value}),null);
  for (const value of [0,0.27,1])
    assert.deepEqual(playerCommand({id,action:'volume',value,owner:2}),{id,action:'volume',value});
  for (const data of [{action:'seek',time:-1},{action:'seek',time:Infinity},{action:'search'},{action:'choose',index:0.1},{action:'queue',page:null}])
    assert.equal(playerCommand({id,...data}),null);
  assert.deepEqual(playerCommand({id,action:'queue',page:0,query:'a'.repeat(200),target:'bar',url:'ignored'}),
    {id,action:'queue',page:0,query:'a'.repeat(80),target:'panel'});
  assert.deepEqual(playerCommand({id,action:'choose',index:42,title:'Track',artist:'Artist',owner:3}),
    {id,action:'choose',index:42,title:'Track',artist:'Artist'});
});

test('game tabs exclude removed, virtual and detached services, use up to four slots in order',()=>{
  const services = ['vk','discord','youtube','spotify','telegram','lolka'].map(id=>({id}));
  services.push({id:'virtual', virtual:true});
  assert.deepEqual(gameApps(['missing','vk','virtual','vk','discord','youtube','spotify','telegram','lolka'],
    services,new Map([['discord',true]])),['vk','youtube','spotify','telegram']);
  assert.deepEqual(gameApps(null,services),[]);
});

test('game mix overrides workspace levels but keeps mute, DND and original preferences intact',()=>{
  const prefs = {mixer:{vk:{volume:88,muted:false},youtube:{volume:45,muted:true},telegram:{volume:0,muted:false}}, dnd:false};
  const saved = structuredClone(prefs);
  const levels=gameMix({volumes:{vk:15,youtube:50,telegram:60,broken:150}}, {vk:{volume:28},discord:{volume:65}});
  const profile={quiet:true,levels,edits:{},name:'Lumina',temporary:true};
  const effective = applyProfile(prefs,profile);
  assert.equal(effective.gameMix,'Lumina');
  assert.equal(effective.dnd,true);
  assert.equal(effective.mixer.vk.volume,15);
  assert.equal(effective.mixer.youtube.muted,true);
  assert.equal(effective.mixer.telegram.muted,true);
  assert.equal(effective.mixer.discord.volume,65);
  assert.equal(effective.mixer.broken,undefined);
  profile.edits.vk = {volume:0,muted:true};
  assert.equal(applyProfile(prefs,profile).mixer.vk.volume,0);
  assert.deepEqual(applyProfile(prefs,null),saved);
  assert.equal(applyProfile({...prefs,dnd:true},{...profile,quiet:false}).dnd,true);
});

import {playIntent,controlTrack} from './src/renderer/components/playIntent.mjs';
import {placement} from './src/main/placement.js';
import {previous,downloadVerified} from './src/main/rollback.js';
import {journal} from './src/main/recovery.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Chez recognizes explicit music and game requests, ignores quotes and clamps seek',()=>{
  assert.equal(playIntent('Чез, поставь музыку на паузу!').action,'pause');
  assert.equal(playIntent('Что сейчас играет?').action,'status');
  assert.equal(playIntent('Во что я играю?').action,'game');
  assert.equal(playIntent('Подскажи по игре, где найти ключ?').action,'hint');
  assert.equal(playIntent('Напиши «Следующий трек».'),null);
  const sent=[];
  controlTrack(playIntent('перемотай на 30 секунд назад'),{duration:120,currentTime:8},(...args)=>sent.push(args));
  controlTrack(playIntent('следующий трек'),{},(...args)=>sent.push(args));
  assert.deepEqual(sent,[['seek',{time:0}],['next']]);
});

test('restore geometry on left-hand display and clamp on disconnect',()=>{
  const primary={id:1, workArea:{x:0,y:0,width:1280,height:720}};
  const other={id:2, workArea:{x:-2560,y:100,width:2560,height:1400}};
  const saved={display:'2',dx:100,dy:80,width:1440,height:810};
  assert.deepEqual(placement(saved,[other,primary],primary),{x:-2460,y:180,width:1440,height:810});
  assert.deepEqual(placement(saved,[primary],primary),{x:0,y:0,width:1280,height:720});
  assert.deepEqual(placement({},[primary],primary),{});
});

test('recovery journal stores only bounded, non-sensitive event metadata',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chinazes-events-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const log=journal(dir,'2.0.8');
  for(let i=0;i<30;i++)log.add('window','private-url');
  log.add('update','integrity');
  const persisted=journal(dir,'2.0.8');
  assert.equal(persisted.list().length,24);
  assert.equal(persisted.list()[0].reason,'integrity');
  assert.doesNotMatch(JSON.stringify(persisted.list()),/private-url/);
  persisted.clear();
  assert.equal(journal(dir,'2.0.8').list().length,0);
});

test('rollback pins an earlier stable release, rejects corrupt or partial files before installation',async t=>{
  assert.equal(previous('2.0.9').version,'2.0.8');
  assert.equal(previous('2.0.8').version,'2.0.7');
  assert.equal(previous('2.0.7'),undefined);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chinazes-verify-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const spec={version:'2.0.7',bytes:3,sha256:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
  const verify=body=>downloadVerified(spec,dir,async()=>new Response(body),()=>{});
  for (const bad of ['a','xyz','abcd'])await assert.rejects(verify(bad),/integrity/);
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal(await fs.readFile(await verify('abc'),'utf8'),'abc');
});

import {createRollback} from './src/main/rollback.js';
import vm from 'node:vm';
test('rollback requires consent and verified download, restores auto-update on launch failure',async t=>{
  // Isolate all native operations, including the installer and quit. No real downloads or programs.
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chinazes-rollback-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  let consent=false, auto=true, launches=0, quits=0, valid=false, success=false;
  const app={isPackaged:true,getVersion:()=>'2.0.9',getPath:()=>dir,quit:()=>{quits++;}};
  const dialog={showMessageBox:async()=>({response:consent ? 1 : 0})};
  const shell={openPath:async()=>{launches++;return success?'':'cancelled';}};
  const safe=vm.runInNewContext('('+createRollback.toString()+')',{
    require:key=>{assert.equal(key,'electron');return {app,dialog,shell};},
    fs,path,process:{platform:'win32'},previous,
    downloadVerified:async target=>{
      assert.equal(target.version,'2.0.8');
      if(!valid)throw Error('integrity');
      return path.join(dir,'mock.never-run');
    },
  });
  const api=safe({isDestroyed:()=>false,webContents:{send(){}}},{},v=>{auto=v;},()=>auto);
  assert.ok((await api.launch()).cancelled);
  consent=true;
  assert.match((await api.launch()).error,/Проверка/);
  assert.equal(launches,0);
  valid=true;
  assert.ok((await api.launch()).error);
  assert.equal(auto,true);
  assert.equal(quits,0);
  success=true;
  assert.ok((await api.launch()).ok);
  assert.equal(quits,1);
  assert.equal(auto,false);
});
