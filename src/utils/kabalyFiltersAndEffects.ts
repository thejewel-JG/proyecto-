/**
 * 11 Filtros Visuales Reales de KABALY (con regulador de intensidad 0–100%)
 * y 9 Efectos Animados Exclusivos renderizados en Canvas 2D (60fps en preview + incrustados al exportar).
 */

export interface KabalyVisualFilter {
  id: string;
  label: string;
  swatch: string;
  buildCss: (intensity01: number) => string;
}

export const KABALY_VISUAL_FILTERS: KabalyVisualFilter[] = [
  {
    id: 'natural',
    label: 'Natural',
    swatch: 'linear-gradient(135deg,#FAF7F2,#D4B46A)',
    buildCss: () => 'none',
  },
  {
    id: 'belleza',
    label: 'Belleza suave',
    swatch: 'linear-gradient(135deg,#F5DFE8,#FAF7F2)',
    buildCss: (t) =>
      `brightness(${(1 + 0.09 * t).toFixed(3)}) contrast(${(1 - 0.06 * t).toFixed(3)}) saturate(${(1 + 0.14 * t).toFixed(3)}) sepia(${(0.06 * t).toFixed(3)})`,
  },
  {
    id: 'oro_solar',
    label: 'Oro Solar',
    swatch: 'linear-gradient(135deg,#E5B54F,#A17B32)',
    buildCss: (t) =>
      `sepia(${(0.32 * t).toFixed(3)}) saturate(${(1 + 0.45 * t).toFixed(3)}) brightness(${(1 + 0.07 * t).toFixed(3)})`,
  },
  {
    id: 'amatista',
    label: 'Amatista',
    swatch: 'linear-gradient(135deg,#79529D,#E9DFF5)',
    buildCss: (t) =>
      `hue-rotate(${Math.round(-18 * t)}deg) saturate(${(1 + 0.35 * t).toFixed(3)}) contrast(${(1 + 0.08 * t).toFixed(3)})`,
  },
  {
    id: 'luz_lunar',
    label: 'Luz Lunar',
    swatch: 'linear-gradient(135deg,#A5B4FC,#312E81)',
    buildCss: (t) =>
      `brightness(${(1 + 0.05 * t).toFixed(3)}) contrast(${(1 + 0.12 * t).toFixed(3)}) saturate(${(1 - 0.28 * t).toFixed(3)}) hue-rotate(${Math.round(14 * t)}deg)`,
  },
  {
    id: 'vintage',
    label: 'Vintage',
    swatch: 'linear-gradient(135deg,#D6B28D,#6B4F3B)',
    buildCss: (t) =>
      `sepia(${(0.45 * t).toFixed(3)}) contrast(${(1 - 0.08 * t).toFixed(3)}) brightness(${(1 + 0.03 * t).toFixed(3)}) saturate(${(1 - 0.18 * t).toFixed(3)})`,
  },
  {
    id: 'cinematografico',
    label: 'Cinematográfico',
    swatch: 'linear-gradient(135deg,#0F766E,#D97706)',
    buildCss: (t) =>
      `contrast(${(1 + 0.24 * t).toFixed(3)}) saturate(${(1 + 0.18 * t).toFixed(3)}) brightness(${(1 - 0.05 * t).toFixed(3)})`,
  },
  {
    id: 'blanco_negro',
    label: 'Blanco y negro',
    swatch: 'linear-gradient(135deg,#FFFFFF,#1F2937)',
    buildCss: (t) =>
      `grayscale(${t.toFixed(3)}) contrast(${(1 + 0.16 * t).toFixed(3)})`,
  },
  {
    id: 'tonos_calidos',
    label: 'Tonos cálidos',
    swatch: 'linear-gradient(135deg,#FB923C,#FDE68A)',
    buildCss: (t) =>
      `sepia(${(0.24 * t).toFixed(3)}) saturate(${(1 + 0.32 * t).toFixed(3)}) hue-rotate(${Math.round(-8 * t)}deg)`,
  },
  {
    id: 'tonos_frios',
    label: 'Tonos fríos',
    swatch: 'linear-gradient(135deg,#38BDF8,#6366F1)',
    buildCss: (t) =>
      `hue-rotate(${Math.round(18 * t)}deg) saturate(${(1 + 0.12 * t).toFixed(3)}) brightness(${(1 + 0.02 * t).toFixed(3)})`,
  },
  {
    id: 'resplandor_magico',
    label: 'Resplandor mágico',
    swatch: 'linear-gradient(135deg,#E9DFF5,#D4B46A,#79529D)',
    buildCss: (t) =>
      `brightness(${(1 + 0.12 * t).toFixed(3)}) saturate(${(1 + 0.42 * t).toFixed(3)}) contrast(${(1 + 0.08 * t).toFixed(3)})`,
  },
];

