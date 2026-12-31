/**
 * Utilidades de optimización adaptativa y carga progresiva para recursos de Cloudinary.
 * - Adapta la calidad automáticamente según la conexión del dispositivo (2G/3G/4G/Save-Data).
 * - Activa carga progresiva (`fl_progressive`) y negociación automática de formato (`f_auto`).
 * - Respeta intactas las URLs locales (`/uploads/`, `/avatars/`) o externas no-Cloudinary.
 */

export function isCloudinaryUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes('res.cloudinary.com/');
}

function getNetworkQualityToken(): 'q_auto:eco' | 'q_auto:good' | 'q_auto:best' {
  if (typeof navigator === 'undefined') return 'q_auto:good';
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  if (!conn) return 'q_auto:good';
  if (conn.saveData) return 'q_auto:eco';
  const effective = String(conn.effectiveType || '').toLowerCase();
  if (effective === 'slow-2g' || effective === '2g') return 'q_auto:eco';
  if (effective === '3g') return 'q_auto:good';
  return 'q_auto:good';
}

/**
 * Optimiza una URL de imagen de Cloudinary según ancho deseado y velocidad de red.
 */
export function optimizeImageUrl(
  url: string | undefined | null,
  options?: { width?: number; height?: number; crop?: 'limit' | 'fill'; face?: boolean }
): string {
  if (!url) return '';
  if (!isCloudinaryUrl(url)) return url;

  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const quality = getNetworkQualityToken();
  const parts: string[] = [];
  if (options?.width) parts.push(`w_${Math.round(options.width)}`);
  if (options?.height) parts.push(`h_${Math.round(options.height)}`);
  if (options?.crop) parts.push(`c_${options.crop}`);
  else if (options?.width || options?.height) parts.push('c_limit');
  if (options?.face) parts.push('g_face');
  parts.push('f_auto', quality, 'fl_progressive');

  const prefix = url.slice(0, idx + marker.length);
  let rest = url.slice(idx + marker.length);

  // Si ya tenía una cadena de transformaciones antes de /v1234/ o /kabaly/, reemplazarla limpiamente
  const firstSlash = rest.indexOf('/');
  if (firstSlash !== -1) {
    const firstSeg = rest.slice(0, firstSlash);
    if (firstSeg.includes('_') && !firstSeg.startsWith('v') && !firstSeg.startsWith('kabaly')) {
      rest = rest.slice(firstSlash + 1);
    }
  }

  return `${prefix}${parts.join(',')}/${rest}`;
}

/**
 * Genera una miniatura ultra-ligera borrosa para carga progresiva instantánea (blur-up).
 */
export function getProgressiveBlurUrl(url: string | undefined | null): string | undefined {
  if (!url || !isCloudinaryUrl(url)) return undefined;
  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return undefined;

  const prefix = url.slice(0, idx + marker.length);
  let rest = url.slice(idx + marker.length);
  const firstSlash = rest.indexOf('/');
  if (firstSlash !== -1) {
    const firstSeg = rest.slice(0, firstSlash);
    if (firstSeg.includes('_') && !firstSeg.startsWith('v') && !firstSeg.startsWith('kabaly')) {
      rest = rest.slice(firstSlash + 1);
    }
  }
  return `${prefix}w_40,e_blur:600,f_auto,q_auto:low/${rest}`;
}

/**
 * Optimiza una URL de vídeo de Cloudinary con adaptación de calidad según conexión.
 */
export function optimizeVideoUrl(url: string | undefined | null): string {
  if (!url) return '';
  if (!isCloudinaryUrl(url)) return url;

  const marker = '/video/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const quality = getNetworkQualityToken();
  const prefix = url.slice(0, idx + marker.length);
  let rest = url.slice(idx + marker.length);
  const firstSlash = rest.indexOf('/');
  if (firstSlash !== -1) {
    const firstSeg = rest.slice(0, firstSlash);
    if (firstSeg.includes('_') && !firstSeg.startsWith('v') && !firstSeg.startsWith('kabaly')) {
      rest = rest.slice(firstSlash + 1);
    }
  }
  return `${prefix}f_auto,${quality},vc_auto/${rest}`;
}

/**
 * Obtiene la URL de póster/miniatura automática de un vídeo en Cloudinary.
 */
export function getVideoPosterUrl(url: string | undefined | null): string | undefined {
  if (!url || !isCloudinaryUrl(url)) return undefined;
  const marker = '/video/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return undefined;

  const prefix = url.slice(0, idx + marker.length);
  let rest = url.slice(idx + marker.length);
  const firstSlash = rest.indexOf('/');
  if (firstSlash !== -1) {
    const firstSeg = rest.slice(0, firstSlash);
    if (firstSeg.includes('_') && !firstSeg.startsWith('v') && !firstSeg.startsWith('kabaly')) {
      rest = rest.slice(firstSlash + 1);
    }
  }
  // Reemplazar extensión de vídeo por .jpg
  const withoutExt = rest.replace(/\.(mp4|webm|mov|m3u8)(\?.*)?$/i, '');
  return `${prefix}so_auto,w_720,c_limit,f_jpg,q_auto:good/${withoutExt}.jpg`;
}
