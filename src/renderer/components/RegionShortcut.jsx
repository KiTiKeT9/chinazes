import React,{useEffect,useState} from 'react';
import {useHub,updateHub} from '../hub.js';
import keys from '../../main/region/keys.json';

export function useRegionKey(enabled) {
  const {regionKey} = useHub();
  const [bound,set] = useState('');
  const key = enabled && keys.includes(regionKey) ? regionKey : '';
  useEffect(()=>{
    const api=window.chinazes?.chez;
    if (!api?.regionKey) return;
    let active=true;
    api.regionKey(key).then(ok=>{if(active)set(ok ? key : '');})
      .catch(()=>{if(active)set('');});
    return ()=>{active=false;};
  },[key]);
  return key && key===bound ? key : '';
}

export function RegionShortcut({bound}) {
  const {regionKey} = useHub();
  const [error,warn] = useState(false);
  const key = keys.includes(regionKey) ? regionKey : '';
  return <section className="cc-surface region-setting">
    <label className="cc-line">
      <strong>Область экрана</strong>
      <select aria-label="Горячая клавиша выделения области" value={key}
        onChange={e=>warn(!updateHub({regionKey:e.target.value}))}>
        <option value="">Без сочетания</option>
        {keys.map(k=><option key={k} value={k}>{k.replaceAll('+',' + ')}</option>)}
      </select>
    </label>
    {error ? <p role="alert">Не удалось сохранить сочетание.</p> :
      key && !bound ? <p role="alert">Сочетание занято или недоступно. Выбери другое.</p> :
      <p>{key?'Работает и поверх других окон. Наведи курсор на нужный монитор и нажми сочетание.':
        'В чате открой «Экран» или назначь сочетание для работы поверх других окон.'}</p>}
    <small>Выдели фрагмент и выбери объяснение или перевод. Перед отправкой можно проверить снимок, уточнить вопрос и выбрать модель. В режиме стримера захват отключён.</small>
  </section>;
}
