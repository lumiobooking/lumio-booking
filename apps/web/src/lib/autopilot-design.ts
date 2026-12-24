/**
 * rt361 — Ngọc draws the autopilot's posts in the browser (the API has no
 * image or video tools): a 4:5 cover over the first photo, or a 9:16 reel cut
 * from up to three clips. Uses the same drawing as the studio (rt337). Files
 * come from our own API as blobs, so the canvas can always be exported.
 */
import { type Look } from '../components/office/studio-render';
import { laplacianVariance } from './autopilot-media';
import { drawDesignWords, drawEndCard, drawSubtitle, fontsReady } from './design-draw';
import { coverRect, ease, holdsFor, type Layout, type Mood, type Place, type Transition, type TypeFace } from './design-layout';
import { captionLines, lineAt, pickFormat, sfx, speechWindow, startMusic, type CaptionWord, type Music } from './reel-audio';
import { grain, sparkles } from './design-fx';
import { designComposed, isCompose, type Pic } from './design-compose';
import { isReelFormat, paintEnd, paintShot, paintWords, reelPalette, reelPlan, rateAt, sourcesOf, takeStarts, type ReelFormat } from './reel-format';

export interface DesignSpec {
  /** rt621: the shop's own lettering and paper */
  sig?: { voice?: string; paper?: string };
  kind: 'photo' | 'reel'; headline: string; sub: string; look: Look; accent: string; salon: string; link: string; assetIds: string[];
  /** rt365: generated background music (default on) */
  music?: boolean;
  /** rt367: the trade's house style and the lead picture's composition (absent on older posts) */
  industry?: string; layout?: Layout; place?: Place; type?: TypeFace; transition?: Transition; mood?: Mood;
  photoHold?: number; clipMax?: number; motion?: number; focus?: [number, number];
  /** rt368: the trend pack it follows and its touches ('sparkle', 'grain', 'scribble') */
  trend?: string; fx?: string[];
  /** rt592: the trade's own composition for a photo post ('ticket', 'swatch', …); absent → the house style */
  compose?: string; options?: { compose?: string; name?: string }[];
  /** rt598: the occasion the post is for, when its subject is one ('christmas', 'newyear', 'tet', 'valentine', …) */
  occasion?: string;
  /** rt600: the shop's language ('vi' | 'en' | 'fr'), set by the API from its market */
  lang?: string;
  /** rt618: the way this reel is edited ('reveal' | 'beats' | 'editorial' | 'explain'); absent → the older plain cut */
  reel?: string;
}

/** How long each clip plays in the reel: one clip up to 15 s, several up to 5 s each. Pure. */
export function segmentPlan(durations: number[], maxEach?: number): number[] {
  if (!durations.length) return [];
  const cap = durations.length === 1 ? 15 : Math.max(2, Math.min(5, maxEach ?? 5));
  return durations.map((d) => Math.max(1, Math.min(cap, Number.isFinite(d) && d > 0 ? d : cap)));
}

function cover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, w: number, h: number, zoom = 1, focus?: [number, number]) {
  if (!sw || !sh) return;
  const r = coverRect(sw, sh, w, h, zoom, focus?.[0] ?? 0.5, focus?.[1] ?? 0.5);
  ctx.drawImage(src, r.x, r.y, r.dw, r.dh);
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}

