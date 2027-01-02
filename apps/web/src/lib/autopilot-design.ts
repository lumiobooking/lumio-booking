/**
 * rt361 — Ngọc draws the autopilot's posts in the browser (the API has no
 * image or video tools): a 4:5 cover over the first photo, or a 9:16 reel cut
 * from up to three clips. Uses the same drawing as the studio (rt337). Files
 * come from our own API as blobs, so the canvas can always be exported.
 */
import { writeMp4, type AudioTrack, type Sample } from './mp4-write';
import { type Look } from '../components/office/studio-render';
import { laplacianVariance } from './autopilot-media';
import { drawDesignWords, drawEndCard, drawSubtitle, fontsReady } from './design-draw';
import { coverRect, ease, holdsFor, type Layout, type Mood, type Place, type Transition, type TypeFace } from './design-layout';
import { captionLines, lineAt, pickFormat, sfx, speechWindow, startMusic, type CaptionWord, type Music } from './reel-audio';
import { liftFor, reelCues, sfxFor, soundSeed, type Sound } from './reel-sound';
import { grain, sparkles } from './design-fx';
import { designComposed, isCompose, type Pic } from './design-compose';
import { occasionAccent } from './design-occasion';
import { handClear, handKnows } from './reel-hand';
import { cutFor, isReelFormat, isStory, paintEnd, paintShot, paintStory, paintWords, storyPunch, storyShape, reelPalette, reelPlan, reelRich, rateAt, shotAt, sourcesOf, takeStarts, topicPlan, type ReelFormat, type ReelPlan } from './reel-format';
import { isReelTpl, topicWords } from './reel-topic';
import { aimAtTime, seenScores, type Aimed } from './subject-look';
import { isLength } from './reel-chapter';

