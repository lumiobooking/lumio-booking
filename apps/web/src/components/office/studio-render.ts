/**
 * Ngọc's drawing board (rt337): a post picture (4:5) and a vertical clip (9:16)
 * made in the browser from the salon's OWN photos. Canvas only — no outside
 * service sees the salon's pictures. Kept apart from the page so the layout
 * maths stay readable.
 */

export type Look = 'clean' | 'bold' | 'dark';
export interface Words { headline: string; sub: string; salon: string; link: string; accent: string }

/** Draw `img` to fill w×h (cover), with an optional zoom about the centre. */
export function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, w: number, h: number, zoom = 1) {
  const r = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * r, dh = img.height * r;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Wrap `text` into lines no wider than `max`. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > max && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

const FONT = "'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** The salon's name as a pill, top left. */
function salonPill(ctx: CanvasRenderingContext2D, words: Words, scale: number) {
  ctx.font = `700 ${Math.round(38 * scale)}px ${FONT}`;
  const tw = ctx.measureText(words.salon).width;
  const pad = 26 * scale, h = 72 * scale;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  roundRect(ctx, 40 * scale, 40 * scale, tw + pad * 2 + 30 * scale, h, h / 2); ctx.fill();
  ctx.fillStyle = words.accent;
  ctx.beginPath(); ctx.arc(40 * scale + pad + 9 * scale, 40 * scale + h / 2, 9 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1F2430';
  ctx.textBaseline = 'middle';
  ctx.fillText(words.salon, 40 * scale + pad + 30 * scale, 40 * scale + h / 2 + 1);
}

/** The words over a picture, in one of three looks. `alpha` fades them in. */
export function drawWords(ctx: CanvasRenderingContext2D, w: number, h: number, look: Look, words: Words, alpha = 1) {
  const s = w / 1080;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (words.salon) salonPill(ctx, words, s);
  ctx.font = `800 ${Math.round(76 * s)}px ${FONT}`;
  const lines = wrap(ctx, words.headline, w - 160 * s);
  ctx.font = `500 ${Math.round(38 * s)}px ${FONT}`;
  const subLines = wrap(ctx, words.sub, w - 160 * s);
  const block = lines.length * 90 * s + subLines.length * 52 * s + (words.link ? 70 * s : 0) + 80 * s;
  const top = h - block - 60 * s;
  if (look === 'clean') {
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    roundRect(ctx, 40 * s, top - 20 * s, w - 80 * s, block, 36 * s); ctx.fill();
  } else if (look === 'bold') {
    ctx.fillStyle = words.accent;
    roundRect(ctx, 40 * s, top - 20 * s, w - 80 * s, block, 36 * s); ctx.fill();
  } else {
    const g = ctx.createLinearGradient(0, top - 200 * s, 0, h);
    g.addColorStop(0, 'rgba(10,12,20,0)'); g.addColorStop(1, 'rgba(10,12,20,.85)');
    ctx.fillStyle = g; ctx.fillRect(0, top - 200 * s, w, h - top + 200 * s);
  }
  const ink = look === 'clean' ? '#1F2430' : '#FFFFFF';
  const soft = look === 'clean' ? '#4B5563' : 'rgba(255,255,255,.88)';
  ctx.textBaseline = 'alphabetic';
  let y = top + 70 * s;
  ctx.fillStyle = ink; ctx.font = `800 ${Math.round(76 * s)}px ${FONT}`;
  for (const l of lines) { ctx.fillText(l, 80 * s, y); y += 90 * s; }
  ctx.fillStyle = soft; ctx.font = `500 ${Math.round(38 * s)}px ${FONT}`;
  for (const l of subLines) { ctx.fillText(l, 80 * s, y); y += 52 * s; }
  if (words.link) {
    ctx.font = `700 ${Math.round(34 * s)}px ${FONT}`;
    ctx.fillStyle = look === 'clean' ? words.accent : '#FFFFFF';
    ctx.fillText(`📅 ${words.link}`, 80 * s, y + 20 * s);
  }
  ctx.restore();
}

/** Load a picture so the canvas can still be exported afterwards. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/** The best clip format this browser can record: MP4 where it can, else WebM. */
export function clipFormat(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const tries: [string, 'mp4' | 'webm'][] = [['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];
  for (const [m, e] of tries) if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e };
  return null;
}

/**
 * A vertical clip: each photo 2.5 s with a slow zoom and a cross-fade, the
 * words on the first, an end card with the salon's name and booking link.
 * Recorded in real time from the canvas.
 */
export async function recordClip(canvas: HTMLCanvasElement, imgs: HTMLImageElement[], look: Look, words: Words, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const fmt = clipFormat();
  if (!fmt) throw new Error('recorder');
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width, H = canvas.height;
  const per = 2500, fade = 450, end = 2500;
  const total = imgs.length * per + end;
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 6_000_000 });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const frame = () => {
      const t = performance.now() - t0;
      onProgress?.(Math.min(1, t / total));
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      if (t < imgs.length * per) {
        const i = Math.floor(t / per), local = t - i * per;
        drawCover(ctx, imgs[i], W, H, 1 + 0.08 * (local / per));
        if (local > per - fade && imgs[i + 1]) {
          ctx.globalAlpha = (local - (per - fade)) / fade;
          drawCover(ctx, imgs[i + 1], W, H, 1);
          ctx.globalAlpha = 1;
        }
        if (i === 0) drawWords(ctx, W, H, look, { ...words, link: '' }, Math.min(1, local / 400));
      } else {
        const local = t - imgs.length * per;
        drawCover(ctx, imgs[imgs.length - 1], W, H, 1.08);
        ctx.fillStyle = 'rgba(10,12,20,.55)'; ctx.fillRect(0, 0, W, H);
        drawWords(ctx, W, H, look, { ...words, headline: words.salon || words.headline, sub: words.sub }, Math.min(1, local / 400));
      }
      if (t < total) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  rec.stop();
  await done;
  return { blob: new Blob(chunks, { type: fmt.mime.split(';')[0] }), ext: fmt.ext };
}
