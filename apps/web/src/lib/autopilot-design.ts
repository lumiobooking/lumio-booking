/**
 * rt361 — Ngọc draws the autopilot's posts in the browser (the API has no
 * image or video tools): a 4:5 cover over the first photo, or a 9:16 reel cut
 * from up to three clips. Uses the same drawing as the studio (rt337). Files
 * come from our own API as blobs, so the canvas can always be exported.
 */
import { drawWords, type Look } from '../components/office/studio-render';
import { laplacianVariance } from './autopilot-media';
import { captionLines, lineAt, pickFormat, speechWindow, startMusic, type CaptionWord, type Music } from './reel-audio';

export interface DesignSpec {
  kind: 'photo' | 'reel'; headline: string; sub: string; look: Look; accent: string; salon: string; link: string; assetIds: string[];
  /** rt365: generated background music (default on) */
  music?: boolean;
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

// ------------------------------------------------------------------ rt364: the professional cut

/**
 * The best window of `len` seconds in a clip, from per-sample scores taken
 * every `step` seconds (sharpness and movement): the start whose window adds
 * up highest. Pure, tested.
 */
export function bestStart(scores: number[], step: number, len: number, duration: number): number {
  if (!scores.length || duration <= len) return 0;
  const w = Math.max(1, Math.round(len / step));
  let best = 0; let bestSum = -Infinity;
  for (let i = 0; i + w <= scores.length; i += 1) {
    let sum = 0;
    for (let k = i; k < i + w; k += 1) sum += scores[k];
    if (sum > bestSum) { bestSum = sum; best = i; }
  }
  return Math.min(best * step, Math.max(0, duration - len));
}

/** Score a clip every 0.5 s: how sharp each moment is, and how much moves (a nail being painted beats a still hand). */
async function scoreClip(v: HTMLVideoElement): Promise<{ scores: number[]; step: number }> {
  const step = 0.5;
  const n = Math.min(60, Math.floor((v.duration || 0) / step));
  const c = document.createElement('canvas'); c.width = 72; c.height = 128;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const sharp: number[] = []; const move: number[] = [];
  let prev: Uint8ClampedArray | null = null;
  for (let i = 0; i < n; i += 1) {
    v.currentTime = i * step + 0.05;
    await new Promise<void>((r) => { const done = () => { v.removeEventListener('seeked', done); r(); }; v.addEventListener('seeked', done); setTimeout(done, 1500); });
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const g = new Uint8ClampedArray(c.width * c.height);
    for (let k = 0; k < g.length; k += 1) g[k] = (d[k * 4] * 299 + d[k * 4 + 1] * 587 + d[k * 4 + 2] * 114) / 1000;
    sharp.push(laplacianVariance(g, c.width, c.height));
    let m = 0;
    if (prev) { for (let k = 0; k < g.length; k += 1) m += Math.abs(g[k] - prev[k]); m /= g.length; }
    move.push(m); prev = g;
  }
  const norm = (xs: number[]) => { const hi = Math.max(1e-6, ...xs); return xs.map((x) => x / hi); };
  const ns = norm(sharp); const nm = norm(move);
  // Sharp first; some movement is good, a blur of fast movement is not (sharpness already falls there).
  return { scores: ns.map((x, i) => 0.65 * x + 0.35 * Math.min(1, nm[i] * 1.5)), step };
}

/** A frame that is not 9:16 sits whole on a blurred, darkened copy of itself — no heads cut off. */
function frameFit(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, W: number, H: number, zoom: number) {
  if (!sw || !sh) return;
  const r = sw / sh;
  if (r <= 0.62) { cover(ctx, src, sw, sh, W, H, zoom); return; }
  ctx.save();
  ctx.filter = 'blur(28px) brightness(0.55)';
  cover(ctx, src, sw, sh, W, H, 1.15);
  ctx.restore();
  const k = (W / sw) * zoom;
  const dw = sw * k, dh = sh * k;
  ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

function endCard(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DesignSpec, t: number) {
  const a = Math.min(1, t / 0.35);
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, spec.accent); g.addColorStop(1, '#0b1020');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  const rise = (1 - a) * 40;
  ctx.font = `800 ${Math.round(W * 0.085)}px "Be Vietnam Pro", system-ui, sans-serif`;
  wrapCentered(ctx, spec.salon || spec.headline, W / 2, H * 0.42 + rise, W * 0.84, W * 0.1);
  ctx.font = `600 ${Math.round(W * 0.045)}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.globalAlpha = a * 0.92;
  ctx.fillText(spec.sub, W / 2, H * 0.58 + rise);
  if (spec.link) {
    const pad = W * 0.04; ctx.font = `600 ${Math.round(W * 0.034)}px "Be Vietnam Pro", system-ui, sans-serif`;
    const tw = ctx.measureText(spec.link).width;
    ctx.globalAlpha = a; ctx.fillStyle = 'rgba(255,255,255,.16)';
    roundRect(ctx, W / 2 - tw / 2 - pad, H * 0.64 + rise, tw + pad * 2, W * 0.08, W * 0.04); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillText(spec.link, W / 2, H * 0.64 + rise + W * 0.052);
  }
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function wrapCentered(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = String(text).split(/\s+/); const lines: string[] = []; let line = '';
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  const top = y - ((lines.length - 1) * lh) / 2;
  lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, top + i * lh));
}

/** Headline that rises in, holds, and fades — over the opening seconds. */
function openingWords(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DesignSpec, t: number, hold = 2.6) {
  if (t > hold) return;
  const a = Math.min(1, t / 0.35, (hold - t) / 0.4);
  ctx.save();
  ctx.translate(0, (1 - Math.min(1, t / 0.35)) * 30);
  drawWords(ctx, W, H, spec.look, words(spec, spec.headline, ''), Math.max(0, a));
  ctx.restore();
}

interface Recorder {
  ctx: CanvasRenderingContext2D; W: number; H: number; snapshot: HTMLCanvasElement;
  /** where sound goes (null = this recording is silent) */
  audio: { ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null;
  stop: () => Promise<{ blob: Blob; ext: 'mp4' | 'webm' }>;
}

async function startRecorder(W: number, H: number, wantSound: boolean): Promise<Recorder> {
  const fmt = typeof MediaRecorder === 'undefined' ? null : pickFormat((m) => MediaRecorder.isTypeSupported(m));
  if (!fmt) throw new Error('Trình duyệt này không quay được video.');
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const stream = c.captureStream(30);
  let audio: Recorder['audio'] = null;
  if (wantSound && fmt.audio) {
    try {
      const actx = new AudioContext();
      if (actx.state !== 'running') await actx.resume().catch(() => undefined);
      if (actx.state === 'running') {
        const dest = actx.createMediaStreamDestination();
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        audio = { ctx: actx, dest };
      } else void actx.close();
    } catch { audio = null; }
  }
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8_000_000, ...(audio ? { audioBitsPerSecond: 160_000 } : {}) });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.start(250);
  const snapshot = document.createElement('canvas'); snapshot.width = W; snapshot.height = H;
  return {
    ctx, W, H, snapshot, audio,
    stop: async () => { rec.stop(); await stopped; if (audio) void audio.ctx.close(); return { blob: new Blob(chunks, { type: fmt.mime.split(';')[0] }), ext: fmt.ext }; },
  };
}

/** A subtitle line, bottom third (clear of the platform's own buttons). */
function subtitle(ctx: CanvasRenderingContext2D, W: number, H: number, text: string) {
  ctx.save();
  ctx.font = `800 ${Math.round(W * 0.058)}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  const tw = Math.min(ctx.measureText(text).width, W * 0.86);
  const y = H * 0.7; const pad = W * 0.03; const h = W * 0.09;
  ctx.fillStyle = 'rgba(0,0,0,.62)';
  roundRect(ctx, W / 2 - tw / 2 - pad, y - h * 0.72, tw + pad * 2, h, W * 0.02); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, W / 2, y, W * 0.86);
  ctx.restore();
}

