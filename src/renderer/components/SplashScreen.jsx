import React, { useEffect } from 'react';
import { version } from '../../../package.json';
import './splash.css';

const SPLASH_MS = 3600;

export default function SplashScreen({ firstRun, onFinish }) {
  useEffect(() => {
    // A minimized window can suspend CSS animations before the last frame.
    const timer = setTimeout(() => onFinish(true), SPLASH_MS);
    function skip(event) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onFinish(true);
    }
    window.addEventListener('keydown', skip, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', skip, true);
    };
  }, [onFinish]);

  return (
    <div className="splash" role="status" style={{ '--splash-duration': SPLASH_MS + 'ms' }} onClick={() => onFinish(true)}>
      <svg className="splash__comet" viewBox="0 0 640 200" aria-hidden="true">
        <defs>
          <linearGradient id="comet-streak">
            <stop stopColor="#ff4335" stopOpacity="0" />
            <stop offset=".52" stopColor="#ff5643" />
            <stop offset=".7" stopColor="#ffded0" />
            <stop offset="1" stopColor="#ff5436" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M1 199 Q221 24 637 2" stroke="url(#comet-streak)" strokeWidth="2" fill="none" />
        <g transform="translate(443 23)">
          <path className="splash__star" fill="#ffb5a2" d="M1 -26 C0 -4 -2 -1 -21 1 C-2 2 -1 4 -1 26 C2 4 4 2 22 0 C3 -1 1 -4 1 -26Z" />
        </g>
      </svg>
      <div className="splash__portrait" aria-hidden="true" />
      <div className="splash__copy">
        <div className="splash__version">Версия {version}</div>
        <div className="splash__name">Chinazes</div>
        <div className="splash__line" aria-hidden="true" />
        <div className="splash__status">
          {firstRun ? 'Готовим первый запуск' : 'Открываем рабочее пространство'}
        </div>
      </div>
    </div>
  );
}
