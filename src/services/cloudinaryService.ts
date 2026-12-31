import fs from 'fs';
import crypto from 'crypto';
import { v2 as cloudinary } from 'cloudinary';

export const CLOUDINARY_ROOT_FOLDER = 'kabaly';

export type KabalyMediaCategory =
  | 'avatars'
  | 'posts'
  | 'stories'
  | 'reels'
  | 'chat'
  | 'thumbnails';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface CloudinaryUploadResult {
  url: string;
  originalSecureUrl: string;
  thumbnailUrl: string;
  blurPlaceholderUrl: string;
  hlsUrl?: string;
  publicId: string;
  resourceType: 'image' | 'video';
  width?: number;
  height?: number;
  duration?: number;
  bytes?: number;
  format?: string;
  folder: string;
}

export interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  assetFolder: string;
  publicId: string;
  resourceType: 'image' | 'video' | 'auto';
  uploadUrl: string;
}

const VALID_CATEGORIES = new Set<KabalyMediaCategory>([
  'avatars',
  'posts',
  'stories',
  'reels',
  'chat',
  'thumbnails',
]);

export function normalizeKabalyCategory(raw?: string | null): KabalyMediaCategory {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'avatar' || val === 'avatars' || val === 'profile') return 'avatars';
  if (val === 'story' || val === 'stories' || val === 'historia' || val === 'historias') return 'stories';
  if (val === 'reel' || val === 'reels') return 'reels';
  if (val === 'chat' || val === 'message' || val === 'messages' || val === 'dm') return 'chat';
  if (val === 'thumb' || val === 'thumbnail' || val === 'thumbnails') return 'thumbnails';
  if (VALID_CATEGORIES.has(val as KabalyMediaCategory)) return val as KabalyMediaCategory;
  return 'posts';
}

