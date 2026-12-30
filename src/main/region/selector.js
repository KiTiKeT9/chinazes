'use strict';
const byId=id=>document.getElementById(id);
const stage=byId('stage'), box=byId('box'), measure=byId('measure');
const tools=byId('tools'), guide=byId('guide');
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
let frameSize, selection, drag, settled=false;
const min=12;

function finish(action) {
  if (settled || (action && (!selection || drag))) return;
  settled=true;
  const {x,y,w,h}=selection || {};
  window.region.finish(action ? {x:x/innerWidth,y:y/innerHeight,w:w/innerWidth,h:h/innerHeight} : null,action);
}

function paint(rect) {
  selection=rect;
  box.hidden=!rect;
  guide.hidden=!!rect || !!drag;
  tools.hidden=!rect || !!drag;
  if (!rect) return;
  const {x,y,w,h}=rect;
  box.style.left=x+'px';
  box.style.top=y+'px';
  box.style.width=w+'px';
  box.style.height=h+'px';
  const width=Math.round((x+w)*frameSize.width/innerWidth)-Math.round(x*frameSize.width/innerWidth);
  const height=Math.round((y+h)*frameSize.height/innerHeight)-Math.round(y*frameSize.height/innerHeight);
  measure.textContent=width+' × '+height;
  measure.style.left=clamp(x,6,innerWidth-measure.offsetWidth-6)+'px';
  measure.style.top=(y>=38?y-34:y+8)+'px';
  if (!tools.hidden) {
    const th=tools.offsetHeight;
    const top=y+h+15+th<=innerHeight-8 ? y+h+15 : y>th+24 ? y-th-15 : innerHeight-th-12;
    tools.style.left=clamp(x+(w-tools.offsetWidth)/2,10,innerWidth-tools.offsetWidth-10)+'px';
    tools.style.top=top+'px';
  }
}

function update(e) {
  if (!drag || e.pointerId!==drag.id) return;
  const {start,ax,ay,move}=drag;
  const px=clamp(e.clientX,0,innerWidth), py=clamp(e.clientY,0,innerHeight);
  if (move) {
    return paint({...start,x:clamp(start.x+px-ax,0,innerWidth-start.w),y:clamp(start.y+py-ay,0,innerHeight-start.h)});
  }
  paint({x:Math.min(ax,px),y:Math.min(ay,py),w:Math.abs(px-ax),h:Math.abs(py-ay)});
}
stage.onpointerdown=e=>{
  if (drag || !e.isPrimary || e.button!==0 || !frameSize) return;
  stage.focus();
  stage.setPointerCapture(e.pointerId);
  const edge=e.target.classList;
  const resizing=edge.contains('corner');
  drag={id:e.pointerId,start:selection,move:e.target===box,ax:e.clientX,ay:e.clientY};
  if (resizing) {
    drag.ax=selection.x+(edge.contains('nw')||edge.contains('sw')?selection.w:0);
    drag.ay=selection.y+(edge.contains('nw')||edge.contains('ne')?selection.h:0);
  }
  update(e);
};
stage.onpointermove=update;
stage.onpointerup=e=>{
  if (!drag || e.pointerId!==drag.id) return;
  update(e);
  const previous=drag.start;
  drag=null;
  paint(selection.w>=min && selection.h>=min ? selection : previous);
};
stage.onlostpointercapture=()=>{
  if (!drag) return;
  const previous=drag.start;
  drag=null;
  paint(previous);
};
document.onkeydown=e=>{
  if (e.key==='Escape') return finish();
  if (drag || !frameSize || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code==='KeyT' && selection) return finish('translate');
  if (e.target.closest('button')) return;
  if (e.key==='Enter' && selection) return finish('explain');
  if (e.code==='Space' && !selection) {
    e.preventDefault();
    return paint({x:Math.floor(innerWidth/4),y:Math.floor(innerHeight/4),w:Math.floor(innerWidth/2),h:Math.floor(innerHeight/2)});
  }
  const step=e.repeat?8:1;
  const shift={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
  if (!selection || !shift) return;
  e.preventDefault();
  const {x,y,w,h}=selection, [dx,dy]=shift;
  paint(e.shiftKey ? {x,y,w:clamp(w+dx,min,innerWidth-x),h:clamp(h+dy,min,innerHeight-y)}
    : {x:clamp(x+dx,0,innerWidth-w),y:clamp(y+dy,0,innerHeight-h),w,h});
};
byId('explain').onclick=()=>finish('explain');
byId('translate').onclick=()=>finish('translate');
byId('reset').onclick=()=>{paint(null);stage.focus();};
for (const el of document.querySelectorAll('.close')) el.onclick=()=>finish();
window.region.frame().then(async data=>{
  if (!data) return finish();
  const shot=byId('shot');
  frameSize=data.size;
  const url=URL.createObjectURL(new Blob([data.image],{type:'image/jpeg'}));
  shot.src=url;
  try {await shot.decode();} finally {URL.revokeObjectURL(url);}
  stage.focus();
  window.region.ready();
}).catch(()=>finish());
