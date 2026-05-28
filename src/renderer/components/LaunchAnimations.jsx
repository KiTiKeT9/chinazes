import { useEffect, useRef } from 'react';

export default function useLaunchAnimations(containerRef, visible) {
  const particlesRef = useRef(null);
  const animRef = useRef(null);

  useEffect(() => {
    if (!visible || !containerRef.current) return;

    const container = containerRef.current;

    // Import anime dynamically — works with Vite's static analysis via the string path
    let animeModule = null;

    function createParticles() {
      const canvas = document.createElement('canvas');
      canvas.className = 'launch-screen__particles';
      canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;width:100%;height:100%';
      container.insertBefore(canvas, container.querySelector('.launch-screen__content'));
      const ctx = canvas.getContext('2d');
      let w = canvas.offsetWidth || window.innerWidth;
      let h = canvas.offsetHeight || window.innerHeight;
      canvas.width = w;
      canvas.height = h;

      const count = 50;
      const dots = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 2 + 0.5,
        dx: (Math.random() - 0.5) * 0.3,
        dy: (Math.random() - 0.5) * 0.3,
        o: Math.random() * 0.4 + 0.1,
      }));

      function draw() {
        ctx.clearRect(0, 0, w, h);
        for (const d of dots) {
          d.x += d.dx;
          d.y += d.dy;
          if (d.x < 0) d.x = w;
          if (d.x > w) d.x = 0;
          if (d.y < 0) d.y = h;
          if (d.y > h) d.y = 0;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${d.o})`;
          ctx.fill();
        }
        animRef.current = requestAnimationFrame(draw);
      }
      draw();

      const onResize = () => {
        w = canvas.offsetWidth || window.innerWidth;
        h = canvas.offsetHeight || window.innerHeight;
        canvas.width = w;
        canvas.height = h;
      };
      window.addEventListener('resize', onResize);

      return () => {
        cancelAnimationFrame(animRef.current);
        window.removeEventListener('resize', onResize);
      };
    }

    function animateEntrance() {
      const cards = container.querySelectorAll('.launch-screen__card');
      const header = container.querySelector('.launch-screen__header');

      // Entrance animation using WAAPI for smooth, performant animations
      if (header) {
        header.animate([
          { opacity: 0, transform: 'translateY(-20px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], { duration: 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' });
      }

      cards.forEach((card, i) => {
        card.style.opacity = '0';
        card.style.transform = 'translateY(20px)';
        card.animate([
          { opacity: 0, transform: 'translateY(20px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], {
          duration: 400,
          delay: 150 + i * 40,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        });
      });
    }

    const cleanup = createParticles();
    animateEntrance();

    return () => {
      if (cleanup) cleanup();
    };
  }, [visible, containerRef]);
}
