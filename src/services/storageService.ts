import {
  KabalyMediaCategory,
  normalizeKabalyCategory,
  uploadFileToCloudinary,
  isCloudinaryConfigured,
} from './cloudinaryService';

export interface UploadedMediaResult {
  url: string;
  thumbnailUrl?: string;
  blurPlaceholderUrl?: string;
  hlsUrl?: string;
  provider: 'cloudinary' | 'local';
  publicId?: string;
  folder?: string;
}

/**
 * Sube un archivo multimedia a Cloudinary (carpeta exclusiva `kabaly/<categoría>`)
 * de forma autenticada y firmada si las credenciales están activas, o devuelve la
 * ruta local persistente en Hostinger como fallback transparente.
 */
export async function processUploadedMedia(
  localFilePath: string,
  localPublicPath: string,
  categoryOrFolder: KabalyMediaCategory | string = 'posts',
  options?: {
    isVideo?: boolean;
    userId?: string;
    deleteLocalOnSuccess?: boolean;
  }
): Promise<UploadedMediaResult> {
  if (!isCloudinaryConfigured()) {
    return {
      url: localPublicPath,
      provider: 'local',
    };
  }

  const category = normalizeKabalyCategory(categoryOrFolder);

  try {
    const cloudResult = await uploadFileToCloudinary(localFilePath, {
      category,
      isVideo: options?.isVideo,
      userId: options?.userId,
      deleteLocalOnSuccess: options?.deleteLocalOnSuccess ?? true,
    });

    if (cloudResult && cloudResult.url) {
      return {
        url: cloudResult.url,
        thumbnailUrl: cloudResult.thumbnailUrl,
        blurPlaceholderUrl: cloudResult.blurPlaceholderUrl,
        hlsUrl: cloudResult.hlsUrl,
        provider: 'cloudinary',
        publicId: cloudResult.publicId,
        folder: cloudResult.folder,
      };
    }
  } catch (err: any) {
    console.warn('[StorageService] Error subiendo a Cloudinary, usando copia local persistente:', err.message);
  }

  return {
    url: localPublicPath,
    provider: 'local',
  };
}
