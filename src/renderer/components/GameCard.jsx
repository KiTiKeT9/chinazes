import React, { useState, useEffect } from 'react';
import { changeGame, formatTime, endGame, useGames } from './gameSessions';
import { getBaseHub, read } from '../hub';
import { gameApps, gameMix } from '../game-profile.mjs';
import { BrandIcon } from './Icons.jsx';
import {Journal,ArchiveButton} from './GameDesk.jsx';

function Profile({prefs, services, change, live}) {
  const options = read('chinazes:workspaces', []);
  const available = services.filter(service => !service.virtual);
  const apps = gameApps(prefs.apps, available);
  const levels = gameMix(prefs);
  const space = options.find(s=>s.id===prefs.space);
  const name = id => available.find(s=>s.id===id)?.name || id;
  function volume(id, value) {
    const volumes = {...prefs.volumes};
    if (value == null) delete volumes[id];
    else volumes[id] = value;
    change({volumes});
  }
  return <section className="game-profile">
    <div className="cc-line">
      <h3>Профиль игры</h3>
      <span className="gp-status" data-live={live}>{live ? '● Сеанс активен' : 'При запуске игры'}</span>
    </div>
    <div className="gp-columns">
      <section>
        <h3>Вкладки при запуске</h3>
        <select aria-label="Пространство игры" value={prefs.space || ''} onChange={e=>change({space:e.target.value})}>
          <option value="">Выбрать приложения</option>
          {prefs.space && !space && <option value={prefs.space}>Пространство удалено</option>}
          {options.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {!prefs.space && <>
          <select aria-label="Добавить вкладку игры" value="" disabled={apps.length>=4}
            onChange={e=>change({apps:[...apps,e.target.value]})}>
            <option value="" disabled>＋ Добавить вкладку · {apps.length}/4</option>
            {available.filter(s=>!apps.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {apps.length>0 && <div className="gp-tabs">
            {apps.map(id=><button key={id} aria-label={'Убрать вкладку · '+name(id)} onClick={()=>change({apps:apps.filter(v=>v!==id)})}>
              <BrandIcon id={id} width={18} height={18}/>{name(id)} <span>×</span>
            </button>)}
          </div>}
        </>}
        <small>{prefs.space ? (space ? 'Откроем сохранённые вкладки и применим микшер пространства на время игры.' :
          'Выбери другое пространство или добавь вкладки вручную.') :
          apps.length ? 'После игры вкладки останутся открытыми.' : 'Без выбора текущие вкладки останутся на месте.'}</small>
      </section>
      <section>
        <h3>Звук приложений</h3>
        <select aria-label="Добавить громкость игры" value="" onChange={e=>{
          const id=e.target.value;
          volume(id,getBaseHub().mixer[id]?.volume ?? 100);
        }}>
          <option value="" disabled>＋ Настроить громкость</option>
          {available.filter(s=>!levels[s.id]).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {Object.entries(levels).map(([id,mix])=><div key={id} className="gp-volume">
          <BrandIcon id={id} width={20} height={20}/>
          <b title={name(id)}>{name(id)}</b>
          <input type="range" min="0" max="100" value={mix.volume} aria-label={'В игре · '+name(id)}
            onChange={e=>volume(id,e.target.valueAsNumber)}/>
          <output>{mix.volume}%</output>
          <button aria-label={'Убрать громкость · '+name(id)} onClick={()=>volume(id,null)}>×</button>
        </div>)}
        <small>Здесь можно изменить громкость даже фоновых вкладок. Отключённый звук останется выключенным.</small>
      </section>
    </div>
    <label className="cc-line">
      <span>Не беспокоить во время игры<small>Отключить звук и всплывающие уведомления Chinazes.</small></span>
      <input type="checkbox" checked={!!prefs.quiet} onChange={e=>change({quiet:e.target.checked})}/>
    </label>
    <small>После сеанса вернём прежнюю громкость и настройки уведомлений.</small>
    <label className="cc-line">
      <span>Освободить видеопамять перед запуском
        <small>При запуске из библиотеки или поиска выгрузим свободные фоновые вкладки и незанятую модель Strata, запущенную Chinazes. Чез загрузит её при следующем запросе.</small>
      </span>
      <input type="checkbox" checked={!!prefs.freeVideo} onChange={e=>change({freeVideo:e.target.checked})}/>
    </label>
  </section>;
}

export default function GameCard({ item, launch, close, services = [] }) {
  const { games, active } = useGames();
  const [now, tick] = useState(Date.now);
  const [status, report] = useState('');
  const [preparing, prepare] = useState(false);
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
        <button className="cc-primary" disabled={preparing} onClick={async()=>{
          if (live) return endGame();
          prepare(true);
          try { await launch(item); } finally { prepare(false); }
        }}>
          {live ? 'Завершить сеанс' : preparing ? prefs.freeVideo ? 'Освобождаю память…' : 'Запускаю…' : '▶　Запустить'}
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
        Игровой сеанс и профиль
        <input type="checkbox" disabled={live} checked={track} onChange={() => change({ track: !track })} />
      </label>
      {track && (
        <>
          <Profile prefs={prefs} services={services} change={change} live={live}/>
          <small>
            {live && active.automatic
              ? 'Сеанс завершится при выходе из процесса.'
              : steam ? 'Сеанс завершится, когда Steam сообщит о выходе из игры. Также можно завершить его вручную.'
              : 'Для ярлыка с прямым путём к игре отслеживается её окно. Для стороннего лаунчера заверши сеанс вручную.'}
          </small>
          <div className="cc-line">
            <h3>Дневник игры</h3>
            {live && <button onClick={()=>window.chinazes.game.toggle()}>Игровая панель</button>}
            <ArchiveButton id={id}/>
          </div>
          <Journal key={id} id={id}/>
          <details className="gd-history">
            <summary>Сеансы · {prefs.sessions || 0}　 Самый долгий · {formatTime(prefs.longest)}</summary>
            {!prefs.recent?.length && <small>Статистика появится после завершения сеанса.</small>}
            {prefs.recent?.map(row=><div key={row.start}>
              <time>{new Date(row.start).toLocaleString('ru',{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'})}</time>
              <b>{formatTime(row.duration)}</b>
              {row.average!=null && <span>Среднее {row.average} FPS</span>}
              {row.peak!=null && <span>Пик {row.peak} °C</span>}
              <span>Снимков {row.shots} · Клипов {row.clips}</span>
            </div>)}
          </details>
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
