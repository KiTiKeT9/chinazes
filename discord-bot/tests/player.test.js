import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate as tick, setTimeout as wait } from 'node:timers/promises';
import { AudioPlayerStatus as Audio, VoiceConnectionStatus as Voice } from '@discordjs/voice';
import { ChannelType, Collection, GatewayIntentBits } from 'discord.js';
import { VoiceSession, maxQueue } from '../src/player.js';
import { Music, voiceChannel, musicCommands } from '../src/music.js';
import bot from '../src/bot.js';

function channel(id = 'v', guild = 's') {
  return { id, guild:{id:guild}, members:new Collection(), type:ChannelType.GuildVoice, permissionsFor:()=>({has:()=>true}) };
}

function connect() {
  const connection = new EventEmitter();
  connection.state = {status:Voice.Ready};
  connection.subscribe = () => {};
  connection.destroy = () => {connection.state.status=Voice.Destroyed; connection.emit(Voice.Destroyed);};
  return connection;
}

class FakePlayer extends EventEmitter {
  state = {status:Audio.Idle};
  set(status, resource = this.state.resource) {
    const old = this.state;
    this.state = {status,resource};
    this.emit(status, old, this.state);
  }
  play(resource) { this.set(Audio.Playing,resource); }
  stop() { if (this.state.status !== Audio.Idle) this.set(Audio.Idle,null); }
  pause() { this.set(Audio.Paused); return true; }
  unpause() { this.set(Audio.Playing); return true; }
}

function fixture(t, overrides = {}) {
  const plays=[], notices=[], opens=[];
  const player=new FakePlayer();
  const session = new VoiceSession(channel(), ()=>{}, {
    player, join:connect, retryDelay:1,
    resolve:async source=>{plays.push(source.title);return source;},
    open:(source,media,signal,fail)=>{
      const res={source,signal,fail,playStream:{readableEnded:true,readableLength:1}};
      opens.push(res);
      return res;
    }, ...overrides,
  });
  t.after(()=>session.close());
  const enqueue = (title, live=false)=>session.enqueue({title,live},msg=>notices.push(msg));
  return {session,plays,notices,opens,player,enqueue};
}

test('registers music and updates and deletes only the obsolete AIRI command',async ()=>{
  const registered=[], updated=[], deleted=[];
  const commands={
    fetch:async()=>new Collection([['1',{name:'airi',type:1,id:'1',description:'AIRI AI assistant commands'}],
      ['2',{name:'unrelated',type:1,id:'2'}]]),
    create:async command=>registered.push(command.name),
    edit:async id=>updated.push(id),
    delete:async id=>deleted.push(id),
  };
  const context={guildId:'s',client:{guilds:{cache:new Map([['s',{commands}]])}}};
  await bot.registerSlashCommands.call(context);
  assert.deepEqual(updated,[]);
  assert.deepEqual(deleted,['1']);
  assert.deepEqual(registered,[...musicCommands.map(command=>command.name),'updates']);
});

test('FIFO, pause, resume, skip, stale callback, stop and bounded queue',async t=>{
  const {session,player,plays,notices,opens,enqueue}=fixture(t);
  assert.equal(enqueue('first'),0);
  assert.equal(enqueue('second'),1);
  enqueue('third');
  await tick();
  assert.match(session.status(true),/1. second/);
  session.control('pause');
  assert.match(session.status(),/На паузе/);
  session.control('resume');
  assert.equal(notices.length,1);
  session.control('skip');
  await tick();
  assert.equal(opens[0].signal.aborted,true);
  opens[0].fail(new Error('late'));
  assert.deepEqual(plays,['first','second']);
  player.stop();
  await tick();
  assert.deepEqual(plays,['first','second','third']);
  for(let i=0;i<maxQueue;i++) enqueue('queued');
  assert.throws(()=>enqueue('overflow'),/заполнена/);
  session.control('stop');
  assert.equal(session.queue.length,0);
  assert.equal(opens.at(-1).signal.aborted,true);
  assert.equal(session.connection.state.status,Voice.Destroyed);
});

