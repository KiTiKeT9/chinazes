import React, {useEffect, useRef, useState} from 'react';
import {catalog, fetchCatalog, effects, iconModes} from './community.mjs';
import bundled from '../../../community/themes.json';
import Snowfall from './Snowfall';
import {lowPower, read} from '../hub';
import './theme-studio.css';

const cacheKey = 'chinazes:community-1';
export function Community({scenes, apply}) {
  const ids = scenes.map(s=>s.id);
  const [themes,set] = useState(()=>{
    try {return catalog(read(cacheKey, bundled),ids);} catch {return catalog(bundled,ids);}
  });
  const [index,select]=useState(0);
  const [message,tell]=useState('');
  const [loading,busy]=useState(false);
  const request = useRef();
  useEffect(()=>()=>request.current?.abort(),[]);
  const choice=themes[index];
  const art=theme=>scenes.find(s=>s.id===theme.scene).url;
  async function refresh(){
    if (loading) return;
    busy(true);
    const ctrl=request.current=new AbortController();
    const timeout=setTimeout(()=>ctrl.abort(),10000);
    try {
      const rows=await fetchCatalog(ids,ctrl.signal);
      set(rows);select(0);
      try {
        localStorage.setItem(cacheKey,JSON.stringify({format:'chinazes-gallery-1',themes:rows}));
        tell('Каталог обновлён. Темы доступны без сети.');
      } catch { tell('Каталог открыт до закрытия панели. Не хватило места для сохранения.'); }
    } catch {tell('Не удалось обновить каталог. Доступны сохранённые темы.');}
    finally {clearTimeout(timeout);busy(false);}
  }
  return <section className="theme-community">
    <div className="cc-line">
      <h3>Темы сообщества</h3>
      <button onClick={refresh} disabled={loading}>{loading?'Загружаем…':'Обновить с GitHub'}</button>
    </div>
    <div className="community-stage" style={{'--sample':choice.accent,backgroundImage:'url("'+art(choice)+'")'}}>
      {choice.effect!=='off' && !lowPower() && <Snowfall density={choice.density} effect={choice.effect} speed={choice.speed}/>}
      <div>
        <small>{choice.author}　·　{effects[choice.effect]}</small>
        <h2>{choice.name}</h2>
        <button className="cc-primary" onClick={()=>{apply(choice);tell('Применена тема «'+choice.name+'».')}}>Применить тему</button>
      </div>
    </div>
    <div className="community-picks">
      {themes.map((item,i)=><button key={item.name} aria-pressed={i===index}
        onClick={()=>{select(i);tell('');}}>
        <span style={{backgroundImage:'url("'+art(item)+'")',borderColor:item.accent}}/>{item.name}
      </button>)}
    </div>
    <small role="status">{message || 'Стартовая подборка от Chinazes. Обновляй каталог вручную или передай свою тему другу через экспорт.'}</small>
  </section>;
}

export function MotionStudio({appearance:a,palette:p}){
  const enabled = !['off','snow'].includes(p.effect) || (p.effect==='snow' && a.snow);
  return <section className="cc-surface motion-studio">
    <div className="cc-line"><h3>Атмосфера</h3>
      <select aria-label="Эффект" value={p.effect} onChange={e=>{
        const effect=e.target.value;
        p.update({effect});
        a.update({snow:effect==='snow'?'auto':effect==='off'?'off':'on',glass:effect==='off'?a.prefs.glass:true});
      }}>{Object.entries(effects).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
    </div>
    <div className="motion-grid">
      <div className="fx-preview" style={{backgroundImage:a.scene.url?'url("'+a.scene.url+'")':'none'}}>
        {enabled && !lowPower() && <Snowfall effect={p.effect} density={a.prefs.snowDensity} speed={p.speed}/>}
        <span>{a.scene.label}</span>
      </div>
      <div className="fx-controls">
        <label>Густота<output>{a.prefs.snowDensity}%</output>
          <input type="range" min="10" max="100" aria-label="Густота эффекта" value={a.prefs.snowDensity}
            onChange={e=>a.update({snowDensity:e.target.valueAsNumber})}/></label>
        <label>Скорость<output>{p.speed}%</output>
          <input type="range" min="25" max="200" step="5" aria-label="Скорость эффекта" value={p.speed}
            onChange={e=>p.update({speed:e.target.valueAsNumber})}/></label>
      </div>
    </div>
    <label className="cc-line">Анимация значков
      <select aria-label="Анимация значков" value={p.icons} onChange={e=>p.update({icons:e.target.value})}>
        {Object.entries(iconModes).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <small>{lowPower()?'В игровом и экономном режимах анимации приостановлены.':
      'Значки оживают при наведении и выборе с клавиатуры.'}</small>
  </section>;
}
