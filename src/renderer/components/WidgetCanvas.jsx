import React,{useState,useRef} from 'react';
import {arrangeWidgets, editBox, names, readLayout} from './widgetCanvas.mjs';
import './widget-canvas.css';

export default function WidgetCanvas({ids,widgets,pixels,sizes,store,apply,edit,services,visit}) {
  const [draft,setDraft]=useState(null);
  const [status,tell]=useState('');
  const drag=useRef(null), file=useRef(null);
  const base=sizes.boxes||{};
  const boxes=draft?{...base,[draft.id]:draft.box}:base;
  const priority=draft?.id||sizes.priority;
  const layout=arrangeWidgets(ids,boxes,pixels,priority);
  const bottom=Math.max(0,...Object.values(layout).map(b=>b.y+b.h));
  function commit({id,box}){
    const updated={...base,[id]:box};
    const before=arrangeWidgets(ids,base,pixels,sizes.priority);
    const after=arrangeWidgets(ids,updated,pixels,id);
    // Keep neighbours pushed by this gesture stable when another card gets focus.
    for (const other of ids) {
      if(other===id || after[other].y===before[other].y || after[other].y>2400)continue;
      const {x,y,w,h}=after[other];
      const width=Math.max(1,Math.floor(pixels));
      updated[other]={x:x/width,y,w:w/width,h};
    }
    store({...sizes,priority:id,boxes:updated});
    setDraft(null);
  }
  function handle(id,resize) {
    const start=layout[id];
    return {
      'aria-label':(resize?'Размер':'Переместить')+' · '+names[id],
      title:resize?'Тяни за угол или нажимай стрелки':'Перетащи или используй стрелки',
      onPointerDown:e=>{
        if(e.button!==0||!e.isPrimary||drag.current)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={fromX:e.clientX,fromY:e.clientY,start,pointer:e.pointerId};
      },
      onPointerMove:e=>{
        const d=drag.current;
        if(!d||d.pointer!==e.pointerId)return;
        d.next={id,box:editBox(d.start,e.clientX-d.fromX,e.clientY-d.fromY,resize,pixels)};
        setDraft(d.next);
      },
      onPointerUp:e=>{
        if(drag.current?.pointer!==e.pointerId)return;
        if(drag.current.next)commit(drag.current.next);
        drag.current=null;
      },
      onLostPointerCapture:()=>{drag.current=null;setDraft(null);},
      onKeyDown:e=>{
        const step=e.shiftKey?1:10;
        const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
        if(!delta)return;
        e.preventDefault();
        commit({id,box:editBox(start,...delta,resize,pixels)});
      },
    };
  }
  function download(){
    const link=document.createElement('a');
    const data={format:'chinazes-layout-1',items:ids,boxes:{}};
    const width=Math.max(1,Math.floor(pixels));
    for (const [id,b] of Object.entries(layout)) {
      data.boxes[id]={x:b.x/width,w:b.w/width,h:b.h,y:Math.min(b.y,2400)};
    }
    link.download='Chinazes.layout.json';
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  }
  async function load(f){
    if(!f)return;
    try{
      if(f.size>8000)throw Error();
      const data=readLayout(JSON.parse(await f.text()));
      store({...sizes,boxes:data.boxes,priority:null});
      apply(data.items);
      tell('Раскладка загружена');
    }catch{ tell('Не удалось прочитать раскладку Chinazes'); }
  }
  return <>
    {edit&&<div className="wc-actions">
      <button onClick={()=>store({...sizes,boxes:{},priority:null})}>Выровнять</button>
      <button onClick={download} disabled={!ids.length}>Экспорт раскладки</button>
      <button onClick={()=>file.current.click()}>Импорт раскладки</button>
      <input hidden ref={file} type="file" accept=".json" onChange={e=>{load(e.target.files[0]);e.target.value='';}}/>
      {status&&<small role="status">{status}</small>}
    </div>}
    {!!ids.length&&<div className="widget-canvas" data-edit={edit} style={{height:bottom+(edit?110:0)}}>
      {ids.map(id=>{
        const {x,y,w,h}=layout[id], Widget=widgets[id];
        return <article key={id} data-widget={id} data-moving={draft?.id===id}
          style={{left:x,top:y,width:w,height:h}}>
          <div className="wc-content" inert={edit?'':undefined}><Widget services={services} visit={visit}/></div>
          {edit&&<>
            <button type="button" className="wc-move" {...handle(id,false)}>
              <span>⠿　{names[id]}</span><small>{Math.round(w)} × {Math.round(h)}</small>
            </button>
            <button type="button" className="wc-size" {...handle(id,true)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 13 13 3M9 13l4-4"/></svg>
            </button>
          </>}
        </article>;
      })}
    </div>}
  </>;
}
