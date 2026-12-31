import { computeFilterCss, drawKabalyEffectFrame, KabalyEffectId } from './kabalyFiltersAndEffects';
import { getTrackById, startKabalyTrackPlayback } from './kabalyAudioLibrary';

export type TransitionType = 'none' | 'fade' | 'gold_flash' | 'zoom';

export interface MediaEditOptions {
  filterId: string;
  filterIntensity: number; // 0-100
  effectId: KabalyEffectId;
  overlayText: string;
  overlayTextColor: string;
  stickers: string[];
  framingMode: 'contain' | 'cover';
  // Vídeo
  trimStartSec: number;
  trimEndSec: number;
  playbackSpeed: number; // 0.5, 1, 1.5, 2
  transition: TransitionType;
  originalVolume: number; // 0-1
  musicTrackId: string | null;
  musicVolume: number; // 0-1
  musicStartSec: number;
  coverTimeSec?: number;
}

function drawOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: MediaEditOptions,
  timeMs: number
) {
  // 1. Efecto animado de Kabaly
  if (options.effectId && options.effectId !== 'none') {
    drawKabalyEffectFrame(ctx, options.effectId, width, height, timeMs);
  }

  // 2. Texto personalizable
  if (options.overlayText.trim()) {
    ctx.save();
    const fontSize = Math.max(22, Math.round(width * 0.055));
    ctx.font = `700 ${fontSize}px "Manrope", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = options.overlayText.trim();
    const metrics = ctx.measureText(text);
    const padX = 24;
    const padY = 14;
    const boxW = Math.min(width - 40, metrics.width + padX * 2);
    const boxH = fontSize + padY * 2;
    const bx = (width - boxW) / 2;
    const by = height * 0.2 - boxH / 2;

    ctx.fillStyle = 'rgba(20, 11, 34, 0.72)';
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 180, 106, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = options.overlayTextColor || '#FFFFFF';
    ctx.fillText(text, width / 2, height * 0.2, width - 64);
    ctx.restore();
  }

  // 3. Stickers y emojis
  if (options.stickers.length > 0) {
    ctx.save();
    const stickerSize = Math.max(36, Math.round(width * 0.095));
    ctx.font = `${stickerSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const total = options.stickers.length;
    options.stickers.forEach((sticker, idx) => {
      const sx = width * (0.2 + ((idx + 0.5) / Math.max(1, total)) * 0.6);
      const sy = height * 0.76 + (idx % 2 === 0 ? -10 : 12);
      ctx.fillText(sticker, sx, sy);
    });
    ctx.restore();
  }
}

/**
 * Procesa una fotografía aplicando realmente el filtro visual (con intensidad),
 * el efecto de Kabaly, el texto y los stickers para que queden incrustados en el archivo final.
 */
export async function exportEditedPhoto(
  imageUrl: string,
  options: MediaEditOptions
): Promise<File> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo cargar la imagen para exportar.'));
    el.src = imageUrl;
  });

  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(2, Math.round((img.naturalWidth || 1080) * scale));
  const height = Math.max(2, Math.round((img.naturalHeight || 1080) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible.');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const filterCss = computeFilterCss(options.filterId, options.filterIntensity);
  ctx.save();
  ctx.filter = filterCss;
  ctx.drawImage(img, 0, 0, width, height);
  ctx.restore();

  drawOverlaysOnCanvas(ctx, width, height, options, 1200);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Error generando imagen final.'))),
      'image/jpeg',
      0.92
    );
  });

  return new File([blob], `kabaly_edited_${Date.now()}.jpg`, { type: 'image/jpeg' });
}

/**
 * Extrae una portada personalizada en el segundo exacto seleccionado por el usuario.
 */
