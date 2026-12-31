/**
 * Biblioteca Musical Original de KABALY (100% libre de derechos / generación Web Audio API).
 * - Sin canciones comerciales sin licencia ni enlaces externos rotos.
 * - Previsualización instantánea en cualquier dispositivo (Android, iOS, escritorio).
 * - Mezcla directa dentro del flujo de audio del vídeo final exportado.
 */

export type MusicCategory = 'todos' | 'originales' | 'ambiental' | 'fantasia' | 'favoritos';

export interface KabalyAudioTrack {
  id: string;
  title: string;
  artist: string;
  category: 'originales' | 'ambiental' | 'fantasia';
  durationSec: number;
  bpm: number;
  mood: string;
  baseFreq: number;
  scaleRatios: number[];
  waveform: OscillatorType;
  padWaveform: OscillatorType;
  shimmer: boolean;
}

export const KABALY_AUDIO_TRACKS: KabalyAudioTrack[] = [
  {
    id: 'kabaly_altar_amatista',
    title: 'Altar de Amatista',
    artist: 'Kabaly Originals',
    category: 'originales',
    durationSec: 60,
    bpm: 72,
    mood: 'Místico · Elegante',
    baseFreq: 216, // 432Hz octave
    scaleRatios: [1, 1.125, 1.25, 1.5, 1.6875, 2],
    waveform: 'sine',
    padWaveform: 'triangle',
    shimmer: true,
  },
  {
    id: 'kabaly_despertar_oraculo',
    title: 'Despertar del Oráculo',
    artist: 'Kabaly Originals',
    category: 'originales',
    durationSec: 60,
    bpm: 84,
    mood: 'Luminoso · Inspirador',
    baseFreq: 264, // 528Hz octave
    scaleRatios: [1, 1.125, 1.333, 1.5, 1.778, 2],
    waveform: 'triangle',
    padWaveform: 'sine',
    shimmer: true,
  },
  {
    id: 'kabaly_susurro_astral',
    title: 'Susurro Astral',
    artist: 'Kabaly Originals',
    category: 'originales',
    durationSec: 60,
    bpm: 66,
    mood: 'Íntimo · Nocturno',
    baseFreq: 196,
    scaleRatios: [1, 1.2, 1.333, 1.5, 1.8, 2],
    waveform: 'sine',
    padWaveform: 'sine',
    shimmer: false,
  },
  {
    id: 'amb_brisa_lunar_432',
    title: 'Brisa Lunar 432Hz',
    artist: 'Kabaly Ambient',
    category: 'ambiental',
    durationSec: 60,
    bpm: 56,
    mood: 'Relajante · Paz',
    baseFreq: 216,
    scaleRatios: [1, 1.25, 1.5, 2],
    waveform: 'sine',
    padWaveform: 'sine',
    shimmer: false,
  },
  {
    id: 'amb_cuencos_tibetanos',
    title: 'Cuencos Tibetanos 528Hz',
    artist: 'Kabaly Ambient',
    category: 'ambiental',
    durationSec: 60,
    bpm: 50,
    mood: 'Meditación · Armonía',
    baseFreq: 264,
    scaleRatios: [1, 1.5, 2, 2.5],
    waveform: 'sine',
    padWaveform: 'sine',
    shimmer: true,
  },
  {
    id: 'amb_templo_lluvia',
    title: 'Templo bajo la Lluvia',
    artist: 'Kabaly Ambient',
    category: 'ambiental',
    durationSec: 60,
    bpm: 60,
    mood: 'Calma · Concentración',
    baseFreq: 174,
    scaleRatios: [1, 1.125, 1.5, 1.667, 2],
    waveform: 'sine',
    padWaveform: 'triangle',
    shimmer: false,
  },
  {
    id: 'fan_bosque_encantado',
    title: 'Bosque Encantado',
    artist: 'Kabaly Fantasy',
    category: 'fantasia',
    durationSec: 60,
    bpm: 92,
    mood: 'Mágico · Etéreo',
    baseFreq: 293.66,
    scaleRatios: [1, 1.125, 1.25, 1.414, 1.5, 1.875, 2],
    waveform: 'triangle',
    padWaveform: 'sine',
    shimmer: true,
  },
  {
    id: 'fan_constelacion_dorada',
    title: 'Constelación Dorada',
    artist: 'Kabaly Fantasy',
    category: 'fantasia',
    durationSec: 60,
    bpm: 78,
    mood: 'Celestial · Épico',
    baseFreq: 246.94,
    scaleRatios: [1, 1.25, 1.5, 1.875, 2, 2.25],
    waveform: 'sine',
    padWaveform: 'triangle',
    shimmer: true,
  },
  {
    id: 'fan_portal_cristal',
    title: 'Portal de Cristal',
    artist: 'Kabaly Fantasy',
    category: 'fantasia',
    durationSec: 60,
    bpm: 88,
    mood: 'Espiritual · Vibrante',
    baseFreq: 329.63,
    scaleRatios: [1, 1.125, 1.333, 1.5, 1.875, 2],
    waveform: 'sine',
    padWaveform: 'sine',
    shimmer: true,
  },
];

