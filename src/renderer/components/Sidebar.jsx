import {useAudio} from '../audio.js';
import {serviceOf} from '../panes.js';
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { BrandIcon, SettingsIcon, ShieldIcon, NotesIcon, AIIcon, AppsIcon, ShareIcon, ExternalWindowIcon } from './Icons.jsx';
import EqualizerCanvas from './EqualizerCanvas.jsx';
import { DockHandle } from './DockSettings.jsx';

function SidebarAvatar({ playing, accent }) {
  const [ok, setOk] = useState(true);
  if (!ok) {
    return (
      <motion.div
        className={`sidebar__logo-dot ${playing ? 'sidebar__logo-dot--playing' : ''}`}
        animate={playing ? {
          scale: [1, 1.18, 0.92, 1.08, 1],
          borderRadius: ['7px', '5px', '10px', '6px', '7px'],
          boxShadow: [
            `0 0 0 0 ${accent}00, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
            `0 0 22px 6px ${accent}50, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
            `0 0 8px 3px ${accent}30, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
            `0 0 16px 5px ${accent}40, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
            `0 0 0 0 ${accent}00, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
          ],
        } : {
          rotate: 360,
          scale: 1,
          borderRadius: '7px',
          boxShadow: `0 0 0 0 ${accent}00, 0 6px 24px -4px color-mix(in oklab, ${accent} 50%, transparent)`,
        }}
        transition={playing ? {
          duration: 1.6,
          repeat: Infinity,
          ease: 'easeInOut',
        } : {
          duration: 14,
          repeat: Infinity,
          ease: 'linear',
        }}
      />
    );
  }
  return (
    <motion.img
      src="avatar.png"
      alt="logo"
      className={`sidebar__avatar ${playing ? 'sidebar__avatar--playing' : ''}`}
      onError={() => setOk(false)}
      whileHover={playing ? undefined : { scale: 1.05, rotate: 6 }}
      animate={playing ? {
        scale: [1, 1.08, 0.96, 1.04, 1],
        boxShadow: [
          `0 0 0 2px ${accent}60, 0 0 18px 4px ${accent}30, 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
          `0 0 0 2px ${accent}C0, 0 0 28px 8px ${accent}50, 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
          `0 0 0 2px ${accent}80, 0 0 10px 3px ${accent}20, 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
          `0 0 0 2px ${accent}A0, 0 0 20px 6px ${accent}40, 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
          `0 0 0 2px ${accent}60, 0 0 18px 4px ${accent}30, 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
        ],
      } : {
        scale: 1,
        boxShadow: `0 0 0 2px color-mix(in oklab, ${accent} 70%, transparent), 0 8px 24px -8px color-mix(in oklab, ${accent} 60%, transparent)`,
      }}
      transition={playing ? {
        duration: 1.8,
        repeat: Infinity,
        ease: 'easeInOut',
      } : {
        type: 'spring', stiffness: 300, damping: 18,
      }}
      draggable={false}
    />
  );
}

function ServiceTab({ svc, isActive, isSecondary, onSelect, dragging, setDragging, index, dragService, playing }) {
  const pendingDrag = useRef(null);
  const tab=useRef(null);
  useEffect(()=>{
    if(isActive)tab.current?.scrollIntoView({inline:'nearest',block:'nearest'});
  },[isActive]);
  const moved = useRef(false);
  useEffect(() => () => pendingDrag.current?.(), []);

  function beginDrag(e) {
    if (e.button !== 0 || !e.isPrimary) return;
    pendingDrag.current?.();
    moved.current = false;
    const { pointerId, clientX, clientY } = e;
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const finish = (event) => {
      if (event?.pointerId != null && event.pointerId !== pointerId) return;
      controller.abort();
      pendingDrag.current = null;
      if (event?.type === 'pointerup' && moved.current)
        dragService.end(svc.id, { x: event.clientX, y: event.clientY });
      else dragService.cancel();
    };
    pendingDrag.current = finish;
    // Reordering can release pointer capture just before pointerup reaches the drop overlay.
    window.addEventListener('pointerup', finish, options);
    window.addEventListener('pointercancel', finish, options);
    window.addEventListener('blur', finish, { signal: controller.signal });
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape') finish();
    }, options);
    window.addEventListener('pointermove', event => {
      if (event.pointerId !== pointerId) return;
      if (!(event.buttons & 1)) return finish();
      if (!moved.current && Math.hypot(event.clientX - clientX, event.clientY - clientY) < 6) return;
      moved.current = true;
      dragService.move({ x: event.clientX, y: event.clientY });
    }, options);
    try { e.currentTarget.setPointerCapture(pointerId); } catch {}
    dragService.start();
  }

  return (
    <Reorder.Item
      value={svc.id}
      as="div"
      whileDrag={{ scale: 1.08, zIndex: 5 }}
      onDragStart={() => { setDragging(true); moved.current = true; }}
      onDragEnd={() => { setTimeout(() => setDragging(false), 50); }}
      className="tab-wrap"
      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
    >
      <button
        ref={tab}
        data-icon={svc.icon}
        className={`tab ${isActive ? 'tab--active tab--glass' : ''} ${isSecondary ? 'tab--secondary' : ''} ${dragging ? 'tab--dragging' : ''}`}
        onPointerDown={beginDrag}
        onClick={(e) => {
          if (moved.current && e.detail) return;
          onSelect(svc.id, { split: e.shiftKey || e.altKey });
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onSelect(svc.id, { split: true });
        }}
        style={{ '--accent': svc.accent }}
        aria-label={svc.name}
        title={`${svc.name}${index < 10 ? ` (Ctrl+${index === 9 ? 0 : index + 1})` : ''} — Shift + клик или правая кнопка для второй панели`}
      >
        <AnimatePresence>
          {isActive && (
            <motion.span
              layoutId="tab-indicator"
              className="tab__indicator"
              style={{ background: svc.gradient }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            />
          )}
        </AnimatePresence>

        <motion.span
          className="tab__icon"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.94 }}
          animate={{
            color: isActive ? svc.accent : 'rgba(230, 232, 255, 0.55)',
          }}
          transition={{ duration: 0.25 }}
        >
          {svc.iconUrl
            ? <img src={svc.iconUrl} alt="" className="tab__favicon" draggable={false} />
            : <BrandIcon id={svc.icon} />}
        </motion.span>

        {playing && <span className="tab-audio" title="Играет звук" aria-label="Играет звук"><i/><i/><i/></span>}
        <span className="tab__tooltip">{svc.name}</span>
      </button>
    </Reorder.Item>
  );
}

