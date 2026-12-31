import React, { useEffect, useRef } from 'react';
import { drawKabalyEffectFrame, KabalyEffectId } from '../utils/kabalyFiltersAndEffects';

interface KabalyEffectCanvasProps {
  effectId: KabalyEffectId;
  className?: string;
}

export const KabalyEffectCanvas: React.FC<KabalyEffectCanvasProps> = ({ effectId, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !effectId || effectId === 'none') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startMs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawKabalyEffectFrame(ctx, effectId, canvas.width, canvas.height, now - startMs);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [effectId]);

  if (!effectId || effectId === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 w-full h-full z-10 ${className}`}
    />
  );
};
