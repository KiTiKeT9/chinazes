import React, { useState, useRef, useEffect } from 'react';
import { DesktopWallpaper } from './DesktopWallpaper.jsx';
import { read } from '../hub';
import { scenes } from './Appearance';
const colors = ['#ccbaff', '#8ee8da', '#ffacb3', '#ffd39d', '#a7caff', '#e4eca2'];
const recipes = [
  ['Аметист', 'dusk', 0, 'snow', 22, 48],
  ['Фьорд', 'polar', 1, 'rain', 17, 65],
  ['Сакура', 'dawn', 2, 'petals', 30, 52],
  ['Янтарь', 'dusk', 3, 'leaves', 14, 63],
  ['Огоньки', 'polar', 5, 'glow', 26, 55],
  ['Ночь', 'plain', 4, 'off', 12, 85],
];
export const effects = {
  snow: 'По сезону',
  flakes: 'Снег',
  rain: 'Дождь',
  leaves: 'Листья',
  glow: 'Светлячки',
  petals: 'Сакура',
  off: 'Выкл.',
};
export function usePalette(appearance) {
  const [prefs, set] = useState(() => read('chinazes:palette', {}));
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
        if (Math.abs(x) + Math.abs(y) > 100)
          paint('hsl(' + Math.round((Math.atan2(y, x) * 180) / Math.PI) + ' 82% 80%)');
      } catch {}
    };
    img.src = url;
    return () => {
      gone = true;
    };
  }, [url, prefs.auto]);
  function update(patch) {
    const v = { ...prefs, ...patch };
    set(v);
    localStorage.setItem('chinazes:palette', JSON.stringify(v));
  }
  return {
    prefs,
    update,
    color: prefs.auto ? auto : colors[prefs.color],
    motion: prefs.motion ?? true,
    effect: Object.hasOwn(effects, prefs.effect) ? prefs.effect : 'snow',
  };
}
export function Gallery({ appearance: a, palette: p }) {
  const file = useRef(null);
  const [msg, info] = useState('');
  function apply(scene, color, effect, radius, opacity, extra = {}) {
    p.update({ auto: false, color, effect, ...extra });
    a.update({
      glass: true,
      scene,
      radius,
      opacity,
      snow: effect === 'snow' ? 'auto' : effect === 'off' ? 'off' : 'on',
    });
  }
  function save() {
    const { scene, blur, radius, spacing, shade, opacity, snowDensity } = a.prefs;
    const bundle = {
      format: 'chinazes-theme-1',
      scene: scenes.some((s) => s.id === scene) ? scene : 'dusk',
      blur,
      radius,
      spacing,
      shade,
      opacity,
      snowDensity,
      color: p.prefs.color ?? 0,
      effect: p.effect,
      auto: !!p.prefs.auto,
      motion: p.motion,
    };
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
      const v = JSON.parse(await f.text());
      if (
        v.format !== 'chinazes-theme-1' ||
        !scenes.some((s) => s.id === v.scene) ||
        !Object.hasOwn(effects, v.effect) ||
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
      apply(v.scene, v.color, v.effect, v.radius, v.opacity, {
        auto: v.auto === true,
        motion: v.motion === true,
      });
      a.update(patch);
      info('Тема применена');
    } catch {
      info('Не удалось прочитать тему Chinazes.');
    }
  }
  return (
    <div className="cc-form">
      <div className="cc-gallery">
        {recipes.map(([name, scene, color, fx, radius, opacity]) => (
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
      </div>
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
              aria-pressed={!p.prefs.auto && p.prefs.color === i}
              style={{ background: color }}
              onClick={() => p.update({ auto: false, color: i })}
            />
          ))}
        </div>
        <label className="cc-line">
          Эффект
          <select
            aria-label="Эффект"
            value={p.effect}
            onChange={(e) => {
              const effect = e.target.value;
              p.update({ effect });
              a.update({ snow: effect === 'snow' ? 'auto' : effect === 'off' ? 'off' : 'on' });
            }}
          >
            {Object.entries(effects).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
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
