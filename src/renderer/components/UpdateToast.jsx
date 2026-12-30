import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import './updateToast.css';
import { collect } from './Vault.jsx';

export const errors = {
  backup: 'Копия не создана. Проверь место на диске и размер вложений. Автоустановка приостановлена.',
  network: 'Проверь подключение и повтори попытку. Если сервер поддерживает докачку, загрузка установщика продолжится с места обрыва.',
  space: 'Освободи место на диске и повтори загрузку.',
  integrity: 'Файл не прошёл проверку. Скачай обновление ещё раз.',
  unknown: 'Попробуй ещё раз чуть позже.',
};

function StatusIcon({ ready, failed }) {
  return (
    <svg className="update-toast__symbol" viewBox="0 0 24 24" aria-hidden="true">
      {ready || failed ? <>
        <circle cx="12" cy="12" r="10" />
        <path d={ready ? 'm7.5 12 3 3 6-6' : 'M12 7v6m0 4v-.05'}/>
      </> : <path d="M12 3v12m-5-5 5 5 5-5M2 16v3q0 2 2 2h16q2 0 2-2v-3"/>}
    </svg>
  );
}

export default function UpdateToast({ paused = false }) {
  const [info, setInfo] = useState({ event: 'none' });
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const reduced = useReducedMotion();
  const api = window.chinazes?.updater;
  useEffect(()=>{
    if(info.event !== 'backup' || !info.token) return;
    let active = true;
    collect().catch(()=>null).then(data=>{
      if (active) api.snapshot(info.token,data).catch(()=>api.snapshot(info.token,null).catch(()=>{}));
    });
    return ()=>{active=false;};
  },[info.token,api]);

  useEffect(() => {
    if (!api) return;
    let active = true;
    let received = false;
    const off = api.on((event, payload) => {
      received = true;
      setInfo(payload);
      setBusy(false);
      if (event !== 'progress' && event !== 'backup') setHidden(false);
    });
    api.state().then(initial => {
      if (active && !received && initial?.event) setInfo(initial);
    }).catch(() => {});
    return () => { active = false; off(); };
  }, [api]);

  const ready = info.event === 'downloaded';
  const failed = info.event === 'error';
  const checking = info.event === 'available' || info.event === 'backup';
  const title = ready ? 'Обновление готово' : failed ? 'Не удалось обновить' : info.event==='backup' ? 'Сохраняем резервную копию' : 'Загрузка обновления';
  const subtitle = ready
    ? 'Версия ' + info.version + (info.onQuit ? ' установится при выходе.' : ' готова к установке.')
    : failed ? errors[info.reason] || errors.unknown : 'Chinazes ' + info.version;
  const percent = Math.round(info.percent || 0);
  const mb = n => (n / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  async function proceed() {
    if (busy) return;
    setBusy(true);
    try {
      if (ready) {
        if (!await api.install()) setBusy(false);
      } else {
        await api.check();
        setBusy(false);
      }
    } catch {
      setInfo({ event: 'error' });
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {!paused && !hidden && !info.deferred && !['none', 'checking'].includes(info.event) && (
        <motion.aside className="update-toast" aria-label="Обновление Chinazes"
          initial={{ y: reduced ? 0 : 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : .18 }}>
          <svg className="update-toast__orbit" viewBox="0 0 150 54" aria-hidden="true">
            <defs>
              <linearGradient id="chez-update-tail">
                <stop stopColor="currentColor" stopOpacity="0"/>
                <stop offset=".7" stopColor="currentColor"/>
                <stop offset="1" stopColor="currentColor" stopOpacity=".08"/>
              </linearGradient>
            </defs>
            <path stroke="url(#chez-update-tail)" strokeWidth=".8" fill="none" d="M0 49Q100 -22 149 44"/>
            <path fill="currentColor" d="M100 1Q102 14 115 16Q102 18 100 31Q98 18 85 16Q98 14 100 1"/>
          </svg>
          <button className="update-toast__close" onClick={() => setHidden(true)} aria-label="Скрыть уведомление">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" strokeWidth="2" d="m5 5 14 14m0-14L5 19"/></svg>
          </button>
          <div className="update-toast__head" role="status">
            <StatusIcon ready={ready} failed={failed}/>
            <div><strong>{title}</strong><p>{subtitle}</p></div>
          </div>
          {ready || failed ? (
            <div className="update-toast__actions">
              <button onClick={async () => {
                if (!ready || await api.defer().catch(() => false)) setHidden(true);
              }}>Позже</button>
              <button className="update-toast__primary" disabled={busy} onClick={proceed}>
                {ready ? (busy ? 'Перезапускаем…' : 'Перезапустить') : (busy ? 'Проверяем…' : 'Повторить')}
              </button>
            </div>
          ) : (
            <>
              <div className="update-toast__stats">
                <span>{info.total > 0 && info.transferred >= 0
                  ? mb(info.transferred) + ' из ' + mb(info.total) + ' МБ' : 'Можно продолжать работу'}</span>
                <b>{checking ? 'Подготовка…' : percent + '%'}</b>
              </div>
              <div className="update-toast__track" role="progressbar" aria-label="Загрузка обновления"
                aria-valuenow={checking ? undefined : percent}>
                <i style={{ width: checking ? '38%' : percent + '%' }} />
              </div>
            </>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