export interface DesignSpec {
  /** rt621: the shop's own lettering and paper */
  sig?: { voice?: string; paper?: string };
  kind: 'photo' | 'reel'; headline: string; sub: string; look: Look; accent: string; salon: string; link: string; assetIds: string[];
  /** rt365: generated background music (default on) */
  music?: boolean;
  /** rt636: keep the clips' own sound (a personal-channel project); absent = muted, music only */
  voice?: boolean;
  /** rt638: the seed this reel's cut is varied from */
  vary?: number;
  /** rt707: the music chosen for this drawing; its `turn` is this video's number among the shop's videos */
  tune?: { id?: string; turn?: number };
  /** rt639: the lines shown on screen during the reel (its steps, tips, question and answer, or details) */
  story?: unknown;
  /** rt640: the service this reel is about and how long it takes ("Pedicure · 45 min"), from the shop's own menu */
  tag?: string;
  /** rt641: the shop's own Google rating line for the end card */
  proof?: string;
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
  /** rt762: the template made for this post's subject or day (lib/reel-topic); `reel` stays beside it as the edit to fall back to */
  tpl?: string;
  /** rt770: how long the reel is to run, by what the post is for: 'short' | 'show' | 'tell'; absent → as long as its template */
  len?: string;
  /** rt693: what the reel is made of — its trade's dress (lib/reel-dress): 'craft' | 'dish' | 'calm' | 'steps' | 'print' */
  dress?: string;
  /** rt699: the shop's turn through its board scenes (set by the API on a board reel) */
  boardTurn?: number;
  /** rt695: where the work is in each source of a reel (0–1 across, 0–1 down), in the order the cut loads them; null = not known */
  foci?: ([number, number] | null)[];
  /** rt767: and the product itself — its box in a photo, or its way through a clip */
  aims?: (Aimed | null)[];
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

/** rt767: where the product is in each source right now — a clip is asked at the moment it stands at. Not known → the one point as before. */
function aimsNow(spec: DesignSpec, at: readonly number[]): { foci: ([number, number] | null)[]; boxes: (readonly [number, number, number, number] | null)[] } {
  const n = Math.max(spec.foci?.length ?? 0, spec.aims?.length ?? 0); const foci: ([number, number] | null)[] = []; const boxes: (readonly [number, number, number, number] | null)[] = [];
  for (let i = 0; i < n; i += 1) { const a = spec.aims?.[i]; const m = a?.path?.length ? aimAtTime(a.path, at[i] ?? 0) : a?.subject ?? (a?.guess?.length ? aimAtTime(a.guess, at[i] ?? 0) : null); foci.push(m ? [m.best[0], m.best[1]] : spec.foci?.[i] ?? null); boxes.push(m ? m.box : null); }
  return { foci, boxes };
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
  return (key: string, kind: Sound) => {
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
    if (r.audio && spec.music !== false) music = startMusic(r.audio.ctx, r.audio.dest, total, spec.look, spec.mood, soundSeed(spec));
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
        if (hasPrev && t < FADE) { cut(ctx, W, H, spec.transition, t, snapshot, shot); if (spec.transition !== 'fade') cue(`cut${i}`, sfxFor('cut', i, { dress: spec.dress, seed: soundSeed(spec) })); } else shot();
        if (!first && i === 0) first = copyOf(ctx.canvas);
        touches(ctx, W, H, spec, elapsed + t, frame);
        if (i === 0 && !lines.length) { openingWords(ctx, W, H, spec, t); if (t >= 0.15) cue('pop', sfxFor('open', 0, { dress: spec.dress, seed: soundSeed(spec) })); }
        if (spec.fx?.includes('sparkle') && elapsed + t > 1.1) cue('sparkle', sfxFor('reveal', 0, { dress: spec.dress, seed: soundSeed(spec) }));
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
    const music = r.audio && spec.music !== false ? startMusic(r.audio.ctx, r.audio.dest, total, spec.look, spec.mood, soundSeed(spec)) : null;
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
        if (i > 0 && t < FADE) { cut(ctx, W, H, spec.transition, t, snapshot, shot); if (spec.transition !== 'fade') cue(`cut${i}`, sfxFor('cut', i, { dress: spec.dress, seed: soundSeed(spec) })); } else shot();
        if (!first && i === 0) first = copyOf(ctx.canvas);
        touches(ctx, W, H, spec, elapsed + t, frame);
        // the headline holds 2.6 s even when the trade cuts faster than that (it carries over the first cut)
        if (i <= 1) { openingWords(ctx, W, H, spec, i === 0 ? t : segs[0] + t, 2.6); if (t >= 0.15) cue('pop', sfxFor('open', 0, { dress: spec.dress, seed: soundSeed(spec) })); }
        if (spec.fx?.includes('sparkle') && elapsed + t > 1.1) cue('sparkle', sfxFor('reveal', 0, { dress: spec.dress, seed: soundSeed(spec) }));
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

/** rt762: the plan of this reel: its template when it has one, else its trade's edit. Pure. */
export function planOf(format: ReelFormat, n: number, spec: Pick<DesignSpec, 'tpl' | 'vary' | 'story' | 'dress' | 'boardTurn' | 'headline' | 'sub' | 'salon' | 'lang'> & { len?: string }, /** rt770: the clips' lengths, when it is cut from clips */ durs?: readonly number[] | null): ReelPlan {
  const story = isStory(spec.story) ? spec.story : null;
  if (isReelTpl(spec.tpl)) return topicPlan(spec.tpl, n, topicWords(spec.tpl, { headline: spec.headline, sub: spec.sub, salon: spec.salon, lang: spec.lang, story }).lines.length, { len: isLength(spec.len) ? spec.len : 'short', durs: durs ?? null, seed: Math.max(0, Math.floor(spec.vary ?? 0)) });
  return reelPlan(format, n, spec.vary ?? 0, !!story, story ? storyShape(story) : undefined, spec.dress, spec.boardTurn);
}
/** rt705: which sound marks which moment — the trade's own, turned by this video's seed (reel-sound). A template says its own moments; it is paper being handled, like the board. */
const cuesOf = (plan: ReelPlan, spec: DesignSpec) => reelCues(plan.beats ?? plan.shots, { dress: spec.dress, seed: soundSeed(spec), board: plan.format === 'board', end: true, occasion: spec.occasion });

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
    const plan = planOf(format, n, spec, vids.length ? vids.map((x) => x.v.duration || 0) : null);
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
      const { scores: raw, step } = await scoreClip(v).catch(() => ({ scores: [] as number[], step: 0.5 })); const scores = seenScores(raw, step, spec.aims?.[i]?.path ?? null, D); // rt767: the best stretch is one where the product is there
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
    const lead = pics()[0];
    const pal = reelPalette(occasionAccent(spec.occasion, spec.accent), lead ? averageOfSource(lead) : null, spec.sig?.paper);
    const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent, voice: spec.sig?.voice, tag: typeof spec.tag === 'string' ? spec.tag : undefined, proof: typeof spec.proof === 'string' ? spec.proof : undefined, dress: typeof spec.dress === 'string' ? spec.dress : undefined, trade: typeof spec.industry === 'string' ? spec.industry : undefined, occasion: typeof spec.occasion === 'string' ? spec.occasion : undefined, lang: spec.lang, story: isStory(spec.story) ? spec.story : null, ring: !vids.length && !!spec.foci?.[plan.shots[plan.shots.length - 1]?.src ?? 0] /* rt704: never on a clip — the work moves in a clip, and the point was read from one frame of it */ };
    // rt743: every piece of cut paper this reel will show is made now, before the recording runs: a frame then only puts them down
    { handClear(); const sc = document.createElement('canvas'); sc.width = 1080; sc.height = 1920; const x = sc.getContext('2d')!; const story = isStory(spec.story) ? spec.story : null;
      for (const [i, s] of plan.shots.entries()) for (const u of [0.35, 0.8]) { const t = s.len * u; paintShot(x, 1080, 1920, plan, i, t, pics(), pal, null, spec.dress, spec.foci, words); paintWords(x, 1080, 1920, plan, s.at + t, words, pal); paintStory(x, 1080, 1920, plan, s.at + t, story, words, pal); }
      if (plan.end) paintEnd(x, 1080, 1920, plan, plan.end * 0.8, sc, words, pal); }
    const r = await startRecorder(1080, 1920, spec.music !== false);
    const { ctx, W, H, snapshot } = r; const snap = snapshot.getContext('2d')!;
    const hold = document.createElement('canvas'); hold.width = W; hold.height = H; const holdCtx = hold.getContext('2d')!;
    if (r.audio && spec.music !== false) music = startMusic(r.audio.ctx, r.audio.dest, plan.total, spec.look, spec.mood, soundSeed(spec));
    const cue = cues(r); let frame = 0; let first: HTMLCanvasElement | null = null;
    const marks = cuesOf(plan, spec); let beat = 0; // (a template's moments fall inside its shots: they are played as the clock passes them)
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
      if (!plan.beats) { const m = marks.find((x) => x.i === i); if (m) cue(`m${i}`, m.kind); }
      await playFor(s.len, (t) => {
        frame += 1;
        if (plan.beats) while (beat < plan.beats.length && s.at + t >= plan.beats[beat].at) { const m = marks.find((x) => x.i === beat); if (m) cue(`m${beat}`, m.kind); beat += 1; }
        if (s.ramp && t < 0.4) for (const u of on) if (u.el) u.el.playbackRate = rateAt(s, t);
        { // rt640: the picture pushes in a touch as each line of the story lands
          const pz = isStory(spec.story) ? storyPunch(plan, plan.shots[i].at + t, spec.story) : 1;
          if (pz > 1) { ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(pz, pz); ctx.translate(-W / 2, -H / 2); }
          { const aim = aimsNow(spec, vids.map((x, n) => (now[n] ?? x.v).currentTime)); paintShot(ctx, W, H, plan, i, t, pics(), pal, i > 0 ? snapshot : null, spec.dress, aim.foci, words, aim.boxes); }
          if (pz > 1) ctx.restore();
        }
        // the clean frame is kept only where it is needed (the opening, and the last moments before a cut): a full-frame copy on every frame costs frames
        if (t >= s.len - 0.15 || (!first && i === 0)) holdCtx.drawImage(ctx.canvas, 0, 0);
        if (spec.fx?.includes('grain')) grain(ctx, W, H, frame);
        paintWords(ctx, W, H, plan, s.at + t, words, pal); paintStory(ctx, W, H, plan, s.at + t, isStory(spec.story) ? spec.story : null, words, pal);
        if (!first && i === 0 && t > 0.05) first = copyOf(hold);
      }, (t) => onProgress?.(Math.min(1, (s.at + t) / plan.total)));
      snap.drawImage(hold, 0, 0);
    }
    playing = [];
    if (plan.end) { const m = marks.find((x) => x.event === 'end'); if (m) cue('end', m.kind); }
    if (plan.end) await playFor(plan.end, (t) => { paintEnd(ctx, W, H, plan, t, hold, words, pal); }, (t) => onProgress?.(Math.min(1, (plan.body + t) / plan.total)));
    return await r.stop();
  } finally {
    music?.stop(); if (holdClips) holdListeners.delete(holdClips); setHold('clip', false);
    for (const x of [...vids, ...vids2]) x.v.pause();
    for (const x of [...vids, ...vids2]) URL.revokeObjectURL(x.url);
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/**
 * rt626: let the page breathe between frames WITHOUT a timer. A page that is
 * not on screen has its timers slowed to one a second; a render that yielded
 * with setTimeout took minutes there. A message to ourselves is not slowed.
 */
function breath(): Promise<void> {
  return new Promise((res) => {
    if (typeof MessageChannel === 'undefined') { setTimeout(res, 0); return; }
    const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0);
  });
}

