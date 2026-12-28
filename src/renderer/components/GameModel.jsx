import React, {useState} from 'react';
import {useHub, updateHub} from '../hub.js';
import {gameTarget, lightModels} from '../game-profile.mjs';
import {useLocalServer} from './LocalServer.jsx';

const engines = {ollama:'Ollama', lmstudio:'LM Studio', strata:'Strata APEX'};
export default function GameModel() {
  const prefs = useHub();
  const saved = gameTarget(prefs.gameModel);
  const [engine,choose] = useState(saved?.provider || 'ollama');
  const [editing,edit] = useState(false);
  const [selected,select] = useState('');
  const [error,warn] = useState('');
  const {local,run} = useLocalServer(editing ? engine : null);
  const list = lightModels(local?.models);
  const model = list.includes(selected) ? selected : list[0];
  function save(value) {
    if (!updateHub({gameModel:value})) return warn('Не удалось сохранить выбор.');
    warn('');edit(false);
  }
  return <section className="cc-surface game-model">
    <div className="cc-line">
      <strong>✦　Чез во время игры</strong>
      <button aria-expanded={editing} onClick={()=>{edit(!editing); select(saved?.model||'');choose(saved?.provider||'ollama');}}>
        {editing?'Закрыть':saved?'Изменить':'Выбрать модель'}
      </button>
    </div>
    <small>{saved ? (window.chinazesGame?'Игровая модель активна':'При запуске игры')+' · '+engines[saved.provider]+' · '+saved.model :
      'Сейчас Чез использует обычный профиль. Выбери лёгкую модель для текста и голоса на время игровых сеансов.'}</small>
    {editing && <>
      <div className="cc-chips">{Object.entries(engines).map(([id,title])=>
        <button key={id} aria-pressed={id===engine} onClick={()=>{choose(id);select('');}}>{title}</button>)}</div>
      {list.length>0 && <select aria-label="Игровая модель Чез" value={model} onChange={e=>select(e.target.value)}>
        {list.map(id=><option key={id} value={id}>{local.details?.[id]?.name || id}</option>)}
      </select>}
      <small>{local?.busy ? 'Читаю каталог…' : !list.length ? local?.notice || local?.error || 'Нет скачанных моделей.' :
        'Сначала идут модели с меньшим числом параметров в названии. Запрос отправится при первом обращении. Для остановленного сервера включи автозапуск в подключениях Чез.'}</small>
      <small>После игры вернётся обычная модель. Экран, вложения и другие ассистенты сохранят свои настройки.</small>
      <div className="cc-chips">
        <button className="cc-primary" disabled={!model || !!local?.busy} onClick={()=>save({provider:engine,model})}>Включать в игре</button>
        <button disabled={!!local?.busy} onClick={()=>run()}>Обновить список</button>
        {saved && <button onClick={()=>save(null)}>Отключить</button>}
      </div>
    </>}
    {error && <small role="alert">{error}</small>}
  </section>;
}
