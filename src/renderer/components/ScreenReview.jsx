import React, { useEffect, useRef, useState } from 'react';

export async function readSource(item, hub) {
  if (item.tab) {
    const [capture] = await hub({ type: 'capture', mode: 'image', items: [item] });
    return { ...item, image: capture.image };
  }
  const result = await window.chinazes.ai.frame(item.id);
  if (result.id !== item.id || result.label !== item.label)
    throw Error('Источник изменился. Выбери его заново.');
  return result;
}

export default function ScreenReview({ proposal, hub, approve, cancel }) {
  const [list, items] = useState([]);
  const [selected, select] = useState(null);
  const [problem, say] = useState('');
  const [repeat, watch] = useState(false);
  const [index, pick] = useState(0);
  const [loading, load] = useState(false);
  const [text, edit] = useState(proposal.text);
  const target = proposal.options[index];
  const nonce = useRef(0);
  const screen = proposal.task === 'screen';
  useEffect(() => {
    if (!screen) return;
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
  }, []);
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
    <section className="as-manager wd-review">
      <h3>{screen ? 'Просмотр экрана' : 'Передача задачи'}</h3>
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
      <textarea
        className="input"
        aria-label="Задача"
        rows={3}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      {screen && (
        <>
          <p>Выбери вкладку, окно или экран. Проверь, какие данные видны на снимке.</p>
          <div className="wd-sources">
            {list.map((item) => (
              <button key={item.id} aria-pressed={selected?.id === item.id} onClick={() => preview(item)}>
                {item.thumbnail && <img src={item.thumbnail} alt="" />}
                {item.tab ? 'Вкладка · ' : ''}
                {item.label}
              </button>
            ))}
          </div>
          {loading && <p>Готовлю снимок…</p>}
          {selected && <img className="wd-preview" src={selected.image} alt="Предпросмотр перед отправкой" />}
          <label>
            <input type="checkbox" checked={repeat} onChange={(e) => watch(e.target.checked)} /> Следить до
            остановки · новый кадр через 12 секунд после ответа
          </label>
        </>
      )}
      {proposal.images?.map((item, i) => (
        <img className="wd-preview" key={i} src={item.base64} alt="Вложение" />
      ))}
      {problem && <p role="alert">{problem}</p>}
      <p>
        {target.local ? 'Локальная модель' : 'Облачный провайдер'} получит этот запрос
        {screen
          ? repeat
            ? ' и последующие снимки выбранного источника'
            : ' и один снимок'
          : proposal.images?.length
            ? ' и вложения'
            : ''}{' '}
        с инструкцией ассистента. История и память исключены.
      </p>
      <div className="as-tools">
        <button
          className="as-primary"
          disabled={!text.trim() || (screen && !selected)}
          onClick={() => approve({ ...proposal, text, target, selected, repeat })}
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
