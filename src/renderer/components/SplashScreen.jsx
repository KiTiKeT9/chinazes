import React, { useEffect, useRef, useState } from 'react';
import logo from '../chinazes.png';

const BLOBS = [
  { color1: '#7289da', color2: '#5865f2', w: 400, h: 400, x: '10%', y: '-10%', dur: 22 },
  { color1: '#ff4b5c', color2: '#ff0033', w: 350, h: 350, x: '70%', y: '20%', dur: 19 },
  { color1: '#25F4EE', color2: '#FF0050', w: 300, h: 300, x: '50%', y: '60%', dur: 25 },
  { color1: '#1DB954', color2: '#1ED760', w: 350, h: 250, x: '80%', y: '70%', dur: 21 },
];

function drawStar(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((Date.now() / 1000) % (Math.PI * 2));
  const s = size * 0.5;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
    const a2 = a + Math.PI / 4;
    ctx.lineTo(Math.cos(a2) * s * 0.3, Math.sin(a2) * s * 0.3);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.7;
  ctx.fill();
  ctx.restore();
}

export default function SplashScreen({ onFinish, glass }) {
  const [progress, setProgress] = useState(0);
  const done = useRef(false);
  const mounted = useRef(true);
  const canvasRef = useRef(null);

  useEffect(() => {
    mounted.current = true;
    const start = Date.now();
    const DURATION = glass ? 900 : 2700;
    // A minimized window can suspend requestAnimationFrame before the last frame.
    const timeout = setTimeout(() => {
      if (!done.current && mounted.current) {
        done.current = true;
        onFinish();
      }
    }, DURATION + 250);
    let frame;

    function tick() {
      if (!mounted.current) return;
      const elapsed = Date.now() - start;
      const pct = Math.min((elapsed / DURATION) * 100, 100);
      setProgress(pct);
      if (pct >= 100 && !done.current) {
        done.current = true;
        setTimeout(() => { if (mounted.current) onFinish(); }, 200);
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);

    return () => { mounted.current = false; clearTimeout(timeout); if (frame) cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = window.innerWidth;
    let h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;

    const stars = Array.from({ length: 30 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      size: Math.random() * 12 + 4,
      speed: Math.random() * 0.3 + 0.1,
      color: ['rgba(255,255,255,0.6)', 'rgba(139,156,247,0.5)', 'rgba(114,137,218,0.5)'][Math.floor(Math.random() * 3)],
      phase: Math.random() * Math.PI * 2,
    }));

    let animFrame;

    function draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, w, h);
      const t = Date.now() / 1000;
      for (const s of stars) {
        s.y -= s.speed;
        s.x += Math.sin(t * 0.5 + s.phase) * 0.15;
        if (s.y < -20) { s.y = h + 20; s.x = Math.random() * w; }
        if (s.x < -20) s.x = w + 20;
        if (s.x > w + 20) s.x = -20;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(t * 1.2 + s.phase);
        const sz = s.size * 0.5;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
          ctx.lineTo(Math.cos(a) * sz, Math.sin(a) * sz);
          const a2 = a + Math.PI / 4;
          ctx.lineTo(Math.cos(a2) * sz * 0.3, Math.sin(a2) * sz * 0.3);
        }
        ctx.closePath();
        ctx.fillStyle = s.color;
        ctx.globalAlpha = 0.4 + Math.sin(t + s.phase) * 0.2;
        ctx.fill();
        ctx.restore();
      }
      animFrame = requestAnimationFrame(draw);
    }
    draw();

    const onResize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
    };
    window.addEventListener('resize', onResize);

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const circumference = 2 * Math.PI * 44;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div style={{
      position:'fixed', inset:0, zIndex:99999,
      display:'flex', flexDirection:'column',
      alignItems:'center', justifyContent:'center',
      overflow:'hidden',
      background:'#0b0b10', color:'#fff',
      fontFamily:'system-ui,sans-serif'
    }}>
      <div style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',zIndex:0}}>
        {BLOBS.map((b, i) => (
          <div key={i} style={{
            position:'absolute',
            width:b.w, height:b.h,
            left:b.x, top:b.y,
            borderRadius:'50%',
            background:`linear-gradient(135deg,${b.color1},${b.color2})`,
            filter:'blur(80px) saturate(1.3)',
            opacity:0.5,
            willChange:'transform',
            animation:`blob-drift ${b.dur}s ease-in-out infinite alternate`,
            animationDelay: (i * -5) + 's',
          }} />
        ))}
      </div>
      <canvas ref={canvasRef} style={{
        position:'absolute',inset:0,pointerEvents:'none',zIndex:1,
        width:'100%',height:'100%'
      }} />
      <div style={{
        position:'relative', zIndex:3,
        display:'flex', flexDirection:'column',
        alignItems:'center', gap:'16px',
        animation:'fadeScaleIn 0.8s cubic-bezier(0.16,1,0.3,1) forwards',
      }}>
        <div style={{position:'relative',width:200,height:200,display:'flex',alignItems:'center',justifyContent:'center'}}>
          <svg width="200" height="200" viewBox="0 0 120 120" style={{position:'absolute',inset:0,
            filter:'drop-shadow(0 0 10px rgba(114,137,218,0.3))',
            animation:'ringGlow 2s ease-in-out infinite'
          }}>
            <circle cx="60" cy="60" r="44" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
            <circle
              cx="60" cy="60" r="44"
              fill="none"
              stroke="url(#sg)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              transform="rotate(-90 60 60)"
              style={{ transition: 'stroke-dashoffset 0.1s linear' }}
            />
            <defs>
              <linearGradient id="sg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#7289da" />
                <stop offset="100%" stopColor="#5865f2" />
              </linearGradient>
            </defs>
          </svg>
          <img src={logo} alt="" style={{
            width:120,height:120,objectFit:'contain',
            animation:'logoFloat 3s ease-in-out infinite',
            filter:'drop-shadow(0 0 12px rgba(114,137,218,0.25))'
          }} draggable={false} />
        </div>
        <div style={{
          fontSize:36,fontWeight:800,letterSpacing:3,
          background:'linear-gradient(135deg,#8b9cf7 0%,#7289da 50%,#5865f2 100%)',
          WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',
          backgroundClip:'text',
          animation:'titlePulse 2.5s ease-in-out infinite'
        }}>Chinazes</div>
        <div style={{
          fontSize:14,fontWeight:700,color:'rgba(255,255,255,0.4)',
          letterSpacing:1,fontVariantNumeric:'tabular-nums',marginTop:4
        }}>
          {Math.round(progress)}%
        </div>
      </div>
      <style>{`
        @keyframes blob-drift {
          0%   { transform: translate(0, 0) scale(1) rotate(0deg); }
          25%  { transform: translate(50px, -30px) scale(1.06) rotate(2deg); }
          50%  { transform: translate(-20px, 40px) scale(0.94) rotate(-1deg); }
          75%  { transform: translate(30px, 20px) scale(1.02) rotate(1deg); }
          100% { transform: translate(-40px, -10px) scale(0.98) rotate(-2deg); }
        }
        @keyframes fadeScaleIn {
          from { opacity: 0; transform: scale(0.9); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes logoFloat {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(-6px); }
        }
        @keyframes ringGlow {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.7; }
        }
        @keyframes titlePulse {
          0%, 100% { filter: brightness(1); }
          50%      { filter: brightness(1.15); }
        }
      `}</style>
    </div>
  );
}