const FAVORITES_STORAGE_KEY = 'kabaly_favorite_audio_tracks';

export function loadFavoriteTrackIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFavoriteTrackIds(ids: string[]) {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {}
}

export function getTrackById(trackId?: string | null): KabalyAudioTrack | null {
  if (!trackId || trackId === 'original') return null;
  return KABALY_AUDIO_TRACKS.find((t) => t.id === trackId) || null;
}

export interface ActiveAudioEngine {
  stop: () => void;
  setVolume: (vol: number) => void;
}

/**
 * Arranca la reproducción real en tiempo real de una composición original de Kabaly
 * conectada a cualquier AudioNode de destino (altavoces para previsualización o
 * MediaStreamAudioDestinationNode para incrustar en el vídeo exportado).
 */
export function startKabalyTrackPlayback(
  ctx: AudioContext,
  track: KabalyAudioTrack,
  destination: AudioNode,
  volume = 0.75,
  startOffsetSec = 0
): ActiveAudioEngine {
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)) * 0.35, ctx.currentTime);
  masterGain.connect(destination);

  // Pad armónico continuo suave
  const padOsc1 = ctx.createOscillator();
  const padOsc2 = ctx.createOscillator();
  const padGain = ctx.createGain();
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(920, ctx.currentTime);

  padOsc1.type = track.padWaveform;
  padOsc2.type = 'sine';
  padOsc1.frequency.setValueAtTime(track.baseFreq * 0.5, ctx.currentTime);
  padOsc2.frequency.setValueAtTime(track.baseFreq * 0.75, ctx.currentTime);

  padGain.gain.setValueAtTime(0.001, ctx.currentTime);
  padGain.gain.exponentialRampToValueAtTime(0.32, ctx.currentTime + 0.8);

  padOsc1.connect(padFilter);
  padOsc2.connect(padFilter);
  padFilter.connect(padGain);
  padGain.connect(masterGain);

  padOsc1.start();
  padOsc2.start();

  // Arpegio melódico determinista según `startOffsetSec`
  const stepMs = Math.max(240, Math.round((60 / track.bpm) * 1000 * 0.5));
  let stepIndex = Math.floor((startOffsetSec * 1000) / stepMs);
  let stopped = false;

  const playNote = () => {
    if (stopped || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const ratio = track.scaleRatios[stepIndex % track.scaleRatios.length];
    const octaveMult = stepIndex % 8 === 0 ? 2 : 1;
    const freq = track.baseFreq * ratio * octaveMult;

    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    osc.type = track.waveform;
    osc.frequency.setValueAtTime(freq, now);

    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.exponentialRampToValueAtTime(0.28, now + 0.04);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.45, stepMs / 650));

    osc.connect(noteGain);
    noteGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + Math.max(0.5, stepMs / 600));

    if (track.shimmer && stepIndex % 3 === 0) {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, now + 0.06);
      bellGain.gain.setValueAtTime(0.0001, now + 0.06);
      bellGain.gain.exponentialRampToValueAtTime(0.11, now + 0.1);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      bell.connect(bellGain);
      bellGain.connect(masterGain);
      bell.start(now + 0.06);
      bell.stop(now + 0.75);
    }

    stepIndex += 1;
  };

  playNote();
  const interval = window.setInterval(playNote, stepMs);

  return {
    setVolume: (vol: number) => {
      try {
        masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)) * 0.35, ctx.currentTime, 0.05);
      } catch {}
    },
    stop: () => {
      stopped = true;
      window.clearInterval(interval);
      try {
        padOsc1.stop();
        padOsc2.stop();
        padOsc1.disconnect();
        padOsc2.disconnect();
        masterGain.disconnect();
      } catch {}
    },
  };
}
