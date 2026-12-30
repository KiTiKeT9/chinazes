import React, { useState, useRef, useEffect } from 'react';
import { DesktopWallpaper } from './DesktopWallpaper.jsx';
import { read } from '../hub';
import { scenes } from './Appearance';
import {ThemeEditor} from './Ambience.jsx';
import PanelStyles from './PanelStyles';
import {effects, iconModes} from './community.mjs';
import {Community, MotionStudio} from './ThemeStudio.jsx';
const colors = ['#ccbaff', '#8ee8da', '#ffacb3', '#ffd39d', '#a7caff', '#e4eca2'];
const recipes = [
  ['Аметист', 'dusk', 0, 'snow', 22, 48],
  ['Фьорд', 'polar', 1, 'rain', 17, 65],
  ['Сакура', 'dawn', 2, 'petals', 30, 52],
  ['Янтарь', 'dusk', 3, 'leaves', 14, 63],
  ['Огоньки', 'polar', 5, 'glow', 26, 55],
  ['Ночь', 'plain', 4, 'off', 12, 85],
  ['Город Чез', 'city', 2, 'glow', 20, 64],
  ['Алый дождь', 'city', 3, 'rain', 14, 54],
  ['Первый снег', 'dawn', 4, 'flakes', 28, 48],
];
export {effects};
export function usePalette(appearance) {
  const [prefs, set] = useState(() => read('chinazes:palette', {}));
  const [storageError, setStorageError] = useState(false);
  const [auto, paint] = useState(null);
  const { url } = appearance.scene;
  useEffect(() => {
    paint(null);
    if (!prefs.auto || !url) return;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 32, 32);
        const pix = ctx.getImageData(0, 0, 32, 32).data;
        let x = 0,
          y = 0;
        for (let i = 0; i < pix.length; i += 4) {
          const [r, g, b, a] = pix.subarray(i, i + 4);
          if (a < 100) continue;
          x += 2 * r - g - b;
          y += (g - b) * Math.sqrt(3);
        }
        if (Math.abs(x) + Math.abs(y) > 100) {
          // Use the same hex representation as the frame color picker and theme files.
          ctx.fillStyle = 'hsl(' + Math.round((Math.atan2(y, x) * 180) / Math.PI) + ' 82% 80%)';
          paint(ctx.fillStyle);
        }
      } catch {}
    };
    img.src = url;
    return () => {
      gone = true;
    };
  }, [url, prefs.auto]);
  function update(patch) {
    const v = { ...prefs, ...patch };
    try {
      localStorage.setItem('chinazes:palette', JSON.stringify(v));
      setStorageError(false);
    } catch { setStorageError(true); }
    set(v);
  }
  return {
    prefs,
    update,
    storageError,
    color: prefs.auto ? auto : /^#[a-f0-9]{6}$/i.test(prefs.accent) ? prefs.accent : colors[prefs.color],
    motion: prefs.motion ?? true,
    speed: Number.isInteger(prefs.speed) && prefs.speed>=25 && prefs.speed<=200 ? prefs.speed : 100,
    icons: Object.hasOwn(iconModes,prefs.icons) ? prefs.icons : prefs.motion===false ? 'off' : 'float',
    effect: Object.hasOwn(effects, prefs.effect) ? prefs.effect : 'snow',
  };
}
export function Gallery({ appearance: a, palette: p, services, slots }) {
  const [saved, remember] = useState(() => read('chinazes:themes', []));
  const [name, rename] = useState('');
  const [category, browse] = useState('Все');
  const file = useRef(null);
  const [msg, info] = useState('');
  function apply(scene, color, effect, radius, opacity, extra = {}) {
    p.update({ auto: false, accent:null, color, effect, ...extra });
    a.update({
      glass: true,
      scene,
      radius,
      opacity,
      snow: effect === 'snow' ? 'auto' : effect === 'off' ? 'off' : 'on',
    });
  }
  function current() {
    const { scene, blur, radius, spacing, shade, opacity, snowDensity } = a.prefs;
    return {
      format: 'chinazes-theme-1',
      scene: scenes.some((s) => s.id === scene) ? scene : 'dusk',
      blur,
      radius,
      spacing,
      shade,
      opacity,
      snowDensity,
      color: p.prefs.color ?? 0,
      accent:p.prefs.accent || null,
      light:p.prefs.light || 0,
      effect: p.effect,
      auto: !!p.prefs.auto,
      motion: p.motion,
      speed: p.speed,
      icons: p.icons,
      panels: Object.fromEntries(Object.entries(p.prefs.panels || {}).filter(([id]) =>
        services.some(s => !s.custom && (s.id === id || id === s.id + ':copy')))),
    };
  }
  function save() {
    const bundle = current();
    const link = document.createElement('a');
    link.download = 'Chinazes.theme.json';
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  async function load(f) {
    if (!f) return;
    try {
      if (f.size > 12000) throw Error();
      applyTheme(JSON.parse(await f.text()));
    } catch { info('Не удалось прочитать тему Chinazes.'); }
  }
  function applyTheme(v) {
    try {
      if (
        v.format !== 'chinazes-theme-1' ||
        !scenes.some((s) => s.id === v.scene) ||
        typeof v.effect !== 'string' || !Object.hasOwn(effects, v.effect) ||
        !Number.isInteger(v.color) ||
        !colors[v.color]
      )
        throw Error();
      const patch = {};
      for (const [id, min, max] of [
        ['blur', 0, 28],
        ['radius', 8, 36],
        ['spacing', 6, 36],
        ['shade', 0, 85],
        ['opacity', 28, 95],
        ['snowDensity', 10, 100],
      ]) {
        if (!Number.isFinite(v[id]) || v[id] < min || v[id] > max) throw Error();
        patch[id] = v[id];
      }
      const panels = {};
      for (const [key, frame] of Object.entries(v.panels || {})) {
        if (!services.some(s => !s.custom && (key === s.id || key === s.id + ':copy'))) continue;
        if (!/^#[a-f0-9]{6}$/i.test(frame.color) || !Number.isInteger(frame.radius) || frame.radius < 8 ||
          frame.radius > 36 || !Number.isInteger(frame.opacity) || frame.opacity < 28 || frame.opacity > 95) throw Error();
        panels[key] = {color: frame.color, radius: frame.radius, opacity: frame.opacity};
      }
      apply(v.scene, v.color, v.effect, v.radius, v.opacity, {
        ...(v.panels && {panels: {...Object.fromEntries(Object.entries(p.prefs.panels || {}).filter(([key]) =>
          !services.some(s => !s.custom && (key === s.id || key === s.id + ':copy')))), ...panels}}),
        accent:/^#[a-f0-9]{6}$/i.test(v.accent) ? v.accent : null,
        light:Number.isFinite(v.light) ? Math.min(100,Math.max(0,v.light)) : 0,
        auto: v.auto === true,
        motion: v.motion === true,
        speed:Number.isInteger(v.speed) && v.speed>=25 && v.speed<=200 ? v.speed : 100,
        icons:typeof v.icons==='string' && Object.hasOwn(iconModes,v.icons) ? v.icons : 'off',
      });
      a.update(patch);
      info('Тема применена');
    } catch {
      info('Не удалось прочитать тему Chinazes.');
    }
  }
  function persist(list) {
    try {
      localStorage.setItem('chinazes:themes', JSON.stringify(list));
      remember(list);
      info('');
    } catch { info('Не удалось сохранить коллекцию на диске.'); }
  }
  return (
    <div className="cc-form">
      {p.storageError && <small role="alert">Не удалось сохранить палитру. Изменения действуют до перезапуска.</small>}
      <div className="cc-chips">
        {['Все','С эффектами','Спокойные','Сообщество','Мои темы'].map(k =>
          <button key={k} aria-pressed={category === k} onClick={() => browse(k)}>{k}</button>)}
      </div>
      {category === 'Сообщество' ? <Community scenes={scenes} apply={v=>{
        apply(v.scene,0,v.effect,v.radius,v.opacity,{accent:v.accent,icons:v.icons,speed:v.speed});
        a.update({shade:v.shade,snowDensity:v.density,blur:0});
      }}/> : category === 'Мои темы' ? <>
        <form className="cc-line" onSubmit={e => {
          e.preventDefault();
          if (!name.trim() || saved.length >= 24) return;
          persist([...saved, {name:name.trim(), theme:current()}]);
          rename('');
        }}>
          <input placeholder="Название темы" maxLength={32} value={name} onChange={e => rename(e.target.value)}/>
          <button className="cc-primary" disabled={!name.trim() || saved.length >= 24}>Сохранить текущую</button>
        </form>
        <small>{saved.length} из 24 · Сохраняются встроенные фоны, эффекты и рамки приложений.</small>
        {saved.map(({name,theme}, i) => <div key={i} className="cc-line">
          <button onClick={() => applyTheme(theme)}>{name}</button>
          <button onClick={() => persist(saved.filter((_, n) => n !== i))}>Удалить</button>
        </div>)}
      </> :
      <div className="cc-gallery">
        {recipes.filter(([, , ,fx]) => category === 'Все' || (category === 'Спокойные') === (fx === 'off')).map(([name, scene, color, fx, radius, opacity]) => (
          <button
            key={name}
            aria-pressed={a.prefs.scene === scene && p.effect === fx && p.prefs.color === color}
            style={{
              '--sample': colors[color],
              backgroundImage:
                'linear-gradient(transparent,#101222dc),url("' +
                scenes.find((s) => s.id === scene).url +
                '")',
            }}
            onClick={() => apply(scene, color, fx, radius, opacity)}
          >
            <span />
            <b>{name}</b>
            <small>{effects[fx]}</small>
          </button>
        ))}
      </div>}
      <MotionStudio appearance={a} palette={p}/>
      <ThemeEditor appearance={a} palette={p}/>
      <PanelStyles services={services} slots={slots} palette={p} appearance={a} colors={colors} />
      <DesktopWallpaper appearance={a} />
      <div className="cc-surface">
        <label className="cc-line">
          Подобрать акцент по фото
          <input
            type="checkbox"
            checked={!!p.prefs.auto}
            onChange={(e) => p.update({ auto: e.target.checked })}
          />
        </label>
        <div className="cc-chips">
          {colors.map((color, i) => (
            <button
              key={color}
              className="cc-swatch"
              aria-label={'Акцент ' + (i + 1)}
              aria-pressed={!p.prefs.auto && !p.prefs.accent && p.prefs.color === i}
              style={{ background: color }}
              onClick={() => p.update({ auto: false, accent:null, color: i })}
            />
          ))}
        </div>
        <label className="cc-line">
          Увеличивать значки при наведении
          <input
            type="checkbox"
            checked={p.motion}
            onChange={(e) => p.update({ motion: e.target.checked })}
          />
        </label>
      </div>
      <div className="cc-line">
        <button onClick={save}>Экспорт темы</button>
        <button onClick={() => file.current.click()}>Импорт темы</button>
      </div>
      <input
        hidden
        ref={file}
        type="file"
        accept=".json"
        onChange={(e) => {
          load(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <small>
        {msg ||
          'Тема содержит настройки и ссылку на встроенный фон. Личные фото и видео переносятся через раздел «Копия».'}
      </small>
    </div>
  );
}