/** rt625: can this browser render a reel frame by frame (encode H.264 itself)? */
const FPS = 30;
const H264 = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
async function h264Config(W: number, H: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const codec of H264) {
    const cfg: VideoEncoderConfig = { codec, width: W, height: H, bitrate: 8_000_000, framerate: FPS, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* try the next profile */ }
  }
  return null;
}
const bytesOf = (d: AllowSharedBufferSource): Uint8Array => (d instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && d instanceof SharedArrayBuffer)
  ? new Uint8Array(d as ArrayBuffer).slice()
  : new Uint8Array((d as ArrayBufferView).buffer as ArrayBuffer, (d as ArrayBufferView).byteOffset, (d as ArrayBufferView).byteLength).slice());

/** The reel's sound, made ahead of time (music and the cut marks at their exact times) and encoded to AAC; null when this browser cannot. */
async function soundTrack(plan: ReelPlan, spec: DesignSpec): Promise<{ track: AudioTrack; samples: Sample[] } | null> {
  if (spec.music === false || typeof OfflineAudioContext === 'undefined' || typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
  const rate = 48000; const cfg: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 160_000 };
  try { if (!(await AudioEncoder.isConfigSupported(cfg)).supported) return null; } catch { return null; }
  const off = new OfflineAudioContext(2, Math.ceil(rate * plan.total), rate); const ctx = off as unknown as AudioContext;
  startMusic(ctx, off.destination, plan.total, spec.look, spec.mood, soundSeed(spec));
  // rt705: the trade's own sounds, turned by this video's seed; one more as the invitation comes
  for (const m of cuesOf(plan, spec)) {
    // (a template's invitation comes inside it; an edit's at its end card)
    const at = m.event === 'end' ? (plan.end ? plan.body : plan.payoffFrom) : (plan.beats ?? plan.shots)[m.i].at;
    try { sfx(ctx, off.destination, m.kind, at + 0.01); } catch { /* sound is a bonus */ }
  }
  // rt705: lifted to be heard on a phone (nobody speaks in this one; a speaking clip keeps its own balance)
  const buf = await off.startRendering(); let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c += 1) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 1) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }
  const up = liftFor(peak);
  if (up !== 1) for (let c = 0; c < buf.numberOfChannels; c += 1) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 1) d[i] *= up; }
  return encodeAac(buf, cfg);
}

