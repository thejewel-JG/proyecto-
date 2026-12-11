// Motor de efectos de sonido sintetizados mediante Web Audio API (sin dependencias ni API keys)

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEffectsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem('kabaly_sfx') !== '0';
}

export function setSoundEffectsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('kabaly_sfx', enabled ? '1' : '0');
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0) {
  if (!isSoundEffectsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playMysticChime() {
  // Acorde dorado 432Hz / pentatónico celestial para regalos y logros
  playTone(523.25, 0.35, 'sine', 0.07, 0);
  playTone(659.25, 0.4, 'sine', 0.06, 0.07);
  playTone(783.99, 0.5, 'triangle', 0.05, 0.14);
  playTone(1046.5, 0.65, 'sine', 0.04, 0.22);
}

export function playShutterSound() {
  if (!isSoundEffectsEnabled()) return;
  playTone(900, 0.045, 'triangle', 0.09, 0);
  playTone(420, 0.06, 'sine', 0.06, 0.03);
}

export function playLikePop() {
  playTone(620, 0.09, 'sine', 0.05, 0);
  playTone(880, 0.12, 'sine', 0.04, 0.04);
}

export function playLiveStartBell() {
  playTone(432, 0.8, 'sine', 0.09, 0);
  playTone(648, 0.9, 'triangle', 0.05, 0.08);
  playTone(864, 1.1, 'sine', 0.04, 0.16);
}
