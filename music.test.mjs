import test from 'node:test';
import assert from 'node:assert/strict';
import {musicItem, listening, changeLibrary, emptyLibrary, parseLyrics, lyricIndex, lyricProgress, lyricDelay} from './src/renderer/music.mjs';

const state = {kind:'audio',title:'Название',artist:'Автор',hasMetadata:true,artwork:'https://test?secret'};
test('enhanced LRC word timings, repeated lines, and per-track adjustments',()=>{
  const lines=parseLyrics('[offset:250]\n[00:02][00:08]<00:02>A <00:03.50>B<00:04>');
  assert.equal(lines[0].value,'A B');
  assert.deepEqual(lines[0].parts.map(p=>p.time),[1.75,3.25,3.75]);
  assert.deepEqual(lines[1].parts.map(p=>p.time),[7.75,9.25,9.75]);
  assert.equal(lyricProgress(2,3,2.5),.5);
  assert.equal(lyricProgress(2,3,.1),0);
  assert.equal(lyricProgress(2,2,3),1);
  assert.equal(lyricDelay(32),10);
  assert.equal(lyricDelay(-.49),-.5);
  assert.equal(lyricDelay('bad'),0);
  assert.deepEqual(parseLyrics('[00:02]<00:05>A <00:03>B'),[{time:2,value:'A B'}]);
  assert.deepEqual(parseLyrics('[00:02]A <00:03>B',true),[{time:null,value:'[00:02]A <00:03>B'}]);
});
const vk = (publicId,id='vk') => musicItem(id,'VK',{...state,publicId},'https://m.vk.com/im?token=secret');
const youtube = url => musicItem('youtube','YouTube',{...state,kind:'video'},url);

test('public IDs only, no VK access keys, stream, artwork or private URL',()=>{
  assert.equal(vk('-12_345').url,'https://vk.com/audio-12_345');
  assert.equal(vk('12_345_key').exact,false);
  assert.equal(vk('12_345_key').url,'https://vk.com/audio');
  assert.doesNotMatch(JSON.stringify(vk('-12_345')), /secret|token|artwork/);
  assert.equal(musicItem('discord','Discord',state,'https://discord.com/channels/1'),null);
  assert.equal(musicItem('gmail','Gmail',state,'https://mail.google.com/'),null);
  assert.equal(musicItem('vk','VK',{...state,kind:'video'},'https://vk.com/im'),null);
  assert.equal(musicItem('custom','Site',state,'https://me:password@example.org/'),null);
  assert.equal(musicItem('custom','Site',state,'file:///Secret'),null);
  assert.equal(musicItem('custom','Site',state,'https://radio.example/stream?key=test').url,'https://radio.example/');
});
test('canonical video and album links drop session parameters',()=>{
  for (const url of ['https://m.youtube.com/watch?v=video123456&list=secret',
    'https://youtu.be/video123456?t=45','https://youtube.com/shorts/video123456?secret']) {
    assert.equal(youtube(url).url,'https://www.youtube.com/watch?v=video123456');
  }
  assert.equal(youtube('https://youtube.com/watch?v=file%3A').exact,false);
  assert.notEqual(youtube('https://youtu.be/video123456').key, youtube('https://youtu.be/video123457').key);
  const album = 'https://music.yandex.ru/album/126/track/32';
  const track = 'https://open.spotify.com/track/1234567890abcdefghijkl';
  for (const url of [album,track]) assert.equal(musicItem('test','Site',state,url+'?session=x').url,url);
  assert.equal(musicItem('spotify','Spotify',{...state,playerPath:new URL(track).pathname},'https://open.spotify.com/playlist/1').url,track);
  assert.equal(musicItem('yamusic','Ya',{...state,playerPath:'//fake.org/track/1'},album).exact,false);
  assert.notEqual(vk('1_2').key, vk('1_2','vk-acct-'+'c'.repeat(32)).key);
});
test('skip previews, pauses and stale updates, promote late public link once',()=>{
  const heard = listening(), item = vk('');
  assert.equal(heard(item,true,1),false);
  assert.equal(heard(item,false,1500),false);
  assert.equal(heard(item,true,20000),false);
  assert.equal(heard(item,true,48000),false);
  assert.equal(heard(item,true,52999),false);
  assert.equal(heard(item,true,53000),true);
  assert.equal(heard(item,true,54000),false);
  assert.equal(heard(vk('1_2'),true,55000),true);
  assert.equal(heard(vk('1_2'),true,56000),false);
  assert.equal(heard(null,false,56500),false);
  assert.equal(heard(item,true,57000),false);
});
test('history limits, clear, disabled log and independent favorites',()=>{
  let data=emptyLibrary;
  const doIt = (type,item,value)=>data=changeLibrary(data,{type,item,value,at:1});
  doIt('favorite',vk(''));
  for(let i=0;i<200;i++) doIt('listen',{...vk(''),key:String(i)});
  doIt('listen',vk('1_2'));
  doIt('listen',vk(''));
  assert.equal(data.history.length,150);
  assert.equal(data.history[0].exact,true);
  assert.equal(data.favorites[0].exact,true);
  doIt('remove',vk('1_2'));
  assert.equal(data.history.length,149);
  doIt('clear');
  doIt('record',null,false);
  doIt('listen',vk('1_2'));
  assert.equal(data.history.length,0);
  assert.equal(data.favorites.length,1);
  doIt('favorite',vk(''));
  assert.equal(data.favorites.length,0);
});
test('timed local text handles BOM, offsets, repeated timestamps, pauses and backward seeks',()=>{
  const lines=parseLyrics('\uFEFF[00:02.30][00:04.500]B\r\n[00:01.1]A\n[00:03]\n[offset:+100]');
  assert.deepEqual(lines.map(row=>row.time),[1,2.2,2.9,4.4]);
  assert.equal(lyricIndex(lines,0),-1);
  assert.equal(lyricIndex(lines,8),3);
  assert.equal(lyricIndex(lines,2.2),1);
  assert.equal(lyricIndex(lines,2.89),1);
  assert.equal(lines[lyricIndex(lines,3)].value,'');
  assert.throws(()=>parseLyrics('[00:78]X'));
  assert.throws(()=>parseLyrics('z'.repeat(262145)));
  assert.throws(()=>parseLyrics('[00:01]'.repeat(3001)+'X'));
});