test('skip cancels unresolved media, bad entry advances exactly once',async t=>{
  let release;
  const {session,opens,enqueue,notices}=fixture(t,{
    resolve:async s=>{
      if (s.title==='slow') return new Promise(r=>{release=r;});
      if (s.title==='bad') throw Error('private diagnostic');
      return s;
    },
  });
  enqueue('slow');
  enqueue('bad');
  enqueue('ok');
  session.control('skip');
  release({title:'slow'});
  await tick();
  assert.deepEqual(opens.map(o=>o.source.title),['ok']);
  assert.equal(notices.length,2);
  assert.ok(!notices.join().includes('private diagnostic'));
});

test('live resume refreshes URLs, bounds retries and never starts archived replay',async t=>{
  const {session,opens,enqueue,plays}=fixture(t);
  enqueue('live',true);
  enqueue('after');
  await tick();
  session.control('pause');
  session.control('resume');
  await tick();
  assert.equal(opens[0].signal.aborted,true);
  for (let i=0;i<3;i++) {
    opens.at(-1).fail(Error('network'));
    await wait(20);
  }
  assert.deepEqual(plays,['live','live','live','live','after']);
  let calls=0;
  const other=fixture(t,{resolve:async s=>({...s,live:++calls===1})});
  other.enqueue('broadcast',true);
  await tick();
  other.opens[0].fail(Error());
  await wait(20);
  assert.equal(other.opens.length,1);
  assert.equal(other.session.current,null);
});

test('leave after idle or when no listener remains, cancel timeout on renewed activity',async t=>{
  const {session,player,enqueue}=fixture(t,{idle:25});
  enqueue('one');
  await tick();
  player.stop();
  enqueue('two');
  await wait(40);
  assert.equal(session.closed,false);
  session.checkListeners();
  await wait(40);
  assert.equal(session.closed,true);
  const other=fixture(t,{idle:15});
  other.enqueue('one');
  await tick();
  other.player.stop();
  await wait(40);
  assert.equal(other.session.closed,true);
});

test('slash commands use voice intent, guild separation, permissions, same channel and kick cleanup',async t=>{
  assert.ok(bot.client.options.intents.has(GatewayIntentBits.GuildVoiceStates));
  const music = new Music((ch,done)=>new VoiceSession(ch,done,{
    join:connect,player:new FakePlayer(),resolve:async s=>s,open:()=>({playStream:{readableEnded:true}}),
  }));
  const original=bot.music, previousGuild=bot.guildId;
  bot.guildId=undefined;
  bot.music=music;
  t.after(()=>{music.stop();bot.music=original;bot.guildId=previousGuild;});
  const state={channel:channel()};
  const replies=[];
  const request={
    guildId:'s',guild:{members:{me:{}},voiceStates:{cache:new Map([['u',state]])}},
    user:{id:'u'},inCachedGuild:()=>true,commandName:'play',deferred:true,
    options:{getString:()=> 'https://www.youtube.com/watch?v=abcdefgh123',getAttachment:()=>null},
    deferReply:async()=>{},editReply:async data=>replies.push(data.content),
    channel:{isSendable:()=>true,send:async()=>{}},
  };
  await bot.handleCommand(request);
  assert.equal(music.sessions.size,1);
  bot.guildId='s-only';
  await bot.handleCommand({...request,commandName:'stop'});
  assert.match(replies.at(-1),/не настроен/);
  bot.guildId=undefined;
  state.channel=channel('other');
  await bot.handleCommand({...request,commandName:'stop'});
  assert.match(replies.at(-1),/только из голосового/);
  state.channel=channel('voice-2','s2');
  await bot.handleCommand({...request,guildId:'s2'});
  assert.equal(music.sessions.size,2);
  music.voiceChanged({channelId:'v'},{id:'bot',channelId:null,guild:{id:'s'}},'bot');
  assert.equal(music.sessions.size,1);
  state.channel.permissionsFor=()=>({has:()=>false});
  assert.throws(()=>voiceChannel(request),/права/);
  state.channel=null;
  assert.throws(()=>voiceChannel(request),/зайди/);
});
