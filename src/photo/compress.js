/**
 * Shrinks a photo in the browser before upload: honours EXIF orientation, caps the long
 * edge and re-encodes as JPEG. Phone photos (4–12 MB) become ~150–400 KB, which keeps the
 * upload quick and well under the serverless request limit.
 */
const MAX_EDGE = 1280;
const TARGET_BYTES = 900 * 1024;

export class PhotoError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* fall through to <img> (older Safari) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/**
 * @param {File} file
 * @param {{ maxEdge?: number }} [opts]
 * @returns {Promise<{ blob: Blob, width: number, height: number }>}
 */
export async function compressPhoto(file, { maxEdge = MAX_EDGE } = {}) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new PhotoError('not_image');
  let src;
  try {
    src = await decode(file);
  } catch {
    throw new PhotoError('unreadable'); // e.g. HEIC on browsers that cannot decode it
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  if (!w0 || !h0) throw new PhotoError('unreadable');

  let edge = Math.min(maxEdge, Math.max(w0, h0));
  for (let attempt = 0; attempt < 4; attempt++) {
    const k = edge / Math.max(w0, h0);
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNGs get a white background, like a print
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    const blob = await toBlob(canvas, attempt ? 0.78 : 0.86);
    if (blob && (blob.size <= TARGET_BYTES || attempt === 3)) {
      src.close?.();
      return { blob, width: w, height: h };
    }
    edge = Math.round(edge * 0.8);
  }
  src.close?.();
  throw new PhotoError('unreadable');
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
