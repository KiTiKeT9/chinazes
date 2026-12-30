const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cropRect, monitorSource, makeRegion}=require('./src/main/region/geometry.js');

test('crop uses actual source pixels on high DPI and rounds shared edges once',()=>{
  const size={width:3440,height:1440};
  assert.deepEqual(cropRect({x:.25,y:.1,w:.5,h:.6},size),{x:860,y:144,width:1720,height:864});
  const right=cropRect({x:1/3,w:2/3,y:0,h:1},{width:1366,height:768});
  assert.equal(right.width+right.x,1366);
  assert.deepEqual(cropRect({x:.5,w:.5,y:.5,h:.5},{width:1080,height:1920}),{x:540,y:960,width:540,height:960});
});

test('rejects invalid selection and never falls back to the full image',()=>{
  const area={x:0,y:0,h:.5,w:.5};
  const frame={getSize:()=>({width:1920,height:1080}),crop(){assert.fail('unexpected crop')}};
  for (const patch of [{x:-1},{x:NaN},{y:Infinity},{w:0},{h:.00001},{x:.51},{y:.6},{w:'0.3'}]) {
    assert.equal(makeRegion(frame,{...area,...patch},'explain'),null);
  }
  assert.equal(makeRegion(frame,area,'watch'),null);
});

test('only the crop is resized and encoded for the assistant',()=>{
  let called=0;
  const frame={
    getSize:()=>({width:7680,height:4320}),
    crop(area){
      assert.deepEqual(area,{x:1920,y:1080,width:3840,height:2160});
      return {resize(opts){
        assert.deepEqual(opts,{width:2048,quality:'best'});
        return {isEmpty:()=>false,toJPEG:()=>{called++;return Buffer.from('fragment');}};
      }};
    },
  };
  const result=makeRegion(frame,{x:.25,y:.25,w:.5,h:.5},'translate');
  assert.equal(called,1);
  assert.deepEqual(result,{action:'translate',label:'Область экрана · 3840 × 2160',
    image:'data:image/jpeg;base64,'+Buffer.from('fragment').toString('base64')});
});

test('monitor identity beats list order, no guessing across monitors',()=>{
  const displays=[{display_id:'77'},{display_id:'42'}];
  assert.equal(monitorSource({id:42},displays,false),displays[1]);
  assert.equal(monitorSource({id:1},displays,false),null);
  assert.equal(monitorSource({id:1},[{}],false),null);
  assert.equal(monitorSource({id:1},[displays[0]],true),null);
  const unnamed={display_id:''};
  assert.equal(monitorSource({id:77},[unnamed],true),unnamed);
});
