import { planFit, type FitAction } from './social-fit';
import { isHeic, openableOr } from './heic';

// Client-side image shrinker. Everything a salon uploads — service photos, logos,
// staff avatars, tip QR images — runs through here so a heavy original never reaches
// the API or the database. The system stays light no matter what the user picks.

export interface CompressOpts {
  /** Longest edge in px (for square mode, the square's side). */
  maxSide?: number;
  /** Hard cap on the returned data-URL length (~1.37 × bytes). We keep shrinking
   *  until the output is under this. */
  maxChars?: number;
  /** Starting JPEG quality (ignored for PNG). */
  quality?: number;
  mime?: 'image/jpeg' | 'image/png';
  /** Center-crop to a square (avatars / QR). */
  square?: boolean;
}

async function loadImage(picked: File): Promise<HTMLImageElement> {
  const file = await openableOr(picked);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode failed'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function render(img: HTMLImageElement, maxSide: number, quality: number, mime: string, square: boolean): string {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  if (square) {
    const size = Math.max(1, Math.min(maxSide, Math.max(img.width, img.height)));
    const side = Math.min(img.width, img.height);
    canvas.width = size; canvas.height = size;
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  } else {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w; canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
  }
  return canvas.toDataURL(mime, quality);
}

/**
 * Shrink a picture INTO a shape Instagram will accept, and say what it did.
 *
 * Uses the same quality/size loop as compressImageToFit, but draws through the
 * plan from social-fit: crop when the source is too tall, letterbox when it is
 * too wide, leave the shape alone when it already fits.
 *
 * The returned note is not decoration. A tool that silently changes somebody's
 * photograph and posts the result is a tool they stop trusting the first time
 * they notice — so the crop or the padding is stated, and the fitted image is
 * what the composer previews, so they see it before anything is published.
 */
export async function fitForSocial(
  file: File,
  opts: { maxChars?: number; quality?: number; background?: string } = {},
): Promise<{ dataUrl: string; note: string | null; action: FitAction }> {
  const maxChars = opts.maxChars ?? 1_600_000;
  const background = opts.background ?? '#ffffff';
  let quality = opts.quality ?? 0.85;

  const img = await loadImage(file);
  const plan = planFit(img.naturalWidth || img.width, img.naturalHeight || img.height);

  const paint = (scale: number, q: number): string => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    canvas.width = Math.max(1, Math.round(plan.width * scale));
    canvas.height = Math.max(1, Math.round(plan.height * scale));
    // Paint the background first. Without it the padded strips come out
    // transparent, and a transparent JPEG is rendered BLACK — turning a white
    // logo card into a photo with two black bars.
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      img,
      Math.round(plan.drawX * scale), Math.round(plan.drawY * scale),
      Math.max(1, Math.round(plan.drawW * scale)), Math.max(1, Math.round(plan.drawH * scale)),
    );
    return canvas.toDataURL('image/jpeg', q);
  };

  let scale = 1;
  let out = paint(scale, quality);
  let guard = 0;
  while (out.length > maxChars && guard < 14) {
    if (quality > 0.5) quality -= 0.1;
    else scale *= 0.82;
    out = paint(scale, quality);
    guard += 1;
  }
  return { dataUrl: out, note: plan.note, action: plan.action };
}

/**
 * Resize + compress a picked image until it fits `maxChars`. Gives up quality first,
 * then pixels, with a hard floor so it always returns something even for extreme
 * inputs. Large uploads are silently made small — the user never has to think about it.
 */
export async function compressImageToFit(file: File, opts: CompressOpts = {}): Promise<string> {
  const mime = opts.mime ?? 'image/jpeg';
  const square = opts.square ?? false;
  const maxChars = opts.maxChars ?? 120_000;
  let side = opts.maxSide ?? 512;
  let quality = opts.quality ?? 0.82;
  const img = await loadImage(file);
  let out = render(img, side, quality, mime, square);
  let guard = 0;
  while (out.length > maxChars && guard < 14) {
    if (mime === 'image/jpeg' && quality > 0.5) quality -= 0.1;
    else side = Math.max(48, Math.round(side * 0.82));
    out = render(img, side, quality, mime, square);
    guard++;
  }
  return out;
}

/**
 * Shrink a photo before it leaves the phone, as a File the upload can send.
 *
 * A phone camera hands over 4–8MB per picture; a post needs a fraction of it.
 * Sent as-is, the bytes crawl up a mobile connection, then the API buffers
 * them and pushes them to storage a second time — that hop is where "upload
 * is slow" comes from. 2048px on the long edge keeps every platform's full
 * resolution and is usually a tenth of the size.
 *
 * Anything that is not a still image (a clip) goes back untouched — the server
 * accepts it, it just takes longer. An iPhone HEIC becomes a JPEG (lib/heic).
 * Never fail the send over the shrink.
 */
export async function shrinkForUpload(picked: File, maxSide = 2048): Promise<File> {
  const file = isHeic(picked) ? await openableOr(picked) : picked;
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  if (file.size < 400_000) return file; // already small: re-encoding only loses quality
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * A still frame of a video file, as a JPEG data URL — or null when the
 * browser cannot decode it in time.
 *
 * Read from the LOCAL file (an object URL), never from the uploaded copy: a
 * frame drawn from another origin taints the canvas and cannot be exported.
 * The frame is taken a moment in (10% of the clip, at most 1 s) because the
 * very first frame of a phone video is often black.
 */
export function videoPosterDataUrl(file: File, maxWidth = 1200, timeoutMs = 8000): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') { resolve(null); return; }
    const src = URL.createObjectURL(file);
    const v = document.createElement('video');
    let done = false;
    const finish = (out: string | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      try { v.removeAttribute('src'); v.load(); } catch { /* ignore */ }
      URL.revokeObjectURL(src);
      resolve(out);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => finish(null);
    v.onloadeddata = () => {
      const d = Number.isFinite(v.duration) ? v.duration : 0;
      const at = Math.min(1, d * 0.1);
      if (at > 0.01) { v.currentTime = at; } else { draw(); }
    };
    v.onseeked = () => draw();
    function draw() {
      try {
        const w = v.videoWidth, h = v.videoHeight;
        if (!w || !h) { finish(null); return; }
        const scale = Math.min(1, maxWidth / w);
        const c = document.createElement('canvas');
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        const ctx = c.getContext('2d');
        if (!ctx) { finish(null); return; }
        ctx.drawImage(v, 0, 0, c.width, c.height);
        finish(c.toDataURL('image/jpeg', 0.85));
      } catch {
        finish(null);
      }
    }
    v.src = src;
  });
}

