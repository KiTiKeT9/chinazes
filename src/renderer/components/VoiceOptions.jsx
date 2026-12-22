import React, { useEffect, useState } from 'react';

export default function VoiceOptions({ draft, change }) {
  const [voices, setVoices] = useState(null);
  const engine = draft.engine || 'auto';
  const browser = engine === 'browser';
  const selected = browser ? draft.browserVoice : draft.voiceName;
  useEffect(() => {
    setVoices(null);
    if (browser) {
      const synth = window.speechSynthesis;
      const refresh = () =>
        setVoices(
          (synth?.getVoices() || []).filter((v) => v.localService && /^ru/i.test(v.lang)).map((v) => v.name),
        );
      refresh();
      synth?.addEventListener('voiceschanged', refresh);
      return () => synth?.removeEventListener('voiceschanged', refresh);
    }
    let active = true;
    window.chinazes.chez
      .voices()
      .catch(() => [])
      .then((names) => {
        if (active) setVoices(names);
      });
    return () => {
      active = false;
    };
  }, [browser]);
  return (
    <div className="voice-options">
      <h3>Голосовой режим</h3>
      <label>
        Синтез речи
        <select value={engine} onChange={(e) => change({ engine: e.target.value })}>
          <option value="auto">Автоматически</option>
          <option value="native">Windows · SAPI</option>
          <option value="browser">Браузер · локально</option>
        </select>
      </label>
      <label>
        {browser ? 'Голос браузера' : 'Голос Windows'}
        <select
          aria-label="Голос"
          value={selected || ''}
          onChange={(e) => change({ [browser ? 'browserVoice' : 'voiceName']: e.target.value })}
        >
          <option value="">{voices ? 'Автоматически' : 'Загрузка…'}</option>
          {selected && voices && !voices.includes(selected) && (
            <option value={selected}>{selected} · недоступен</option>
          )}
          {voices?.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      {voices?.length === 0 && (
        <p>
          {engine === 'auto'
            ? 'Голос Windows не найден. Попробую локальный голос браузера.'
            : 'Русские голоса недоступны. Выбери другой синтезатор.'}
        </p>
      )}
      <div className="voice-pair">
        <label>
          Темп голоса
          <select value={draft.rate} onChange={(e) => change({ rate: Number(e.target.value) })}>
            <option value={0.88}>Спокойный</option>
            <option value={1}>Обычный</option>
            <option value={1.14}>Быстрый</option>
          </select>
        </label>
        <label>
          После паузы
          <select value={draft.pauseMs || 0} onChange={(e) => change({ pauseMs: Number(e.target.value) })}>
            <option value={0}>Сразу</option>
            <option value={550}>Ждать 0,55 с</option>
            <option value={1100}>Ждать 1,1 с</option>
          </select>
        </label>
      </div>
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={draft.wake != null}
          onChange={(e) => change({ wake: e.target.checked ? 'слушай' : null })}
        />
        Ждать фразу активации
      </label>
      {draft.wake != null && (
        <label>
          Фраза на русском
          <input
            aria-label="Фраза активации"
            maxLength={40}
            value={draft.wake}
            onChange={(e) => change({ wake: e.target.value })}
          />
        </label>
      )}
      <p>
        {draft.wake != null
          ? 'Сначала включи микрофон. Произнеси фразу перед вопросом или задай вопрос в течение 10 секунд после неё. До активации слова обрабатываются только на компьютере.'
          : 'Микрофон включается кнопкой или горячей клавишей. После ответа разговор продолжается автоматически.'}
      </p>
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={!!draft.interrupt}
          onChange={(e) => change({ interrupt: e.target.checked })}
        />
        Прерывать озвучку словом «Стоп»
      </label>
      {draft.interrupt && (
        <p>
          Во время ответа микрофон остаётся включённым для локального распознавания команды остановки. В
          наушниках меньше ложных срабатываний.
        </p>
      )}
      <label className="as-toggle">
        <input
          type="checkbox"
          checked={draft.duckVoice !== false}
          onChange={(e) => change({ duckVoice: e.target.checked })}
        />
        Приглушать звук вкладок во время разговора
      </label>
    </div>
  );
}
