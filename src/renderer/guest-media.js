import { attachAudio } from './audio.js';
// Only one tab in a pane owns its media controls. Do not let a late pause
// or teardown from the previous tab remove the newly active source.
const channels = new WeakMap();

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
      state.duration <= 0
    )
      return clear();
    // A hidden page may continue an existing track but must not claim the
    // transport for an autoplay preview or an unrelated paused element.
    if (!reported && (state.paused || mode !== 'visible')) return;
    if (mode === 'background' && state.paused) return clear();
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
  channels.set(view, (next) => {
    if (mode === next) return;
    mode = next;
    if (mode === 'off' || (mode === 'background' && reported?.paused)) clear();
    refresh();
  });
  return () => {
    audio.dispose();
    channels.delete(view);
    Object.entries(events).forEach(([type, fn]) => view.removeEventListener(type, fn));
    clear();
  };
}

export function setMediaMode(view, visible, background) {
  channels.get(view)?.(visible ? 'visible' : background ? 'background' : 'off');
}
