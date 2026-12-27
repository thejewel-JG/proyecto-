import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
  engine: 'nudenet' | 'sharp-heuristic' | 'skipped';
}

/**
 * Detección local de desnudez (NudeNet si está disponible en Python + respaldo heurístico con Sharp)
 * Sin API keys externas.
 */
export async function checkImageSafety(filePath: string): Promise<SafetyCheckResult> {
  // 1. Intentar NudeNet local si Python + nudenet están instalados en el servidor
  try {
    const pyScript = `
import sys, json
from nudenet import NudeDetector
detector = NudeDetector()
res = detector.detect(sys.argv[1])
unsafe_labels = {'FEMALE_BREAST_EXPOSED', 'FEMALE_GENITALIA_EXPOSED', 'MALE_GENITALIA_EXPOSED', 'ANUS_EXPOSED', 'BUTTOCKS_EXPOSED'}
hits = [r for r in res if r.get('class') in unsafe_labels and float(r.get('score', 0)) >= 0.65]
print(json.dumps({'safe': len(hits) == 0, 'hits': len(hits)}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyScript, filePath], { timeout: 6000 });
    const parsed = JSON.parse(stdout.trim());
    if (parsed && parsed.safe === false) {
      return {
        safe: false,
        reason: 'La imagen contiene desnudez explícita detectada por NudeNet y no cumple las normas de KABALY.',
        engine: 'nudenet',
      };
    }
    return { safe: true, engine: 'nudenet' };
  } catch {
    // NudeNet Python no instalado: usar respaldo rápido con Sharp
  }

  try {
    const sharpMod = await import('sharp');
    const sharp = (sharpMod.default || sharpMod) as any;
    const { data, info } = await sharp(filePath)
      .resize(96, 96, { fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let skinPixels = 0;
    const totalPixels = info.width * info.height;
    for (let i = 0; i < data.length; i += 3) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (
        r > 95 && g > 40 && b > 20 &&
        Math.max(r, g, b) - Math.min(r, g, b) > 15 &&
        Math.abs(r - g) > 15 && r > g && r > b
      ) {
        skinPixels++;
      }
    }
    const skinRatio = totalPixels > 0 ? skinPixels / totalPixels : 0;
    if (process.env.NUDENET_STRICT === 'true' && skinRatio > 0.78) {
      return {
        safe: false,
        reason: 'Contenido bloqueado preventivamente por el filtro de seguridad visual.',
        engine: 'sharp-heuristic',
      };
    }
    return { safe: true, engine: 'sharp-heuristic' };
  } catch {
    return { safe: true, engine: 'skipped' };
  }
}

/**
 * Compresión automática de fotografías con Sharp (redimensiona y elimina metadatos EXIF/GPS)
 */
export async function compressImageWithSharp(
  inputPath: string,
  originalFilename: string
): Promise<{ filePath: string; filename: string; size: number }> {
  try {
    const sharpMod = await import('sharp');
    const sharp = (sharpMod.default || sharpMod) as any;
    const dir = path.dirname(inputPath);
    const base = path.basename(originalFilename, path.extname(originalFilename));
    const outFilename = `${base}_opt.webp`;
    const outPath = path.join(dir, outFilename);

    await sharp(inputPath)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(outPath);

    const stat = await fs.promises.stat(outPath);
    // Eliminar original sin comprimir para ahorrar espacio en Hostinger
    if (outPath !== inputPath) {
      fs.promises.unlink(inputPath).catch(() => {});
    }
    return { filePath: outPath, filename: outFilename, size: stat.size };
  } catch (err: any) {
    console.warn('[Sharp] Usando archivo original sin comprimir:', err?.message);
    const stat = await fs.promises.stat(inputPath);
    return { filePath: inputPath, filename: originalFilename, size: stat.size };
  }
}

/**
 * Procesamiento de vídeo y extracción de miniatura con FFmpeg
 */
export async function extractVideoThumbnailWithFfmpeg(
  videoPath: string,
  videoFilename: string
): Promise<{ thumbnailPath?: string; thumbnailPublicUrl?: string }> {
  try {
    const ffmpegMod = await import('fluent-ffmpeg');
    const ffmpeg = ffmpegMod.default || (ffmpegMod as any);
    const installer = await import('@ffmpeg-installer/ffmpeg');
    const ffmpegPath = installer.default?.path || (installer as any).path;
    if (ffmpegPath) {
      ffmpeg.setFfmpegPath(ffmpegPath);
    }

    const dir = path.dirname(videoPath);
    const base = path.basename(videoFilename, path.extname(videoFilename));
    const thumbFilename = `${base}_thumb.jpg`;
    const thumbPath = path.join(dir, thumbFilename);

    await new Promise<void>((resolve, reject) => {
      ffmpeg(videoPath)
        .on('end', () => resolve())
        .on('error', (err: any) => reject(err))
        .screenshots({
          count: 1,
          timemarks: ['0.3'],
          filename: thumbFilename,
          folder: dir,
          size: '720x?',
        });
    });

    if (fs.existsSync(thumbPath)) {
      return {
        thumbnailPath: thumbPath,
        thumbnailPublicUrl: `/uploads/${thumbFilename}`,
      };
    }
  } catch (err: any) {
    console.warn('[FFmpeg] No se pudo extraer miniatura del vídeo:', err?.message);
  }
  return {};
}