/** Run `draw(t)` for `seconds` of real time, one frame per animation frame. */
function playFor(seconds: number, draw: (t: number) => void, onT?: (t: number) => void): Promise<void> {
  const t0 = performance.now();
  return new Promise((done) => {
    const frame = () => {
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, seconds)); onT?.(t);
      if (t < seconds) requestAnimationFrame(frame); else done();
    };
    requestAnimationFrame(frame);
  });
}

const FADE = 0.4;
const END = 2.4;

/**
 * The reel from clips (rt364): for each clip the best-looking stretch (sharp,
 * with movement), a slow push-in, cross-fades between clips, the headline
 * rising in over the opening, a branded end card with the salon and the
 * booking link. 1080×1920, silent (music is added on the platform).
 */
export async function designReel(clips: Blob[], spec: DesignSpec, onProgress?: (p: number) => void, words: CaptionWord[][] = []): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const vids = [] as { v: HTMLVideoElement; url: string }[];
  let music: Music | null = null;
  try {
    for (const b of clips) vids.push(await videoOf(b));
    const segs = segmentPlan(vids.map((x) => x.v.duration));
    const starts: number[] = [];
    const speaks: boolean[] = [];
    for (let i = 0; i < vids.length; i += 1) {
      // rt365: a clip where someone speaks is cut around what they say, so no sentence is chopped.
      const sw = speechWindow(words[i] ?? [], vids[i].v.duration || 0, vids.length === 1 ? 15 : 8);
      if (sw) { starts.push(sw.start); segs[i] = sw.len; speaks.push(true); continue; }
      const { scores, step } = await scoreClip(vids[i].v).catch(() => ({ scores: [] as number[], step: 0.5 }));
      starts.push(bestStart(scores, step, segs[i], vids[i].v.duration || 0));
      speaks.push(false);
    }
    const total = segs.reduce((a, b) => a + b, 0) + END;
    const r = await startRecorder(1080, 1920, spec.music !== false || speaks.some(Boolean));
    const { ctx, W, H, snapshot } = r;
    const snap = snapshot.getContext('2d')!;
    if (r.audio && spec.music !== false) music = startMusic(r.audio.ctx, r.audio.dest, total, spec.look);
    let elapsed = 0; let hasPrev = false;
    for (let i = 0; i < vids.length; i += 1) {
      const { v } = vids[i];
      const lines = captionLines(words[i] ?? []);
      let voice: GainNode | null = null;
      if (speaks[i] && r.audio) {
        // The speaker's voice goes into the recording; the music dips under it.
        try {
          const src = r.audio.ctx.createMediaElementSource(v);
          voice = r.audio.ctx.createGain(); voice.gain.value = 1;
          src.connect(voice); voice.connect(r.audio.dest);
          v.muted = false; v.volume = 1;
          music?.gain.gain.setTargetAtTime(0.035, r.audio.ctx.currentTime, 0.15);
        } catch { voice = null; }
      }
      v.currentTime = starts[i];
      await new Promise<void>((res) => { const done = () => { v.removeEventListener('seeked', done); res(); }; v.addEventListener('seeked', done); setTimeout(done, 1500); });
      await v.play().catch(() => undefined);
      await playFor(segs[i], (t) => {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        frameFit(ctx, v, v.videoWidth, v.videoHeight, W, H, 1 + 0.05 * (t / segs[i]));
        if (hasPrev && t < FADE) { ctx.save(); ctx.globalAlpha = 1 - t / FADE; ctx.drawImage(snapshot, 0, 0); ctx.restore(); }
        if (i === 0 && !lines.length) openingWords(ctx, W, H, spec, t);
        const line = lines.length ? lineAt(lines, v.currentTime * 1000) : null;
        if (line) subtitle(ctx, W, H, line);
      }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
      v.pause();
      if (voice && r.audio) { voice.gain.setTargetAtTime(0, r.audio.ctx.currentTime, 0.05); music?.gain.gain.setTargetAtTime(0.22, r.audio.ctx.currentTime, 0.3); }
      snap.drawImage(ctx.canvas, 0, 0); hasPrev = true;
      elapsed += segs[i];
    }
    await playFor(END, (t) => {
      ctx.drawImage(snapshot, 0, 0);
      endCard(ctx, W, H, spec, t);
    }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
    return await r.stop();
  } finally {
    music?.stop();
    for (const x of vids) URL.revokeObjectURL(x.url);
  }
}

/** How long each photo holds in a photo reel: 2.4 s, the whole reel 8–14 s before the end card. Pure. */
export function slidePlan(n: number): number[] {
  if (n <= 0) return [];
  const each = Math.max(2, Math.min(3, 12 / n));
  return new Array(Math.min(n, 5)).fill(Math.round(each * 10) / 10);
}

/**
 * The photo reel (rt364): 3–5 photos, each with a slow Ken Burns move (in,
 * out, left, right in turn), cross-fades, the headline over the first, the
 * branded end card. For bins with photos but no clips.
 */
export async function designSlideshow(photos: Blob[], spec: DesignSpec, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const urls = photos.slice(0, 5).map((b) => URL.createObjectURL(b));
  try {
    const imgs = await Promise.all(urls.map(loadImg));
    const segs = slidePlan(imgs.length);
    const total = segs.reduce((a, b) => a + b, 0) + END;
    const r = await startRecorder(1080, 1920, spec.music !== false);
    const { ctx, W, H, snapshot } = r;
    const snap = snapshot.getContext('2d')!;
    const music = r.audio && spec.music !== false ? startMusic(r.audio.ctx, r.audio.dest, total, spec.look) : null;
    let elapsed = 0;
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      const mode = i % 4;
      await playFor(segs[i], (t) => {
        const p = t / segs[i];
        const zoom = mode === 1 ? 1.12 - 0.08 * p : 1.04 + 0.08 * p;
        const dx = mode === 2 ? (p - 0.5) * 60 : mode === 3 ? (0.5 - p) * 60 : 0;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(dx, 0);
        frameFit(ctx, img, img.naturalWidth, img.naturalHeight, W, H, zoom);
        ctx.restore();
        if (i > 0 && t < FADE) { ctx.save(); ctx.globalAlpha = 1 - t / FADE; ctx.drawImage(snapshot, 0, 0); ctx.restore(); }
        if (i === 0) openingWords(ctx, W, H, spec, t, Math.min(2.6, segs[0]));
      }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
      snap.drawImage(ctx.canvas, 0, 0);
      elapsed += segs[i];
    }
    await playFor(END, (t) => { ctx.drawImage(snapshot, 0, 0); endCard(ctx, W, H, spec, t); }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
    const out = await r.stop();
    music?.stop();
    return out;
  } finally {
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/** One entry point for both renderers: clips → cut reel, photos → photo reel, else the cover. */
export async function designAny(
  spec: DesignSpec, assets: { mediaType: string; blob: Blob; words?: CaptionWord[] }[],
): Promise<{ blob: Blob; name: string; kind: 'image' | 'video' }> {
  if (spec.kind === 'photo') return { blob: await designPhoto(assets[0].blob, spec), name: 'cover.jpg', kind: 'image' };
  const clips = assets.filter((a) => a.mediaType === 'video');
  const out = clips.length
    ? await designReel(clips.map((a) => a.blob), spec, undefined, clips.map((a) => a.words ?? []))
    : await designSlideshow(assets.filter((a) => a.mediaType === 'photo').map((a) => a.blob), spec);
  return { blob: out.blob, name: `reel.${out.ext}`, kind: 'video' };
}
