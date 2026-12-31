import {startup,initialFocus,useSession,RecoveryNotice} from './components/WorkspaceTools.jsx';
import Center,{useCenterEvents,Schedule} from './components/Center'
import {usePalette} from './components/Palette'
import {useHub,powerMode} from './hub'
import {useGames,useLaunchEvents} from './components/gameSessions'
import {AmbientLight} from './components/Ambience.jsx';
import {canDetach} from './components/GuestLife.jsx';
import {dropZone,DropHint} from './components/SplitTools.jsx';
import Workspaces, {useWorkspaces,WorkspaceList} from './components/Workspaces.jsx';
import React, { useReducer, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { panesReducer, serviceOf, initialPanes,paneSlots } from './panes.js';
import LayoutMenu from './components/LayoutMenu.jsx';
import ServicePane from './components/ServicePane.jsx';
import Sidebar from './components/Sidebar.jsx';
import TitleBar from './components/TitleBar.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import NotesPanel from './components/NotesPanel.jsx';
import {RemoteBridge} from './components/Remote.jsx';
import ChezPlayer from './components/ChezPlayer.jsx';
import UpdateToast from './components/UpdateToast.jsx';
import ScreenSharePicker from './components/ScreenSharePicker.jsx';
import DownloadToast from './components/DownloadToast.jsx';
import AIChatPanel from './components/AIChatPanel.jsx';
import { useRegionKey } from './components/RegionShortcut.jsx';
import { useAssistantHub } from './components/assistantHub.js';
import AssistantTimers from './components/AssistantTimers.jsx';
import AppsLauncher from './components/AppsLauncher.jsx';
import CoBrowse from './components/CoBrowse.jsx';
import AIriIntegration from './components/AIriIntegration.jsx';
import LaunchScreen from './components/LaunchScreen.jsx';
import {useAppearance,SceneArt} from './components/Appearance.jsx';
import Snowfall from './components/Snowfall.jsx';
import {rememberTabs} from './components/Dashboard.jsx';
import QuickFind from './components/QuickFind.jsx';
import ServicePicker from './components/ServicePicker.jsx';
import SplashScreen from './components/SplashScreen.jsx';
import { useGamePanel } from './components/GameControls.jsx';
import { applyTheme, getStoredTheme } from './themes.js';
import { applyUIPrefs, loadUIPrefs, onUIPrefsChange, saveUIPrefs } from './ui-prefs.js';
import ViewControls from './components/ViewControls.jsx';
import { UA_PRESETS, getStoredUA } from './user-agents.js';
import { resolveServices, needsServiceSetup, loadHidden, saveHidden, addCustomService, removeCustomService } from './service-prefs.js';

const ORDER_KEY = 'chinazes:sidebar-order';
const SPLIT_RATIO_KEY = 'chinazes:split-ratio';

// One-shot migration: VK service URL changed from vk.com/ (stripped landing
// where QR auth doesn't complete) to id.vk.com/ (real auth domain). Existing
// users have the old URL cached in localStorage, force-reset it once.
(function migrateVkUrl() {
  try {
    const KEY = 'chinazes:migration:v1.16-vk-mobile';
    if (localStorage.getItem(KEY)) return;
    // Force-clear any cached VK URL — v1.16 switches to m.vk.com (mobile),
    // which has a working web auth flow inside Electron webviews. Previous
    // versions tried vk.com/ and id.vk.com/login, both of which fail.
    localStorage.removeItem('chinazes:last-url:vk');
    localStorage.setItem(KEY, '1');
  } catch {}
})();

function loadSplitRatio() {
  const v = parseFloat(localStorage.getItem(SPLIT_RATIO_KEY) || '0.5');
  return Number.isFinite(v) && v > 0.1 && v < 0.9 ? v : 0.5;
}

function loadOrder(allServices) {
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]');
    if (!Array.isArray(saved)) throw new Error();
    // Keep only ids that still exist + append any new services at the end.
    const known = new Set(allServices.map((s) => s.id));
    const filtered = saved.filter((id) => known.has(id));
    for (const s of allServices) if (!filtered.includes(s.id)) filtered.push(s.id);
    return filtered;
  } catch {
    return allServices.map((s) => s.id);
  }
}

