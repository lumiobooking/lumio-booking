/**
 * rt357: what the browser measures on each photo/clip before it goes into the
 * autopilot's bin — size, length, a still for a clip, sharpness, and the
 * perceptual hash the duplicate check uses. Measured here because the phone
 * already holds the file; the server only reads the result.
 */
import { dhashFromGray } from './media-hash';
import { isHeic, openableOr } from './heic';

/** Reels on Facebook and Instagram take up to 90 seconds (same as the API's gate). */
export const VIDEO_MAX_SEC = 90;
/** Long side of the photo the bin keeps: sharp on every feed, light on shop wifi. */
export const PHOTO_MAX_SIDE = 2048;

/**
 * Instagram feed photos must sit between 4:5 (portrait) and 1.91:1
 * (landscape); a phone's 9:16 or 3:4 picture is refused or cut by Instagram
 * itself. The box to keep, centred, a little above middle on a tall picture
 * (faces and hands sit in the upper part of most nail photos). Pure.
 */
export function igCropBox(w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  if (!(w > 0 && h > 0)) return { sx: 0, sy: 0, sw: w, sh: h };
  const r = w / h;
  if (r < 0.8) {
    const sh = Math.round(w / 0.8);
    return { sx: 0, sy: Math.round((h - sh) * 0.4), sw: w, sh };
  }
  if (r > 1.91) {
    const sw = Math.round(h * 1.91);
    return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h };
  }
  return { sx: 0, sy: 0, sw: w, sh: h };
}

export { isHeic };

/**
 * Sharpness: the variance of the Laplacian over a grayscale image (row-major,
 * width w). A sharp phone photo scores in the hundreds; a soft or shaky one
 * under ~60. Pure, so it is tested directly.
 */
export function laplacianVariance(gray: ArrayLike<number>, w: number, h: number): number {
  if (w < 3 || h < 3 || gray.length < w * h) return 0;
  let sum = 0; let sq = 0; let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += v; sq += v * v; n += 1;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return Math.max(0, sq / n - mean * mean);
}

/** Grayscale of a drawable, scaled so its long side is `side` px. */
function grayOf(src: CanvasImageSource, sw: number, sh: number, side: number): { gray: Uint8ClampedArray; w: number; h: number } | null {
  const k = Math.min(1, side / Math.max(sw, sh));
  const w = Math.max(3, Math.round(sw * k)); const h = Math.max(3, Math.round(sh * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i += 1) gray[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  return { gray, w, h };
}

function measures(src: CanvasImageSource, sw: number, sh: number): { sharpness: number | null; phash: string | null } {
  try {
    const big = grayOf(src, sw, sh, 512);
    // dHash wants a 9x8 gray grid
    const c = document.createElement('canvas'); c.width = 9; c.height = 8;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    let phash: string | null = null;
    if (ctx) {
      ctx.drawImage(src, 0, 0, 9, 8);
      const d = ctx.getImageData(0, 0, 9, 8).data;
      const g: number[] = [];
      for (let i = 0; i < 72; i += 1) g.push((d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000);
      phash = dhashFromGray(g);
    }
    return { sharpness: big ? Math.round(laplacianVariance(big.gray, big.w, big.h)) : null, phash };
  } catch {
    return { sharpness: null, phash: null };
  }
}

function canvasJpeg(src: CanvasImageSource, sw: number, sh: number, side: number, q = 0.88, crop?: { sx: number; sy: number; sw: number; sh: number }): Promise<{ blob: Blob; w: number; h: number } | null> {
  const box = crop ?? { sx: 0, sy: 0, sw, sh };
  const k = Math.min(1, side / Math.max(box.sw, box.sh));
  const w = Math.round(box.sw * k); const h = Math.round(box.sh * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(src, box.sx, box.sy, box.sw, box.sh, 0, 0, w, h);
  return new Promise((res) => c.toBlob((b) => res(b ? { blob: b, w, h } : null), 'image/jpeg', q));
}

export interface PreparedPhoto { kind: 'photo'; file: Blob; width: number; height: number; sharpness: number | null; phash: string | null; cropped: boolean }
export interface PreparedVideo { kind: 'video'; file: File; poster: Blob | null; width: number; height: number; durationSec: number; sharpness: number | null; phash: string | null }

/** A photo: resized to PHOTO_MAX_SIDE as JPEG, measured. rt730: an iPhone HEIC too, in any browser (also when it was dragged in). */
export async function preparePhoto(picked: File): Promise<PreparedPhoto> {
  const file = await openableOr(picked);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i);
      i.onerror = () => rej(new Error(isHeic(file)
        ? 'Không mở được ảnh HEIC này, có thể file bị lỗi. Anh/chị vui lòng gửi lại ảnh gốc từ iPhone.'
        : 'Không đọc được ảnh.'));
      i.src = url;
    });
    const sw = img.naturalWidth; const sh = img.naturalHeight;
    const m = measures(img, sw, sh);
    const box = igCropBox(sw, sh);
    const out = await canvasJpeg(img, sw, sh, PHOTO_MAX_SIDE, 0.88, box);
    if (!out) throw new Error('Không nén được ảnh.');
    return { kind: 'photo', file: out.blob, width: out.w, height: out.h, ...m, cropped: box.sw !== sw || box.sh !== sh };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * rt765: the moments a clip's still is taken from. One frame at 1.5 s was whatever the hand was doing just then, and a
 * good clip was turned away as "blurred"; the sharpest of a few along the clip stands for it. Pure.
 */
export function stillMoments(sec: number): number[] {
  if (!(sec > 0)) return [0.1];
  return [...new Set([Math.min(1.5, sec / 3), sec * 0.3, sec * 0.5, sec * 0.7].map((t) => Math.round(Math.max(0.1, Math.min(t, sec - 0.1)) * 10) / 10))];
}
/** A clip: its length and size, and the sharpest of a few stills. */
export async function prepareVideo(file: File): Promise<PreparedVideo> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise<void>((res, rej) => {
      v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error('Không đọc được video.'));
      setTimeout(() => rej(new Error('Đọc video quá lâu.')), 20_000);
    });
    const durationSec = Number.isFinite(v.duration) ? v.duration : 0;
    const width = v.videoWidth; const height = v.videoHeight;
    let poster: Blob | null = null; let m: { sharpness: number | null; phash: string | null } = { sharpness: null, phash: null };
    try {
      const at = async (t: number) => { await new Promise<void>((res, rej) => { const w = setTimeout(() => rej(new Error('seek')), 10_000); v.onseeked = () => { clearTimeout(w); res(); }; v.currentTime = t; }); };
      for (const t of stillMoments(durationSec)) {
        try { await at(t); } catch { if (poster) break; throw new Error('seek'); }
        const now = measures(v, width, height); if (poster && (now.sharpness ?? 0) <= (m.sharpness ?? 0) * 1.15) continue;
        const shot = (await canvasJpeg(v, width, height, 1280, 0.85))?.blob ?? null; if (shot) { poster = shot; m = { sharpness: now.sharpness, phash: m.phash ?? now.phash }; } // the fingerprint stays the first moment's, so the same clip sent twice is still known
      }
    } catch { /* no still: the server judges the clip on its length */ }
    return { kind: 'video', file, poster, width, height, durationSec, ...m };
  } finally {
    URL.revokeObjectURL(url);
  }
}