/** A rendered sound buffer → AAC samples for the MP4 (null when this browser's encoder gives up). */
async function encodeAac(buf: AudioBuffer, cfg: AudioEncoderConfig): Promise<{ track: AudioTrack; samples: Sample[] } | null> {
  const rate = cfg.sampleRate;
  const samples: Sample[] = []; const got: { asc: Uint8Array | null; failed: boolean } = { asc: null, failed: false };
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description; if (d && !got.asc) got.asc = bytesOf(d);
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data });
    },
    error: () => { got.failed = true; },
  });
  enc.configure(cfg);
  const L = buf.getChannelData(0); const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L; const STEP = 1024 * 16;
  for (let at = 0; at < buf.length && !got.failed; at += STEP) {
    const n = Math.min(STEP, buf.length - at); const data = new Float32Array(n * 2); data.set(L.subarray(at, at + n), 0); data.set(R.subarray(at, at + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / rate) * 1e6), data });
    enc.encode(ad); ad.close();
  }
  await enc.flush(); enc.close();
  // the encoder's AudioSpecificConfig, or the standard one for AAC-LC 48 kHz stereo when it gives none
  return got.failed || !samples.length ? null : { track: { sampleRate: rate, channels: 2, asc: got.asc ?? new Uint8Array([0x11, 0x90]) }, samples };
}

/**
 * rt625: the same edit as `designFormatReel`, RENDERED instead of recorded —
 * each of the reel's frames is drawn with its clips at exactly the right
 * moment, encoded, and written to an MP4 at exactly its time. Nothing here
 * runs against a clock, so a slow clip, a slow machine or a hidden page makes
 * the work take longer and changes nothing in the file. Throws when this
 * browser cannot encode H.264 itself; the caller then records as before.
 */