export function computeFilterCss(filterId: string, intensityPercent: number): string {
  const f = KABALY_VISUAL_FILTERS.find((x) => x.id === filterId);
  const clamped = Math.max(0, Math.min(100, intensityPercent)) / 100;
  if (!f || f.id === 'natural' || clamped <= 0.001) return 'none';
  return f.buildCss(clamped);
}

export type KabalyEffectId =
  | 'none'
  | 'particulas_doradas'
  | 'estrellas_flotantes'
  | 'aura_luminosa'
  | 'mariposas_magicas'
  | 'constelaciones'
  | 'resplandor_lunar'
  | 'destellos_violetas'
  | 'niebla_magica'
  | 'corazones_animados';

export interface KabalyEffectMeta {
  id: KabalyEffectId;
  label: string;
  icon: string;
  kind: 'ambiental';
}

export const KABALY_ANIMATED_EFFECTS: KabalyEffectMeta[] = [
  { id: 'none', label: 'Sin efecto', icon: 'block', kind: 'ambiental' },
  { id: 'particulas_doradas', label: 'Partículas doradas', icon: 'auto_awesome', kind: 'ambiental' },
  { id: 'estrellas_flotantes', label: 'Estrellas flotantes', icon: 'star', kind: 'ambiental' },
  { id: 'aura_luminosa', label: 'Aura luminosa', icon: 'blur_on', kind: 'ambiental' },
  { id: 'mariposas_magicas', label: 'Mariposas mágicas', icon: 'flutter_dash', kind: 'ambiental' },
  { id: 'constelaciones', label: 'Constelaciones', icon: 'hub', kind: 'ambiental' },
  { id: 'resplandor_lunar', label: 'Resplandor lunar', icon: 'bedtime', kind: 'ambiental' },
  { id: 'destellos_violetas', label: 'Destellos violetas', icon: 'flare', kind: 'ambiental' },
  { id: 'niebla_magica', label: 'Niebla mágica', icon: 'cloud', kind: 'ambiental' },
  { id: 'corazones_animados', label: 'Corazones animados', icon: 'favorite', kind: 'ambiental' },
];

/**
 * Renderiza un fotograma determinista de cualquiera de los 9 efectos animados de Kabaly
 * directamente en un Canvas 2D (tanto en la vista previa en directo como al exportar foto/vídeo).
 */
