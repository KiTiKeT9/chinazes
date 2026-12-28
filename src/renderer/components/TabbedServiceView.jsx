import GuestLife from './GuestLife.jsx';
import {BrandIcon} from './Icons.jsx';
import { keepAudio } from '../hub.js';
import {bindMedia, setMediaMode} from '../guest-media.js';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { watchPlugins } from '../plugins.js';

function endTransfer() {
  document.querySelectorAll('.tab-transfer').forEach(el=>el.classList.remove('tab-transfer'));
  document.querySelectorAll('[data-tab-origin]').forEach(el=>delete el.dataset.tabOrigin);
  document.querySelectorAll('.tab-destination').forEach(el=>el.classList.remove('tab-destination'));
}
let tabSeq = 0;
const nextTabId = () => `t${++tabSeq}`;

import {useTabGroups,groupColors} from './WorkspaceTools.jsx';
const TABS_KEY = (id) => `chinazes:tabs:${id}`;

function loadTabs(service, mediaServiceId) {
  try {
    const raw = JSON.parse(localStorage.getItem(TABS_KEY(mediaServiceId || service.id)) || 'null');
    if (raw && Array.isArray(raw.tabs) && raw.tabs.length) {
      const tabs = raw.tabs
        .filter((t) => t && typeof t.url === 'string' && /^https?:\/\//.test(t.url))
        .map((t) => ({
          id: nextTabId(),
          // initialUrl is what the webview src is bound to. It NEVER changes after
          // mount — otherwise <webview src=...> would force a reload on every
          // navigation (e.g. YouTube end-of-video / Shorts swipe).
          initialUrl: t.url,
          url: t.url,
          title: t.title || service.name,
          pinned: t.pinned === true,
          favicon: t.favicon || null, group:groupColors.includes(t.group?.color)&&typeof t.group.name==='string'?t.group:null,
        }));
      if (tabs.length) {
        const activeIdx = Math.max(0, Math.min(raw.activeIndex ?? 0, tabs.length - 1));
        return { tabs, vertical: raw.vertical === true, activeId: tabs[activeIdx].id };
      }
    }
  } catch {}
  const t = {
    id: nextTabId(),
    initialUrl: service.url,
    url: service.url,
    title: service.name,
    favicon: null,
  };
  return { tabs: [t], activeId: t.id };
}

function TabGuest({id,setup,...props}) {
  const bind = useCallback(el=>setup(id,el),[id,setup]);
  const initialUrl=useRef(props.src);
  return <webview ref={bind} {...props} src={initialUrl.current}/>;
}

export default function TabbedServiceView({ service, visible, registerRef, mediaServiceId,registry,rememberClosed,pendingRestore }) {
  const [initial] = useState(()=>loadTabs(service, mediaServiceId));
  const [tabs, setTabs] = useState(initial.tabs);
  const [activeId, setActiveId] = useState(initial.activeId);
  const [vertical, setVertical] = useState(!!initial.vertical);
  const moving = useRef(null);
  useEffect(()=>()=>{
    if (registry?.drag?.slot===mediaServiceId) {registry.drag=null; endTransfer();}
  },[registry,mediaServiceId]);
  const [target, setTarget] = useState(null);
  function reorder(arr) {
    return arr.sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
  }
  function move(from, to) {
    if (!from || from === to) return;
    setTabs(old => {
      const start = old.findIndex(t => t.id === from);
      const end = old.findIndex(t => t.id === to);
      if (start < 0 || end < 0) return old;
      const next = old.slice();
      next.splice(end, 0, ...next.splice(start, 1));
      return reorder(next);
    });
  }
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInput, setUrlInput] = useState('');

  // Persist tabs (urls + active) on every change.
  useEffect(() => {
    try {
      const payload = {
        tabs: tabs.map((t) => ({ url: t.url, title: t.title, favicon: t.favicon,group:t.group,pinned:t.pinned })),
        vertical,
        activeIndex: tabs.findIndex((t) => t.id === activeId),
      };
      localStorage.setItem(TABS_KEY(mediaServiceId || service.id), JSON.stringify(payload));
    } catch {}
  }, [tabs, activeId, service.id, mediaServiceId, vertical]);

  const webviewRefs = useRef({}); // id -> webview
  const [loadingMap, setLoadingMap] = useState({});

  // Register active webview with parent for reload button.
  useEffect(() => {
    registerRef?.(webviewRefs.current[activeId] || null);
    return () => registerRef?.(null);
  }, [activeId, registerRef]);

  const addTab = useCallback((url) => {
    const u = url || service.url;
    const t = { id: nextTabId(), initialUrl: u, url: u, title: 'New Tab', favicon: null };
    setTabs((arr) => [...arr, t]);
    setActiveId(t.id);
  }, [service.url]);

  useEffect(()=>{
    if(!registry)return;
    function restore({url,title,index,group,pinned}){
      const item={id:nextTabId(),initialUrl:url,url,title,group,pinned,favicon:null};
      setTabs(old=>reorder([...old.slice(0,index),item,...old.slice(index)]));setActiveId(item.id)
    }
    registry.current.set(mediaServiceId,{tabs, restore, activate:setActiveId,
      guest:id=>webviewRefs.current[id],
      release:id=>{
        setTabs(old=>old.filter(t=>t.id!==id));
        setActiveId(current=>current===id ? tabs.find(t=>t.id!==id)?.id : current);
      },
    });
    if(pendingRestore.current?.slot===mediaServiceId){
      restore(pendingRestore.current);pendingRestore.current=null;
    }
    return()=>registry.current.delete(mediaServiceId);
  },[tabs,mediaServiceId,registry,pendingRestore]);
  const closeTab = useCallback((id) => {
    const index=tabs.findIndex(t=>t.id===id);
    if(index<0||tabs.length<2)return;
    const {url,title,group,pinned}=tabs[index];
    if(/^https?:\/\//i.test(url))rememberClosed?.({url,title,group,pinned,index,slot:mediaServiceId});
    setTabs((arr) => {
      const idx = arr.findIndex((t) => t.id === id);
      if (idx === -1 || arr.length === 1) return arr;
      const next = arr.filter((t) => t.id !== id);
      if (id === activeId) {
        const newIdx = Math.min(idx, next.length - 1);
        setActiveId(next[newIdx].id);
      }
      return next;
    });
    delete webviewRefs.current[id];
  }, [activeId,tabs,mediaServiceId,rememberClosed]);

  const patchTab = useCallback((id, patch) => {
    setTabs((arr) => reorder(arr.map((t) => (t.id === id ? { ...t, ...patch } : t))));
  }, []);

  const grouping=useTabGroups({tabs,patch:patchTab,select:setActiveId, move})
  // Attach events to each webview when it mounts.
  const subscriptions = useRef(new Map());
  const setupWebview = useCallback((id, wv) => {
    subscriptions.current.get(id)?.();
    subscriptions.current.delete(id);
    if (!wv) { delete webviewRefs.current[id]; return; }
    webviewRefs.current[id] = wv;

    const onStart = () => setLoadingMap((m) => ({ ...m, [id]: true }));
    const onStop  = () => setLoadingMap((m) => ({ ...m, [id]: false }));
    const unwatch = watchPlugins(wv, service.account || service.id);
    const clearMedia = bindMedia(wv, service, mediaServiceId);
    const onIpc = (ev) => {
      if (ev.channel === 'chinazes:download-video') {
        const url = ev.args?.[0];
        if (url) { try { window.chinazes?.notes?.downloadVideo?.(url); } catch {} }
      } else if (ev.channel === 'chinazes:notification') {
        try {
          window.dispatchEvent(new CustomEvent('chinazes-notification', {
            detail: { serviceId: service.id, serviceName: service.name, payload: ev.args?.[0] || {} },
          }));
        } catch {}
      }
    };
    const onTitle = (e) => patchTab(id, { title: e.title || 'Tab' });
    const onFavicon = (e) => patchTab(id, { favicon: e.favicons?.[0] || null });
    const onNewWindow = (e) => {
      e.preventDefault?.();
      // Same-origin → navigate current tab (prevents YouTube etc. creating
      // duplicate tabs for every video link they open via target=_blank).
      try {
        const curUrl = wv.getURL ? wv.getURL() : '';
        if (curUrl) {
          const curOrigin = new URL(curUrl).origin;
          const newOrigin = new URL(e.url).origin;
          if (curOrigin === newOrigin) {
            wv.loadURL(e.url).catch(() => {});
            return;
          }
        }
      } catch {}
      addTab(e.url);
    };
    const onNavigate = (e) => {if(e.isMainFrame!==false && /^https?:\/\//i.test(e.url))patchTab(id, { url: e.url });};

    const activate=()=>setActiveId(id);wv.addEventListener('cc-activate',activate);
    wv.addEventListener('did-start-loading', onStart);
    wv.addEventListener('did-stop-loading', onStop);
    wv.addEventListener('ipc-message', onIpc);
    wv.addEventListener('page-title-updated', onTitle);
    wv.addEventListener('page-favicon-updated', onFavicon);
    wv.addEventListener('new-window', onNewWindow);
    wv.addEventListener('did-navigate', onNavigate);
    wv.addEventListener('did-navigate-in-page', onNavigate);
    subscriptions.current.set(id, () => {
      clearMedia();
      unwatch();
      wv.removeEventListener('cc-activate',activate);wv.removeEventListener('did-start-loading', onStart);
      wv.removeEventListener('did-stop-loading', onStop);
      wv.removeEventListener('ipc-message', onIpc);
      wv.removeEventListener('page-title-updated', onTitle);
      wv.removeEventListener('page-favicon-updated', onFavicon);
      wv.removeEventListener('new-window', onNewWindow);
      wv.removeEventListener('did-navigate', onNavigate);
      wv.removeEventListener('did-navigate-in-page', onNavigate);
    });
  }, [addTab, patchTab, service.id, service.name, mediaServiceId]);

  // Mute audio of non-active tabs and non-visible service to prevent background autoplay.
  // Also mutes ALL audio for the first 3s of visibility to prevent autoplay shock
  // (TikTok, YouTube Shorts). After 3s, services with the per-service "keep audio
  // in background" flag keep playing while hidden so calls/streams/music don't
  // drop on tab switch.
  const visitTimerRef = useRef(null);
  const [bgEligible, setBgEligible] = useState(false);
  useEffect(() => {
    if (visible && !bgEligible) {
      visitTimerRef.current = setTimeout(() => setBgEligible(true), 3000);
    }
    return () => clearTimeout(visitTimerRef.current);
  }, [visible, bgEligible]);
  const [keepBg, setKeepBg] = useState(() => keepAudio(service.id));
  useEffect(() => {
    const onPrefs = (e) => {
      if (!e || e.key === `chinazes:keep-audio-bg:${service.id}` || e.type === 'chinazes-prefs-changed') {
        setKeepBg(keepAudio(service.id));
      }
    };
    window.addEventListener('storage', onPrefs);
    window.addEventListener('chinazes-prefs-changed', onPrefs);
    return () => {
      window.removeEventListener('storage', onPrefs);
      window.removeEventListener('chinazes-prefs-changed', onPrefs);
    };
  }, [service.id, service.custom]);
  useEffect(() => {
    Object.entries(webviewRefs.current).forEach(([id, wv]) => {
      if (!wv) return;
      setMediaMode(wv,visible && id===activeId,id===activeId && keepBg && bgEligible);
    });
  }, [visible, activeId, tabs, service.id, keepBg, bgEligible, setupWebview]);

  return (
    <motion.div
      className="service service--tabbed"
      data-vertical={vertical || undefined}
      style={{ display: visible ? 'flex' : 'none' }}
      initial={false}
      animate={visible ? { opacity: 1 } : { opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="tabs-title" style={{'--accent':service.accent}} data-icon={service.icon}>
        {service.iconUrl?<img src={service.iconUrl} alt=""/>:<BrandIcon id={service.icon}/>}
        <b>{service.name}</b>
      </div>
      {grouping.modal}
      <div className="tabs">
        <button className="tab-axis" title={vertical ? 'Вкладки сверху' : 'Вкладки слева'}
          aria-label="Вертикальные вкладки" aria-pressed={vertical} onClick={() => setVertical(v => !v)}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="3" width="16" height="14" rx="3"/><path d={vertical ? 'M2 8h16' : 'M8 3v14'}/>
          </svg>
        </button>
        <AnimatePresence initial={false}>
          {tabs.map((t) => (
            <motion.button
              key={t.id}
              draggable
              data-pinned={t.pinned || undefined}
              data-drop={target === t.id || undefined}
              onDragStart={e => {
                moving.current = t.id;
                e.dataTransfer.effectAllowed = 'copyMove';
                if (registry) {
                  registry.drag={slot:mediaServiceId,id:t.id};
                  const pane=e.currentTarget.closest('.pane');
                  pane.dataset.tabOrigin='true';
                  pane.closest('main')?.classList.add('tab-transfer');
                }
                e.dataTransfer.setData('application/x-chinazes-tab', t.id);
              }}
              onDragOver={e => {
                if (!moving.current) return;
                e.preventDefault();
                setTarget(t.id);
              }}
              onDrop={e => {
                if (!moving.current) return;
                e.preventDefault();
                move(moving.current, t.id);
                moving.current = null;
                setTarget(null);
              }}
              onDragEnd={e => {
                if (registry) registry.drag=null;
                moving.current = null;
                setTarget(null);
                endTransfer();
              }}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`tab-chip ${t.id === activeId ? 'tab-chip--active' : ''}`}
              onContextMenu={ev=>{ev.preventDefault();grouping.edit(t)}} onClick={() => setActiveId(t.id)}
              style={{ '--accent': service.accent }}
              title={t.url}
            >
              {t.pinned && <span className="tab-pin" aria-label="Закреплено">◆</span>}
              {t.group&&<span className="group-label" style={{color:t.group.color}} onClick={e=>{e.stopPropagation();grouping.edit(t)}}>{t.group.name}</span>}
              {t.favicon
                ? <img src={t.favicon} alt="" draggable={false} className="tab-chip__fav" />
                : <span className="tab-chip__fav tab-chip__fav--placeholder" />}
              <span className="tab-chip__title">{t.title}</span>
              {loadingMap[t.id] && <span className="tab-chip__spin" />}
              {tabs.length > 1 && (
                <span
                  className="tab-chip__close"
                  onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}
                  aria-label="Close tab"
                >×</span>
              )}
            </motion.button>
          ))}
        </AnimatePresence>
        <button
          className="tab-chip tab-chip--new"
          onClick={() => addTab()}
          title="New tab"
          aria-label="New tab"
        >+</button>
        {showUrlInput ? (
          <input
            className="input tab-url-input"
            placeholder="Вставьте ссылку и нажмите Enter"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const url = urlInput.trim();
                if (url) {
                  addTab(/^https?:\/\//i.test(url) ? url : 'https://' + url);
                  setUrlInput('');
                  setShowUrlInput(false);
                }
              }
              if (e.key === 'Escape') {
                setUrlInput('');
                setShowUrlInput(false);
              }
            }}
            onBlur={() => { if (!urlInput) setShowUrlInput(false); }}
            autoFocus
          />
        ) : (
          <button
            className="tab-chip tab-chip--new"
            onClick={() => setShowUrlInput(true)}
            title="Открыть по ссылке"
            aria-label="Open URL"
            style={{ fontSize: 16 }}
          >⊞</button>
        )}
      </div>

      <div className="service__webview-wrap">
        {/* Moving an Electron webview in the DOM reloads it. Keep guests in creation order. */}
        {tabs.slice().sort((a,b) => Number(a.id.slice(1)) - Number(b.id.slice(1))).map((t) => (
          <GuestLife key={t.id} service={service} pinned={t.pinned} active={visible && t.id===activeId} getView={()=>webviewRefs.current[t.id]}>
          <TabGuest
            id={t.id} setup={setupWebview}
            src={t.url}
            partition={service.partition}
            allowpopups="true"
            webpreferences="autoplayPolicy=document-user-activation-required"
            style={{
              width: '100%',
              height: '100%',
              display: t.id === activeId ? 'flex' : 'none',
            }}
          />
          </GuestLife>
        ))}
      </div>
    </motion.div>
  );
}