export default function App() {
  const hubPrefs = useHub();
  const { active: gameSession } = useGames();
  const savingPower=['game','eco'].includes(powerMode())
  const appearance=useAppearance(savingPower);
  const {glass}=appearance.prefs;
 const palette=usePalette(appearance)
 appearance.fx=palette.effect
 appearance.speed=palette.speed
 appearance.resetEffect=id=>palette.update({effect:id==='auto'?'snow':id==='off'?'off':palette.effect==='off'?'flakes':palette.effect})
  const [chatWide,setChatWide]=useState(false);
  const [home,setHome]=useState(false);
  const [quick,setQuick]=useState(false);
  const registry=useRef(new Map());
  const closed=useRef([]);
  const pendingRestore=useRef(null);
  const rememberClosed=useCallback(item=>{closed.current=[item,...closed.current].slice(0,20)},[]);
  const [chatWidth,setChatWidth]=useState(()=>Math.min(52,Math.max(28,Number(localStorage.getItem('chinazes:chat-width'))||35)));
  const [returnToApp,reveal]=useReducer(n=>n+1,0);
  const showApp=useCallback(()=>{setHome(false);reveal()},[]);
  // Service catalog is dynamic now: built-ins + user-added customs, with hidden filter.
  // `servicesVersion` bumps whenever Settings modifies the catalog so we re-resolve.
  const [servicesVersion, setServicesVersion] = useState(0);
  const allServices = useMemo(() => {
    const list = resolveServices();
    // Optional native tools share the service picker with web apps.
    return [
      ...list,
      { id: 'organizer', name: 'Органайзер', icon: 'organizer', accent: '#06b6d4', virtual: 'organizer' },
      { id: 'zapret',    name: 'Zapret 2',    icon: 'zapret',    accent: '#ffd166', virtual: 'zapret' },
    ];
  }, [servicesVersion]);
  const [hiddenIds, setHiddenIds] = useState(loadHidden);
  const [picker, setPicker] = useState(() => needsServiceSetup() ? 'first' : null);
  const sidebarServices = useMemo(
    () => allServices.filter((s) => !hiddenIds.has(s.id)),
    [allServices, hiddenIds]
  );

  const [splashDone, setSplashDone] = useState(() =>
    savingPower || !palette.motion || matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [launchScreenEnabled, setLaunchScreenEnabled] = useState(() => localStorage.getItem('chinazes:launch-screen') !== '0');
  const [order, setOrder] = useState(() => loadOrder(allServices));
  const [panes, dispatch] = useReducer(panesReducer, null, () =>
    startup(sidebarServices,picker,!picker && !launchScreenEnabled ? loadOrder(sidebarServices)[0] || null : null));
  const [focus,setFocus]=useState(()=>initialFocus(panes));
  useSession(panes,!picker,focus);
  const [expanded,setExpanded]=useState(false);
  const currentSlot=focus || panes.left;
  useEffect(()=>rememberTabs([panes.left,panes.right,...(panes.extra||[])].filter(Boolean)),[panes.left,panes.right,panes.extra]);
  const active = serviceOf(currentSlot);
  const secondary = focus ? null : serviceOf(panes.right);
  const [splitRatio, setSplitRatio] = useState(loadSplitRatio);
  const [axis,setAxis]=useState(()=>localStorage.getItem('chinazes:axis')==='column'?'column':'row');
  const [cross,setCross]=useState(()=>Math.max(.2,Math.min(.8,Number(localStorage.getItem('chinazes:cross'))||.5)));
  function applyLayout(direction,ratio,second) {
    if(second!=null){const value=Math.max(.2,Math.min(.8,second));setCross(value);localStorage.setItem('chinazes:cross',String(value))}
    setAxis(direction);
    setSplitRatio(ratio);
    localStorage.setItem('chinazes:axis',direction);
    localStorage.setItem(SPLIT_RATIO_KEY,String(ratio));
  }
  const detached=useRef(new Map());
  const spaces=useWorkspaces({panes,dispatch,services:sidebarServices,axis,ratio:splitRatio,applyLayout,detached,setFocus});
 const [center,openCenter]=useCenterEvents(!picker)
 const [drop,setDrop]=useState(false);
  useEffect(()=>{setHome(false)},[panes.left,panes.right,glass]);
  useEffect(()=>{
    window.addEventListener('chinazes:space',showApp);
    return ()=>window.removeEventListener('chinazes:space',showApp);
  },[showApp]);
  const dragOrder=useRef(null);
  const paneOrder = paneSlots(panes).join('|');
  const previousOrder = useRef(paneOrder);
  useEffect(() => {
    if (previousOrder.current !== paneOrder) setFocus(null);
    previousOrder.current = paneOrder;
  }, [paneOrder]);
  const dragService={
    start(){dragOrder.current=order;},
    cancel(){setDrop(false);},
    move(point){setDrop(dropZone(dragRef.current?.getBoundingClientRect(),point)||false);},
    end(id,point){
      setDrop(false);
      const zone=dropZone(dragRef.current?.getBoundingClientRect(),point);
      if(!zone)return;
      showApp();
      if(detached.current.has(id)){window.chinazes.panels.focus(detached.current.get(id));return;}
      if(dragOrder.current)setOrder(dragOrder.current);
      setFocus(null);
      applyLayout(['top','bottom'].includes(zone)?'column':'row',splitRatio);
      dispatch({type:'place',id,before:['left','top'].includes(zone)});
    }
  };
  const [resizing, setResizing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(location.search === '?demo=plugins');
  const [settingsTab,setSettingsTab]=useState(location.search==='?demo=plugins'?'plugins':'connection');
  function openSettings(tab){
    setSettingsTab(tab);
    setSettingsOpen(true);
  }
  const [notesOpen, setNotesOpen] = useState(false);
  const [assistantRequest, requestAssistants] = useState(0);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [player, setPlayer] = useState(null);
  useEffect(()=>window.chinazes?.window?.onPlayerRestored?.(()=>{
    setPlayer(p=>p?.wide ? {...p,wide:false} : p);
  }),[]);
  const [coBrowseOpen, setCoBrowseOpen] = useState(false);
  const [youtubeMiniPlayerOpen, setYoutubeMiniPlayerOpen] = useState(false);
  const [uiPrefs, setUiPrefs] = useState(loadUIPrefs);
  useLaunchEvents(spaces, picker!=='first' && uiPrefs.features.apps)
  const {streamer} = hubPrefs;
  useEffect(()=>{
    const open=e=>{ if (!streamer) setPlayer({open:true,id:e.detail?.id}); };
    window.addEventListener('chinazes:open-player', open);
    return ()=>window.removeEventListener('chinazes:open-player', open);
  },[streamer]);
  const features = streamer ? {...uiPrefs.features, notes:false, ai:false} : uiPrefs.features;
  const overlayAvailable = useGamePanel(features, picker !== 'first');
  useEffect(()=>{
    if (streamer) {
      setPlayer(p=>p && {open:false});
      setChatWide(false);
      setAiChatOpen(false);
      setNotesOpen(false);
    }
  }, [streamer]);
  function updateUI(patch) {
    saveUIPrefs({...uiPrefs,...patch,features:{...uiPrefs.features,...patch.features}});
  }
  function setPinned(ids, pinned) {
    const removed = new Set(uiPrefs.unpinned);
    for (const id of ids) {
      if (pinned) removed.delete(id);
      else removed.add(id);
    }
    updateUI({ unpinned: [...removed] });
  }
  const [proxyState, setProxyState] = useState({
    status: 'disconnected',
    message: '',
    server: null,
    socksPort: 10808,
  });
  const [mediaPlaying, setMediaPlaying] = useState(false);
  const [mediaAccent, setMediaAccent] = useState('#5865f2');
  const [mediaVolume, setMediaVolume] = useState(0);

  // Listen for LaunchScreen setting changes from SettingsModal
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'chinazes:launch-screen') {
        const enabled = e.newValue !== '0';
        setLaunchScreenEnabled(enabled);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const webviewRefs = useRef({});
  const {request: assistantHub, music, inCall} = useAssistantHub({ panes, focus, axis, ratio: splitRatio, applyLayout, setFocus, showApp,
    views: webviewRefs, services: sidebarServices, dispatch, detached });
  const dragRef = useRef(null);

  useEffect(() => {
    applyTheme(getStoredTheme());
    applyUIPrefs(uiPrefs);
    const off = onUIPrefsChange(setUiPrefs);
    // Apply stored UA preset on app start (before webviews load).
    const stored = getStoredUA();
    const preset = UA_PRESETS.find((p) => p.id === stored) || UA_PRESETS[0];
    window.chinazes?.app?.setUserAgent?.(preset.ua || '');
    return off;
  }, []);

  useEffect(() => {
    if (!picker) localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  }, [order, picker]);

  useEffect(() => {
    if (!window.chinazes) return;
    window.chinazes.proxy.getState().then(setProxyState);
    const off = window.chinazes.proxy.onState(setProxyState);
    return () => off?.();
  }, []);

  // Track media playback for background wave animation.
  useEffect(() => {
    function onMedia(ev) {
      const { serviceId, state } = ev.detail || {};
      if (!serviceId || !state) { setMediaPlaying(false); setMediaVolume(0); return; }
      const playing = !state.paused;
      setMediaPlaying(playing);
      setMediaVolume(state.volume || 0);
      if (playing) {
        const svc = allServices.find((s) => s.id === serviceOf(serviceId));
        if (svc?.accent) setMediaAccent(svc.accent);
      }
    }
    window.addEventListener('chinazes-selected-media', onMedia);
    return () => window.removeEventListener('chinazes-selected-media', onMedia);
  }, [allServices]);

  // Re-derive `order` whenever new services appear or hidden state changes.
  useEffect(() => {
    setOrder((cur) => {
      const known = new Set(allServices.map((s) => s.id));
      const filtered = cur.filter((id) => known.has(id));
      for (const s of allServices) if (!filtered.includes(s.id)) filtered.push(s.id);
      return filtered;
    });
  }, [allServices]);

  const orderedServices = useMemo(
    () => order
      .map((id) => sidebarServices.find((s) => s.id === id))
      .filter(Boolean),
    [order, sidebarServices]
  );
  // Only the dock is filtered. The home screen, workspace and mounted guests use all enabled services.
  const dockServices = useMemo(() => glass
    ? orderedServices.filter(service => !uiPrefs.unpinned.includes(service.id))
    : orderedServices, [glass,orderedServices,uiPrefs.unpinned]);
  const activeSvc = useMemo(
    () => active ? (allServices.find((s) => s.id === active) || orderedServices[0] || allServices[0]) : null,
    [active, allServices, orderedServices]
  );
  const secondarySvc = useMemo(
    () => (secondary ? allServices.find((s) => s.id === secondary) : null),
    [secondary, allServices]
  );

  useEffect(() => {
    if (!picker) dispatch({type:'visible',ids:orderedServices.map(s=>s.id),auto:!launchScreenEnabled});
  }, [orderedServices,picker,launchScreenEnabled]);

  const onToggleHidden = useCallback((id) => {
    setHiddenIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      saveHidden(next);
      return next;
    });
  }, []);
  const onAddCustom = useCallback((entry) => {
    addCustomService(entry);
    setServicesVersion((v) => v + 1);
  }, []);
  const onRemoveCustom = useCallback((id) => {
    removeCustomService(id);
    setServicesVersion((v) => v + 1);
  }, []);

  const reloadActive = useCallback(() => {
    const wv = webviewRefs.current[currentSlot];
    if (!wv) return;
    try { wv.reload(); } catch {}
  }, [currentSlot]);

  const getActiveWebview = useCallback(() => webviewRefs.current[currentSlot] || null, [currentSlot]);

  useEffect(() => window.chinazes?.onMediaControl?.(cmd=>{
    if (!cmd?.service) return;
    const slot=cmd.service==='current' ? currentSlot :
      [panes.left,panes.right,...panes.mounted].find(key=>serviceOf(key)===cmd.service);
    try {webviewRefs.current[slot]?.send('chinazes:media-cmd',cmd);} catch {}
  }),[panes,currentSlot]);

  // Check YouTube mini player status on mount
  useEffect(() => {
    if (window.chinazes?.youtubeMiniPlayer?.isOpen) {
      window.chinazes.youtubeMiniPlayer.isOpen().then(setYoutubeMiniPlayerOpen);
    }
  }, []);

  const openYouTubeMiniPlayer = useCallback(async () => {
    try {
      // Get current video URL from active webview if YouTube is active
      let currentUrl = null;
      if (active === 'youtube' || activeSvc?.account === 'youtube') {
        const wv = webviewRefs.current[currentSlot];
        if (wv && wv.getURL) {
          try {
            currentUrl = wv.getURL();
          } catch (e) {
            // Fallback to youtube.com
            currentUrl = 'https://www.youtube.com/';
          }
        }
      }
      await window.chinazes?.youtubeMiniPlayer?.open(currentUrl, active);
      setYoutubeMiniPlayerOpen(true);
    } catch (e) {
      console.error('Failed to open YouTube mini player:', e);
    }
  }, [currentSlot]);

  // Ctrl+1…9 / Ctrl+0 — quick switch to the N-th service in sidebar order.
  // 1..9 → indices 0..8, 0 → index 9 (10th tab). Ignored when typing in inputs.
  // We listen both on the host window (for keystrokes in the chrome) and via
  // an IPC bridge from main.js (for keystrokes inside webviews).
  useEffect(() => {
    const switchTo = (key) => {
      if (picker || settingsOpen) return;
      const idx = key === '0' ? 9 : parseInt(key, 10) - 1;
      const svc = dockServices[idx];
      if (!svc) return;
      if(detached.current.has(svc.id)){window.chinazes.panels.focus(detached.current.get(svc.id));return;}
      setFocus(null);
      showApp();
      dispatch({type:'open',id:svc.id});
    };
    function shortcut(key){
      if(center||picker||settingsOpen||appsOpen||notesOpen||coBrowseOpen)return;
      if(key==='find')setQuick(open=>!open);
      if(key==='restore'&&!quick)restoreClosed();
    }
    const onKey = (e) => {
      if (center || player?.open) return;
      if(e.ctrlKey&&!e.altKey&&!e.metaKey&&((e.code==='KeyK'&&!e.shiftKey)||(e.code==='KeyT'&&e.shiftKey))){
        e.preventDefault();if(!e.repeat)shortcut(e.shiftKey?'restore':'find');return;
      }
      if(quick)return;
      if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
      if (e.key < '0' || e.key > '9') return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      e.preventDefault();
      switchTo(e.key);
    };
    window.addEventListener('keydown', onKey);
    const escape = () => {
      if (player?.open) {
        const karaoke=document.querySelector('.cp[open] .cs-exit');
        if(karaoke){karaoke.click();return;}
        setPlayer(p=>p?.wide ? {...p,wide:false} : {open:false});
        return;
      }
      if (center) return;
      if(quick){setQuick(false);return}
      if (picker || settingsOpen || appsOpen || notesOpen || coBrowseOpen || chatWide) return;
      if (drop || document.querySelector('.dock-guide,.hub-pop,.dock-tools')) return;
      if (expanded) setExpanded(false);
      else setFocus(null);
    };
    const onEscape = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.cl-editor[open]')) return;
      if (player?.open) e.preventDefault();
      if (!e.repeat) escape();
    };
    window.addEventListener('keydown', onEscape);
    const off = window.chinazes?.app?.onHotkey?.(({ key }) => {
      if (player?.open) {
        if (key==='Escape') escape();
        return;
      }
      if (!center) {
        if (key==='Escape') escape();
        else if (['find','restore'].includes(key)) shortcut(key);
        else if (!quick) switchTo(key);
      }
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEscape);
      off?.();
    };
  }, [dockServices, picker, settingsOpen, expanded, drop, appsOpen, notesOpen, coBrowseOpen, chatWide,quick,panes,center,player?.open]);

  // Ctrl+Shift+I / F12 — open DevTools for the currently focused webview.
  useEffect(() => {
    const onKey = (e) => {
      const isDev = (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i')) || e.key === 'F12';
      if (!isDev) return;
      e.preventDefault();
      const wv = webviewRefs.current[currentSlot];
      if (!wv) return;
      try {
        if (wv.isDevToolsOpened?.()) wv.closeDevTools();
        else wv.openDevTools();
      } catch {}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentSlot]);

  const [panelError,setPanelError]=useState('');
  const regionKey = useRegionKey(features.ai && !picker);
  const [region,setRegion] = useState(null);
  useEffect(()=>{
    if (!regionKey) return;
    return window.chinazes.chez.onRegion(result=>{
      if (result?.error) return setPanelError(result.error);
      if (!result?.image) return;
      if (settingsOpen || appsOpen || coBrowseOpen || (center && center.section!=='lab')) {
        setPanelError('Закрой открытое меню и выдели область ещё раз. Снимок удалён.');
        return;
      }
      setPanelError('');
      openCenter(null);
      setQuick(false);
      setExpanded(false);
      setNotesOpen(false);
      setRegion(result);
      setAiChatOpen(true);
    });
  },[regionKey,settingsOpen,appsOpen,coBrowseOpen,center]);
  useEffect(()=>{
    if (!region) return;
    if (!aiChatOpen || !features.ai) { setRegion(null); return; }
    const timer=setTimeout(()=>{
      setRegion(null);
      setPanelError('Чат не открылся вовремя. Выдели область ещё раз.');
    },15000);
    return ()=>clearTimeout(timer);
  },[region,aiChatOpen,features.ai]);
  useEffect(()=>{
    const api=window.chinazes?.panels;
    const off=api?.on('returned',({slot,before,index})=>{
      detached.current.delete(serviceOf(slot));
      if(sidebarServices.some(s=>s.id===serviceOf(slot)))dispatch({type:'return',slot,before,index});
    });
    const notify=api?.on('notification',detail=>window.dispatchEvent(new CustomEvent('chinazes-notification',{detail})));
    return ()=>{off?.();notify?.()};
  },[sidebarServices]);
  function dragTab(event) {
    const pane = event.target.closest('.pane:not(.pane--background)');
    const from = registry.drag;
    if (!from) return;
    const dest = pane?.dataset.slot;
    const active = event.currentTarget.querySelector('.tab-destination');
    if (active && active!==pane) active.classList.remove('tab-destination');
    if (!dest || from.slot===dest) return;
    event.preventDefault();
    event.dataTransfer.dropEffect=event.ctrlKey?'copy':'move';
    pane.classList.add('tab-destination');
  }
  async function dropTab(event) {
    const origin=registry.drag;
    const pane=event.target.closest('.pane:not(.pane--background)');
    const dest=pane?.dataset.slot;
    if (!origin || !dest || origin.slot===dest) return;
    event.preventDefault();
    pane.classList.remove('tab-destination');
    const copy=event.ctrlKey;
    const slots=paneSlots(panes);
    const src=registry.current.get(origin.slot);
    const tab=src?.tabs.find(t=>t.id===origin.id);
    if (!tab || !slots.includes(dest) || !slots.includes(origin.slot)) return;
    const id=serviceOf(origin.slot);
    if (src.tabs.length===1 && !copy && serviceOf(dest)!==id) {
      dispatch({type:'exchange',first:origin.slot,second:dest});
      return;
    }
    const keep=copy || src.tabs.length===1;
    const guest=src.guest(tab.id);
    if (!/^https?:\/\//i.test(tab.url)) return;
    try {
      if (!keep && guest && !await canDetach(guest)) {
        setPanelError('Вкладка занята. Сохрани ввод и останови воспроизведение или перетащи с Ctrl, чтобы открыть копию.');
        return;
      }
      if (!registry.current.get(origin.slot)?.tabs.some(t=>t.id===tab.id && t.url===tab.url)) return;
      // Preserve the service partition. Never silently open a private tab inside a different service.
      const existing = serviceOf(dest)===id ? dest : panes.mounted.find(slot=>serviceOf(slot)===id && !slots.includes(slot));
      const target = existing || [id,id+':copy',id+'@drop1',id+'@drop2'].find(slot=>!slots.includes(slot));
      if (!target || detached.current.has(id)) {setPanelError('Сначала верни отдельное окно.');return;}
      const group=registry.current.get(target);
      const entry={url:tab.url,title:tab.title,pinned:tab.pinned,group:tab.group};
      if (group) group.restore({...entry,index:group.tabs.length});
      else {
        const key='chinazes:tabs:'+target;
        const old=JSON.parse(localStorage.getItem(key)||'null');
        const tabs=Array.isArray(old?.tabs) ? old.tabs : [];
        const index=entry.pinned ? 0 : tabs.length;
        tabs.splice(index,0,entry);
        localStorage.setItem(key,JSON.stringify({tabs,activeIndex:index,vertical:!!old?.vertical}));
      }
      if (target!==dest) dispatch({type:'workspace',slots:slots.map(slot=>slot===dest ? target : slot)});
      if (!keep) src.release(tab.id);
      setPanelError('');
    } catch {setPanelError('Перенос не удался. Проверь загрузку страницы.');}
  }
  async function detach(slot){
    const before=slot===panes.left;
    const view=webviewRefs.current[slot];
    try{
      if(!view || !await canDetach(view.closest('.pane'))){
        setPanelError('Для переноса нужно дождаться загрузки, сохранить ввод и остановить воспроизведение или звонок.');
        return;
      }
      if(!await window.chinazes.panels.open({slot,source:view.getWebContentsId(),before,index:paneSlots(panes).indexOf(slot)}))throw Error();
      detached.current.set(serviceOf(slot),slot);
      setPanelError('');
      setFocus(null);
      dispatch({type:'detach',slot});
    }catch{setPanelError('Не получилось открыть отдельное окно. Панель осталась на месте.');}
  }
  const onSelectService = useCallback((id, opts = {}) => {
    if(detached.current.has(id)){window.chinazes.panels.focus(detached.current.get(id));return;}
    setFocus(null);
    showApp();
    dispatch({type:opts.split ? 'split' : 'open', id});
  }, []);
  function visitSlot(slot){
    const id=serviceOf(slot);
    if(!sidebarServices.some(s=>s.id===id))return;
    if(detached.current.has(id)){window.chinazes.panels.focus(detached.current.get(id));return}
    showApp();setFocus(null);dispatch({type:'visit',slot});
  }
  function restoreClosed(){
    while(closed.current.length){
      const item=closed.current[0];
      const id=serviceOf(item.slot);
      if(detached.current.has(id)){setPanelError('Сначала верни отдельное окно.');return}
      closed.current.shift();
      if(!sidebarServices.some(s=>s.id===id))continue;
      setPanelError('');
      if(item.pane){
        setFocus(null);showApp();
        applyLayout(item.axis,item.ratio,item.cross);
        dispatch({type:'workspace',slots:item.slots.filter(s=>sidebarServices.some(v=>v.id===serviceOf(s))&&!detached.current.has(serviceOf(s)))});
        return;
      }
      const group=registry.current.get(item.slot);
      if(group)group.restore(item);
      else pendingRestore.current=item;
      visitSlot(item.slot);
      return;
    }
    setPanelError('Нет недавно закрытых вкладок.');
  }
  function changePane(action){
    if(action.type==='closeAt')rememberClosed({pane:true,slot:action.slot,slots:paneSlots(panes),axis,ratio:splitRatio,cross});
    dispatch(action)
  }
  function askAssistant(prompt){
    if (streamer) return;
    setNotesOpen(false);setAiChatOpen(true);
    window.dispatchEvent(new CustomEvent('chinazes:ask',{detail:prompt}));
  }

  // Drag-to-resize divider. The transparent overlay (.resize-overlay below) intercepts
  // pointer events while dragging so the embedded <webview> tags don't capture them
  // (which is what was causing the slow / sticky drag).
  const onDividerMouseDown = useCallback((e,other=false) => {
    e.preventDefault();
    const container = dragRef.current;
    if (!container) return;
    setResizing(true);
    const rect = container.getBoundingClientRect();
    let lastRatio = other?cross:splitRatio;
    const onMove = (ev) => {
      const size=(axis==='column')!==other ? (ev.clientY-rect.top)/rect.height : (ev.clientX-rect.left)/rect.width;
      const min=other ? 0.2 : 0.15;
      lastRatio = Math.min(1-min, Math.max(min, size));
      (other?setCross:setSplitRatio)(lastRatio);
    };
    const onUp = () => {
      setResizing(false);
      try { localStorage.setItem(other?'chinazes:cross':SPLIT_RATIO_KEY, String(lastRatio)); } catch {}
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur',onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur',onUp);
  }, [splitRatio,axis,cross]);

  function saveSelection(selected) {
    const hidden = new Set(allServices.map(s=>s.id).filter(id=>!selected.has(id)));
    if (!saveHidden(hidden)) return false;
    setHiddenIds(hidden);
    setPicker(null);
    if (picker === 'first') openCenter({ section: 'desk' });
    return true;
  }

  const onHome=glass&&(home||!active);
  const canExpand=glass && !!active && !home && !picker && !chatWide;
  useEffect(()=>{if(!canExpand)setExpanded(false)},[canExpand]);
  const slots=focus ? [focus] : paneSlots(panes);
  const multi=slots.length>2;
  function arrange(keys,dir){
    if(keys.some(slot=>detached.current.has(serviceOf(slot))))return false;
    showApp();setFocus(null);applyLayout(dir,.5,.5);
    dispatch({type:'workspace',slots:keys});return true;
  }
  const toggleChat=()=>{setNotesOpen(false);setAiChatOpen(open=>!open)};
  return (
    <div
      className={'app'+(glass?' twilight':'')+(onHome?' at-home':'')+(picker?' choosing-apps':'')}
      data-magnify={palette.motion&&!savingPower?'yes':undefined} data-power={powerMode()}
      data-icon-motion={savingPower ? 'off' : palette.icons}
      data-scene={appearance.scene.id}
      data-dock={glass?uiPrefs.dockEdge:undefined}
      data-hide-dock={glass && uiPrefs.autoHide && !onHome && !picker && !expanded && !chatWide ? 'true':undefined}
      data-expanded={canExpand&&expanded?'true':undefined}
      style={{...appearance.style,'--iris':palette.color,'--chat-width':chatWidth+'vw', '--accent': activeSvc?.accent || '#5865f2', '--accent-gradient': activeSvc?.gradient || 'linear-gradient(135deg, #7289da 0%, #5865f2 100%)', '--media-accent': mediaPlaying ? mediaAccent : (activeSvc?.accent || '#5865f2') }}
    >
      {glass&&<SceneArt appearance={appearance} active={!center&&!savingPower&&onHome&&!settingsOpen&&!chatWide&&!picker&&!appsOpen&&!notesOpen&&!quick&&!coBrowseOpen}/>}
      {glass && <AmbientLight appearance={appearance} intensity={palette.prefs.light} saving={savingPower}/>}
      {uiPrefs.autoHide && !onHome && !picker && !expanded && !chatWide && glass && <div className="dock-sensor" aria-hidden="true"/>}
      {appearance.snow && !savingPower && !chatWide && !expanded && !settingsOpen && <Snowfall effect={palette.effect} speed={palette.speed} density={appearance.prefs.snowDensity} />}
      {appearance.notice&&<div className="look-notice" role="status">{appearance.notice}</div>}
      <div className="app__glow" />
      <TitleBar
        glass={glass}
        viewControls={canExpand && <ViewControls
          expanded={expanded} toggle={()=>setExpanded(value=>!value)}
          slots={slots} services={allServices} views={webviewRefs} axis={axis}>
          <LayoutMenu services={orderedServices} panes={panes} axis={axis} apply={arrange}/>
        </ViewControls>}
        tools={!picker && <Workspaces spaces={spaces} glass={glass}/>}
        services={sidebarServices}
        onOpenService={onSelectService}
        title={activeSvc ? (secondarySvc ? `${activeSvc.name} ⏐ ${secondarySvc.name}` : activeSvc.name) : 'Chinazes'}
        proxyStatus={proxyState.status}
        serverName={proxyState.server?.name}
        onReload={reloadActive}
        onOpenAI={!picker && features.ai ? toggleChat : null}
        activeServiceId={currentSlot}
        mediaPlaying={mediaPlaying}
        mediaVolume={mediaVolume}
      />
      <div className="app__body">
        {picker && <ServicePicker services={allServices}
          initial={picker === 'first' ? [] : orderedServices.map(s=>s.id)}
          onCancel={picker === 'edit' ? () => setPicker(null) : null}
          onSave={saveSelection} />}
        {picker!=='first' && <>
        <Sidebar
          glass={glass}
          edge={uiPrefs.dockEdge}
          moveDock={dockEdge=>updateUI({dockEdge})}
          onDockSettings={()=>openSettings('dock')}
          onConnection={()=>openSettings('connection')}
          onHome={()=>{setHome(value=>!value);reveal()}}
          isHome={onHome}
          chatOpen={aiChatOpen}
          services={dockServices}
          order={dockServices.map(s=>s.id)}
          onReorder={ids=>setOrder(previous=>{
            const visible = new Set(ids);
            let index=0;
            return previous.map(id=>visible.has(id) ? ids[index++] : id);
          })}
          dragService={dragService}
          active={active}
          secondary={slots.slice(1).map(serviceOf)}
          onSelect={onSelectService}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenPlayer={streamer ? null : () => setPlayer({open:true})}
          onOpenNotes={features.notes ? () => setNotesOpen(true) : null}
          onOpenAI={features.ai ? toggleChat : null}
          onOpenApps={uiPrefs.features.apps ? () => setAppsOpen(true) : null}
          onOpenCoBrowse={uiPrefs.features.cobrowse ? () => setCoBrowseOpen(true) : null}
          onOpenYouTubeMiniPlayer={hiddenIds.has('youtube') ? null : openYouTubeMiniPlayer}
          proxyStatus={proxyState.status}
        />
        <main onDragOver={dragTab} onDrop={dropTab} data-tiles={multi?slots.length:undefined} style={multi?{'--col':(axis==='column'?cross:splitRatio)*100+'%','--row':(axis==='column'?splitRatio:cross)*100+'%'}:undefined} inert={onHome||picker||chatWide?'':undefined} className={`app__content ${secondarySvc ? 'app__content--split' : ''} ${resizing ? 'app__content--resizing' : ''}`} ref={dragRef} data-axis={axis}>
          {drop!==false && <DropHint zone={drop}/>}
          {resizing && <div className="resize-overlay" />}
          {panes.mounted.map(slot => {
            const service=sidebarServices.find(s=>s.id===serviceOf(slot));
            return service && <ServicePane key={slot} glass={glass} slot={slot} service={service} panes={panes}
              theme={palette.prefs.panels?.[slot] ?? palette.prefs.panels?.[service.id]}
              detach={detach} axis={axis} focus={focus} setFocus={setFocus} applyLayout={applyLayout}
              registry={registry} rememberClosed={rememberClosed} pendingRestore={pendingRestore}
              dispatch={changePane} views={webviewRefs} ratio={splitRatio} covered={onHome || chatWide || !!picker} onSettings={()=>openSettings('connection')} />;
          })}
          {secondarySvc && !focus && <div className="pane-divider" style={{order:1}} onMouseDown={onDividerMouseDown} aria-label="Изменить ширину панелей"/>}
          {multi&&<div className="grid-divider" onMouseDown={e=>onDividerMouseDown(e,true)} aria-label="Размер второго ряда"/>}
        </main>
        </>}
      </div>
      {!splashDone && (
        <SplashScreen firstRun={picker === 'first'} onFinish={setSplashDone} />
      )}
      {!picker && (onHome || (!glass && !settingsOpen && !active && (launchScreenEnabled || !orderedServices.length))) && (
        <LaunchScreen
          search={()=>setQuick(true)} features={uiPrefs.features}
          visit={visitSlot}
          glass={glass}
          unpinned={uiPrefs.unpinned}
          setPinned={setPinned}
          spaces={spaces.items.length ? <WorkspaceList spaces={spaces} compact/> : null}
          services={orderedServices}
          onManage={() => setPicker('edit')}
          onSelect={onSelectService}
        />
      )}
      {!picker && <RecoveryNotice services={sidebarServices}
        restore={slots=>{setFocus(null);dispatch({type:'workspace',slots});showApp();}}
        diagnostics={()=>openCenter({section:'updates'})}/>}
      {panelError && <button className="hub-error" onClick={()=>setPanelError('')}>{panelError} ×</button>}
      {quick&&<QuickFind services={orderedServices} panes={panes} registry={registry} views={webviewRefs}
        open={onSelectService} visit={visitSlot} assistant={askAssistant} features={uiPrefs.features}
        settings={key=>openSettings(key==='dock'&&!glass?'appearance':key)} close={()=>setQuick(false)}
        canRestore={!!closed.current.length} restore={restoreClosed}/>}
      <SettingsModal
        tab={settingsTab}
        setTab={setSettingsTab}
        uiPrefs={uiPrefs}
        updateUI={updateUI}
        enabledServices={orderedServices}
        setPinned={setPinned}
        appearance={appearance}
        onAssistants={() => {if(streamer)return;setNotesOpen(false);setAiChatOpen(true);requestAssistants(n=>n+1);}}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        proxyState={proxyState}
        allServices={allServices}
        hiddenIds={hiddenIds}
        onToggleHidden={onToggleHidden}
        onAccountsChanged={() => setServicesVersion(v => v + 1)}
        onAddCustom={onAddCustom}
        onRemoveCustom={onRemoveCustom}
      />
      <RemoteBridge ai={features.ai}/>
      {player && <ChezPlayer open={player.open && !streamer} initial={player.id} services={allServices}
        streamer={streamer} restore={()=>setPlayer({open:true})} saving={savingPower || !palette.motion}
        wide={!!player.wide} expand={wide=>setPlayer(p=>p?.open ? {...p,wide} : p)}
        minimize={()=>setPlayer({open:false})} close={()=>setPlayer(null)}/>}
      <NotesPanel allowAI={features.ai} open={!streamer && notesOpen} onClose={() => setNotesOpen(false)} />
      <AssistantTimers />
      <Schedule/>
      {center&&<Center state={center} open={openCenter} palette={palette} appearance={appearance} panes={panes} services={sidebarServices} visit={visitSlot} views={webviewRefs} features={features} apps={()=>setAppsOpen(true)} chat={askAssistant} overlayAvailable={overlayAvailable} regionKey={regionKey}/>}

      {!streamer && <AIChatPanel region={region} consumeRegion={setRegion} regionKey={regionKey} reportRegion={setPanelError}
        suggestionKey={inCall || hubPrefs.chezHints === false ? null : gameSession ? 'game' : secondarySvc ? 'split' : music ? 'music' : null}
        onWideChange={setChatWide} glass={glass} returnToApp={returnToApp} setChatWidth={setChatWidth} chatWidth={chatWidth} assistantRequest={assistantRequest} hub={assistantHub} onOpen={() => { setNotesOpen(false); setAiChatOpen(true); }} open={aiChatOpen} onClose={() => setAiChatOpen(false)} />}
      <AppsLauncher services={sidebarServices} open={appsOpen} onClose={() => setAppsOpen(false)} />
      <CoBrowse open={coBrowseOpen} onClose={() => setCoBrowseOpen(false)} getActiveWebview={getActiveWebview} />
      <UpdateToast paused={streamer || !splashDone || !!picker || !!center} />
      <ScreenSharePicker />
      {!streamer && <DownloadToast />}
      <AIriIntegration enabled={uiPrefs.features.airi} />
    </div>
  );
}
