import { keepAudio } from '../hub.js';
import {bindMedia, setMediaMode} from '../guest-media.js';
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { watchPlugins } from '../plugins.js';

// Per-service CSS overrides injected into the webview after page load.
// Used mainly to force a dark color scheme on services that ignore
// `prefers-color-scheme: dark` (e.g. logged-out Gmail).
const SERVICE_CSS = {
  gmail: `
    :root { color-scheme: dark !important; }
    html, body { background: #0e0e10 !important; }
    /* Login pages */
    div[role="main"], .Bs, .nH, .aeI, .aDP, .ar4, .AO, .nv, .no { background: #0e0e10 !important; }
    /* Inbox shell */
    .gb_xd, .gb_Hd, .gb_Bd, .nH.bkK, .nH.aiw, .aiw, .nH.aeJ, .aeJ { background: #0e0e10 !important; }
    /* Generic light surfaces */
    [bgcolor="#ffffff"], [bgcolor="#FFFFFF"] { background-color: #161620 !important; }
    /* Text contrast bumps */
    body, .yW span, .y6 span, .y2 { color: #e6e8ff !important; }
    .yW span { color: rgba(230,232,255,0.62) !important; }
    /* Subject/preview text */
    .bog, .y6, .ar9 { color: #e6e8ff !important; }
    .y2 { color: rgba(230,232,255,0.55) !important; }
    /* Cards / dialogs */
    .Bu, .nv, .no, .Ar, .Am, .I5, .nH.if, .nH.bAw { background: #14141d !important; color: #e6e8ff !important; }
    /* Inputs */
    input, textarea, select { background: #1a1a25 !important; color: #e6e8ff !important; border-color: rgba(255,255,255,0.08) !important; }
    /* Buttons */
    .T-I.T-I-KE { background: #2a2c3d !important; color: #e6e8ff !important; box-shadow: none !important; }
    /* Scrollbars */
    ::-webkit-scrollbar { background: transparent; width: 10px; }
    ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 5px; }
  `,
};

const URL_KEY = (id) => `chinazes:last-url:${id}`;

function loadLastUrl(serviceId, fallback) {
  try {
    const u = localStorage.getItem(URL_KEY(serviceId));
    if (u && /^https?:\/\//.test(u)) return u;
  } catch {}
  return fallback;
}

export default function ServiceView({ service, visible, registerRef, mediaServiceId, onFailure, covered }) {
  const ref = useRef(null);
  const [loading, setLoading] = useState(true);
  // Use the last-known URL (persisted across app restarts) as initial src.
  const initialUrl = useRef(loadLastUrl(mediaServiceId || service.id, service.url)).current;

  React.useLayoutEffect(() => {
    const wv = ref.current;
    if (!wv) return;
    registerRef?.(wv);
    const onStart = () => { setLoading(true); onFailure?.(''); };
    const onStop = () => setLoading(false);
    const onFail = (e) => {
      if (e.isMainFrame && e.errorCode !== -3) onFailure?.('Ошибка загрузки страницы (' + e.errorCode + ').');
    };
    wv.addEventListener('did-fail-load', onFail);
    const onDomReady = () => {
      // Per-service custom CSS injection (e.g. Gmail dark mode).
      try {
        const css = SERVICE_CSS[service.account || service.id];
        if (css) wv.insertCSS(css);
      } catch {}
    };
    const onIpc = (e) => {
      if (e.channel === 'chinazes:download-video') {
        const url = e.args?.[0];
        if (url) {
          try { window.chinazes?.notes?.downloadVideo?.(url); } catch {}
        }
      } else if (e.channel === 'chinazes:notification') {
        try {
          window.dispatchEvent(new CustomEvent('chinazes-notification', {
            detail: { serviceId: service.id, serviceName: service.name, payload: e.args?.[0] || {} },
          }));
        } catch {}
      }
    };

    const onNavigate = (e) => {
      // Persist last URL so the next app start opens where the user left off.
      try {
        if (e?.isMainFrame!==false && e?.url && /^https?:\/\//.test(e.url)) {
          localStorage.setItem(URL_KEY(mediaServiceId || service.id), e.url);
        }
      } catch {}

    };
    const unwatch = watchPlugins(wv, service.account || service.id);
    const clearMedia = bindMedia(wv, service, mediaServiceId);
    wv.addEventListener('did-start-loading', onStart);
    wv.addEventListener('did-stop-loading', onStop);
    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('ipc-message', onIpc);
    wv.addEventListener('did-navigate', onNavigate);
    wv.addEventListener('did-navigate-in-page', onNavigate);
    
    return () => {
      wv.removeEventListener('did-fail-load', onFail);
      wv.removeEventListener('did-start-loading', onStart);
      wv.removeEventListener('did-stop-loading', onStop);
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('ipc-message', onIpc);
      wv.removeEventListener('did-navigate', onNavigate);
      wv.removeEventListener('did-navigate-in-page', onNavigate);
      clearMedia();
      unwatch();

      registerRef?.(null);
    };
  }, [registerRef, service.id, service.name, mediaServiceId, onFailure]);

  // Built-in defaults — services where audio should keep playing in background
  // (voice calls, streams, music). Custom services default to `false` (user can
  // enable manually via Settings). Per-service overrides via Settings.

  // Track whether the user has spent >3s on this service at least once.
  // Until then the guest is muted when hidden. Once eligible, music/calls
  // keep playing in background as long as the per-service toggle is on.
  const visitTimerRef = useRef(null);
  const [bgEligible, setBgEligible] = useState(false);
  useEffect(() => {
    if (visible && !bgEligible) {
      visitTimerRef.current = setTimeout(() => setBgEligible(true), 3000);
    }
    return () => clearTimeout(visitTimerRef.current);
  }, [visible, bgEligible]);

  // Re-read pref on every visibility flip and on storage events from Settings.
  const [keepBg, setKeepBg] = useState(() => keepAudio(service.id));
  useEffect(() => {
    const onStorage = (e) => {
      if (!e || e.type === "chinazes-prefs-changed" || e.key === `chinazes:keep-audio-bg:${service.id}`) {
        setKeepBg(keepAudio(service.id));
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('chinazes-prefs-changed', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('chinazes-prefs-changed', onStorage);
    };
  }, [service.id, service.custom]);

  React.useLayoutEffect(() => {
    const wv = ref.current;
    if (!wv) return;
    const allowBg = keepBg && bgEligible;
    setMediaMode(wv,visible && !covered,allowBg);
  }, [visible, keepBg, bgEligible, service.id, covered]);

  const allowBg = keepBg && bgEligible;
  const containerStyle = !visible
    ? allowBg || (service.account || service.id) === 'tiktok'
      ? { opacity: 0, visibility: 'hidden', position: 'absolute', pointerEvents: 'none', width: '100%', height: '100%' }
      : { display: 'none' }
    : {};

  return (
    <motion.div
      className="service"
      style={containerStyle}
      initial={false}
      animate={visible ? { opacity: 1 } : allowBg ? { opacity: 0 } : { opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      {loading && (
        <motion.div
          className="service__loader"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{ background: service.gradient }}
        >
          <div className="service__spinner" />
        </motion.div>
      )}
      <webview
        ref={ref}
        src={initialUrl}
        partition={service.partition}
        allowpopups="true"
        webpreferences={(service.account || service.id) === 'tiktok' ? 'autoplayPolicy=no-user-gesture-required' : 'autoplayPolicy=document-user-activation-required'}
        style={{ width: '100%', height: '100%' }}
      />
    </motion.div>
  );
}