export async function renderFormatReel(format: ReelFormat, clips: Blob[], photos: Blob[], spec: DesignSpec, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' }> {
  const W = 1080; const H = 1920;
  const cfg = await h264Config(W, H);
  if (!cfg) throw new Error('no H.264 encoder');
  const vids: { v: HTMLVideoElement; url: string }[] = []; const urls: string[] = [];
  let encoder: VideoEncoder | null = null;
  try {
    await fontsReady();
    const imgs: HTMLImageElement[] = [];
    if (clips.length) for (const b of clips.slice(0, 4)) vids.push(await videoOf(b));
    else for (const b of photos.slice(0, 5)) { const u = URL.createObjectURL(b); urls.push(u); imgs.push(await loadImg(u)); }
    const n = vids.length || imgs.length;
    if (!n) throw new Error('Không có clip hay ảnh để dựng.');
    const plan = planOf(format, n, spec, vids.length ? vids.map((x) => x.v.duration || 0) : null);
    // where each take of each clip starts (the hero take on the clip's best stretch, the others spread along it)
    const uses = plan.shots.map((sh) => sourcesOf(sh).map((src) => ({ src, shot: sh })));
    const starts: number[][] = [];
    for (let i = 0; i < vids.length; i += 1) {
      const v = vids[i].v; v.pause(); const mine = uses.flat().filter((u) => u.src === i); const lens = mine.map((u) => u.shot.len);
      const D = v.duration || 0; const hero = Math.max(0, mine.findIndex((u) => u.shot.hero && u.shot.src === i));
      const { scores: raw, step } = await scoreClip(v).catch(() => ({ scores: [] as number[], step: 0.5 })); const scores = seenScores(raw, step, spec.aims?.[i]?.path ?? null, D); // rt767: the best stretch is one where the product is there
      starts.push(takeStarts(D, lens, hero, bestStart(scores, step, Math.min(lens[hero] ?? 2, Math.max(0.5, D - 0.1)), D)));
    }
    const count = new Array(n).fill(0) as number[];
    const cast = uses.map((list) => list.map((u) => { const k = count[u.src]; count[u.src] += 1; return { src: u.src, at: starts[u.src]?.[k] ?? 0 }; }));
    // a clip's frame at an exact moment: asked for, and waited for, however long it takes
    const frameOf = (v: HTMLVideoElement, at: number) => new Promise<void>((res) => {
      const D = v.duration || 0; const t = D > 0.1 ? Math.max(0, Math.min(at % D, D - 0.04)) : 0;
      if (Math.abs(v.currentTime - t) < 0.004 && !v.seeking && v.readyState >= 2) { res(); return; }
      let done = false; const end = () => { if (done) return; done = true; v.removeEventListener('seeked', end); res(); };
      v.addEventListener('seeked', end); setTimeout(end, 4000); v.currentTime = t;
    });
    const pics = (): (Pic | undefined)[] => (vids.length ? vids.map(({ v }) => ({ el: v, w: v.videoWidth, h: v.videoHeight })) : imgs.map((im) => ({ el: im, w: im.naturalWidth, h: im.naturalHeight })));

    const sound = await soundTrack(plan, spec).catch(() => null);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d')!;
    const snapshot = document.createElement('canvas'); snapshot.width = W; snapshot.height = H; const snap = snapshot.getContext('2d')!;
    const hold = document.createElement('canvas'); hold.width = W; hold.height = H; const holdCtx = hold.getContext('2d')!;
    const frames: Sample[] = []; const got: { avcC: Uint8Array | null; broke: Error | null } = { avcC: null, broke: null };
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description; if (d && !got.avcC) got.avcC = bytesOf(d);
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); frames.push({ data, key: chunk.type === 'key' });
      },
      error: (e) => { got.broke = e instanceof Error ? e : new Error(String(e)); },
    });
    encoder.configure(cfg); reelRich(true);
    const total = Math.round(plan.total * FPS); const bodyFrames = Math.round(plan.body * FPS);
    let pal: ReturnType<typeof reelPalette> | null = null; let first: HTMLCanvasElement | null = null; let lastShot = -1;
    const words = { headline: spec.headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: spec.accent, voice: spec.sig?.voice, tag: typeof spec.tag === 'string' ? spec.tag : undefined, proof: typeof spec.proof === 'string' ? spec.proof : undefined, dress: typeof spec.dress === 'string' ? spec.dress : undefined, trade: typeof spec.industry === 'string' ? spec.industry : undefined, occasion: typeof spec.occasion === 'string' ? spec.occasion : undefined, lang: spec.lang, story: isStory(spec.story) ? spec.story : null, ring: !vids.length && !!spec.foci?.[plan.shots[plan.shots.length - 1]?.src ?? 0] /* rt704: never on a clip — the work moves in a clip, and the point was read from one frame of it */ };
    for (let f = 0; f < total; f += 1) {
      if (got.broke) throw got.broke;
      const T = f / FPS;
      if (f < bodyFrames) {
        const { i } = shotAt(plan, T); const s = plan.shots[i]; const t = T - s.at;
        if (i !== lastShot) { if (lastShot >= 0) snap.drawImage(hold, 0, 0); lastShot = i; }
        if (vids.length) for (const u of cast[i]) await frameOf(vids[u.src].v, u.at + t);
        if (!pal) { const lead = pics()[0]; pal = reelPalette(occasionAccent(spec.occasion, spec.accent), lead ? averageOfSource(lead) : null, spec.sig?.paper); }
        { // rt640: the picture pushes in a touch as each line of the story lands
          const pz = isStory(spec.story) ? storyPunch(plan, plan.shots[i].at + t, spec.story) : 1;
          if (pz > 1) { ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(pz, pz); ctx.translate(-W / 2, -H / 2); }
          { const aim = aimsNow(spec, vids.map((x) => x.v.currentTime)); paintShot(ctx, W, H, plan, i, t, pics(), pal, i > 0 ? snapshot : null, spec.dress, aim.foci, words, aim.boxes); }
          if (pz > 1) ctx.restore();
        }
        holdCtx.drawImage(canvas, 0, 0);
        if (spec.fx?.includes('grain')) grain(ctx, W, H, f);
        paintWords(ctx, W, H, plan, T, words, pal); paintStory(ctx, W, H, plan, T, isStory(spec.story) ? spec.story : null, words, pal);
        if (!first && f === 2) first = copyOf(hold);
      } else {
        if (!pal) pal = reelPalette(occasionAccent(spec.occasion, spec.accent), null, spec.sig?.paper);
        const t = T - plan.body; paintEnd(ctx, W, H, plan, t, hold, words, pal); // (no melt back to the first frame: a reel paused on its last frame showed a ghost of the end card over the footage)
      }
      const vf = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(vf, { keyFrame: f % FPS === 0 }); vf.close();
      // the encoder must not fall far behind the drawing (its queue holds whole frames in memory)
      while (encoder.encodeQueueSize > 6 && !got.broke) await breath();
      if (f % 6 === 0) { onProgress?.(Math.min(1, f / total)); await breath(); }
    }
    await encoder.flush();
    if (got.broke) throw got.broke;
    if (!got.avcC || frames.length !== total) throw new Error('encoder gave an incomplete reel');
    const file = writeMp4({ width: W, height: H, avcC: got.avcC, fps: FPS }, frames, sound?.track ?? null, sound?.samples ?? []);
    onProgress?.(1);
    return { blob: new Blob([file as BlobPart], { type: 'video/mp4' }), ext: 'mp4' };
  } finally {
    reelRich(false);
    try { if (encoder && encoder.state !== 'closed') encoder.close(); } catch { /* already closed */ }
    for (const x of vids) URL.revokeObjectURL(x.url);
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/** A clip's frame at an exact moment: asked for, and waited for. */
function seekTo(v: HTMLVideoElement, at: number): Promise<void> {
  return new Promise<void>((res) => {
    const D = v.duration || 0; const t = D > 0.1 ? Math.max(0, Math.min(at, D - 0.04)) : 0;
    if (Math.abs(v.currentTime - t) < 0.004 && !v.seeking && v.readyState >= 2) { res(); return; }
    let done = false; const end = () => { if (done) return; done = true; v.removeEventListener('seeked', end); res(); };
    v.addEventListener('seeked', end); setTimeout(end, 4000); v.currentTime = t;
  });
}

/**
 * rt635: the sound of a reel where someone SPEAKS, mixed off the clock — each clip's own sound laid where its stretch
 * plays, the music dipped under the voice and lifted again for the end card. null when this browser cannot encode it
 * (the caller then records the reel as before, so a spoken reel is never written silent).
 */
async function spokenTrack(clips: Blob[], starts: number[], segs: number[], speaks: boolean[], total: number, spec: DesignSpec): Promise<{ track: AudioTrack; samples: Sample[] } | null> {
  if (typeof OfflineAudioContext === 'undefined' || typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
  const rate = 48000; const cfg: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 160_000 };
  try { if (!(await AudioEncoder.isConfigSupported(cfg)).supported) return null; } catch { return null; }
  const off = new OfflineAudioContext(2, Math.ceil(rate * total), rate); const ctx = off as unknown as AudioContext;
  const music = spec.music !== false ? startMusic(ctx, off.destination, total, spec.look, spec.mood, soundSeed(spec)) : null;
  let at = 0;
  for (let i = 0; i < clips.length; i += 1) {
    if (speaks[i]) {
      // a clip whose sound cannot be read makes the whole track fail: a speaker with no voice is worse than the old cut
      const data = await off.decodeAudioData(await clips[i].arrayBuffer());
      const src = off.createBufferSource(); src.buffer = data;
      const g = off.createGain(); g.gain.setValueAtTime(0, Math.max(0, at - 0.01)); g.gain.linearRampToValueAtTime(1, at + 0.04);
      g.gain.setValueAtTime(1, Math.max(at + 0.05, at + segs[i] - 0.06)); g.gain.linearRampToValueAtTime(0, at + segs[i]);
      src.connect(g); g.connect(off.destination); src.start(at, starts[i], segs[i]);
      music?.gain.gain.setTargetAtTime(0.035, at, 0.15);
    } else music?.gain.gain.setTargetAtTime(0.22, at, 0.3);
    at += segs[i];
  }
  music?.gain.gain.setTargetAtTime(0.22, at, 0.3);
  return encodeAac(await off.startRendering(), cfg);
}

/**
 * rt635: the reel where someone speaks, RENDERED instead of recorded (rt625 did this for the edited formats; a spoken
 * clip still ran against the clock and could freeze the same way). Each clip plays the stretch around what is said,
 * whole, with its subtitles on the clip's own time; frames are drawn one by one and written at exactly their time.
 * Throws when this browser cannot encode the picture OR the voice; the caller then records as before.
 */
export async function renderSpokenReel(clips: Blob[], spec: DesignSpec, words: CaptionWord[][] = [], onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: 'mp4' }> {
  const W = 1080; const H = 1920;
  const cfg = await h264Config(W, H);
  if (!cfg) throw new Error('no H.264 encoder');
  const vids: { v: HTMLVideoElement; url: string }[] = [];
  let encoder: VideoEncoder | null = null;
  try {
    await fontsReady();
    for (const b of clips) vids.push(await videoOf(b));
    const segs = segmentPlan(vids.map((x) => x.v.duration), spec.clipMax);
    const starts: number[] = []; const speaks: boolean[] = [];
    for (let i = 0; i < vids.length; i += 1) {
      vids[i].v.pause();
      const sw = speechWindow(words[i] ?? [], vids[i].v.duration || 0, vids.length === 1 ? 15 : 8);
      if (sw) { starts.push(sw.start); segs[i] = sw.len; speaks.push(true); continue; }
      const { scores, step } = await scoreClip(vids[i].v).catch(() => ({ scores: [] as number[], step: 0.5 }));
      starts.push(bestStart(scores, step, segs[i], vids[i].v.duration || 0)); speaks.push(false);
    }
    // whole frames only, so picture and sound end together
    for (let i = 0; i < segs.length; i += 1) segs[i] = Math.max(1, Math.round(segs[i] * FPS)) / FPS;
    const body = segs.reduce((a, b) => a + b, 0); const total = body + END;
    const sound = await spokenTrack(clips, starts, segs, speaks, total, spec);
    if (!sound) throw new Error('no sound encoder for a spoken reel');
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d')!;
    const snapshot = document.createElement('canvas'); snapshot.width = W; snapshot.height = H; const snap = snapshot.getContext('2d')!;
    const frames: Sample[] = []; const got: { avcC: Uint8Array | null; broke: Error | null } = { avcC: null, broke: null };
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description; if (d && !got.avcC) got.avcC = bytesOf(d);
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); frames.push({ data, key: chunk.type === 'key' });
      },
      error: (e) => { got.broke = e instanceof Error ? e : new Error(String(e)); },
    });
    encoder.configure(cfg);
    const count = Math.round(total * FPS); const push = spec.motion ?? 0.05;
    const lines = words.map((w) => captionLines(w ?? []));
    let f = 0; let elapsed = 0;
    const put = async () => {
      const vf = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder!.encode(vf, { keyFrame: f % FPS === 0 }); vf.close(); f += 1;
      while (encoder!.encodeQueueSize > 6 && !got.broke) await breath();
      if (f % 6 === 0) { onProgress?.(Math.min(1, f / count)); await breath(); }
      if (got.broke) throw got.broke;
    };
    for (let i = 0; i < vids.length; i += 1) {
      const { v } = vids[i]; const n = Math.round(segs[i] * FPS);
      for (let k = 0; k < n; k += 1) {
        const t = k / FPS; await seekTo(v, starts[i] + t);
        const shot = () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); frameFit(ctx, v, v.videoWidth, v.videoHeight, W, H, 1 + push * (t / segs[i]), i === 0 ? spec.focus : undefined); };
        if (i > 0 && t < FADE) cut(ctx, W, H, spec.transition, t, snapshot, shot); else shot();
        touches(ctx, W, H, spec, elapsed + t, f + 1);
        if (i === 0 && !lines[0]?.length) openingWords(ctx, W, H, spec, t);
        const ms = (starts[i] + t) * 1000; const line = lines[i]?.length ? lineAt(lines[i], ms) : null;
        if (line) drawSubtitle(ctx, W, H, line, (words[i] ?? []).find((w) => w.s <= ms && ms <= w.e)?.t, spec.accent);
        await put();
      }
      snap.drawImage(canvas, 0, 0); elapsed += segs[i];
    }
    while (f < count) { ctx.drawImage(snapshot, 0, 0); drawEndCard(ctx, W, H, spec, f / FPS - body); await put(); }
    await encoder.flush();
    if (got.broke) throw got.broke;
    if (!got.avcC || frames.length !== count) throw new Error('encoder gave an incomplete reel');
    const file = writeMp4({ width: W, height: H, avcC: got.avcC, fps: FPS }, frames, sound.track, sound.samples);
    onProgress?.(1);
    return { blob: new Blob([file as BlobPart], { type: 'video/mp4' }), ext: 'mp4' };
  } finally {
    try { if (encoder && encoder.state !== 'closed') encoder.close(); } catch { /* already closed */ }
    for (const x of vids) URL.revokeObjectURL(x.url);
  }
}

