/**
 * Zmenšení fotky na rozumnou velikost a převod na base64 data URL.
 * Server DeepSeek obrázky stejně zmenšuje na ~1300 px, takže nemá smysl
 * posílat originály – šetří to přenos i čas.
 */

export const MAX_EDGE = 1280;
export const JPEG_QUALITY = 0.82;

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Fotku se nepodařilo přečíst.'));
    reader.readAsDataURL(blob);
  });
}

export async function fileToDataUrl(file, { maxEdge = MAX_EDGE, quality = JPEG_QUALITY } = {}) {
  if (!file.type.startsWith('image/')) {
    throw new Error(`Soubor "${file.name}" není obrázek.`);
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Fotku "${file.name}" se nepodařilo načíst (poškozený soubor?).`);
  }

  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close?.();
    throw new Error('Prohlížeč nepodporuje zpracování fotek.');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return blobToDataUrl(blob);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
