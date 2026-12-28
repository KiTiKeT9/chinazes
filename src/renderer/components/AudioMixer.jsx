import React, {useEffect, useState} from 'react';
import { useAudio, outputDevices } from '../audio.js';
import {originalService} from '../accounts.mjs';
import { useHub, updateHub, mixFor, updateService } from '../hub.js';
import HubPopover, { HubIcon } from './HubPopover.jsx';
import {LibraryButton} from './MusicLibrary.jsx';

function OutputSettings({service, saved, failed}) {
  const [result, setResult] = useState(null);
  const [refresh, rescan] = useState(0);
  const [error, fail] = useState('');
  useEffect(()=>{
    let active = true;
    setResult(null);
    outputDevices(service.id).then(value=>{if(active)setResult(value);})
      .catch(e=>{if(active)setResult({error:e.message,devices:[]});});
    return ()=>{active=false;};
  },[service.id,refresh]);
  function choose(deviceId) {
    const device = result.devices.find(d=>d.deviceId===deviceId);
    const ok = updateService('outputs',service.id,device ? {...device,origin:result.origin} : null);
    fail(ok ? '' : 'Не удалось сохранить выбор.');
  }
  const available = result && saved && result.origin===saved.origin && result.devices.some(d=>d.deviceId===saved.deviceId);
  const warning = error || result?.error || (failed || (saved && result && !available)
    ? 'Выбранный выход недоступен. Проверь подключение или выбери системный звук.'
    : result && !result.devices.length ? 'Сайт предоставил только системный выход.' : '');
  const root = React.useRef(null);
  useEffect(()=>{root.current?.scrollIntoView({block:'nearest'});},[result,warning]);
  return <div ref={root} className="mix-output">
    <label>Выход · {service.name}
      <select className="input" disabled={!result} aria-label={'Устройство вывода · '+service.name}
        value={saved ? available ? saved.deviceId : '__missing' : ''} onChange={e=>choose(e.target.value)}>
        <option value="">По умолчанию в системе</option>
        {saved && !available && <option disabled value="__missing">{saved.label}</option>}
        {result?.devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </select>
    </label>
    <button className="hub-icon" title="Обновить список устройств" onClick={()=>rescan(i=>i+1)}>↻</button>
    {warning && <small role="status">{warning}</small>}
  </div>;
}

export default function AudioMixer({ services }) {
  const { playing, calls, speaking, quiet, failedOutputs } = useAudio();
  const { gameMix, ducking, duckLevel, discordDucking, outputs, blockPreviews, tiktokAutoplay, priority } = useHub();
  const [expanded, expand] = useState('');
  const list = services.filter((s) => !s.virtual);
  return (
    <HubPopover title="Микшер" icon="audio" indicator={!!playing.length}>
      {(close) => (
        <>
          <LibraryButton onClick={()=>{close();window.dispatchEvent(new Event('chinazes:music-library'));}}/>
          {gameMix && <small className="hub-help">Игра · {gameMix}. Уровни громкости действуют до конца сеанса.</small>}
          <div className="mix-list">
            {list.map((s) => {
              const { id, name } = s,
                mix = mixFor(id);
              const change = (patch) => updateService('mixer', id, { ...mix, ...patch });
              const label = 'Выход · '+name;
              return (
                <React.Fragment key={id}>
                <div className="mix-row" data-mix={id} data-playing={playing.includes(id)}>
                  <button
                    className="hub-icon"
                    aria-label={'Выключить звук · ' + name}
                    aria-pressed={mix.muted}
                    onClick={() => change({ muted: !mix.muted })}
                  >
                    <HubIcon name={mix.muted || !mix.volume ? 'silent' : 'sound'} />
                  </button>
                  <span>
                    {name}
                    {failedOutputs.includes(id) ? <small>Проверь выход</small> :
                     speaking && originalService(id)==='discord' ? <small>Говорят</small> :
                     calls.includes(id) ? (
                      <small>Звонок</small>
                    ) : quiet.includes(id) && playing.includes(id) ? (
                      <small>Приглушено</small>
                    ) : outputs?.[id] ? <small>{outputs[id].label}</small> : null}
                  </span>
                  <input
                    type="range"
                    aria-label={'Громкость · ' + name}
                    min="0"
                    max="100"
                    value={mix.volume}
                    onChange={(e) => change({ volume: Number(e.target.value), muted: false })}
                  />
                  <output>{mix.volume}%</output>
                  <button className="hub-icon mix-device" aria-label={label} title={outputs?.[id]?.label || label}
                    aria-expanded={expanded===id} onClick={()=>expand(expanded===id?'':id)}>
                    <HubIcon name="headphones"/>
                  </button>
                </div>
                {expanded===id && <OutputSettings service={s} saved={outputs?.[id]} failed={failedOutputs.includes(id)}/>}
                </React.Fragment>
              );
            })}
          </div>
          <label className="hub-setting">
            Приоритет плеера
            <select
              className="input"
              value={list.some((s) => s.id === priority) ? priority : ''}
              onChange={(e) => updateHub({ priority: e.target.value })}
            >
              <option value="">Автоматически</option>
              {list.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="hub-setting">
            Приглушать другие приложения при звонке
            <input
              type="checkbox"
              checked={ducking}
              onChange={(e) => updateHub({ ducking: e.target.checked })}
            />
          </label>
          {ducking && <>
            <label className="hub-setting">
              Громкость при звонке
              <select aria-label="Громкость при звонке" className="input" value={duckLevel}
                onChange={e=>updateHub({duckLevel:Number(e.target.value)})}>
                {[10,25,40,60,80].map(n=><option key={n} value={n}>{n}% от текущей</option>)}
              </select>
            </label>
            <label className="hub-setting">Приглушать, когда говорят в Discord
              <input type="checkbox" checked={discordDucking} onChange={e=>updateHub({discordDucking:e.target.checked})}/>
            </label>
          </>}
          {list.some(s => s.id === 'tiktok') && (
            <label className="hub-setting">
              Автозапуск TikTok
              <input type="checkbox" checked={!!tiktokAutoplay}
                onChange={e => updateHub({ tiktokAutoplay: e.target.checked })} />
            </label>
          )}
          <label className="hub-setting">
            Без автозапуска Shorts
            <input
              type="checkbox"
              checked={blockPreviews}
              onChange={(e) => updateHub({ blockPreviews: e.target.checked })}
            />
          </label>
          <small className="hub-help">
            Динамик отключает звук. Нажми на наушники, чтобы выбрать выход для открытого приложения.
          </small>
        </>
      )}
    </HubPopover>
  );
}
