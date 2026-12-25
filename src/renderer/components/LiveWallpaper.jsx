import React, { useEffect, useState } from 'react';

const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());
const unavailable = 'Связь со сценой прервалась. Показана обложка.';

// Exactly one local stream is shared between the background and the settings preview.
export function useLiveWallpaper(item, prefs, savingPower) {
  const [state, set] = useState({});
  const [attempt, retry] = useState(0);
  const [hidden, hide] = useState(document.hidden);
  const [reduced, reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const eligible = item?.source === 'engine' && item.preview && item.sceneProject !== false;
  const enabled = eligible && prefs.glass && prefs.scene === 'desktop' && prefs.desktopLive;
  const paused = savingPower || hidden || reduced;
  const index = item?.index ?? 0;
  const version = item?.version;
  const rate = React.useRef(prefs.desktopFps);
  rate.current = prefs.desktopFps;
  useEffect(() => {
    if (!enabled) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      hide(document.hidden);
      reduce(motion.matches);
    };
    change();
    document.addEventListener('visibilitychange', change);
    motion.addEventListener('change', change);
    return () => {
      document.removeEventListener('visibilitychange', change);
      motion.removeEventListener('change', change);
    };
  }, [enabled]);
  useEffect(() => {
    if (!enabled || paused) {
      set({});
      return;
    }
    const key = crypto.randomUUID();
    const request = (action) => window.chinazes.center.liveWallpaper({ action, key, index, version });
    let closed = false, stream, timer, check, probe;
    function cleanup() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      clearInterval(check);
      if (probe) probe.srcObject = null;
      stopTracks(stream);
      request('stop').catch(() => {});
    }
    function fail(error = unavailable) {
      if (closed) return;
      cleanup();
      set({ error });
    }
    async function start() {
      const result = await request('start');
      if (closed) return;
      if (!/^window:[1-9]\d*:0$/.test(result?.source)) return fail(result?.error);
      // No screen, microphone, loopback or fallback to the default source.
      const initialFps = rate.current;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: result.source, maxFrameRate: initialFps } },
      });
      if (closed) return stopTracks(stream);
      const track = stream.getVideoTracks()[0];
      track.onended = () => fail();
      check = setInterval(async () => {
        if (track.readyState === 'ended' || !(await request('check').catch(() => false))) fail();
      }, 3000);
      // Keep the cover visible until the renderer is actually producing a picture.
      probe = document.createElement('video');
      probe.muted = true;
      probe.srcObject = stream;
      await probe.play();
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 18;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      while (!closed) {
        ctx.drawImage(probe, 0, 0, 32, 18);
        const data = ctx.getImageData(0, 0, 32, 18).data;
        if (data.some((n, i) => i % 4 !== 3 && n > 8)) {
          clearTimeout(timer);
          probe.srcObject = null;
          set({ stream, version, initialFps });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
    }
    set({});
    timer = setTimeout(() => fail('Сцена не ответила. Показана обложка.'), 23000);
    start().catch(() => fail());
    return cleanup;
  }, [enabled, paused, version, index, attempt]);

  const stream = enabled && !paused && state.version === version ? state.stream : null;
  // The frame limit affects the local feed, never the user's desktop settings.
  useEffect(() => {
    const track = stream?.getVideoTracks()[0];
    const limit = prefs.desktopFps;
    if (!track || track.getSettings().frameRate === limit) return;
    let current = true;
    track.applyConstraints({ frameRate: { max: limit } }).catch(() => {
      // Retry a rate change once. A slower source can report less than the requested limit.
      if (current && limit !== state.initialFps) retry(n => n + 1);
    });
    return () => { current = false; };
  }, [stream, prefs.desktopFps, state.initialFps]);
  const text = !enabled ? 'Анимацию создаёт запущенный Wallpaper Engine.'
    : reduced ? 'Анимация отключена в параметрах Windows.'
    : paused ? 'Пауза для экономии ресурсов.'
    : state.error || (stream ? 'Сцена активна' : 'Запускаю сцену…');
  return { eligible, stream, text, error: enabled && !paused && state.error, retry: () => retry(n => n + 1) };
}

export function LiveVideo({ stream, className }) {
  const ref = React.useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => { el.srcObject = null; };
  }, [stream]);
  return <video ref={ref} className={className} muted autoPlay playsInline disablePictureInPicture />;
}
