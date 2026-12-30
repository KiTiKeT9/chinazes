import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog, fetchCatalog} from './src/renderer/components/community.mjs';
import {arrangeWidgets, editBox, readLayout, validBox, names} from './src/renderer/components/widgetCanvas.mjs';

const scenes=['dusk','polar','dawn','plain','city'];
const bundle=JSON.parse(readFileSync(new URL('./community/themes.json',import.meta.url)));
test('community presets accept bundled scenes only and strip unrelated keys',()=>{
  const items=catalog(bundle,scenes);
  assert.deepEqual(new Set(items.map(item=>item.effect)),new Set(['stars','flakes','rain','petals']));
  const wrap=fields=>({...bundle,themes:[{...items[0],...fields}]});
  assert.deepEqual(catalog(wrap({url:'https://test.invalid/',html:'...'}),scenes),[items[0]]);
  for(const field of [{name:''},{author:'<test>'},{speed:210},{opacity:2},{icons:'constructor'},
    {effect:'__proto__'},{scene:'desktop'},{accent:'url()'},{density:'50'},{radius:null}]){
    assert.throws(()=>catalog(wrap(field),scenes));
  }
  assert.throws(()=>catalog({...bundle,themes:[items[0],items[0]]},scenes));
});

test('theme fetch rejects oversized, malformed or unavailable galleries',async t=>{
  let reply=Response.json(bundle);
  t.mock.method(globalThis,'fetch',async()=>reply);
  assert.deepEqual(await fetchCatalog(scenes),bundle.themes);
  for(const response of [new Response(' '.repeat(65537)),new Response('malformed'),new Response(null,{status:404})]){
    reply=response;
    await assert.rejects(fetchCatalog(scenes));
  }
});

const ids=Object.keys(names);
const item={x:.25,y:40,w:.5,h:200};
test('collisions reflow without overlap or changing the saved positions',()=>{
  const boxes=Object.fromEntries(ids.map(id=>[id,{...item}]));
  for(const width of [122,340,779,1800,3456]){
    const arranged=arrangeWidgets(ids,boxes,width,'note');
    assert.equal(arranged.note.y,40);
    for(const id of ids){
      const a=arranged[id];
      assert.ok(a.x>=0 && a.x+a.w<=width);
      for(const other of ids.filter(next=>next!==id)){
        const b=arranged[other];
        assert.ok(a.y+a.h<=b.y || b.y+b.h<=a.y);
      }
      assert.deepEqual(boxes[id],item);
    }
  }
});

test('move and resize respect boundaries and size limits',()=>{
  const box=arrangeWidgets(['clock'],{clock:item},800).clock;
  assert.deepEqual(editBox(box,-2000,-10,false,800),{...item,x:0,y:30});
  assert.deepEqual(editBox(box,2000,1200,true,800),{...item,w:.75,h:560});
  assert.ok(validBox(editBox(box,-2000,-2000,true,800)));
  assert.deepEqual(arrangeWidgets(['clock'],{clock:{x:NaN}},480),arrangeWidgets(['clock'],{},480));
});

test('layout import keeps geometry only and rejects malformed or duplicated data',()=>{
  const input={format:'chinazes-layout-1',items:['note'],boxes:{note:item}};
  assert.deepEqual(readLayout({...input,boxes:{note:{...item,private:'...'}},text:'unrelated'}),input);
  for (const patch of [{items:['note','note']},{items:['constructor']},{items:['unknown']},
    {format:'other'},{boxes:{note:{...item,w:.9}}},{boxes:{note:{...item,y:-1}}}]){
    assert.throws(()=>readLayout({...input,...patch}));
  }
});
