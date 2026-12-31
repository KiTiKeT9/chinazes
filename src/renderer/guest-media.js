import { attachAudio } from './audio.js';
import {mixFor,read} from './hub.js';
import {eqKey,settings,providers} from './chez-player.mjs';
import {musicItem, listening} from './music.mjs';
import {getLibrary, editMusic} from './music-store.js';
// Only one tab in a pane owns its media controls. Do not let a late pause
// or teardown from the previous tab remove the newly active source.
const channels = new Map();
const changed = () => window.dispatchEvent(new Event('chinazes:media-views'));

// Let a newly opened Chez Player attach to an already playing tab without
// navigating it or copying credentials out of the service partition.
export function playingTabs() {
  return [...channels.values()].map(channel=>channel.snapshot).filter(Boolean);
}

// Only report guests that can actually play in this window. A service can
// have several preloaded tabs, but only one owns its transport per pane.
export function mediaViews(refresh = false) {
  const views = [];
  for (const [view, channel] of channels) {
    if (!view.isConnected || channel.mode === 'off') continue;
    const {slot, name, mode} = channel;
    let muted = false;
    try {
      if (refresh) view.send('chinazes:media-refresh');
      muted = view.isAudioMuted();
    } catch {} // The guest may still be loading.
    views.push({id:slot, name, mode, muted});
  }
  return views;
}

export function bindMedia(view, service, slot = service.id) {
  const player = slot.endsWith('@chez-player');
  const audio = attachAudio(view, service.id, player);
  const listened = listening();
  let reported = null;
  let snapshot = null;
  const music = providers.some(p=>p.id===(service.account || service.id));
  let applied=false;
  function equalize(event) {
    if (!music || (event?.detail?.id && event.detail.id!==service.id)) return;
    const eq=settings(event?.detail?.eq ?? read(eqKey(service.id),null));
    if (eq.enabled || applied) {
      try {view.send('chinazes:equalizer',eq);applied=eq.enabled;}catch{}
    }
  }
  function storage(event) {
    if (event.key===eqKey(service.id)) equalize();
  }
  if (music) {
    window.addEventListener('chinazes:player-eq',equalize);
    window.addEventListener('storage',storage);
  }
  let mode = 'off';
  function report(state) {
    if (!state && !reported) return;
    if (music && state && !reported) equalize();
    if (player && state && !state.paused && (!reported || reported.paused)) {
      for (const other of playingTabs()) {
        if (other.view===view || other.state.paused || (!other.slot.endsWith('@chez-player') && other.id!==service.id)) continue;
        try {other.view.send('chinazes:media-cmd',{action:'pause'});}catch{}
      }
    }
    reported = state;
    let item = null;
    if (state) {
      try { item = musicItem(service.id, service.name, state, view.getURL()); } catch {}
    }
    const mix = mixFor(service.id);
    const playing = state && !state.paused && state.volume !== 0 && !mix.muted && mix.volume > 0;
    if (listened(getLibrary().record ? item : null, playing, Date.now())) editMusic('listen', item);
    snapshot=state ? {id:service.id,slot,view,state,item,updatedAt:Date.now()} : null;
    window.dispatchEvent(
      new CustomEvent('chinazes-media-state', {
        detail: { serviceId: slot, serviceName: service.name, sender: view, state, item },
      }),
    );
  }
  function clear() {
    report(null);
  }
  function onIpc(event) {
    if (player && event.channel==='chinazes:player-ended' && reported && reported.trackSerial===event.args?.[0]) {
      window.dispatchEvent(new CustomEvent('chinazes:player-ended',{detail:{view,state:reported}}));
      return;
    }
    if (event.channel !== 'chinazes:media-state') return;
    const state = event.args?.[0];
    if (
      mode === 'off' ||
      !view.isConnected ||
      !state ||
      state.muted ||
      !Number.isFinite(state.duration) ||
      (state.duration <= 0 && !state.live)
    )
      return clear();
    // A hidden page may continue an existing track but must not claim the
    // transport for an autoplay preview or an unrelated paused element.
    const vkMusic = (service.account || service.id) === 'vk' && state.kind === 'audio';
    if (!reported && (state.paused || (mode !== 'visible' && !vkMusic && !player))) return;
    if (mode === 'background' && state.paused && !vkMusic && !player) return clear();
    report(state);
  }
  function refresh() {
    try {
      audio.apply(mode);
      if (mode !== 'off') view.send('chinazes:media-refresh');
    } catch {} // dom-ready will apply the policy once the guest exists.
  }
  function navigate(event) {
    if (event.isMainFrame !== false && !event.isInPlace) clear();
  }
  const events = {
    'ipc-message': onIpc,
    'dom-ready': refresh,
    'did-start-navigation': navigate,
    'render-process-gone': clear,
    destroyed: clear,
  };
  Object.entries(events).forEach(([type, fn]) => view.addEventListener(type, fn));
  channels.set(view, {
    slot, name:service.name,
    get snapshot() { return snapshot; },
    get mode() { return mode; },
    setMode(next) {
      if (mode === next) return;
      mode = next;
      const vkMusic = (service.account || service.id) === 'vk' && reported?.kind === 'audio';
      if (mode === 'off' || (mode === 'background' && reported?.paused && !vkMusic && !player)) clear();
      refresh();
      changed();
    },
  });
  return () => {
    window.removeEventListener('chinazes:player-eq',equalize);
    window.removeEventListener('storage',storage);
    audio.dispose();
    channels.delete(view);
    changed();
    Object.entries(events).forEach(([type, fn]) => view.removeEventListener(type, fn));
    clear();
  };
}

export function setMediaMode(view, visible, background) {
  channels.get(view)?.setMode(visible ? 'visible' : background ? 'background' : 'off');
}