export function getKabalyFolderPath(category: KabalyMediaCategory): string {
  const safeCategory = normalizeKabalyCategory(category);
  return `${CLOUDINARY_ROOT_FOLDER}/${safeCategory}`;
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (
    cloudName &&
    apiKey &&
    apiSecret &&
    cloudName !== 'TU_CLOUD_NAME' &&
    apiKey !== 'TU_API_KEY' &&
    apiSecret !== 'TU_API_SECRET'
  ) {
    return { cloudName, apiKey, apiSecret };
  }

  const urlEnv = (process.env.CLOUDINARY_URL || '').trim();
  if (urlEnv.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(urlEnv);
      if (parsed.hostname && parsed.username && parsed.password) {
        return {
          cloudName: parsed.hostname,
          apiKey: decodeURIComponent(parsed.username),
          apiSecret: decodeURIComponent(parsed.password),
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null;
}

function configureSdk(config: CloudinaryConfig) {
  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: true,
  });
}

/**
 * Construye una URL optimizada de Cloudinary con compresión visualmente sin pérdida,
 * formato automático (AVIF/WebP/MP4) y carga progresiva.
 */
export function buildOptimizedDeliveryUrl(
  cloudName: string,
  publicId: string,
  resourceType: 'image' | 'video',
  transformation: string,
  formatOverride?: string
): string {
  const encodedPublicId = publicId
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const suffix = formatOverride ? `.${formatOverride}` : '';
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/${resourceType}/upload/${transformation}/${encodedPublicId}${suffix}`;
}

/**
 * Sube un archivo de forma autenticada y firmada desde el backend estrictamente
 * dentro de la carpeta exclusiva `kabaly/<categoría>`.
 */
export async function uploadFileToCloudinary(
  localFilePath: string,
  options: {
    category: KabalyMediaCategory;
    isVideo?: boolean;
    userId?: string;
    deleteLocalOnSuccess?: boolean;
  }
): Promise<CloudinaryUploadResult | null> {
  const config = getCloudinaryConfig();
  if (!config) return null;

  configureSdk(config);

  const safeCategory = normalizeKabalyCategory(options.category);
  const folder = getKabalyFolderPath(safeCategory);
  const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
  const publicId = `${folder}/${safeCategory}_${uniqueSuffix}`;
  const resourceType: 'image' | 'video' = options.isVideo ? 'video' : 'image';

  const stat = await fs.promises.stat(localFilePath).catch(() => null);
  const fileSize = stat?.size || 0;

  const uploadOptions: Record<string, any> = {
    public_id: publicId,
    asset_folder: folder,
    resource_type: resourceType,
    overwrite: false,
    unique_filename: false,
    use_filename: false,
    tags: ['kabaly', safeCategory, ...(options.userId ? [`user_${options.userId.slice(0, 16)}`] : [])],
  };

  if (resourceType === 'image') {
    // Compresión automática de alta eficiencia sin pérdida visual apreciable
    uploadOptions.quality = 'auto:good';
    if (safeCategory === 'avatars') {
      uploadOptions.transformation = [
        { width: 640, height: 640, crop: 'limit', quality: 'auto:good' },
      ];
    } else {
      uploadOptions.transformation = [
        { width: 1920, height: 1920, crop: 'limit', quality: 'auto:good' },
      ];
    }
  }

  let result: any;
  if (resourceType === 'video' && fileSize > 15 * 1024 * 1024) {
    // Subida por fragmentos para vídeos grandes (Reels / Historias HD)
    result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_large(
        localFilePath,
        { ...uploadOptions, chunk_size: 6 * 1024 * 1024 },
        (error: any, res: any) => {
          if (error) reject(error);
          else resolve(res);
        }
      );
    });
  } else {
    result = await cloudinary.uploader.upload(localFilePath, uploadOptions);
  }

  if (!result || !result.secure_url || !result.public_id) {
    return null;
  }

  if (options.deleteLocalOnSuccess !== false) {
    fs.promises.unlink(localFilePath).catch(() => {});
  }

  const finalPublicId: string = result.public_id;
  const finalResourceType: 'image' | 'video' =
    result.resource_type === 'video' ? 'video' : 'image';

  if (finalResourceType === 'video') {
    const optimizedVideoUrl = buildOptimizedDeliveryUrl(
      config.cloudName,
      finalPublicId,
      'video',
      'f_auto,q_auto:good,vc_auto'
    );
    const thumbnailUrl = buildOptimizedDeliveryUrl(
      config.cloudName,
      finalPublicId,
      'video',
      'so_auto,w_720,c_limit,f_jpg,q_auto:good',
      'jpg'
    );
    const blurPlaceholderUrl = buildOptimizedDeliveryUrl(
      config.cloudName,
      finalPublicId,
      'video',
      'so_auto,w_48,e_blur:600,f_jpg,q_auto:low',
      'jpg'
    );
    const hlsUrl = buildOptimizedDeliveryUrl(
      config.cloudName,
      finalPublicId,
      'video',
      'sp_auto',
      'm3u8'
    );

    return {
      url: optimizedVideoUrl,
      originalSecureUrl: result.secure_url,
      thumbnailUrl,
      blurPlaceholderUrl,
      hlsUrl,
      publicId: finalPublicId,
      resourceType: 'video',
      width: result.width,
      height: result.height,
      duration: result.duration,
      bytes: result.bytes,
      format: result.format,
      folder,
    };
  }

  const imageTransform =
    safeCategory === 'avatars'
      ? 'w_512,h_512,c_fill,g_face,f_auto,q_auto:good,fl_progressive'
      : 'w_1600,c_limit,f_auto,q_auto:good,fl_progressive';

  const optimizedImageUrl = buildOptimizedDeliveryUrl(
    config.cloudName,
    finalPublicId,
    'image',
    imageTransform
  );
  const thumbnailUrl = buildOptimizedDeliveryUrl(
    config.cloudName,
    finalPublicId,
    'image',
    'w_480,h_480,c_limit,f_auto,q_auto:good,fl_progressive'
  );
  const blurPlaceholderUrl = buildOptimizedDeliveryUrl(
    config.cloudName,
    finalPublicId,
    'image',
    'w_40,e_blur:600,f_auto,q_auto:low'
  );

  return {
    url: optimizedImageUrl,
    originalSecureUrl: result.secure_url,
    thumbnailUrl,
    blurPlaceholderUrl,
    publicId: finalPublicId,
    resourceType: 'image',
    width: result.width,
    height: result.height,
    bytes: result.bytes,
    format: result.format,
    folder,
  };
}

/**
 * Genera parámetros firmados en el backend para subidas directas autenticadas
 * restringidas estrictamente a la carpeta `kabaly/<categoría>`.
 * Nunca expone CLOUDINARY_API_SECRET.
 */
export function generateSignedUploadParams(options: {
  category: KabalyMediaCategory;
  resourceType?: 'image' | 'video' | 'auto';
  userId?: string;
}): SignedUploadParams | null {
  const config = getCloudinaryConfig();
  if (!config) return null;

  configureSdk(config);

  const safeCategory = normalizeKabalyCategory(options.category);
  const folder = getKabalyFolderPath(safeCategory);
  const timestamp = Math.floor(Date.now() / 1000);
  const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
  const publicId = `${folder}/${safeCategory}_${uniqueSuffix}`;
  const resourceType = options.resourceType || 'auto';

  const paramsToSign: Record<string, string | number> = {
    asset_folder: folder,
    folder,
    public_id: publicId,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(paramsToSign, config.apiSecret);

  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    timestamp,
    signature,
    folder,
    assetFolder: folder,
    publicId,
    resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
  };
}

/**
 * Elimina un archivo en Cloudinary SOLO si pertenece estrictamente a la carpeta `kabaly/`.
 * Bloquea cualquier intento de modificar o borrar recursos de otros proyectos.
 */
export async function deleteKabalyCloudinaryAsset(
  publicId: string,
  resourceType: 'image' | 'video' = 'image'
): Promise<boolean> {
  const config = getCloudinaryConfig();
  if (!config) return false;

  const cleanId = String(publicId || '').trim();
  if (!cleanId.startsWith(`${CLOUDINARY_ROOT_FOLDER}/`)) {
    console.warn(`[Cloudinary Security] Bloqueado intento de borrado fuera de ${CLOUDINARY_ROOT_FOLDER}/:`, cleanId);
    return false;
  }

  configureSdk(config);
  try {
    const res = await cloudinary.uploader.destroy(cleanId, { resource_type: resourceType });
    return res?.result === 'ok' || res?.result === 'not found';
  } catch (err: any) {
    console.warn('[Cloudinary] Error eliminando recurso de Kabaly:', err.message);
    return false;
  }
}
