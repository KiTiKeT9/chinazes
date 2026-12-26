import React, { useEffect, useRef, useState } from 'react';
import { say, voiceFor, expressionFor } from './chezSpeech.js';

const moods=[
  ['auto','Авто · по фразе'],['joyful','Радостная'],['gentle','Нежная'],['calm','Спокойная'],
  ['surprised','Удивлённая'],['neutral','Без эмоций']
];

function SileroOptions({pack,selected,draft,change,disabled}) {
  const speakers=pack?.speakers||[];
  const current=speakers.find(s=>s.id===selected);
  const {mood,strength}=expressionFor(draft);
  return <div className="silero-voices">
    {[false,true].map(anime=><div key={String(anime)}>
      <div className="silero-heading">{anime?'Аниме':'Классические'}</div>
      <div role="group" aria-label={anime?'Аниме':'Голос Silero'}>
        {speakers.filter(v=>!!v.anime===anime).map(({id,name,description})=>
          <button type="button" key={id} title={description} aria-pressed={selected===id}
            disabled={disabled} onClick={()=>change({sileroVoice:id})}>
            {anime&&<span aria-hidden="true">✦ </span>}{name}
          </button>)}
      </div>
    </div>)}
    {current?.anime&&<p className="silero-description">{current.description} · стиль Silero</p>}
    <label>Интонация
      <select aria-label="Интонация" disabled={disabled} value={mood} onChange={e=>change({sileroMood:e.target.value})}>
        {moods.map(([id,title])=><option value={id} key={id}>{title}</option>)}
      </select>
    </label>
    {mood!=='neutral'&&<label className="silero-strength">
      <span>Выразительность <output>{strength}%</output></span>
      <input aria-label="Выразительность" type="range" min="0" max="100" step="5" value={strength}
        disabled={disabled} onChange={e=>change({sileroStrength:Number(e.target.value)})}/>
    </label>}
    <p>{pack?.installed?'На ПК · 48 кГц · бесплатно для личного использования':
      'Один пакет на три голоса и три аниме-стиля. Работает без интернета. Бесплатно для личного использования.'}</p>
  </div>;
}

