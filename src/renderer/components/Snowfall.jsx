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

export default function Snowfall({ density }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const dot = crystal(false),
      star = crystal(true);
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
        const y = ((f.y * (height + 26) + time * f.speed) % (height + 26)) - 13;
        const sway = Math.sin(f.phase + time * f.frequency) * f.drift;
        const x = f.x * (width + 30) - 15 + sway + Math.sin(time * 0.28) * 10;
        ctx.globalAlpha = f.alpha;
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
        time += Math.min(0.1, (now - last) / 1000);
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
      const count = snowCount(width, height, density);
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
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    reduced.addEventListener('change', resume);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', resume);
      reduced.removeEventListener('change', resume);
    };
  }, [density]);
  return <canvas ref={ref} className="snowfall" aria-hidden="true" />;
}