export function drawKabalyEffectFrame(
  ctx: CanvasRenderingContext2D,
  effectId: KabalyEffectId,
  width: number,
  height: number,
  timeMs: number
) {
  if (!effectId || effectId === 'none' || width <= 0 || height <= 0) return;

  const t = timeMs / 1000;
  ctx.save();

  switch (effectId) {
    case 'particulas_doradas': {
      for (let i = 0; i < 36; i++) {
        const seed = i * 97.3;
        const x = ((Math.sin(seed + t * 0.45) * 0.5 + 0.5) * width + (i * 41) % width) % width;
        const y = (height - (((t * (38 + (i % 5) * 12) + i * 53) % (height + 40)))) % height;
        const r = 2 + (i % 4) * 1.3;
        const alpha = 0.35 + 0.55 * Math.abs(Math.sin(t * 2.2 + i));
        ctx.fillStyle = `rgba(229, 181, 79, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'estrellas_flotantes': {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 24; i++) {
        const x = ((i * 137.5) % width) + Math.sin(t + i) * 14;
        const y = ((i * 89.2 + t * 22) % height);
        const size = 12 + (i % 4) * 5;
        const alpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.6 + i * 0.9));
        ctx.fillStyle = i % 2 === 0 ? `rgba(247, 231, 193, ${alpha})` : `rgba(212, 180, 106, ${alpha})`;
        ctx.font = `${size}px serif`;
        ctx.fillText(i % 3 === 0 ? '✦' : '★', x, y);
      }
      break;
    }
    case 'aura_luminosa': {
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.2);
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.65 * pulse
      );
      grad.addColorStop(0, 'rgba(121, 82, 157, 0)');
      grad.addColorStop(0.65, 'rgba(121, 82, 157, 0.22)');
      grad.addColorStop(0.88, 'rgba(212, 180, 106, 0.30)');
      grad.addColorStop(1, 'rgba(233, 223, 245, 0.38)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'mariposas_magicas': {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 10; i++) {
        const px = ((i * 173 + t * (35 + (i % 3) * 14)) % (width + 60)) - 30;
        const py = ((i * 119) % (height * 0.8)) + height * 0.1 + Math.sin(t * 3.1 + i) * 26;
        const scale = 0.85 + 0.25 * Math.sin(t * 9 + i);
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(scale, 1);
        ctx.font = `${22 + (i % 3) * 6}px sans-serif`;
        ctx.fillText('🦋', 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'constelaciones': {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 14; i++) {
        const x = ((i * 193.7) % (width * 0.86)) + width * 0.07 + Math.sin(t * 0.7 + i) * 12;
        const y = ((i * 127.3) % (height * 0.78)) + height * 0.11 + Math.cos(t * 0.6 + i) * 12;
        pts.push({ x, y });
      }
      ctx.strokeStyle = 'rgba(212, 180, 106, 0.38)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          if (dx * dx + dy * dy < 24000) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
      }
      for (const p of pts) {
        ctx.fillStyle = 'rgba(255, 250, 235, 0.9)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'resplandor_lunar': {
      const cx = width * 0.82;
      const cy = height * 0.16;
      const r = Math.min(width, height) * 0.22;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.4);
      grad.addColorStop(0, 'rgba(255, 248, 220, 0.55)');
      grad.addColorStop(0.5, 'rgba(233, 223, 245, 0.25)');
      grad.addColorStop(1, 'rgba(121, 82, 157, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.round(r * 0.55)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 248, 220, 0.9)';
      ctx.fillText('🌙', cx, cy);
      break;
    }
    case 'destellos_violetas': {
      for (let i = 0; i < 18; i++) {
        const x = ((i * 151.3) % width) + Math.cos(t * 1.2 + i) * 18;
        const y = ((i * 107.9) % height) + Math.sin(t * 1.1 + i) * 18;
        const r = 10 + 18 * Math.abs(Math.sin(t * 2.4 + i));
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, 'rgba(233, 223, 245, 0.78)');
        grad.addColorStop(0.45, 'rgba(121, 82, 157, 0.42)');
        grad.addColorStop(1, 'rgba(121, 82, 157, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'niebla_magica': {
      for (let i = 0; i < 4; i++) {
        const y = height * (0.72 + i * 0.08);
        const x = ((t * (18 + i * 9) + i * 210) % (width + 260)) - 130;
        const grad = ctx.createRadialGradient(x, y, 20, x, y, Math.max(width, height) * 0.35);
        grad.addColorStop(0, 'rgba(233, 223, 245, 0.26)');
        grad.addColorStop(0.6, 'rgba(121, 82, 157, 0.14)');
        grad.addColorStop(1, 'rgba(121, 82, 157, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, height * 0.45, width, height * 0.55);
      }
      break;
    }
    case 'corazones_animados': {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 16; i++) {
        const x = ((i * 97) % width) + Math.sin(t * 2 + i) * 18;
        const y = height - (((t * (52 + (i % 4) * 16) + i * 71) % (height + 50)));
        const alpha = 0.45 + 0.5 * Math.abs(Math.sin(t * 2 + i));
        ctx.globalAlpha = alpha;
        ctx.font = `${18 + (i % 4) * 6}px sans-serif`;
        ctx.fillText(i % 2 === 0 ? '💜' : '💖', x, y);
      }
      break;
    }
  }

  ctx.restore();
}
