import React, { useEffect, useRef } from 'react';
import lottie, { AnimationItem } from 'lottie-web';

// Animación vectorial Lottie de destello estelar dorado (sin dependencias externas)
const STAR_BURST_LOTTIE = {
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 45,
  w: 200,
  h: 200,
  nm: 'KabalyGiftBurst',
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: 'GoldRing',
      sr: 1,
      ks: {
        o: { a: 1, k: [{ t: 0, s: [0] }, { t: 10, s: [100] }, { t: 45, s: [0] }] },
        r: { a: 1, k: [{ t: 0, s: [0] }, { t: 45, s: [180] }] },
        p: { a: 0, k: [100, 100, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 1, k: [{ t: 0, s: [20, 20, 100] }, { t: 25, s: [115, 115, 100] }, { t: 45, s: [140, 140, 100] }] },
      },
      shapes: [
        {
          ty: 'sr',
          sy: 1,
          d: 1,
          pt: { a: 0, k: 8 },
          p: { a: 0, k: [0, 0] },
          r: { a: 0, k: 0 },
          ir: { a: 0, k: 32 },
          is: { a: 0, k: 0 },
          or: { a: 0, k: 74 },
          os: { a: 0, k: 0 },
          nm: 'Star',
        },
        {
          ty: 'fl',
          c: { a: 0, k: [0.9, 0.71, 0.31, 1] },
          o: { a: 0, k: 85 },
        },
      ],
      ip: 0,
      op: 45,
      st: 0,
    },
  ],
};

export const LottieGiftPlayer: React.FC<{ className?: string }> = ({ className = 'w-24 h-24' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    let anim: AnimationItem | null = null;
    try {
      anim = lottie.loadAnimation({
        container: containerRef.current,
        renderer: 'svg',
        loop: true,
        autoplay: true,
        animationData: STAR_BURST_LOTTIE,
      });
    } catch {}
    return () => {
      anim?.destroy();
    };
  }, []);

  return <div ref={containerRef} className={className} />;
};
