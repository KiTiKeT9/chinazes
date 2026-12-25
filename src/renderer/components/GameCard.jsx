import React, { useState, useEffect } from 'react';
import { changeGame, formatTime, endGame, useGames } from './gameSessions';
import { read } from '../hub';
export default function GameCard({ item, launch, close }) {
  const { games, active } = useGames();
  const [now, tick] = useState(Date.now);
  const [status, report] = useState('');
  const id = item.id,
    prefs = games[id] || {},
    live = active?.id === id;
  const steam = item.source === 'steam';
  const track = prefs.track ?? steam;
  const picture = steam
    ? 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + item.steamAppId + '/header.jpg'
    : item.icon;
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  function change(p) {
    report(changeGame(id, p) ? '' : 'Не удалось сохранить');
  }
  const options = read('chinazes:workspaces', []);
  return (
    <div className="cc-game cc-form">
      <div className="game-poster">
        {!steam && (
          <svg
            className="cc-pad"
            viewBox="0 0 128 96"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M39 22H89Q106 22 111 42L118 70Q120 88 105 86Q99 85 82 68H46Q28 86 22 86Q7 87 10 70L17 42Q22 22 39 22Z" />
            <path d="M28 45h18m-9-9v18M88 49h1M97 40h1" />
          </svg>
        )}
        {picture && (
          <img
            alt=""
            className={steam ? 'cover' : 'icon'}
            src={picture}
            onError={(e) => {
              if (item.icon && e.target.src !== item.icon) e.target.src = item.icon;
              else e.target.hidden = true;
            }}
          />
        )}
        <div>
          <small>{steam ? 'STEAM' : item.source === 'shortcut' ? 'ЯРЛЫК' : 'ПРИЛОЖЕНИЕ'}</small>
          <h2>{item.name}</h2>
        </div>
        <button onClick={close} aria-label="Назад в библиотеку">
          ×
        </button>
      </div>
      <div className="cc-line">
        <button className="cc-primary" onClick={() => (live ? endGame() : launch(item))}>
          {live ? 'Остановить учёт' : '▶　Запустить'}
        </button>
        <button aria-pressed={!!prefs.star} onClick={() => change({ star: !prefs.star })}>
          {prefs.star ? '★ В избранном' : '☆ В избранное'}
        </button>
      </div>
      <div className="cc-stats">
        <section>
          Время в игре<b>{formatTime((prefs.played || 0) + (live ? Math.max(0, now - active.start) : 0))}</b>
        </section>
        <section>
          Последний запуск<b>{prefs.last ? new Date(prefs.last).toLocaleDateString('ru') : '—'}</b>
        </section>
      </div>
      <label className="cc-line">
        Игровой сеанс
        <input type="checkbox" checked={track} onChange={() => change({ track: !track })} />
      </label>
      {track && (
        <>
          <label className="cc-line">
            Открывать вместе с игрой
            <select value={prefs.space || ''} onChange={(e) => change({ space: e.target.value })}>
              <option value="">Текущее пространство</option>
              {options.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <small>
            {live && active.automatic
              ? 'Учёт до выхода из процесса.'
              : 'Время считается от запуска в Chinazes. Для ярлыков и лаунчеров завершай учёт вручную. Новый игровой сеанс завершает предыдущий.'}
          </small>
        </>
      )}
      <label className="cc-line">
        Закрывать библиотеку при запуске
        <input type="checkbox" checked={!!prefs.hide} onChange={() => change({ hide: !prefs.hide })} />
      </label>
      {status && <small>{status}</small>}
    </div>
  );
}
