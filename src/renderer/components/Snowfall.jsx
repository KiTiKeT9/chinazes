import React, { useEffect, useRef } from 'react';
import { snowCount } from './snow.mjs';

// Render the soft crystals once. Animation only composites these small sprites.
function crystal(branched) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 48;
  const ctx = sprite.getContext('2d');
  ctx.translate(24, 24);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 24);
  glow.addColorStop(0, branched ? '#e6f5ff60' : '#ffffff');
  glow.addColorStop(0.38, branched ? '#e6f5ff28' : '#f1f7fff5');
  glow.addColorStop(1, '#d3eeff00');
  ctx.fillStyle = glow;
  ctx.fillRect(-24, -24, 48, 48);
  if (branched) {
    ctx.strokeStyle = '#f7fcff';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -20);
      ctx.moveTo(-5, -16);
      ctx.lineTo(0, -11);
      ctx.lineTo(5, -16);
      ctx.rotate(Math.PI / 3);
    }
    ctx.stroke();
  }
  return sprite;
}

export default function Snowfall({ density,effect='snow',speed=100 }) {
  const ref = useRef(null);
  const rate = useRef(speed);
  const amount = useRef(density);
  const populate = useRef(null);
  useEffect(() => { rate.current = speed; }, [speed]);
  useEffect(() => {
    amount.current = density;
    populate.current?.();
  }, [density]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const dot = crystal(false), star = crystal(true);
    const night = effect === 'stars';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0,
      height = 0,
      frame = 0,
      last = 0,
      time = 0;
    const flakes = [];
    function draw() {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        if (night) {
          const pulse = (Math.sin(f.phase + time * (0.5 + f.frequency)) + 1) / 2;
          const x = f.x*width, y = f.y*height;
          const r = (f.branched ? 4 : 0.75)*f.radius/2;
          ctx.globalAlpha = (0.35 + pulse*.65)*f.alpha;
          ctx.drawImage(dot, x-r, y-r, 2*r, 2*r);
          if (f.branched) {
            const s = r*(.24+pulse*.44);
            ctx.fillStyle = f.phase < 3 ? '#ffe4ba' : '#f5f4ff';
            ctx.beginPath();
            ctx.moveTo(x,y-s); ctx.lineTo(x+s*.12,y-s*.13);
            ctx.lineTo(x+s*.73,y); ctx.lineTo(x+s*.12,y+s*.13);
            ctx.lineTo(x,y+s); ctx.lineTo(x-s*.12,y+s*.13);
            ctx.lineTo(x-s*.73,y); ctx.lineTo(x-s*.12,y-s*.13);
            ctx.fill();
          }
          continue;
        }
        const y = ((f.y * (height + 26) + time * f.speed) % (height + 26)) - 13;
        const sway = Math.sin(f.phase + time * f.frequency) * f.drift;
        const x = f.x * (width + 30) - 15 + sway + Math.sin(time * 0.28) * 10;
        ctx.globalAlpha = f.alpha;
        if(effect==='rain'){
          const top=(y+time*170)%(height+26)
          ctx.strokeStyle='#bbdbff';ctx.lineWidth=.7
          ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x-4,top+10+f.radius*2);ctx.stroke();continue
        }
        if(effect==='glow'){
         const pulse=.65+.35*Math.sin(time*1.8+f.phase)
         const cy=f.y*height+Math.sin(f.phase+time*.5)*14
         const r=4+f.radius*2
         const fill=ctx.createRadialGradient(x,cy,0,x,cy,r)
         fill.addColorStop(0,'#fffbc3');fill.addColorStop(.25,'#fbec8fbb');fill.addColorStop(1,'#e4fb8300')
         ctx.globalAlpha=pulse;ctx.fillStyle=fill;ctx.fillRect(x-r,cy-r,2*r,2*r);continue
        }
        if(effect==='petals'||effect==='leaves'){
         const leaf=effect==='leaves',r=(leaf?3.4:2.6)*f.radius+2
         ctx.save();ctx.translate(x,y);ctx.scale(.45+.54*Math.abs(Math.sin(time+f.phase)),1);ctx.rotate(time*f.spin+f.phase)
         ctx.fillStyle=leaf?(f.phase>3?'#f4b350':'#fc8042'):(f.phase>3?'#ffe4f3':'#ffacca')
         ctx.beginPath();ctx.moveTo(0,-r);ctx.bezierCurveTo(r*.9,-r*.25,r*.64,r*.86,0,r);ctx.bezierCurveTo(-r*.92,r*.8,-r*.55,-r*.7,0,-r);ctx.fill()
         if(leaf){ctx.strokeStyle='#7c3d2c';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(0,r*1.4);ctx.lineTo(0,-r*.64);ctx.stroke()}
         ctx.restore();continue
        }
        if (f.branched) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(f.phase + time * f.spin);
          ctx.drawImage(star, -f.radius, -f.radius, 2 * f.radius, 2 * f.radius);
          ctx.restore();
        } else {
          ctx.drawImage(dot, x - f.radius, y - f.radius, 2 * f.radius, 2 * f.radius);
        }
      }
    }
    function tick(now) {
      if (now - last >= 32) {
        time += Math.min(0.1, (now - last) / 1000) * rate.current/100;
        last = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    }
    function resume() {
      cancelAnimationFrame(frame);
      if (!width || !height) return;
      draw();
      last = performance.now();
      if (!document.hidden && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    const observer = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      const ratio = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(2500000 / (width * height || 1)));
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      populate.current();
    });
    // Keep existing particle positions when adjusting the sliders.
    populate.current = () => {
      const count = snowCount(width, height, amount.current);
      flakes.length = Math.min(flakes.length, count);
      while (flakes.length < count) {
        const depth = Math.random();
        const branched = flakes.length % 12 === 3;
        flakes.push({
          x: Math.random(),
          y: Math.random(),
          phase: Math.random() * 2 * Math.PI,
          frequency: 0.4 + Math.random() * 0.55,
          drift: 6 + depth * 15,
          speed: 13 + depth * 36,
          spin: (Math.random() - 0.5) * 0.8,
          radius: branched ? 6 + depth * 4 : 1.3 + depth * 2.8,
          alpha: 0.38 + depth * 0.52,
          branched,
        });
      }
      resume();
    };
    observer.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    reduced.addEventListener('change', resume);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      populate.current = null;
      document.removeEventListener('visibilitychange', resume);
      reduced.removeEventListener('change', resume);
    };
  }, [effect]);
  return <canvas ref={ref} className="snowfall" aria-hidden="true" />;
}
