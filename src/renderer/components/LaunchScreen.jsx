import React from 'react';
import { motion } from 'framer-motion';
import { BrandIcon } from './Icons.jsx';

const CATEGORIES = [
  { id: 'social', label: 'Соцсети', ids: ['telegram', 'vk', 'discord'] },
  { id: 'video', label: 'Видео', ids: ['youtube', 'tiktok', 'twitch'] },
  { id: 'music', label: 'Музыка', ids: ['spotify', 'yamusic'] },
  { id: 'other', label: 'Остальное', ids: ['steam', 'google', 'gmail', 'instagram', 'pinterest', 'x'] },
];

export default function LaunchScreen({ services, hiddenIds, onSelect }) {
  const svcMap = {};
  for (const s of services) svcMap[s.id] = s;

  const cats = CATEGORIES.map((cat) => ({
    ...cat,
    items: cat.ids.map((id) => svcMap[id]).filter(Boolean),
  })).filter((cat) => cat.items.length > 0);

  // Uncategorized services (any that don't fit CATEGORIES)
  const known = new Set(CATEGORIES.flatMap((c) => c.ids));
  const uncategorized = services.filter((s) => !known.has(s.id));
  if (uncategorized.length) {
    cats.push({ id: 'custom', label: 'Свои', items: uncategorized });
  }

  return (
    <motion.div
      className="launch-screen"
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <div className="launch-screen__bg" />
      <div className="launch-screen__content">
        <div className="launch-screen__header">
          <div className="launch-screen__logo">
            <div className="launch-screen__logo-dot" />
          </div>
          <h1 className="launch-screen__title">Chinazes</h1>
          <p className="launch-screen__subtitle">Выбери приложение для запуска</p>
        </div>

        <div className="launch-screen__categories">
          {cats.map((cat, ci) => (
            <div
              key={cat.id}
              className="launch-screen__category"
            >
              <h2 className="launch-screen__cat-title">{cat.label}</h2>
              <div className="launch-screen__grid">
                {cat.items.map((svc) => {
                  const hidden = hiddenIds?.has(svc.id);
                  return (
                    <motion.button
                      key={svc.id}
                      className={`launch-screen__card${hidden ? ' launch-screen__card--hidden' : ''}`}
                      onClick={() => onSelect(svc.id)}
                      whileHover={{ scale: 1.04, y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      style={{ '--card-accent': svc.accent || '#5865f2' }}
                      title={svc.name}
                    >
                      <div className="launch-screen__card-icon">
                        {svc.iconUrl
                          ? <img src={svc.iconUrl} alt="" draggable={false} />
                          : <BrandIcon id={svc.icon} />}
                      </div>
                      <span className="launch-screen__card-name">{svc.name}</span>
                      {hidden && <span className="launch-screen__card-badge">скрыт</span>}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
