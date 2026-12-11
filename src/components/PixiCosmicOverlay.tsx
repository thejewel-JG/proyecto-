import React, { useEffect, useRef } from 'react';
import { Application, Graphics } from 'pixi.js';

interface PixiCosmicOverlayProps {
  active?: boolean;
  burst?: boolean;
}

export const PixiCosmicOverlay: React.FC<PixiCosmicOverlayProps> = ({ active = true, burst = false }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const burstRef = useRef(burst);
  burstRef.current = burst;

  useEffect(() => {
    if (!active || !containerRef.current) return;
    const container = containerRef.current;
    let destroyed = false;
    let app: Application | null = null;

    const init = async () => {
      try {
        app = new Application();
        await app.init({
          resizeTo: container,
          backgroundAlpha: 0,
          antialias: true,
        });
        if (destroyed || !container) {
          app.destroy(true);
          return;
        }
        container.appendChild(app.canvas);

        const particles: { g: Graphics; vx: number; vy: number; baseAlpha: number }[] = [];
        const count = 26;

        for (let i = 0; i < count; i++) {
          const g = new Graphics();
          const radius = 1.2 + Math.random() * 2.4;
          const color = i % 3 === 0 ? 0xf7e7c1 : i % 2 === 0 ? 0xe5b54f : 0xc084fc;
          g.circle(0, 0, radius).fill({ color, alpha: 0.85 });
          g.x = Math.random() * (container.clientWidth || 360);
          g.y = Math.random() * (container.clientHeight || 640);
          app.stage.addChild(g);
          particles.push({
            g,
            vx: (Math.random() - 0.5) * 0.45,
            vy: -0.35 - Math.random() * 0.65,
            baseAlpha: 0.35 + Math.random() * 0.55,
          });
        }

        app.ticker.add(() => {
          const speedMult = burstRef.current ? 3.2 : 1;
          const w = app?.screen.width || 360;
          const h = app?.screen.height || 640;
          for (const p of particles) {
            p.g.x += p.vx * speedMult;
            p.g.y += p.vy * speedMult;
            p.g.alpha = burstRef.current ? 0.95 : p.baseAlpha;
            if (p.g.y < -10) {
              p.g.y = h + 10;
              p.g.x = Math.random() * w;
            }
            if (p.g.x < -10) p.g.x = w + 10;
            if (p.g.x > w + 10) p.g.x = -10;
          }
        });
      } catch {
        // Silencioso si WebGL no está disponible
      }
    };

    init();

    return () => {
      destroyed = true;
      if (app) {
        try {
          app.destroy(true);
        } catch {}
      }
    };
  }, [active]);

  return <div ref={containerRef} className="absolute inset-0 pointer-events-none z-10 overflow-hidden" />;
};
