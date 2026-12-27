import React, { useRef } from 'react';
import Dashboard from './Dashboard.jsx';
import { motion } from 'framer-motion';
import { ServiceIcon } from './Icons.jsx';
import useLaunchAnimations from './LaunchAnimations.jsx';
import logo from '../chinazes.png';
import { lowPower } from '../hub.js';

const CATEGORIES = [
  { id: 'tools', label: 'Инструменты', ids: ['organizer', 'zapret'] },
  { id: 'social', label: 'Соцсети', ids: ['telegram', 'vk', 'discord', 'lolka'] },
  { id: 'video', label: 'Видео', ids: ['youtube', 'tiktok', 'twitch'] },
  { id: 'music', label: 'Музыка', ids: ['spotify', 'yamusic'] },
  { id: 'other', label: 'Остальное', ids: ['steam', 'google', 'gmail', 'instagram', 'pinterest', 'x'] },
];

const BLOBS = [
  { color1: '#7289da', color2: '#5865f2', w: 500, h: 500, x: '10%', y: '-10%', dur: 22, drift: 14 },
  { color1: '#ff4b5c', color2: '#ff0033', w: 400, h: 400, x: '70%', y: '20%', dur: 19, drift: 17 },
  { color1: '#25F4EE', color2: '#FF0050', w: 350, h: 350, x: '50%', y: '60%', dur: 25, drift: 11 },
  { color1: '#1DB954', color2: '#1ED760', w: 450, h: 300, x: '80%', y: '70%', dur: 21, drift: 16 },
];

export default function LaunchScreen({ spaces, services, onManage, onSelect, glass, unpinned, setPinned, visit, search, features }) {
  const screenRef = useRef(null);
  useLaunchAnimations(screenRef, !glass && !lowPower());
  const svcMap = {};
  for (const s of services) svcMap[s.id] = s;

  const cats = CATEGORIES.map((cat) => ({
    ...cat,
    items: cat.ids.map((id) => svcMap[id]).filter(Boolean),
  })).filter((cat) => cat.items.length > 0);

  const known = new Set(CATEGORIES.flatMap((c) => c.ids));
  const uncategorized = services.filter((s) => !known.has(s.id));
  if (uncategorized.length) {
    cats.push({ id: 'custom', label: 'Свои', items: uncategorized });
  }

  return (
    <motion.div
      ref={screenRef}
      className="launch-screen"
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      {!glass&&<><div className="launch-screen__aurora">
        {BLOBS.map((b, i) => (
          <div
            key={i}
            className="launch-screen__blob"
            style={{
              '--blob-w': b.w + 'px',
              '--blob-h': b.h + 'px',
              '--blob-x': b.x,
              '--blob-y': b.y,
              '--blob-c1': b.color1,
              '--blob-c2': b.color2,
              '--blob-dur': b.dur + 's',
              '--blob-drift': b.drift + 's',
              animationDelay: (i * -5) + 's',
            }}
          />
        ))}
      </div>
      <div className="launch-screen__aurora launch-screen__aurora--dimmer">
        {BLOBS.map((b, i) => (
          <div
            key={i}
            className="launch-screen__blob launch-screen__blob--secondary"
            style={{
              '--blob-w': (b.w * 0.6) + 'px',
              '--blob-h': (b.h * 0.6) + 'px',
              '--blob-x': `calc(${b.x} + 20%)`,
              '--blob-y': `calc(${b.y} + 15%)`,
              '--blob-c1': b.color2,
              '--blob-c2': b.color1,
              '--blob-dur': (b.dur + 5) + 's',
              '--blob-drift': (b.drift + 3) + 's',
              animationDelay: (i * -3 + 2) + 's',
            }}
          />
        ))}
      </div>
      <div className="launch-screen__bg" /></>}
      <div className="launch-screen__content">
        <div className="launch-screen__header">
          <div className="launch-screen__logo">
            <div className="glass-logo">
              <div className="glass-logo__shimmer" />
              <img src={logo} alt="Chinazes" className="glass-logo__img" draggable={false} />
            </div>
          </div>
          <h1 className="launch-screen__title">{glass?'Мои приложения':'Chinazes'}</h1>
          {(!glass||!services.length)&&<p className="launch-screen__subtitle">{services.length ? 'Выбери приложение для запуска' : 'Все приложения отключены'}</p>}
        </div>

        {glass&&<Dashboard services={services} visit={visit} search={search} features={features}/>}
        {spaces}
        <div className="launch-screen__categories">
          {(services.length <= 6 ? [{id:'compact',items:services}] : cats).map((cat) => (
            <div
              key={cat.id}
              className="launch-screen__category"
            >
              {cat.label && <h2 className="launch-screen__cat-title">{cat.label}</h2>}
              <div className={cat.label ? 'launch-screen__grid' : 'launch-screen__grid launch-screen__grid--compact'}>
                {cat.items.map((svc) => {
                  const pinned = !unpinned.includes(svc.id);
                  const hint = (pinned ? 'Открепить от панели' : 'Закрепить на панели') + ' · ' + svc.name;
                  return (
                    <div className="home-shortcut" key={svc.id}>
                    <motion.button
                      className="launch-screen__card launch-screen__card--glass"
                      onClick={e => onSelect(svc.id, {split:e.shiftKey||e.altKey})}
                      onContextMenu={e=>{e.preventDefault();onSelect(svc.id,{split:true})}}
                      whileHover={{ scale: 1.04, y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      style={{ '--card-accent': svc.accent || '#5865f2' }}
                      title={svc.name}
                    >
                      <div className="launch-screen__card-icon">
                        {svc.iconUrl
                          ? <img src={svc.iconUrl} alt="" draggable={false} />
                          : <ServiceIcon id={svc.icon} accent={svc.accent} gradient={svc.gradient} size={48} />}
                      </div>
                      <span className="launch-screen__card-name">{svc.name}</span>
                    </motion.button>
                    {glass&&<button type="button" className="home-pin" aria-pressed={pinned}
                      data-pin-home={svc.id} aria-label={hint} title={hint}
                      onClick={()=>setPinned([svc.id],!pinned)}>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill={pinned?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m13 3 8 8-3 1-4 4-1 5L3 11l5-1 4-4 1-3Z M8 16l-5 5"/>
                      </svg>
                    </button>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <button className="launch-manage" type="button" onClick={onManage}>
          {services.length ? 'Изменить набор' : 'Выбрать приложения'}
        </button>
      </div>
    </motion.div>
  );
}
