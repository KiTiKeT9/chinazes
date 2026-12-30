import React, { useEffect, useState } from 'react';
import { getHub, updateHub, useHub } from '../hub.js';

export default function AssistantTimers() {
  const { timerAt, dndUntil, streamer } = useHub();
  const [alarm, show] = useState(false);
  useEffect(() => {
    if (!timerAt && !dndUntil) return;
    let id;
    function tick() {
      clearTimeout(id);
      const prefs = getHub();
      const now = Date.now();
      const patch = {};
      if (prefs.dndUntil && prefs.dndUntil <= now) Object.assign(patch, { dndUntil: 0, dnd: false });
      if (prefs.timerAt && prefs.timerAt <= now) patch.timerAt = 0;
      if (Object.keys(patch).length && updateHub(patch)) {
        if (patch.timerAt === 0) {
          show(!getHub().dnd);
          window.dispatchEvent(
            new CustomEvent('chinazes-notification', {
              detail: {
                serviceId: 'assistant-timer',
                serviceName: 'Таймер',
                payload: { title: 'Время вышло', body: 'Таймер завершён', tag: String(prefs.timerAt) },
              },
            }),
          );
        }
        return;
      }
      const next = Math.min(...[prefs.timerAt, prefs.dndUntil].filter(Boolean));
      id = setTimeout(tick, Math.max(500, Math.min(next - now, 15000)));
    }
    tick();
    window.addEventListener('focus', tick);
    return () => {
      clearTimeout(id);
      window.removeEventListener('focus', tick);
    };
  }, [timerAt, dndUntil]);
  return (
    !streamer && alarm && (
      <div className="as-alarm" role="status">
        Время вышло
        <button className="ai-chip" onClick={() => show(false)}>
          Закрыть
        </button>
      </div>
    )
  );
}
