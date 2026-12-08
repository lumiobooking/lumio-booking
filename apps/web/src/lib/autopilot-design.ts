/**
 * rt361 — Ngọc draws the autopilot's posts in the browser (the API has no
 * image or video tools): a 4:5 cover over the first photo, or a 9:16 reel cut
 * from up to three clips. Uses the same drawing as the studio (rt337). Files
 * come from our own API as blobs, so the canvas can always be exported.
 */
import { drawWords, clipFormat, type Look } from '../components/office/studio-render';

export interface DesignSpec {
  kind: 'photo' | 'reel'; headline: string; sub: string; look: Look; accent: string; salon: string; link: string; assetIds: string[];
}

/** How long each clip plays in the reel: one clip up to 15 s, several up to 5 s each. Pure. */
export function segmentPlan(durations: number[]): number[] {
  if (!durations.length) return [];
  const cap = durations.length === 1 ? 15 : 5;
  return durations.map((d) => Math.max(1, Math.min(cap, Number.isFinite(d) && d > 0 ? d : cap)));
}

function cover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, w: number, h: number, zoom = 1) {
  if (!sw || !sh) return;
  const r = Math.max(w / sw, h / sh) * zoom;
  const dw = sw * r, dh = sh * r;
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function words(spec: DesignSpec, headline = spec.headline, link = spec.link) {
  return { headline, sub: spec.sub, salon: spec.salon, link, accent: spec.accent };
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}

/** The photo cover: 1080×1350 JPEG. */
export async function designPhoto(photo: Blob, spec: DesignSpec): Promise<Blob> {
  const url = URL.createObjectURL(photo);
  try {
    const img = await loadImg(url);
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const ctx = c.getContext('2d')!;
    cover(ctx, img, img.naturalWidth, img.naturalHeight, c.width, c.height);
    drawWords(ctx, c.width, c.height, spec.look, words(spec));
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', 0.9));
  } finally { URL.revokeObjectURL(url); }
}

function videoOf(blob: Blob): Promise<{ v: HTMLVideoElement; url: string }> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  return new Promise((res, rej) => {
    v.onloadeddata = () => res({ v, url });
    v.onerror = () => { URL.revokeObjectURL(url); rej(new Error('video')); };
    setTimeout(() => rej(new Error('video timeout')), 30_000);
  });
}

/**
 * The reel: 1080×1920, the clips in turn (segmentPlan), the headline over the
 * first 2.5 s, an end card with the salon and the booking link. Recorded in
 * real time from the canvas (silent — music is added on the platform).
 */
export async function designReel(clips: Blob[], spec: DesignSpec, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const fmt = clipFormat();
  if (!fmt) throw new Error('Trình duyệt này không quay được video.');
  const vids = [] as { v: HTMLVideoElement; url: string }[];
  try {
    for (const b of clips) vids.push(await videoOf(b));
    const segs = segmentPlan(vids.map((x) => x.v.duration));
    const W = 1080, H = 1920, END = 2.2;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    const stream = c.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 6_000_000 });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
    const total = segs.reduce((a, b) => a + b, 0) + END;
    rec.start(250);
    let elapsed = 0;
    for (let i = 0; i < vids.length; i += 1) {
      const { v } = vids[i];
      v.currentTime = 0;
      await v.play().catch(() => undefined);
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const frame = () => {
          const t = (performance.now() - t0) / 1000;
          onProgress?.(Math.min(1, (elapsed + t) / total));
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
          cover(ctx, v, v.videoWidth, v.videoHeight, W, H);
          if (i === 0 && t < 2.5) drawWords(ctx, W, H, spec.look, words(spec, spec.headline, ''), Math.min(1, t / 0.4, (2.5 - t) / 0.4));
          if (t < segs[i] && !v.ended) requestAnimationFrame(frame); else done();
        };
        requestAnimationFrame(frame);
      });
      v.pause();
      elapsed += segs[i];
    }
    const last = vids[vids.length - 1].v;
    const t1 = performance.now();
    await new Promise<void>((done) => {
      const frame = () => {
        const t = (performance.now() - t1) / 1000;
        onProgress?.(Math.min(1, (elapsed + t) / total));
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        cover(ctx, last, last.videoWidth, last.videoHeight, W, H, 1.06);
        ctx.fillStyle = 'rgba(10,12,20,.55)'; ctx.fillRect(0, 0, W, H);
        drawWords(ctx, W, H, spec.look, words(spec, spec.salon || spec.headline), Math.min(1, t / 0.4));
        if (t < END) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    rec.stop();
    await stopped;
    return { blob: new Blob(chunks, { type: fmt.mime.split(';')[0] }), ext: fmt.ext };
  } finally {
    for (const x of vids) URL.revokeObjectURL(x.url);
  }
}
