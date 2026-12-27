import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rig } from './chezRig.js';
import { dress, orbit } from './orbit.js';
import { defaults } from './character.mjs';
import url from '../chez.glb?url';
import { lowPower } from '../hub.js';

export function mount(canvas, state, fail) {
  const config = state.current.character || defaults;
  const extra = config.model !== 'orbit' && config.accessory !== 'none' ? 0.072 : 0;
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  let saving = lowPower();
  renderer.setPixelRatio(Math.min(devicePixelRatio, saving ? 1 : 2));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2, 2, 2.5, -2.5, 0.1, 30);
  camera.position.set(0, 0.885, 9);
  const key = new T.DirectionalLight(0xfff1e6, 2);
  key.position.set(3, 5, 6);
  scene.add(key, new T.HemisphereLight(0xfff8fa, 0xffdbda, 2.1));
  const observer = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    camera.top = state.current.walking ? 0.97 : 0.91 + extra / 2;
    camera.bottom = -camera.top;
    camera.position.y = state.current.walking ? 0.942 : 1.78 + extra - (0.895 + extra / 2) / camera.zoom;
    camera.right = (camera.top * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  observer.observe(canvas);
  let dead = false,
    model,
    body,
    last = 0,
    look = 0;
  const move = (e) => {
    look = Math.max(-1, Math.min(1, (2 * e.clientX) / innerWidth - 1));
  };
  window.addEventListener('pointermove', move);
  const portrait = location.search === '?portrait=1' && !state.current.walking;
  let spin = portrait ? -Math.PI / 3 : 0,
    targetZoom = portrait ? 3.4 : 1,
    yaw = spin,
    drag = null;
  if (!state.current.walking) {
    canvas.style.cursor = 'grab';
    canvas.onpointerdown = (e) => {
      drag = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (drag !== null) {
        spin += (e.clientX - drag) * 0.016;
        drag = e.clientX;
      }
    };
    canvas.onlostpointercapture = () => {
      drag = null;
    };
    const zoom = (value) => {
      targetZoom = value;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      zoom(Math.max(1, Math.min(4, targetZoom - e.deltaY * 0.003)));
    };
    canvas.ondblclick = () => {
      spin = 0;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      zoom(targetZoom > 1 ? 1 : 3.5);
    };
  }
  function dispose(obj) {
    obj?.traverse((m) => {
      m.geometry?.dispose();
      m.material?.map?.dispose();
      m.material?.dispose();
    });
  }
  function loaded(avatar, bot) {
    if (dead) return dispose(avatar);
    model = avatar;
    scene.add(model);
    body = bot || rig(model);
    if (bot) {
      const tone = { night: 0x7170ae, mint: 0x89ebce }[config.outfit];
      if (tone) bot.hull.material.color.setHex(tone);
    }
    dress(model, bot?.head || model.getObjectByName('Head'), config, !!bot);
    state.current.onReady?.();
    renderer.setAnimationLoop((ms) => {
      if (document.hidden || ms - last < (saving ? 50 : 14)) return;
      if (saving !== lowPower()) {
        saving = !saving;
        renderer.setPixelRatio(Math.min(devicePixelRatio, saving ? 1 : 2));
      }
      const dt = Math.min(0.07, (ms - last) / 1000);
      last = ms;
      yaw = T.MathUtils.damp(yaw, spin, drag === null ? 14 : 28, dt);
      if (Math.abs(camera.zoom - targetZoom) > 0.0001) {
        camera.zoom = T.MathUtils.damp(camera.zoom, targetZoom, 13, dt);
        camera.position.y = 1.78 + extra - (0.895 + extra / 2) / camera.zoom;
        camera.updateProjectionMatrix();
      }
      body.animate(ms / 1000, state.current, look, yaw);
      renderer.render(scene, camera);
    });
  }
  if (config.model === 'orbit') {
    const bot = orbit();
    loaded(bot.model, bot);
  } else new GLTFLoader().load(url, ({ scene }) => loaded(scene), undefined, fail);
  return () => {
    dead = true;
    canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onlostpointercapture =
      canvas.onwheel =
      canvas.ondblclick =
        null;
    window.removeEventListener('pointermove', move);
    observer.disconnect();
    renderer.setAnimationLoop(null);
    body?.dispose();
    dispose(model);
    renderer.dispose();
  };
}
