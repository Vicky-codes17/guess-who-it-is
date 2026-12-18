import { SCHEMA_LIMITS } from '../types/jar';

/**
 Compresses the uploaded photo and make it polaroid
 */
export async function compressPhotoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that photo.'));
      el.src = bitmapUrl;
    });

    const maxDim = 380;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not available in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    // Check for the size or max count
    const qualities = [0.74, 0.6, 0.48, 0.36];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= SCHEMA_LIMITS.PHOTO_DATA_URL_MAX) {
        return dataUrl;
      }
    }

    // Fallback smaller dimension if image was extremely count or max
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallCanvas.height = Math.max(1, Math.round(height * 0.65));
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) throw new Error('Could not resize photo.');
    sCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
    const tiny = smallCanvas.toDataURL('image/jpeg', 0.55);
    if (tiny.length > SCHEMA_LIMITS.PHOTO_DATA_URL_MAX) {
      throw new Error('That photo is too large. Please try a smaller picture.');
    }
    return tiny;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
