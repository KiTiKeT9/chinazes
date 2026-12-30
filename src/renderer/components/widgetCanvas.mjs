const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const gap=12;
export const names={clock:'Часы',weather:'Погода',note:'Блокнот',player:'Плеер',recent:'Недавние'};
export const validBox = b=>b && [b.x,b.y,b.w,b.h].every(Number.isFinite) &&
  b.x>=0 && b.w>0 && b.x+b.w<=1.00001 && b.y>=0 && b.y<=2400 && b.h>=152 && b.h<=560;

// Width and x are fractions of the board. A narrow window reflows the board
// without writing those temporary positions back to the wider layout.
export function arrangeWidgets(ids, boxes, pixels, priority) {
  const width=Math.max(1,Math.floor(pixels));
  const cols=Math.min(3,Math.max(1,Math.floor((width+gap)/242)));
  const unit=Math.floor((width+gap)/cols);
  const placed={};
  const order=priority && ids.includes(priority)?[priority,...ids.filter(k=>k!==priority)]:ids;
  for (const id of order) {
    const b=boxes?.[id], i=ids.indexOf(id);
    const ok=validBox(b);
    const w=ok?Math.min(width,Math.max(190,Math.round(b.w*width))):unit-gap;
    const h=ok?Math.round(b.h):168;
    const x=ok?clamp(Math.round(b.x*width),0,width-w):(i%cols)*unit;
    let y=ok?Math.round(b.y):Math.floor(i/cols)*180;
    for(;;) {
      const hit=Object.values(placed).find(v=>x<v.x+v.w+gap && x+w+gap>v.x &&
        y<v.y+v.h+gap && y+h+gap>v.y);
      if (!hit) break;
      y=hit.y+hit.h+gap;
    }
    placed[id]={x,y,w,h};
  }
  return placed;
}
export function editBox(start,dx,dy,resize,pixels) {
  const width=Math.max(1,Math.floor(pixels));
  const w=resize?clamp(start.w+dx,Math.min(190,width),width-start.x):start.w;
  return {
    x:clamp(start.x+(resize?0:dx),0,width-w)/width,
    y:clamp(start.y+(resize?0:dy),0,2400),
    w:w/width, h:resize?clamp(start.h+dy,152,560):start.h,
  };
}
export function readLayout(data){
  if(data?.format!=='chinazes-layout-1'||!Array.isArray(data.items)||data.items.length>5||
    data.items.some(k=>typeof k!=='string'||!Object.hasOwn(names,k))||
    new Set(data.items).size!==data.items.length)throw Error('widgets');
  const boxes={};
  for(const id of data.items){
    const box=data.boxes?.[id];
    if(!validBox(box))throw Error('box');
    const {x,y,w,h}=box;
    boxes[id]={x,y,w,h};
  }
  return {format:data.format,items:[...data.items],boxes};
}