/** One entry point for both renderers: clips → cut reel, photos → photo reel, else the cover. */
export async function designAny(
  spec: DesignSpec, assets: { mediaType: string; blob: Blob; words?: CaptionWord[]; focus?: [number, number] | null; subject?: Aimed['subject']; path?: Aimed['path']; guess?: Aimed['guess'] }[],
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
  // rt636: only where the shop's project keeps the clips' own sound; everywhere else a clip is picture only, cut like any other
  const spoken = spec.voice === true && clips.some((a) => (a.words ?? []).length > 3);
  if (isReelFormat(spec.reel) && !spoken) {
    try {
      // rt625: rendered frame by frame where the browser can encode it (no stall can freeze the file); recorded as before where it cannot
      const cl = clips.map((a) => a.blob); const stills = assets.filter((a) => a.mediaType === 'photo'); const ph = stills.map((a) => a.blob);
      // rt697: a board is only laid out from three or more clips (or photos); with fewer it is cut in the trade's own edit
      const fmt = cutFor(spec.reel, cl.length ? Math.min(4, cl.length) : Math.min(5, ph.length), spec.dress);
      // rt695: each source's subject point goes with it (the clips' when there are clips, else the photos' — the same order the cut loads them in)
      const aimed: DesignSpec = { ...spec, foci: (cl.length ? clips.slice(0, 4) : stills.slice(0, 5)).map((a) => a.focus ?? null), aims: (cl.length ? clips.slice(0, 4) : stills.slice(0, 5)).map((a) => (a.subject || a.path ? { subject: a.subject ?? null, path: a.path ?? null } : a.guess?.length ? { subject: null, path: null, guess: a.guess } : null)) };
      // rt762: the template made for this post's subject or day; should it fail on this footage, the trade's own edit
      if (isReelTpl(spec.tpl) && handKnows(spec.industry)) {
        const own = await renderFormatReel(fmt, cl, ph, aimed).catch(() => designFormatReel(fmt, cl, ph, aimed)).catch(() => null);
        if (own) return { blob: own.blob, name: `reel.${own.ext}`, kind: 'video', cut: `tpl:${spec.tpl}` };
      }
      const plain: DesignSpec = { ...aimed, tpl: undefined };
      const cut = await renderFormatReel(fmt, cl, ph, plain).catch(() => designFormatReel(fmt, cl, ph, plain));
      return { blob: cut.blob, name: `reel.${cut.ext}`, kind: 'video', cut: fmt };
    } catch { /* the plain cut below still makes the reel */ }
  }
  // rt635: a spoken reel is rendered too where the browser can encode picture and voice; recorded as before where it cannot
  const out: { blob: Blob; ext: 'mp4' | 'webm' } = clips.length
    ? await (spoken ? renderSpokenReel(clips.map((a) => a.blob), spec, clips.map((a) => a.words ?? [])).catch(() => null) : Promise.resolve(null))
      ?? await designReel(clips.map((a) => a.blob), spec, undefined, clips.map((a) => (spec.voice === true ? a.words ?? [] : [])))
    : await designSlideshow(assets.filter((a) => a.mediaType === 'photo').map((a) => a.blob), spec);
  return { blob: out.blob, name: `reel.${out.ext}`, kind: 'video', cut: spoken ? 'spoken' : 'plain' };
}
