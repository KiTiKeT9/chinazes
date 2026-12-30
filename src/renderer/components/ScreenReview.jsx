import React, { useEffect, useRef, useState } from 'react';
import { regionPrompt } from './workPolicy.mjs';

export async function readSource(item, hub) {
  if (item.region) throw Error('Для области доступен только один снимок.');
  if (item.tab) {
    const [capture] = await hub({ type: 'capture', mode: 'image', items: [item] });
    return { ...item, image: capture.image };
  }
  const result = await window.chinazes.ai.frame(item.id);
  if (result.id !== item.id || result.label !== item.label)
    throw Error('Источник изменился. Выбери его заново.');
  return result;
}

export default function ScreenReview({ proposal, hub, approve, cancel, regionKey }) {
  const [list, items] = useState([]);
  const [selected, select] = useState(()=>proposal.region ? {...proposal.region,region:true} : null);
  const [countdown, count] = useState(0);
  const [problem, say] = useState('');
  const [repeat, watch] = useState(false);
  const [index, pick] = useState(0);
  const [loading, load] = useState(false);
  const [text, edit] = useState(proposal.text);
  const target = proposal.options[index];
  const nonce = useRef(0);
  const screen = proposal.task === 'screen';
  useEffect(() => {
    if (!screen || proposal.region || selected?.region) return;
    let active = true;
    Promise.allSettled([hub({ type: 'list' }), window.chinazes.ai.screens()]).then(([a, b]) => {
      if (!active) return;
      const rows = [...(a.value || []).map((s) => ({ ...s, tab: true })), ...(b.value || [])];
      items(rows);
      if (!rows.length) say('Нет открытых источников. Открой окно или вкладку.');
    });
    return () => {
      active = false;
      nonce.current++;
    };
  }, [screen,!!selected?.region]);
  useEffect(()=>{
    if (!countdown) return;
    const timer=setTimeout(()=>{
      if (countdown>1) return count(countdown-1);
      count(0);
      pickRegion();
    },1000);
    return ()=>clearTimeout(timer);
  },[countdown]);
  useEffect(()=>()=>{nonce.current++;},[]);
  async function pickRegion() {
    const n=++nonce.current;
    load(true);
    say('');
    try {
      const result=await window.chinazes.chez.pickRegion();
      if (!result || n!==nonce.current) return;
      if (result.error) return say(result.error);
      watch(false);
      items([]);
      select({...result,region:true});
      edit(regionPrompt(result.action));
    } catch {
      if(n===nonce.current) say('Не удалось выделить область. Попробуй ещё раз.');
    } finally {
      if(n===nonce.current) load(false);
    }
  }
  async function preview(item) {
    const n = ++nonce.current;
    load(true);
    say('');
    select(null);
    try {
      const result = await readSource(item, hub);
      if (nonce.current === n) select(result);
    } catch (e) {
      if (nonce.current === n) say(e.message);
    } finally {
      if (nonce.current === n) load(false);
    }
  }
  return (
    <section className="as-manager wd-review" data-region={selected?.region || undefined}>
      <h3>{selected?.region ? 'Область экрана' : screen ? 'Просмотр экрана' : 'Передача задачи'}</h3>
      <p>
        {target.reason} · {target.local ? 'На компьютере' : 'Отправка в облако'}
      </p>
      <select
        className="input"
        aria-label="Исполнитель"
        value={index}
        onChange={(e) => pick(+e.target.value)}
      >
        {proposal.options.map((o, i) => (
          <option key={o.id} value={i}>
            {o.name} · {o.label}
          </option>
        ))}
      </select>
      {screen && <div className="region-review">
        {selected?.region && <>
          <img className="wd-preview" src={selected.image} alt="Фрагмент перед отправкой"/>
          <div className="region-modes">
            {[['explain','Объяснить'],['translate','Перевести']].map(([mode,label])=>
              <button type="button" className="ai-chip" key={mode} aria-pressed={selected.action===mode}
                onClick={()=>{select({...selected,action:mode});edit(regionPrompt(mode));}}>{label}</button>)}
          </div>
        </>}
        <button type="button" className="region-pick" disabled={loading}
          title={selected?.region && !countdown ? 'Выделить заново через 3 секунды' : undefined}
          onClick={()=>{say('');count(countdown?0:3);}}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M8 9h8v6H8z"/>
          </svg>
          {countdown ? 'Отменить · '+countdown+' с' : selected?.region ? 'Заново · 3 с' : 'Выделить область'}
        </button>
        <small aria-live="polite">{countdown ? 'Переключись на нужное окно и наведи курсор на монитор.' :
          selected?.region ? selected.label :
          'Снимок через 3 с. '+(regionKey ? 'Быстрый вызов из других окон · '+regionKey :
            'Горячая клавиша настраивается в центре управления → Чез.')}</small>
      </div>}
      <textarea
        className="input"
        aria-label="Задача"
        rows={selected?.region ? 2 : 3}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      {screen && !selected?.region && (
        <>
          <p>Выбери вкладку, окно или экран. Проверь, какие данные видны на снимке.</p>
          <div className="wd-sources">
            {list.map((item) => (
              <button key={item.id} disabled={!!countdown} aria-pressed={selected?.id === item.id} onClick={() => preview(item)}>
                {item.thumbnail && <img src={item.thumbnail} alt="" />}
                {item.tab ? 'Вкладка · ' : ''}
                {item.label}
              </button>
            ))}
          </div>
          {selected && <img className="wd-preview" src={selected.image} alt="Предпросмотр перед отправкой" />}
          <label>
            <input type="checkbox" checked={repeat} onChange={(e) => watch(e.target.checked)} /> Следить до
            остановки · новый кадр через 12 секунд после ответа
          </label>
        </>
      )}
      {loading && <p>Готовлю снимок…</p>}
      {proposal.images?.map((item, i) => (
        <img className="wd-preview" key={i} src={item.base64} alt="Вложение" />
      ))}
      {problem && <p role="alert">{problem}</p>}
      {selected?.region ? <p>Модель получит фрагмент, запрос и инструкцию ассистента. Без истории и памяти.</p> : <p>
        {target.local ? 'Локальная модель' : 'Облачный провайдер'} получит этот запрос
        {screen
          ? repeat
            ? ' и последующие снимки выбранного источника'
            : ' и один снимок'
          : proposal.images?.length
            ? ' и вложения'
            : ''}{' '}
        с инструкцией ассистента. История и память исключены.
      </p>}
      <div className="as-tools">
        <button
          className="as-primary"
          disabled={!text.trim() || loading || !!countdown || (screen && !selected)}
          onClick={() => approve({ ...proposal, text, target, selected, repeat:!selected?.region && repeat })}
        >
          {target.local ? 'Выполнить' : 'Отправить в облако'}
        </button>
        <button className="ai-chip" onClick={cancel}>
          Отмена
        </button>
      </div>
    </section>
  );
}
