import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ffmpeg from 'ffmpeg-static';
import { StreamType, AudioPlayerStatus, VoiceConnectionStatus, createAudioPlayer, NoSubscriberBehavior, entersState } from '@discordjs/voice';
import { VoiceSession } from '../src/player.js';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { youtubeURL, selectSource, parseVideo, resolveMedia, openAudio, titleOf } from '../src/sources.js';

const id = 'abcdefgh123';
const video = 'https://www.youtube.com/watch?v=' + id;
const live = 'https://www.youtube.com/@example/live';

test('canonical YouTube watch, Music, Shorts, live, channel, embeds and short links', () => {
  for (const url of [video, video + '&list=abc', 'youtu.be/' + id + '?t=12',
    'https://music.youtube.com/watch?v=' + id, 'https://m.youtube.com/shorts/' + id,
    'https://youtube.com/live/' + id, 'www.youtube.com/embed/' + id]) {
    assert.equal(youtubeURL(url), video);
  }
  assert.equal(youtubeURL(live + '?feature=share'), live);
  for (const url of ['file:///a', 'http://127.0.0.1/', '--config-location=x', 'youtube.com.evil.example/live/' + id,
    'https://youtube.com@other.invalid/watch?v=' + id, 'https://www.youtube.com:123/watch?v=' + id,
    'https://www.youtube.com/playlist?list=x', 'https://youtu.be/no', 'https://youtube.com/@%xx/live']) {
    assert.equal(youtubeURL(url), null);
  }
});

test('library selection is constrained to real files in the media directory', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'voice-library-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  for (const file of ['Река.mp3','Река два.wav','secret.txt','.private.mp3']) await writeFile(join(dir,file), '');
  assert.equal((await selectSource('РЕКА', null, dir)).path, join(dir,'Река.mp3'));
  assert.equal((await selectSource('два', null, dir)).title,'Река два.wav');
  await assert.rejects(selectSource('рек',null,dir), /Уточни/);
  for (const input of ['secret', 'private', '../Река.mp3', 'C:\\other.mp3', 'https://example.org/a.mp3', '']) {
    await assert.rejects(selectSource(input,null,dir));
  }
  assert.ok(!titleOf('@everyone <@123>').includes('@'));
});

test('attachments can only come from Discord and are size limited', async () => {
  const good = { name:'Voice.mp3', size:200, url:'https://cdn.discordapp.com/attachments/123/456/audio.mp3?ex=a' };
  assert.equal((await selectSource(null,good)).kind,'upload');
  for (const change of [{url:'https://cdn.discordapp.com.example.org/attachments/1/2/voice.mp3'},
    {size:51*1024*1024},{name:'setup.exe'},{url:'http://127.0.0.1/a.mp3'}]) {
    await assert.rejects(selectSource(null,{...good,...change}));
  }
  await assert.rejects(selectSource(video,good));
});

test('an uploaded MP3 is piped to Opus without writing it or allowing redirects', {timeout:9000}, async t=>{
  const bytes=execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i',
    'sine=frequency=400:duration=0.35','-f','mp3','pipe:1'],{windowsHide:true});
  const url='https://cdn.discordapp.com/attachments/12/34/sound.mp3';
  const source=await selectSource(null,{url,name:'sound.mp3',size:bytes.length});
  const controller=new AbortController();
  t.after(()=>controller.abort());
  t.mock.method(globalThis,'fetch',async (address,options)=>{
    assert.equal(address,url);
    assert.equal(options.redirect,'error');
    return new Response(bytes);
  });
  const errors=[];
  const audio=openAudio(source,{},controller.signal,err=>errors.push(err));
  let packets=0;
  for await (const frame of audio.playStream) if(frame.length>1) packets++;
  assert.deepEqual(errors,[]);
  assert.ok(packets>14);
});

test('resolve a live stream on demand, never pass a raw URL, token or playlist to yt-dlp', async () => {
  const source = await selectSource(live);
  const signal = new AbortController().signal;
  const result = await resolveMedia(source,signal,async (_,args,opts) => {
    assert.equal(args.at(-1),live);
    assert.ok(args.includes('--no-playlist') && args.includes('--no-live-from-start'));
    assert.ok(!('DISCORD_TOKEN' in opts.env));
    return {stdout:JSON.stringify({url:'https://manifest.googlevideo.com/live/example.m3u8',
      live_status:'is_live', title:'Test', duration:550})};
  });
  assert.equal(result.live,true);
  assert.equal(result.duration,null);
  assert.throws(()=>parseVideo({url:'https://googlevideo.com.invalid/x'}));
  assert.throws(()=>parseVideo({live_status:'is_upcoming'}),/не начался/);
  await assert.rejects(resolveMedia(source,signal,async()=>{throw {stderr:'Sign in to confirm'}}), /авторизац/);
});

test('real Discord player drains MP3, skips a missing file and plays the next WAV', {timeout:15000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'voice-player-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5}));
  for (const name of ['tone.mp3','tone.wav']) {
    execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=600:duration=0.6',join(dir,name)],{windowsHide:true});
  }
  const player=createAudioPlayer({behaviors:{noSubscriber:NoSubscriberBehavior.Play}});
  const connection=Object.assign(new EventEmitter(),{
    state:{status:VoiceConnectionStatus.Ready},subscribe(){},destroy(){},
  });
  const notices=[];
  const session=new VoiceSession({id:'voice',guild:{id:'guild'}},()=>{},{player,join:()=>connection});
  t.after(()=>session.close());
  for (const title of ['tone.mp3','missing.wav','tone.wav']) {
    session.enqueue({kind:'library',title,path:join(dir,title)},msg=>notices.push(msg));
  }
  await entersState(player,AudioPlayerStatus.Playing,4000);
  session.control('pause');
  assert.equal(player.state.status,AudioPlayerStatus.Paused);
  session.control('resume');
  const deadline=Date.now()+6500;
  while(session.current && Date.now()<deadline) await wait(25);
  assert.equal(session.current,null);
  assert.equal(notices.length,3,JSON.stringify(notices));
  assert.match(notices[0],/▶ tone.mp3/);
  assert.match(notices[1],/⚠️ missing.wav/);
  assert.match(notices[2],/▶ tone.wav/);
});

test('real FFmpeg encodes a local tone and a segmented HLS broadcast into 20ms Opus packets', {timeout:15000}, async t => {
  const dir = await mkdtemp(join(tmpdir(),'voice-codec-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [file, codec] of [['test.wav', ['-c:a','pcm_s16le']], ['live.m3u8',
    ['-c:a','aac','-f','hls','-hls_time','0.25','-hls_list_size','0']]]) {
    execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i',
      'sine=frequency=500:duration=1:sample_rate=48000',...codec,file],{cwd:dir,windowsHide:true});
    const controller = new AbortController();
    const errors = [];
    const resource = openAudio({kind:'library',path:join(dir,file)}, {}, controller.signal, err=>errors.push(err));
    try {
      let frames=0;
      for await (const packet of resource.playStream) {
        assert.ok(packet.length>2);
        frames++;
      }
      assert.deepEqual(errors,[]);
      assert.equal(resource.edges.at(-1).to.type,StreamType.Opus);
      assert.ok(frames>=49 && frames<=55, file+' frames: '+frames);
    } finally { controller.abort(); }
  }
});
