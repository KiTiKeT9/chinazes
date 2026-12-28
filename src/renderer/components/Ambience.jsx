import React, {useEffect, useRef, useState} from 'react';
import {scenes} from './Appearance.jsx';
import './ambience.css';

function edgeColor(pixels, start) {
  let r=0, g=0, b=0;
  for (let y=0;y<6;y++) for(let x=start;x<start+4;x++){
    const i=4*(y*12+x);
    r+=pixels[i]; g+=pixels[i+1]; b+=pixels[i+2];
  }
  const max=Math.max(24,r/24,g/24,b/24);
  return 'rgb('+[r,g,b].map(n=>Math.round(230*n/24/max)).join(' ')+')';
}

// Sample only the wallpaper already rendered by Chinazes. No desktop capture,
// no screenshots on disk, no frame-by-frame updates to the React tree.
export function AmbientLight({appearance, intensity, saving}) {
  const ref = useRef(null);
  const {scene} = appearance;
  useEffect(()=>{
    const layer=ref.current;
    if (!layer) return;
    const canvas=document.createElement('canvas');
    canvas.width=12; canvas.height=6;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const video=layer.parentElement.querySelector('.scene-art video');
    const source=video || new Image();
    let last=-1, disposed=false;
    const sample=()=>{
      if(disposed || document.hidden || (video && (video.readyState<2 || video.currentTime===last)))return;
      try {
        ctx.drawImage(source,0,0,12,6);
        const data=ctx.getImageData(0,0,12,6).data;
        layer.style.setProperty('--left-light',edgeColor(data,0));
        layer.style.setProperty('--right-light',edgeColor(data,8));
        if(video)last=video.currentTime;
      } catch {}
    };
    let timer;
    if(video){
      sample();
      timer=setInterval(sample,1500);
    } else if (scene.url) {
      source.onload=sample;
      source.src=scene.url;
    }
    document.addEventListener('visibilitychange',sample);
    return ()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',sample);};
  },[scene.id,scene.url,scene.video,appearance.movie,appearance.desktop.live.stream,saving,!!intensity]);
  return !saving && intensity>0 ? <div ref={ref} aria-hidden="true" className="ambient-light" style={{opacity:intensity/100}}/> : null;
}

const controls = [
  ['light','Подсветка от обоев',0,100,'%'],
  ['opacity','Плотность стекла',28,95,'%'],
  ['radius','Скругление',8,36,' px'],
  ['blur','Размытие',0,28,' px'],
  ['shade','Затемнение',0,85,'%'],
];
export function ThemeEditor({appearance:a,palette:p}) {
  const [draft,set]=useState(null);
  function open() {
    set({...a.prefs, scene:a.scene.id, accent:p.color || '#ccbaff', light:p.prefs.light || 0});
  }
  function apply() {
    const {opacity,radius,blur,shade,light,accent,scene}=draft;
    a.update({opacity,radius,blur,shade,scene,glass:true});
    p.update({light,accent,auto:false});
    set(null);
  }
  const backdrop = draft && (draft.scene===a.scene.id ? a.scene : scenes.find(s=>s.id===draft.scene));
  return <section className="theme-editor">
    <div className="cc-line">
      <h3>Своя тема</h3>
      <button onClick={draft?()=>set(null):open} aria-expanded={!!draft}>{draft?'Отменить':'Открыть редактор'}</button>
    </div>
    {draft && <>
      <div className="te-layout">
        <div className="te-stage" style={{'--sample':draft.accent,'--sample-opacity':draft.opacity+'%',
          '--sample-radius':draft.radius*.68+'px','--sample-light':draft.light/100}}>
          <div className="te-image" style={{backgroundImage:backdrop?.url ? 'url("'+backdrop.url+'")' : 'none',
            filter:'blur('+draft.blur*.45+'px) brightness('+(1-draft.shade/100)+')'}}/>
          <div className="te-windows">
            <section><strong>✦　Чез</strong><i/><i/><i/></section>
            <section><strong>Музыка</strong><span>♪</span><i/></section>
          </div>
          <div className="te-dock">✦　◉　◫　♫</div>
        </div>
        <div className="te-controls">
          <label className="cc-line">Фон<select value={draft.scene} onChange={e=>set({...draft,scene:e.target.value})}>
            {[...scenes,...(scenes.some(s=>s.id===a.scene.id)?[]:[a.scene])].map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
          </select></label>
          <label className="cc-line">Акцент<input type="color" value={draft.accent} onChange={e=>set({...draft,accent:e.target.value})}/></label>
          {controls.map(([id,label,min,max,unit])=><label key={id}>{label}<output>{draft[id]}{unit}</output>
            <input type="range" min={min} max={max} value={draft[id]} aria-label={label}
              onChange={e=>set({...draft,[id]:e.target.valueAsNumber})}/>
          </label>)}
        </div>
      </div>
      <small>Предпросмотр использует цвет акцента. В приложении подсветка повторяет цвета по краям обоев. В игровом и экономном режимах она выключается.</small>
      <div className="cc-line"><button onClick={open}>Сбросить правки</button><button className="cc-primary" onClick={apply}>Применить тему</button></div>
    </>}
  </section>;
}
