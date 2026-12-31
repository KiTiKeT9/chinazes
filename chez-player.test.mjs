import test from 'node:test';
import assert from 'node:assert/strict';
import {musicItem,parseLyrics,lyricIndex} from './src/renderer/music.mjs';
import {lyricChoices,searchLyrics} from './src/renderer/lyrics-search.mjs';
import {libraryPages,catalogCommand,mergeRows} from './src/renderer/track-list.mjs';
import {changeLists,colors,hasTrack,restoreLists,interleave,recording,sameRecording} from './src/renderer/chez-playlists.mjs';
import {providers,accountsFor,bands,presets,settings,playableLink,youtubeId,relatedClip,clipTime,searchLink} from './src/renderer/chez-player.mjs';

const second='vk-acct-'+'a'.repeat(32);
test('combined search alternates accounts, matches title and artist in any order, and keeps the source row',()=>{
  const row={title:'Пятый этаж',artist:'Сёстры'};
  const a={id:'vk',rows:[row,{title:'Второй этаж',artist:'Сёстры'},{title:'Снег'}]};
  const b={id:'spotify',rows:[{title:'Море'}]}, c={id:second,rows:[row]};
  const items=interleave([a,b,c]);
  assert.deepEqual(items.map(i=>i.source.id),['vk','spotify',second,'vk','vk']);
  assert.equal(items[2].row,row);
  assert.deepEqual(interleave([a,b,c],' СЕСТРЫ   этаж пятый ').map(i=>i.source),[a,c]);
  assert.deepEqual(interleave([a,b,c],'нет такого'),[]);
  assert.deepEqual(interleave([]),[]);
});
test('local playlists retain account identity, ordering and color, reject duplicates and exclude webview data',()=>{
  const track={account:second,title:' Свет  ',artist:'Тест',duration:'3:42',url:'https://example.invalid/',token:'omit'};
  const lists=changeLists([],{type:'create',name:'  Дорога  ',color:colors[2],track});
  const {id}=lists[0];
  assert.deepEqual(lists[0],{id,name:'Дорога',color:colors[2],tracks:[{account:second,title:'Свет',artist:'Тест',duration:'3:42'}]});
  assert.throws(()=>changeLists(lists,{type:'create',name:'дорога'}),/занято/);
  assert.throws(()=>changeLists(lists,{type:'rename',id,name:'  '}),/название/);
  assert.throws(()=>changeLists(lists,{type:'add',id,track}),/уже/);
  assert.equal(hasTrack(lists[0],{...track,account:'vk'}),false);
  assert.equal(sameRecording(track,{...track,duration:'3:43'}),true);
  assert.equal(sameRecording(track,{...track,duration:'4:00'}),false);
  const two=changeLists(lists,{type:'add',id,track:{...track,account:'vk'}});
  const reordered=changeLists(two,{type:'move',id,index:1,to:0});
  assert.equal(two[0].tracks[0],reordered[0].tracks[1]);
  const renamed=changeLists(reordered,{type:'rename',id,name:'Свет',color:colors[1]});
  assert.equal(renamed[0].name,'Свет');
  const restored=restoreLists(JSON.parse(JSON.stringify(renamed)));
  assert.deepEqual(restored,renamed);
  assert.equal(changeLists(restored,{type:'remove',id,index:0})[0].tracks[0].account,second);
  assert.deepEqual(changeLists(restored,{type:'delete',id}),[]);
  assert.equal(lists[0].tracks.length,1);
});
test('malformed playlist data cannot introduce unknown services, URLs, duplicate ids or CSS',()=>{
  const row={account:'vk',title:'Свет',duration:'bad',url:'https://example.invalid/'};
  const p={name:'Дом',id:'1',color:'url(invalid)',tracks:[null,{},row,{...row,account:'vk-acct-bad'}]};
  assert.deepEqual(restoreLists([null,{},p,p]),[{name:'Дом',id:'1',color:colors[0],tracks:[{account:'vk',title:'Свет',artist:'',duration:''}]}]);
  assert.equal(recording(row,'discord'),null);
  assert.deepEqual(restoreLists('invalid'),[]);
});
test('lyrics search prefers synchronized matches to another recording or a plain file',()=>{
  const track={title:'Всё — тест',artist:'Пример',duration:37.6};
  const item={artistName:'ПРИМЕР',trackName:'Все тест',duration:38,plainLyrics:'Метка'};
  const choices=lyricChoices([null,{}, {...item,instrumental:true},item,
    {...item,duration:48,syncedLyrics:'[00:03.00]Другая версия'},
    {...item,artistName:'Другой',syncedLyrics:'[00:00.00]Другая запись'},
    {...item,syncedLyrics:'[00:01.50]Синхронизация'}],track);
  assert.equal(choices.length,4);
  assert.deepEqual(choices.map(i=>i.exact),[true,true,false,false]);
  assert.equal(choices[0].lines[0].time,1.5);
  assert.equal(choices[1].lines[0].time,null);
  assert.equal(lyricChoices([{...item,syncedLyrics:'not LRC'}],track)[0].synced,false);
  assert.equal(lyricChoices([item],{...track,artist:''})[0].exact,false);
});
test('lyrics search does not transmit links or session details and observes retry-after',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:429,headers:{'Retry-After':'120'}}));
  const query=(title)=>searchLyrics({title,artist:'Test',account:'private',url:'secret'},'2.3.0',new AbortController().signal);
  await assert.rejects(query('https://example.test/link'),/названия/);
  assert.equal(mock.mock.callCount(),0);
  await assert.rejects(query('Один & два'),/через 120/);
  await assert.rejects(query('Другой'),/временно занят/);
  assert.equal(mock.mock.callCount(),1);
  const [url,options]=mock.mock.calls[0].arguments;
  assert.equal(new URL(url).origin,'https://lrclib.net');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams),{track_name:'Один & два',artist_name:'Test'});
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.match(options.headers['X-User-Agent'],/Chinazes 2\.3\.0/);
});
test('library pages stay on the account service, with a separate route for playlists',async()=>{
  assert.equal(new URL(providers.find(p=>p.id==='vk').home).hostname,'vk.com');
  for (const provider of providers) {
    const [tracks,lists]=libraryPages[provider.id];
    assert.notEqual(tracks,lists);
    for (const url of [tracks,lists]) assert.equal(new URL(url).origin,new URL(provider.home).origin);
  }
  await assert.rejects(catalogCommand(null,'unknown','tracks'),/Неизвестный сервис/);
});
test('overlapping list batches keep the first scroll position and distinguish different versions',()=>{
  const first={title:'One',artist:'Test',duration:'1:02',index:1,position:0};
  const next={...first,index:2,position:400};
  const longer={...first,duration:'3:10'};
  const merged=mergeRows([first],[{...first,position:350},next,longer]);
  assert.deepEqual(merged,[first,next,longer]);
});
const row={title:'Example',artist:'Test',kind:'audio',publicId:'-9_30'};
test('Chez Player shares only the configured service partitions',()=>{
  const all=[...providers.map(({id})=>({id,partition:'persist:'+id})),{id:second,partition:'persist:'+second},
    {id:'vk',partition:'persist:discord'},{id:'vk',custom:true,partition:'persist:vk'}];
  assert.deepEqual(accountsFor(all,'vk').map(s=>s.id),['vk',second]);
  assert.deepEqual(accountsFor(all,'youtube').map(s=>s.partition),['persist:youtube']);
  assert.deepEqual(accountsFor(all,'discord'),[]);
});
test('each preset covers all bands and invalid values cannot propagate to Web Audio',()=>{
  assert.equal(bands.length,9);
  for (const gains of Object.values(presets)) assert.deepEqual(settings({gains}).gains,gains);
  assert.deepEqual(settings({enabled:'true',gains:[30,-55,null,NaN,2.6]}),{enabled:false,gains:[9,-9,0,0,3,0,0,0,0]});
});
test('public links do not forward private queries or switch accounts',()=>{
  const item=musicItem(second,'VK',row,'https://m.vk.com/audio?secret=123');
  assert.equal(playableLink(item,'vk'),'');
  assert.equal(playableLink(item,second),'https://vk.com/audio-9_30');
  assert.equal(playableLink({...item,url:'https://other.test/audio-9_30'},second),'');
  for (const [id,url] of [['spotify','https://open.spotify.com/track/'+'a'.repeat(22)],['yamusic','https://music.yandex.ru/album/1/track/2'],['youtube','https://music.youtube.com/watch?v=fixture0001']]){
    const item=musicItem(id,id,row,url+(id==='youtube'?'&':'?')+'token=abc');
    assert.equal(playableLink(item,id),url);
    assert.equal(playableLink({...item,exact:false},id),'');
  }
  for(const {id,home} of providers){
    const u=new URL(searchLink(id,'test #2? &x=1'));
    assert.equal(u.origin,new URL(home).origin);
    assert.equal(u.hash,'');assert.equal(u.searchParams.has('x'),false);
  }
});
test('background video requires a valid YouTube URL or exact title and artist in the same account',()=>{
  for(const bad of ['http://youtu.be/fixture0001','https://youtube.com.invalid/watch?v=fixture0001','https://x@youtube.com/watch?v=fixture0001','https://youtu.be/short','javascript:alert(1)'])assert.equal(youtubeId(bad),'');
  const track=musicItem('youtube','YT',row,'https://music.youtube.com/watch?v=fixture0001&list=anything');
  assert.equal(relatedClip({...row,artist:'  TEST '},[track],'youtube'),'fixture0001');
  assert.equal(relatedClip({...row,artist:'another'},[track],'youtube'),'');
  assert.equal(relatedClip(row,[track],'youtube-acct-'+'a'.repeat(32)),'');
  assert.equal(relatedClip(row,[{...track,exact:false}],'youtube'),'');
  assert.equal(clipTime({paused:true,currentTime:2},0,5000),2);
  assert.equal(clipTime({currentTime:2,duration:3},0,5000),3);
});
test('plain text import is separate from synced lyrics',()=>{
  const plain=parseLyrics({plain:'One\r\n[00:01]Two'});
  assert.deepEqual(plain,[{time:null,value:'One'},{time:null,value:'[00:01]Two'}]);
  assert.equal(lyricIndex(plain,100),-1);
  assert.throws(()=>parseLyrics({plain:' '}));
  assert.throws(()=>parseLyrics('x\n'.repeat(3001),true));
});