function MoreTools({glass,children}){
  const ref=useRef(null);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const dismiss=e=>{if(!ref.current?.contains(e.target))setOpen(false)};
    const escape=e=>{if(e.key==='Escape')setOpen(false)};
    document.addEventListener('pointerdown',dismiss);
    window.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',dismiss);window.removeEventListener('keydown',escape)};
  },[open]);
  if(!glass)return children;
  return <div className="dock-more" ref={ref}>
    <button className="tab tab--bottom" aria-label="Другие инструменты" aria-expanded={open} onClick={()=>setOpen(!open)} title="Другие инструменты"><AppsIcon/></button>
    {open&&<div className="dock-tools" onClick={()=>setOpen(false)}>{children}</div>}
  </div>
}

export default function Sidebar({
  edge,moveDock,onDockSettings,onConnection,
  glass, onHome, isHome, chatOpen,
  services,
  order,
  onReorder,
  dragService,
  active,
  secondary,
  onSelect,
  onOpenSettings,
  onOpenNotes,
  onOpenAI,
  onOpenApps,
  onOpenCoBrowse,
  proxyStatus,
  onOpenYouTubeMiniPlayer,
}) {
  const {playing}=useAudio();
  const vertical=!glass||edge==='left'||edge==='right';
  const strip=useRef(null);
  const [overflow,setOverflow]=useState(false);
  useEffect(()=>{
    if(!glass)return;
    const nav=strip.current;
    const measure=()=>{
      const size=vertical?'height':'width';
      const space=vertical?nav.clientHeight:nav.clientWidth;
      const gap=parseFloat(getComputedStyle(nav).gap)||0;
      const item=nav.firstElementChild?.getBoundingClientRect()[size]||0;
      setOverflow(item>0 && (item+gap)*services.length-gap>space+1);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(nav);
    if(nav.firstElementChild)observer.observe(nav.firstElementChild);
    measure();
    nav.querySelector('.tab--active')?.scrollIntoView({inline:'nearest',block:'nearest'});
    return ()=>observer.disconnect();
  },[glass,services.length,vertical]);
  function scrollApps(direction){
    const nav=strip.current;
    const step=direction*Math.max(58,(vertical?nav.clientHeight:nav.clientWidth)*.8);
    nav.scrollBy({[vertical?'top':'left']:step,behavior:'smooth'});
  }
  const [dragging, setDragging] = useState(false);
  const [mediaPlaying, setMediaPlaying] = useState(false);
  const [mediaVolume, setMediaVolume] = useState(0);
  const [mediaAccent, setMediaAccent] = useState(services.find((s) => s.id === active)?.accent || '#888');

  useEffect(() => {
    function onMedia(ev) {
      const { serviceId, state } = ev.detail || {};
      if (!serviceId || !state) { setMediaPlaying(false); setMediaVolume(0); return; }
      const playing = !state.paused && state.duration > 0;
      setMediaPlaying(playing);
      setMediaVolume(state.volume || 0);
      if (playing) {
        const svc = services.find((s) => s.id === serviceOf(serviceId));
        if (svc?.accent) setMediaAccent(svc.accent);
      }
    }
    window.addEventListener('chinazes-selected-media', onMedia);
    return () => window.removeEventListener('chinazes-selected-media', onMedia);
  }, [services]);

  return (
    <aside className="sidebar">
      <EqualizerCanvas playing={mediaPlaying} vertical={vertical} volume={mediaVolume} />
      {glass&&<DockHandle moveDock={moveDock} onSettings={onDockSettings}/>}
      {glass?<button className="tab dock-home" title="Главная" aria-label="Главная" aria-pressed={isHome} onClick={onHome}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="m3 10 9-7.5 9 7.5v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>
        </svg>
      </button>:<div className="sidebar__logo">
        <SidebarAvatar playing={mediaPlaying} accent={mediaAccent} />
      </div>}

      <div className="dock-strip">
      {glass&&overflow&&<button className="dock-step dock-prev" onClick={()=>scrollApps(-1)} aria-label="Предыдущие приложения">‹</button>}
      <Reorder.Group ref={strip} layoutScroll
        axis={vertical?'y':'x'}
        onWheel={e=>{
          if(!vertical&&Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY;
        }}
        values={order}
        onReorder={onReorder}
        className="sidebar__nav"
        as="nav"
      >
        {services.map((svc, idx) => (
          <ServiceTab
            key={svc.id}
            svc={svc}
            playing={playing.includes(svc.id)}
            dragService={dragService}
            index={idx}
            isActive={!isHome&&active === svc.id}
            isSecondary={!isHome&&secondary.includes(svc.id)}
            onSelect={onSelect}
            dragging={dragging}
            setDragging={setDragging}
          />
        ))}
      </Reorder.Group>
      {glass&&overflow&&<button className="dock-step dock-next" onClick={()=>scrollApps(1)} aria-label="Следующие приложения">›</button>}
      </div>

      <div className="sidebar__bottom">
        <MoreTools glass={glass}>
        {onOpenYouTubeMiniPlayer && (
          <button
            className={glass?'tab tab--bottom':'tab tab--bottom youtube-window-btn'}
            onClick={onOpenYouTubeMiniPlayer}
            aria-label="YouTube mini player"
            title="Открыть мини-плеер YouTube поверх других окон"
            style={glass?undefined:{ color: '#FF0033' }}
          >
            <ExternalWindowIcon />{glass&&<span>Мини-плеер YouTube</span>}
          </button>
        )}
        {onOpenCoBrowse && (
          <button
            className="tab tab--bottom"
            onClick={onOpenCoBrowse}
            aria-label="Co-browse"
            title="Совместный просмотр"
          >
            <ShareIcon />{glass&&<span>Совместный просмотр</span>}
          </button>
        )}
        {onOpenApps && (
          <button
            className="tab tab--bottom"
            onClick={onOpenApps}
            aria-label="Apps"
            title="Приложения и игры"
          >
            <AppsIcon />{glass&&<span>Приложения и игры</span>}
          </button>
        )}
        {glass&&<button className={`tab tab--bottom proxy-pill proxy-pill--${proxyStatus}`} title="Подключение" onClick={onConnection}><ShieldIcon /><span>Подключение</span></button>}
        {glass&&<button className="tab tab--bottom" title="Настроить панель" onClick={onDockSettings}><SettingsIcon/><span>Настроить панель</span></button>}
        </MoreTools>
        {onOpenAI && (
          <button
            className="tab tab--bottom dock-ai"
            aria-pressed={chatOpen}
            onClick={onOpenAI}
            aria-label="AI Chat"
            title="Ассистенты · чат и память"
          >
            {glass?<svg viewBox="0 0 28 28" width="29" height="29" fill="currentColor"><path d="M14 0C16 11 17 12 28 14C17 16 16 17 14 28C12 17 11 16 0 14C11 12 12 11 14 0"/></svg>:<AIIcon />}
          </button>
        )}
        {onOpenNotes && (
          <button
            className="tab tab--bottom"
            onClick={onOpenNotes}
            aria-label="Notes"
            title="Заметки"
          >
            <NotesIcon />
          </button>
        )}
        {!glass&&<button
          className={`tab tab--bottom proxy-pill proxy-pill--${proxyStatus}`}
          title={`Proxy: ${proxyStatus}`}
          onClick={onOpenSettings}
        >
          <ShieldIcon />
        </button>}
        <button
          className="tab tab--bottom"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Настройки"
        >
          <SettingsIcon />
        </button>
      </div>
    </aside>
  );
}
