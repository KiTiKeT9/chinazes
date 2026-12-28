import React from 'react';
import { useAudio } from '../audio.js';
import { useHub, updateHub, mixFor, updateService } from '../hub.js';
import HubPopover, { HubIcon } from './HubPopover.jsx';

export default function AudioMixer({ services }) {
  const { playing, calls } = useAudio();
  const { gameMix, ducking, blockPreviews, tiktokAutoplay, priority } = useHub();
  const list = services.filter((s) => !s.virtual);
  return (
    <HubPopover title="Микшер" icon="audio" indicator={!!playing.length}>
      {() => (
        <>
          {gameMix && <small className="hub-help">Игра · {gameMix}. Уровни громкости действуют до конца сеанса.</small>}
          <div className="mix-list">
            {list.map((s) => {
              const { id, name } = s,
                mix = mixFor(id);
              const change = (patch) => updateService('mixer', id, { ...mix, ...patch });
              const quiet = calls.length > 0 && ducking && !calls.includes(id);
              return (
                <div className="mix-row" key={id} data-mix={id} data-playing={playing.includes(id)}>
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
                    {calls.includes(id) ? (
                      <small>Звонок</small>
                    ) : quiet && playing.includes(id) ? (
                      <small>Приглушено</small>
                    ) : null}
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
                </div>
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
            Ползунки регулируют громкость видео и музыки. Кнопка динамика отключает весь звук приложения.
          </small>
        </>
      )}
    </HubPopover>
  );
}