export async function captureVideoCoverFrame(
  videoUrl: string,
  coverTimeSec: number,
  options: MediaEditOptions
): Promise<File | null> {
  try {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.src = videoUrl;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('No se pudo cargar vídeo para portada.'));
    });

    const targetTime = Math.min(Math.max(0, coverTimeSec), Math.max(0, (video.duration || 1) - 0.05));
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      video.currentTime = targetTime;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.min(720, video.videoWidth || 720);
    canvas.height = Math.round(canvas.width * ((video.videoHeight || 1280) / (video.videoWidth || 720)));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.filter = computeFilterCss(options.filterId, options.filterIntensity);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';
    drawOverlaysOnCanvas(ctx, canvas.width, canvas.height, options, targetTime * 1000);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) return null;
    return new File([blob], `kabaly_cover_${Date.now()}.jpg`, { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

/**
 * Exporta uno o varios clips de vídeo unidos incorporando de forma REAL:
 * - Recorte de duración (trimStartSec..trimEndSec)
 * - Velocidad (0.5x..2x)
 * - Transiciones (fade, destello dorado, zoom)
 * - Filtro visual real con intensidad
 * - Efecto animado de Kabaly
 * - Texto y stickers
 * - Mezcla de audio original + canción original de Kabaly (Web Audio API)
 */
export async function exportEditedVideo(
  clipUrls: string[],
  options: MediaEditOptions,
  onProgress?: (pct: number) => void
): Promise<File> {
  if (!clipUrls.length) throw new Error('No hay clips para exportar.');

  const needsProcessing =
    clipUrls.length > 1 ||
    (options.filterId !== 'natural' && options.filterIntensity > 0) ||
    options.effectId !== 'none' ||
    Boolean(options.overlayText.trim()) ||
    options.stickers.length > 0 ||
    Boolean(options.musicTrackId && options.musicTrackId !== 'original') ||
    options.playbackSpeed !== 1 ||
    options.trimStartSec > 0.05 ||
    options.transition !== 'none' ||
    options.originalVolume < 0.99;

  if (!needsProcessing) {
    const resp = await fetch(clipUrls[0]);
    const blob = await resp.blob();
    return new File([blob], `kabaly_video_${Date.now()}.webm`, { type: blob.type || 'video/webm' });
  }

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.muted = false;
  video.volume = 1;

  // Cargar primer clip para conocer dimensiones naturales sin deformar
  video.src = clipUrls[0];
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('No se pudo preparar el vídeo para exportar.'));
  });

  const natW = video.videoWidth || 720;
  const natH = video.videoHeight || 1280;
  const scale = Math.min(1, 1080 / Math.max(natW, natH));
  const outW = Math.max(2, Math.round((natW * scale) / 2) * 2);
  const outH = Math.max(2, Math.round((natH * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible.');

  const canvasStream = canvas.captureStream(30);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  // Conectar audio original del vídeo con su volumen
  let sourceNode: MediaElementAudioSourceNode | null = null;
  const origGain = audioCtx.createGain();
  origGain.gain.value = Math.max(0, Math.min(1, options.originalVolume));
  try {
    sourceNode = audioCtx.createMediaElementSource(video);
    sourceNode.connect(origGain);
    origGain.connect(dest);
  } catch {
    // Algunos navegadores móviles bloquean createMediaElementSource si el vídeo no tiene pista de audio
  }

  // Conectar canción original de Kabaly si está seleccionada
  const track = getTrackById(options.musicTrackId);
  let activeMusic = track
    ? startKabalyTrackPlayback(audioCtx, track, dest, options.musicVolume, options.musicStartSec || 0)
    : null;

  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = supportedMime
    ? new MediaRecorder(combinedStream, { mimeType: supportedMime, videoBitsPerSecond: 2_800_000 })
    : new MediaRecorder(combinedStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingDone = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    };
  });

  recorder.start(250);
  const filterCss = computeFilterCss(options.filterId, options.filterIntensity);

  try {
    for (let clipIdx = 0; clipIdx < clipUrls.length; clipIdx++) {
      if (clipIdx > 0) {
        video.src = clipUrls[clipIdx];
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error('Error cargando clip adicional.'));
        });
      }

      const clipDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      const startSec = clipIdx === 0 ? Math.min(options.trimStartSec, Math.max(0, clipDuration - 0.3)) : 0;
      const endSec =
        clipIdx === 0 && options.trimEndSec > startSec
          ? Math.min(options.trimEndSec, clipDuration)
          : clipDuration;

      video.playbackRate = options.playbackSpeed || 1;
      video.currentTime = startSec;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        setTimeout(resolve, 250);
      });

      await video.play().catch(() => {});

      await new Promise<void>((resolve) => {
        let rafId = 0;
        const renderLoop = () => {
          const cur = video.currentTime;
          const elapsedInClip = Math.max(0, cur - startSec);
          const totalClipSpan = Math.max(0.2, endSec - startSec);
          const progressInClip = Math.min(1, elapsedInClip / totalClipSpan);
          onProgress?.(Math.round(((clipIdx + progressInClip) / clipUrls.length) * 100));

          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, outW, outH);

          // Transición al inicio de cada clip
          if (options.transition === 'zoom' && elapsedInClip < 0.45) {
            const z = 1.12 - (elapsedInClip / 0.45) * 0.12;
            ctx.translate(outW / 2, outH / 2);
            ctx.scale(z, z);
            ctx.translate(-outW / 2, -outH / 2);
          }

          ctx.filter = filterCss;
          ctx.drawImage(video, 0, 0, outW, outH);
          ctx.filter = 'none';

          if (options.transition === 'fade' && elapsedInClip < 0.45) {
            ctx.fillStyle = `rgba(0, 0, 0, ${(1 - elapsedInClip / 0.45).toFixed(2)})`;
            ctx.fillRect(0, 0, outW, outH);
          } else if (options.transition === 'gold_flash' && elapsedInClip < 0.4) {
            ctx.fillStyle = `rgba(229, 181, 79, ${((1 - elapsedInClip / 0.4) * 0.65).toFixed(2)})`;
            ctx.fillRect(0, 0, outW, outH);
          }

          ctx.restore();
          drawOverlaysOnCanvas(ctx, outW, outH, options, cur * 1000);

          if (video.ended || cur >= endSec - 0.04) {
            video.pause();
            cancelAnimationFrame(rafId);
            resolve();
            return;
          }
          rafId = requestAnimationFrame(renderLoop);
        };
        rafId = requestAnimationFrame(renderLoop);
      });
    }
  } finally {
    if (activeMusic) activeMusic.stop();
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    try {
      sourceNode?.disconnect();
      audioCtx.close().catch(() => {});
    } catch {}
    canvasStream.getTracks().forEach((t) => t.stop());
  }

  const finalBlob = await recordingDone;
  const ext = finalBlob.type.includes('mp4') ? 'mp4' : 'webm';
  return new File([finalBlob], `kabaly_edited_${Date.now()}.${ext}`, {
    type: finalBlob.type || 'video/webm',
  });
}
