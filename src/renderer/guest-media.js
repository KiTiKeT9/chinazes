import { attachAudio } from './audio.js';
// Only one tab in a pane owns its media controls. Do not let a late pause
// or teardown from the previous tab remove the newly active source.
const channels = new Map();
const changed = () => window.dispatchEvent(new Event('chinazes:media-views'));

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
  const audio = attachAudio(view, service.id);
  let reported = null;
  let mode = 'off';
  function report(state) {
    if (!state && !reported) return;
    reported = state;
    window.dispatchEvent(
      new CustomEvent('chinazes-media-state', {
        detail: { serviceId: slot, serviceName: service.name, sender: view, state },
      }),
    );
  }
  function clear() {
    report(null);
  }
  function onIpc(event) {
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
    const vkMusic = service.id === 'vk' && state.kind === 'audio';
    if (!reported && (state.paused || (mode !== 'visible' && !vkMusic))) return;
    if (mode === 'background' && state.paused && !vkMusic) return clear();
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
    get mode() { return mode; },
    setMode(next) {
      if (mode === next) return;
      mode = next;
      const vkMusic = service.id === 'vk' && reported?.kind === 'audio';
      if (mode === 'off' || (mode === 'background' && reported?.paused && !vkMusic)) clear();
      refresh();
      changed();
    },
  });
  return () => {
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
