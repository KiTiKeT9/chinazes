import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {clipQuery,rankClips,readClipResults} from './src/renderer/clip-search.mjs';

const track={title:'Лёд',artist:'Тест & Ветер',duration:180};
const clip={id:'fixture0001',title:'Тест & Ветер — Лед (официальный клип)',channel:'Тест & Ветер',duration:183};
test('clip query only includes the artist, song and music video qualifier',()=>{
  assert.equal(clipQuery({...track,url:'https://example.test/private',id:'vk'}),'Тест & Ветер Лёд клип');
  assert.equal(clipQuery({artist:'Example',title:'Clouds'}),'Example Clouds official music video');
  for(const title of ['', 'https://private.test','blob:123','file:///a'])assert.equal(clipQuery({...track,title}),'');
  assert.equal(clipQuery({...track,artist:null}),'');
});
test('video matching deduplicates, rejects variants and ignores unrelated material',()=>{
  const rejected=['Lyrics','karaoke','ремикс','песня cover','live','instrumental','official audio'].map(s=>({...clip,title:clip.title+' '+s}));
  const options=rankClips([...rejected,{...clip,title:'Ледокол (официальный клип)'},{...clip,id:'bad/video'},
    {...clip,title:'Лёд',channel:'Чужой канал'},{...clip,duration:410},clip,clip],track);
  assert.deepEqual(options.map(c=>[c.id,c.strong]),[[clip.id,true]]);
  assert.equal(rankClips([{...clip,duration:199}],track)[0].strong,false);
  assert.equal(rankClips([clip],{...track,duration:0})[0].strong,false);
});
test('ambiguous versions and regular videos require manual choice',()=>{
  const options=rankClips([clip,{...clip,id:'fixture0002'}],track);
  assert.equal(options.length,2);
  assert.equal(options[0].strong,false);
  assert.equal(rankClips([{...clip,title:'Лёд'}],track)[0].strong,false);
  assert.equal(rankClips([{...clip,title:'Лёд (official video)'}],track)[0].strong,true);
});
test('only a redirect to Google sign-in gets a login prompt',()=>{
  const read=(href,cards=[])=>runInNewContext('('+readClipResults.toString()+')("test")',{
    URL,URLSearchParams,location:new URL(href),
    document:{querySelector:()=>null,querySelectorAll:()=>cards},
  });
  assert.equal(read('https://accounts.google.com/ServiceLogin').phase,'login');
  assert.equal(read('https://consent.youtube.com/').phase,'confirm');
  assert.equal(read('https://www.youtube.com/results?search_query=other').phase,'redirect');
  assert.equal(read('https://www.youtube.com/').phase,'redirect');
  const pending=read('https://www.youtube.com/results?search_query=test',[{closest:()=>null,querySelector:()=>null}]);
  assert.equal(pending.phase,'pending');
  assert.equal(pending.cards,1);
});