const cloudVoices = [
  ['marina','Марина'],['jane','Джейн'],['omazh','Омаж'],['filipp','Филипп'],['ermil','Ермил'],['zahar','Захар']
];
export default function VoiceOptions({draft,change}) {
  const [voices,setVoices]=useState(null);
  const [catalog,setCatalog]=useState(null);
  const [task,working]=useState('');
  const [message,notice]=useState('');
  const [key,enter]=useState('');
  const [playing,setPlaying]=useState(false);
  const stop=useRef(null);
  const api=window.chinazes.chez;
  const engine=draft.engine||'auto';
  const silero=engine==='silero',piper=engine==='piper',cloud=engine==='speechkit',browser=engine==='browser';
  const selected=voiceFor(draft)||'';
  const pack=catalog?.packs?.find(row=>row.id===selected);
  const field=cloud?'speechkitVoice':piper?'piperVoice':browser?'browserVoice':'voiceName';
  function cancel(){
    stop.current?.();
    stop.current=null;
    setPlaying(false);
  }
  useEffect(()=>{
    let active=true;
    api.voiceCatalog().then(result=>{if(active)setCatalog(result)}).catch(()=>{});
    return ()=>{active=false;stop.current?.();};
  },[]);
  useEffect(()=>{
    cancel();notice('');
    if (!cloud) enter('');
  },[engine,selected,draft.rate,draft.sileroMood,draft.sileroStrength]);
  useEffect(()=>{
    setVoices(null);
    if(silero||piper||cloud)return;
    if(browser){
      const synth=window.speechSynthesis;
      const refresh=()=>setVoices((synth?.getVoices()||[]).filter(v=>v.localService&&/^ru/i.test(v.lang)).map(v=>v.name));
      refresh();synth?.addEventListener('voiceschanged',refresh);
      return ()=>synth?.removeEventListener('voiceschanged',refresh);
    }
    let active=true;
    api.voices().catch(()=>[]).then(names=>{if(active)setVoices(names)});
    return ()=>{active=false};
  },[engine]);
  async function update(name,fn) {
    if(task)return;
    cancel();working(name);notice('');
    try {
      await fn();
      enter('');
      setCatalog(await api.voiceCatalog());
    }catch(error){notice(error.message.replace(/^.*?Error: /,''));}
    finally {working('');}
  }
  function preview(){
    if(playing){cancel();return;}
    notice('');setPlaying(silero?'loading':true);
    stop.current=say('Привет! Я Чез. Как тебе мой голос? Можем обсудить игру или просто поболтать.',error=>{
      stop.current=null;setPlaying(false);notice(error||'');
    },draft.rate,selected,engine,{expression:expressionFor(draft),preview:true,onPlayback:()=>setPlaying(true)});
  }
  return (
    <div className="voice-options">
      <h3>Голосовой режим</h3>
      <label>
        Синтез речи
        <select aria-label="Синтез речи" disabled={!!task} value={engine} onChange={e=>change({engine:e.target.value})}>
          <option value="silero" disabled={catalog?.silero?.supported===false}>Silero · женские голоса на ПК</option>
          <option value="piper">Piper · нейроголоса на ПК</option>
          <option value="speechkit">Яндекс SpeechKit · облако</option>
          <option value="auto">Автоматически · Windows или браузер</option>
          <option value="native">Windows · SAPI</option>
          <option value="browser">Браузер · локально</option>
        </select>
      </label>
      {silero?<SileroOptions pack={catalog?.silero} selected={selected} draft={draft} change={change} disabled={!!task}/>:<label>
        {piper?'Голос Piper':cloud?'Голос SpeechKit':browser?'Голос браузера':'Голос Windows'}
        <select aria-label="Голос" disabled={!!task} value={selected} onChange={e=>change({[field]:e.target.value})}>
          {piper?catalog?.packs?.map(row=><option key={row.id} value={row.id}>{row.name}{row.installed?' · на ПК':' · скачать'}</option>):
            cloud?cloudVoices.map(([id,name])=><option key={id} value={id}>{name}</option>):<>
              <option value="">{voices?'Автоматически':'Загрузка…'}</option>
              {selected&&voices&&!voices.includes(selected)&&<option value={selected}>{selected} · недоступен</option>}
              {voices?.map(name=><option key={name}>{name}</option>)}
            </>}
        </select>
      </label>}
      {piper&&<p>Синтез на компьютере. После установки голоса интернет не нужен.</p>}
      {cloud&&<div className="voice-cloud">
        <p>При озвучке текст ответа отправляется в Яндекс. Проба отправит только тестовую фразу. Сервис может взимать плату.</p>
        <label>API-ключ сервисного аккаунта
          <input type="password" value={key} autoComplete="off" maxLength={240} placeholder={catalog?.speechkit?'Ключ сохранён в Windows':'Ключ SpeechKit'}
            onChange={e=>enter(e.target.value)}/>
        </label>
        <div className="as-tools">
          <button type="button" className="ai-chip" disabled={!!task||!key.trim()} onClick={()=>update('Сохраняю ключ…',()=>api.speechKey(key))}>Сохранить ключ</button>
          {catalog?.speechkit&&<button type="button" className="ai-chip" disabled={!!task} onClick={()=>update('Удаляю ключ…',()=>api.speechKey(null))}>Забыть ключ</button>}
          <button type="button" className="ai-chip" onClick={()=>api.site('https://yandex.cloud/ru/docs/speechkit/quickstart/tts-quickstart')}>Как подключить ↗</button>
        </div>
      </div>}
      {!silero&&!piper&&!cloud&&voices?.length===0&&<p>{engine==='auto'?'Голос Windows не найден. Попробую локальный голос браузера.':'Русские голоса недоступны. Выбери другой синтезатор.'}</p>}
      <div className="voice-listen">
        {silero&&!catalog?.silero?.installed?
          <button type="button" className="voice-demo" disabled={!!task||!catalog?.silero?.supported}
            onClick={()=>update('Устанавливаю голоса…',()=>api.installVoice('silero-ru'))}>{task||'Скачать пакет · 283 МБ'}</button>:
         piper&&!pack?.installed?
          <button type="button" className="voice-demo" disabled={!!task||!pack} onClick={()=>update('Загружаю с GitHub…',()=>api.installVoice(selected))}>{task||'Скачать голос · 67 МБ'}</button>:
          <button type="button" className="voice-demo" aria-pressed={!!playing} disabled={!!task||(cloud&&!catalog?.speechkit)} onClick={preview}>
            <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
              <path d={playing?'M4 4H16V16H4Z':'M5 3L17 10L5 17Z'}/>
            </svg>{playing==='loading'?'Готовлю голос… Отменить':playing?'Остановить':'Послушать голос'}
          </button>}
        {message&&<p role="alert">{message}</p>}
      </div>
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