/** The photo cover: 1080×1350 JPEG, in the trade's layout, the words clear of the subject. */
export async function designPhoto(photo: Blob, spec: DesignSpec): Promise<Blob> {
  const url = URL.createObjectURL(photo);
  try {
    await fontsReady();
    const img = await loadImg(url);
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    // rt591: a light grade like an editor's — a touch of contrast and colour, then a soft vignette
    ctx.filter = 'contrast(1.06) saturate(1.08)';
    cover(ctx, img, img.naturalWidth, img.naturalHeight, c.width, c.height, 1, spec.focus);
    ctx.filter = 'none';
    const vg = ctx.createRadialGradient(c.width / 2, c.height * 0.45, c.height * 0.35, c.width / 2, c.height * 0.5, c.height * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, c.width, c.height);
    if (spec.fx?.includes('sparkle')) sparkles(ctx, c.width, c.height, 0.6, spec.focus ?? [0.5, 0.5], 5);
    drawDesignWords(ctx, c.width, c.height, spec);
    if (spec.fx?.includes('grain')) grain(ctx, c.width, c.height, 3, 0.06);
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

/** A frame that is not 9:16 sits whole on a blurred, darkened copy of itself — no heads cut off. A tall frame is cropped around its subject. */
function frameFit(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, W: number, H: number, zoom: number, focus?: [number, number]) {
  if (!sw || !sh) return;
  const r = sw / sh;
  if (r <= 0.62) { cover(ctx, src, sw, sh, W, H, zoom, focus); return; }
  ctx.save();
  ctx.filter = 'blur(28px) brightness(0.55)';
  cover(ctx, src, sw, sh, W, H, 1.15);
  ctx.restore();
  const k = (W / sw) * zoom;
  const dw = sw * k, dh = sh * k;
  ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

/**
 * rt367: the cut between two shots, in the trade's manner — a cross-fade
 * (salons, spas), a push sideways (hair, clinics, homes) or a punch-in
 * (food). `drawNew()` paints the incoming shot; the outgoing one is the snapshot.
 */
function cut(ctx: CanvasRenderingContext2D, W: number, H: number, kind: Transition | undefined, t: number, snapshot: HTMLCanvasElement, drawNew: () => void) {
  const e = ease(t / FADE);
  if (kind === 'slide') {
    ctx.save(); ctx.translate(-W * e, 0); ctx.drawImage(snapshot, 0, 0); ctx.restore();
    ctx.save(); ctx.translate(W * (1 - e), 0); drawNew(); ctx.restore();
    return;
  }
  drawNew();
  ctx.save();
  ctx.globalAlpha = 1 - e;
  if (kind === 'zoom') { const z = 1 + 0.18 * e; ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); }
  ctx.drawImage(snapshot, 0, 0);
  ctx.restore();
}

/** Headline that rises in, holds, and fades — over the opening seconds, clear of the subject and the platform's buttons. */
function openingWords(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DesignSpec, t: number, hold = 2.6) {
  if (t > hold) return;
  // rt368: kinetic, type-led — the words land one at a time
  drawDesignWords(ctx, W, H, spec, { alpha: Math.max(0, Math.min(1, (hold - t) / 0.4)), rise: (1 - ease(t / 0.45)) * 18, reel: true, link: false, reveal: t });
}

/** rt368: the trend pack's touches over a shot — film grain, rhinestone glints. */
function touches(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DesignSpec, t: number, frame: number) {
  if (spec.fx?.includes('sparkle')) sparkles(ctx, W, H, t, spec.focus ?? [0.5, 0.5]);
  if (spec.fx?.includes('grain')) grain(ctx, W, H, frame);
}

/** The sound cues of a cut: a whoosh on each cut, a pop as the headline lands, a chime for the glints. */
function cues(r: Recorder) {
  const fired = new Set<string>();
  return (key: string, kind: 'whoosh' | 'pop' | 'sparkle') => {
    if (!r.audio || fired.has(key)) return;
    fired.add(key);
    try { sfx(r.audio.ctx, r.audio.dest, kind, r.audio.ctx.currentTime + 0.01); } catch { /* sound is a bonus */ }
  };
}

/** The loop: the last moment of the end card melts back into the first frame, so a replay is seamless. */
function loopBack(ctx: CanvasRenderingContext2D, first: HTMLCanvasElement | null, t: number) {
  if (!first || t < END - 0.35) return;
  ctx.save(); ctx.globalAlpha = Math.min(1, (t - (END - 0.35)) / 0.35); ctx.drawImage(first, 0, 0); ctx.restore();
}

function copyOf(c: HTMLCanvasElement): HTMLCanvasElement {
  const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d')!.drawImage(c, 0, 0); return k;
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
  // rt622: a hidden page records nothing — the recording and its music wait with the edit's clock
  const onHold = (hidden: boolean) => {
    try { if (hidden && rec.state === 'recording') rec.pause(); else if (!hidden && rec.state === 'paused') rec.resume(); } catch { /* the recorder may be stopping */ }
    if (audio) void (hidden ? audio.ctx.suspend() : audio.ctx.resume()).catch(() => undefined);
  };
  holdListeners.add(onHold); if (typeof document !== 'undefined' && document.visibilityState === 'hidden') setHold('hidden', true); if (holds.size) onHold(true);
  const snapshot = document.createElement('canvas'); snapshot.width = W; snapshot.height = H;
  return {
    ctx, W, H, snapshot, audio,
    stop: async () => { holdListeners.delete(onHold); if (rec.state === 'paused') rec.resume(); rec.stop(); await stopped; if (audio) void audio.ctx.close(); return { blob: new Blob(chunks, { type: fmt.mime.split(';')[0] }), ext: fmt.ext }; },
  };
}

/**
 * rt622 — THE EDIT'S CLOCK STOPS WHILE THE PAGE CANNOT DRAW.
 *
 * A browser stops drawing a page that is not on screen (another tab, a window
 * behind another, a minimised one), but the recording went on: the file got a
 * long frozen stretch and the cuts fell out of time (a real post, 24/12/2026:
 * 171 frames in a 27-second file, all in its first six seconds). Now, when the
 * page is hidden, the recording, its music and its clips are paused and this
 * clock stands still; when it is back, everything goes on from the same frame.
 */
let hiddenAt: number | null = null; let hiddenMs = 0;
const holdListeners = new Set<(held: boolean) => void>();
function editNow(): number { return (hiddenAt ?? performance.now()) - hiddenMs; }
/**
 * rt623: the edit is HELD for a reason — the page is hidden, or a clip is not
 * ready to show at a cut — and goes on when no reason is left. While held, the
 * recorder is paused and the clock stands still, so waiting never ends up in
 * the file as a frozen picture.
 */
const holds = new Set<string>();
function setHold(reason: string, on: boolean) {
  const was = holds.size > 0; if (on) holds.add(reason); else holds.delete(reason); const is = holds.size > 0;
  if (was === is) return;
  if (is) hiddenAt = performance.now(); else if (hiddenAt !== null) { hiddenMs += performance.now() - hiddenAt; hiddenAt = null; }
  for (const f of [...holdListeners]) { try { f(is); } catch { /* one listener must not stop the others */ } }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => setHold('hidden', document.visibilityState === 'hidden'));

/** Run `draw(t)` for `seconds` of the edit's clock (real time the page could draw in), one frame per animation frame. */
function playFor(seconds: number, draw: (t: number) => void, onT?: (t: number) => void): Promise<void> {
  const t0 = editNow();
  return new Promise((done) => {
    const frame = () => {
      const t = (editNow() - t0) / 1000;
      draw(Math.min(t, seconds)); onT?.(t);
      if (t < seconds) requestAnimationFrame(frame); else done();
    };
    requestAnimationFrame(frame);
  });
}

const FADE = 0.45;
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
    await fontsReady();
    for (const b of clips) vids.push(await videoOf(b));
    const segs = segmentPlan(vids.map((x) => x.v.duration), spec.clipMax);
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
    if (r.audio && spec.music !== false) music = startMusic(r.audio.ctx, r.audio.dest, total, spec.look, spec.mood);
    let elapsed = 0; let hasPrev = false;
    const cue = cues(r); let frame = 0; let first: HTMLCanvasElement | null = null;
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
      const push = spec.motion ?? 0.05;
      await playFor(segs[i], (t) => {
        const shot = () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); frameFit(ctx, v, v.videoWidth, v.videoHeight, W, H, 1 + push * (t / segs[i]), i === 0 ? spec.focus : undefined); };
        frame += 1;
        if (hasPrev && t < FADE) { cut(ctx, W, H, spec.transition, t, snapshot, shot); if (spec.transition !== 'fade') cue(`cut${i}`, 'whoosh'); } else shot();
        if (!first && i === 0) first = copyOf(ctx.canvas);
        touches(ctx, W, H, spec, elapsed + t, frame);
        if (i === 0 && !lines.length) { openingWords(ctx, W, H, spec, t); if (t >= 0.15) cue('pop', 'pop'); }
        if (spec.fx?.includes('sparkle') && elapsed + t > 1.1) cue('sparkle', 'sparkle');
        const ms = v.currentTime * 1000;
        const line = lines.length ? lineAt(lines, ms) : null;
        if (line) drawSubtitle(ctx, W, H, line, (words[i] ?? []).find((w) => w.s <= ms && ms <= w.e)?.t, spec.accent);
      }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
      v.pause();
      if (voice && r.audio) { voice.gain.setTargetAtTime(0, r.audio.ctx.currentTime, 0.05); music?.gain.gain.setTargetAtTime(0.22, r.audio.ctx.currentTime, 0.3); }
      snap.drawImage(ctx.canvas, 0, 0); hasPrev = true;
      elapsed += segs[i];
    }
    await playFor(END, (t) => {
      ctx.drawImage(snapshot, 0, 0);
      drawEndCard(ctx, W, H, spec, t);
      loopBack(ctx, first, t);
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
    await fontsReady();
    const imgs = await Promise.all(urls.map(loadImg));
    const segs = spec.photoHold ? holdsFor(imgs.length, spec.photoHold) : slidePlan(imgs.length);
    const total = segs.reduce((a, b) => a + b, 0) + END;
    const r = await startRecorder(1080, 1920, spec.music !== false);
    const { ctx, W, H, snapshot } = r;
    const snap = snapshot.getContext('2d')!;
    const music = r.audio && spec.music !== false ? startMusic(r.audio.ctx, r.audio.dest, total, spec.look, spec.mood) : null;
    let elapsed = 0;
    const cue = cues(r); let frame = 0; let first: HTMLCanvasElement | null = null;
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      const mode = i % 4;
      const m = spec.motion ?? 0.08;
      await playFor(segs[i], (t) => {
        const p = t / segs[i];
        const zoom = mode === 1 ? 1 + m * 1.5 - m * p : 1 + m * 0.5 + m * p;
        const dx = mode === 2 ? (p - 0.5) * 750 * m : mode === 3 ? (0.5 - p) * 750 * m : 0;
        const shot = () => {
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
          ctx.save(); ctx.translate(dx, 0);
          frameFit(ctx, img, img.naturalWidth, img.naturalHeight, W, H, zoom, i === 0 ? spec.focus : undefined);
          ctx.restore();
        };
        frame += 1;
        if (i > 0 && t < FADE) { cut(ctx, W, H, spec.transition, t, snapshot, shot); if (spec.transition !== 'fade') cue(`cut${i}`, 'whoosh'); } else shot();
        if (!first && i === 0) first = copyOf(ctx.canvas);
        touches(ctx, W, H, spec, elapsed + t, frame);
        // the headline holds 2.6 s even when the trade cuts faster than that (it carries over the first cut)
        if (i <= 1) { openingWords(ctx, W, H, spec, i === 0 ? t : segs[0] + t, 2.6); if (t >= 0.15) cue('pop', 'pop'); }
        if (spec.fx?.includes('sparkle') && elapsed + t > 1.1) cue('sparkle', 'sparkle');
      }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
      snap.drawImage(ctx.canvas, 0, 0);
      elapsed += segs[i];
    }
    await playFor(END, (t) => { ctx.drawImage(snapshot, 0, 0); drawEndCard(ctx, W, H, spec, t); loopBack(ctx, first, t); }, (t) => onProgress?.(Math.min(1, (elapsed + t) / total)));
    const out = await r.stop();
    music?.stop();
    return out;
  } finally {
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/** The average colour of what a source shows right now (its tones dress the reel). */
function averageOfSource(p: Pic): [number, number, number] | null {
  try {
    const c = document.createElement('canvas'); c.width = 12; c.height = 12;
    const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(p.el, 0, 0, 12, 12);
    const d = x.getImageData(0, 0, 12, 12).data; let r = 0; let g = 0; let b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4; return [r / n, g / n, b / n];
  } catch { return null; }
}

/**
 * rt618 — the reel, EDITED in a format (reel-format.ts): the hook on the first
 * frame, the screen changing every couple of seconds, hard cuts, the reveal
 * marked, the invitation at the pay-off, an end card. Clips play through it
 * (each from its best-looking stretch, paused while another is on screen);
 * photos are held and moved. A clip in which someone speaks is not cut this
 * way — its words would be chopped — so those keep the older cut (designReel).
 */
export async function designFormatReel(format: ReelFormat, clips: Blob[], photos: Blob[], spec: DesignSpec, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const vids: { v: HTMLVideoElement; url: string }[] = []; const vids2: { v: HTMLVideoElement; url: string }[] = []; const urls: string[] = [];
  let music: Music | null = null; let holdClips: ((hidden: boolean) => void) | null = null;
  try {
    await fontsReady();
    const imgs: HTMLImageElement[] = [];
    if (clips.length) for (const b of clips.slice(0, 4)) vids.push(await videoOf(b));
    else for (const b of photos.slice(0, 5)) { const u = URL.createObjectURL(b); urls.push(u); imgs.push(await loadImg(u)); }
    const n = vids.length || imgs.length;
    if (!n) throw new Error('Không có clip hay ảnh để dựng.');
    const plan = reelPlan(format, n);
    // rt622: every take of a clip is ANOTHER MOMENT of it (one clip cut four ways used to be the same seconds
    // reframed). The hero take sits on the clip's best-looking stretch; the others are spread along it.
    //
    // rt623 — NOTHING IS PAUSED AND NOTHING IS WAITED FOR ON THE RECORDING. Two real posts (24/12/2026) froze at a
    // cut for 14 and 21 seconds: the cut paused the clips it did not show and, on coming back to one, waited for it
    // to play again — and a browser can take that long to wake a paused player. Now every player runs from start to
    // finish; a player that is off screen is sent to where it is needed next while it runs; and if one is still not
    // ready at a cut, the recording is HELD (paused, not frozen) for at most four seconds.
    const uses = plan.shots.map((sh) => sourcesOf(sh).map((src) => ({ src, shot: sh })));
    const takesOf = (src: number) => uses.flat().filter((u) => u.src === src);
    const starts: number[][] = []; const twin: (HTMLVideoElement | null)[] = [];
    const seek = (v: HTMLVideoElement, at: number) => new Promise<void>((res) => { const done = () => { v.removeEventListener('seeked', done); res(); }; v.addEventListener('seeked', done); setTimeout(done, 1500); v.currentTime = at; });
    for (let i = 0; i < vids.length; i += 1) {
      const v = vids[i].v; const mine = takesOf(i); const lens = mine.map((u) => u.shot.len * u.shot.rate + (u.shot.ramp ? 0.2 : 0));
      const D = v.duration || 0; const hero = Math.max(0, mine.findIndex((u) => u.shot.hero && u.shot.src === i));
      const { scores, step } = await scoreClip(v).catch(() => ({ scores: [] as number[], step: 0.5 }));
      starts.push(takeStarts(D, lens, hero, bestStart(scores, step, Math.min(lens[hero] ?? 2, Math.max(0.5, D - 0.1)), D)));
      // a second player only for a reel cut from ONE clip long enough for its takes to differ (with several clips, each simply plays on)
      let other: HTMLVideoElement | null = null;
      if (vids.length === 1 && mine.length > 1 && D > 4) { try { const x = await videoOf(clips[i]); vids2.push(x); other = x.v; other.loop = true; } catch { other = null; } }
      twin.push(other);
      v.loop = true; // a clip shorter than its share goes round rather than freezing on its last frame
      await seek(v, starts[i][0] ?? 0);
    }
    // which player shows take k of a clip: the two take turns, so the idle one can be sent ahead to the next take
    const playerOf = (src: number, k: number): HTMLVideoElement => (twin[src] && k % 2 === 1 ? twin[src]! : vids[src].v);
    const count = new Array(n).fill(0) as number[];
    const cast = uses.map((list) => list.map((u) => { const k = count[u.src]; count[u.src] += 1; return { ...u, k, el: vids.length ? playerOf(u.src, k) : null }; }));
    const all = [...vids, ...vids2];
    const now: (HTMLVideoElement | null)[] = vids.map(({ v }) => v);
    const pics = (): (Pic | undefined)[] => (vids.length ? now.map((v) => (v ? { el: v, w: v.videoWidth, h: v.videoHeight } : undefined)) : imgs.map((im) => ({ el: im, w: im.naturalWidth, h: im.naturalHeight })));
    // a player is ready to show when it is running with a frame in hand
    const ready = (v: HTMLVideoElement) => !v.seeking && !v.paused && v.readyState >= 2;
    const untilReady = async (els: HTMLVideoElement[], ms: number) => { const t0 = performance.now(); while (!els.every(ready) && performance.now() - t0 < ms) { for (const v of els) if (v.paused) void v.play().catch(() => undefined); await new Promise((res) => setTimeout(res, 40)); } };
    // every player starts now, before anything is recorded, and is never stopped until the reel is done
    for (const x of all) void x.v.play().catch(() => undefined);
    await untilReady(all.map((x) => x.v), 6000);
    for (const [i, x] of vids.entries()) await seek(x.v, starts[i][0] ?? 0); // back to where each begins (they ran while the others woke)
    const r = await startRecorder(1080, 1920, spec.music !== false);
    const { ctx, W, H, snapshot } = r; const snap = snapshot.getContext('2d')!;
    const hold = document.createElement('canvas'); hold.width = W; hold.height = H; const holdCtx = hold.getContext('2d')!;
    if (r.audio && spec.music !== false) music = startMusic(r.audio.ctx, r.audio.dest, plan.total, spec.look, spec.mood);
    const lead = pics()[0];
    const pal = reelPalette(spec.accent, lead ? averageOfSource(lead) : null, spec.sig?.paper);
    const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent, voice: spec.sig?.voice };
    const cue = cues(r); let frame = 0; let first: HTMLCanvasElement | null = null;
    // the clips on screen stop with the edit's clock while the page is hidden, and go on with it
    let playing: HTMLVideoElement[] = [];
    // (only for a hidden page: when the edit is held for a clip that is not ready, the clips must keep running)
    holdClips = () => { const hidden = document.visibilityState === 'hidden'; for (const x of all) { if (hidden) x.v.pause(); else if (x.v.paused) void x.v.play().catch(() => undefined); } };
    holdListeners.add(holdClips);
    for (const [i, s] of plan.shots.entries()) {
      const on = cast[i]; playing = on.map((u) => u.el).filter((v): v is HTMLVideoElement => !!v);
      for (const u of on) if (u.el) { now[u.src] = u.el; u.el.playbackRate = rateAt(s, 0); }
      // a clip that is not ready at the cut holds the recording (it is paused, so the wait is not in the file) — four seconds at most
      if (playing.length && !playing.every(ready)) { setHold('clip', true); try { await untilReady(playing, 4000); } finally { setHold('clip', false); } }
      // a player that is off screen is sent, while it runs, to where the NEXT shot needs it: it gets there as the cut comes
      for (const u of cast[i + 1] ?? []) if (u.el && !on.some((o) => o.el === u.el)) void seek(u.el, Math.max(0, (starts[u.src][u.k] ?? 0) - s.len));
      // sound marks what the edit does, sparingly: the hook landing, the screen becoming something else, the reveal
      if (i === 0) cue('pop', 'pop'); else if (s.flash) cue('reveal', 'sparkle'); else if (s.mode !== plan.shots[i - 1].mode) cue(`cut${i}`, 'whoosh');
      await playFor(s.len, (t) => {
        frame += 1;
        if (s.ramp && t < 0.4) for (const u of on) if (u.el) u.el.playbackRate = rateAt(s, t);
        paintShot(ctx, W, H, plan, i, t, pics(), pal, i > 0 ? snapshot : null);
        // the clean frame is kept only where it is needed (the opening, and the last moments before a cut): a full-frame copy on every frame costs frames
        if (t >= s.len - 0.15 || (!first && i === 0)) holdCtx.drawImage(ctx.canvas, 0, 0);
        if (spec.fx?.includes('grain')) grain(ctx, W, H, frame);
        paintWords(ctx, W, H, plan, s.at + t, words, pal);
        if (!first && i === 0 && t > 0.05) first = copyOf(hold);
      }, (t) => onProgress?.(Math.min(1, (s.at + t) / plan.total)));
      snap.drawImage(hold, 0, 0);
    }
    playing = [];
    await playFor(plan.end, (t) => { paintEnd(ctx, W, H, plan, t, hold, words, pal); loopBack(ctx, first, t); }, (t) => onProgress?.(Math.min(1, (plan.body + t) / plan.total)));
    return await r.stop();
  } finally {
    music?.stop(); if (holdClips) holdListeners.delete(holdClips); setHold('clip', false);
    for (const x of [...vids, ...vids2]) x.v.pause();
    for (const x of [...vids, ...vids2]) URL.revokeObjectURL(x.url);
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/** One entry point for both renderers: clips → cut reel, photos → photo reel, else the cover. */
export async function designAny(
  spec: DesignSpec, assets: { mediaType: string; blob: Blob; words?: CaptionWord[] }[],
): Promise<{ blob: Blob; name: string; kind: 'image' | 'video'; /** rt619: how a reel was actually cut — its format, or 'plain' for the older cut */ cut?: string }> {
  if (spec.kind === 'photo') {
    // rt592: a composed design places the photos itself (and may use several)
    if (isCompose(spec.compose)) {
      const photos = assets.filter((a) => a.mediaType !== 'video').map((a) => a.blob);
      if (photos.length) return { blob: await designComposed(photos, { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent, place: spec.place, focus: spec.focus, occasion: spec.occasion, lang: spec.lang }, spec.compose), name: 'cover.jpg', kind: 'image' };
    }
    return { blob: await designPhoto(assets[0].blob, spec), name: 'cover.jpg', kind: 'image' };
  }
  const clips = assets.filter((a) => a.mediaType === 'video');
  // rt618: edited in the trade's format — unless someone speaks in a clip (their sentence must not be chopped)
  const spoken = clips.some((a) => (a.words ?? []).length > 3);
  if (isReelFormat(spec.reel) && !spoken) {
    try {
      const cut = await designFormatReel(spec.reel, clips.map((a) => a.blob), assets.filter((a) => a.mediaType === 'photo').map((a) => a.blob), spec);
      return { blob: cut.blob, name: `reel.${cut.ext}`, kind: 'video', cut: spec.reel };
    } catch { /* the plain cut below still makes the reel */ }
  }
  const out = clips.length
    ? await designReel(clips.map((a) => a.blob), spec, undefined, clips.map((a) => a.words ?? []))
    : await designSlideshow(assets.filter((a) => a.mediaType === 'photo').map((a) => a.blob), spec);
  return { blob: out.blob, name: `reel.${out.ext}`, kind: 'video', cut: spoken ? 'spoken' : 'plain' };
}
