/**
 * rt767 — before a page draws a design, the files it is made from are looked at for where the product is: a photo whole, a
 * clip at a few of its moments (it moves, so one point will not do). The API keeps the answer on the file, so this is asked
 * once a file. Nothing here may stop a design: not answered → it is framed as it was before.
 */
import { EMPTY, cleanSubject, detailOf, type Box4, type Detail, type Subject } from './design-clear';

export interface Moment { t: number; box: Box4; best: readonly [number, number] }
export interface Look { done?: boolean; subject?: unknown; path?: unknown }
export interface Aimed { subject: Subject | null; path: Moment[] | null; /** rt769: for a reel, when nobody could say where the product is: where there is most to see, at each moment looked at */ guess?: Moment[] | null }

/** How many moments of a clip are looked at: one about every second and a half, three to eight. Pure. */
export function momentsOf(duration: number): number[] { const D = Number.isFinite(duration) && duration > 0 ? duration : 0; if (D < 0.4) return [0]; const n = Math.max(3, Math.min(8, Math.ceil(D / 1.5))); return Array.from({ length: n }, (_, i) => Math.round(((D * (i + 0.5)) / n) * 100) / 100); }
/** What the API answered, made safe. Pure. */
export function aimedOf(l: Look | null | undefined): Aimed {
  const path = (Array.isArray(l?.path) ? l!.path as unknown[] : []).flatMap((p): Moment[] => { const s = cleanSubject(p); const t = Number((p as { t?: unknown } | null)?.t); return s && Number.isFinite(t) ? [{ t, box: s.box, best: s.best }] : []; }).sort((a, b) => a.t - b.t);
  return { subject: cleanSubject(l?.subject), path: path.length ? path : null };
}
/** Where the product is at moment `t` of a clip: between the two moments looked at, on its way from one to the other. Pure. */
export function aimAtTime(path: readonly Moment[], t: number): { box: Box4; best: readonly [number, number] } {
  const j = path.findIndex((p) => p.t >= t); if (j <= 0) { const p = j === 0 ? path[0] : path[path.length - 1]; return { box: p.box, best: p.best }; }
  const a = path[j - 1]; const b = path[j]; const u = (t - a.t) / Math.max(0.01, b.t - a.t); const k = u * u * (3 - 2 * u); const m = (p: number, q: number) => p + (q - p) * k;
  return { box: [m(a.box[0], b.box[0]), m(a.box[1], b.box[1]), m(a.box[2], b.box[2]), m(a.box[3], b.box[3])], best: [m(a.best[0], b.best[0]), m(a.best[1], b.best[1])] };
}

/** The mean detail in a w×h window (0–1) round (cx, cy). */
function richAt(m: Detail, cx: number, cy: number, w: number, h: number): number {
  const x0 = Math.max(0, Math.floor((cx - w / 2) * m.cols)); const x1 = Math.min(m.cols, Math.ceil((cx + w / 2) * m.cols)); const y0 = Math.max(0, Math.floor((cy - h / 2) * m.rows)); const y1 = Math.min(m.rows, Math.ceil((cy + h / 2) * m.rows));
  let n = 0; for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) n += Math.sqrt(m.v[y * m.cols + x]); return n / Math.max(1, (x1 - x0) * (y1 - y0));
}
function bestIn(m: Detail, w: number, h: number, r: Box4, like: (x: number, y: number) => number): { x: number; y: number; v: number } {
  let top = { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, v: -1 }; const a0 = Math.min(0.5, w / 2); const b0 = Math.min(0.5, h / 2);
  for (let j = 0; j <= 16; j += 1) for (let i = 0; i <= 16; i += 1) { const x = Math.min(1 - a0, Math.max(a0, r[0] + ((r[2] - r[0]) * i) / 16)); const y = Math.min(1 - b0, Math.max(b0, r[1] + ((r[3] - r[1]) * j) / 16)); const v = richAt(m, x, y, w, h) * like(x, y); if (v > top.v) top = { x, y, v }; }
  return top;
}
/**
 * rt769 — where to frame a picture nobody could read: where there is most to see (in focus, colour against colour), a little
 * rather in the middle. The point an older reading left is kept while there is something at it, and so is the place of the
 * moment before, so a clip's frame does not jump about. Pure.
 */
export function guessAt(m: Detail, t: number, near?: readonly [number, number] | null): Moment {
  const mid = (x: number, y: number) => 1 - 0.3 * Math.hypot(x - 0.5, y - 0.5); const W = 0.46; const H = 0.34; let c = bestIn(m, W, H, [0, 0, 1, 1], mid);
  if (near) { const x = Math.min(1 - W / 2, Math.max(W / 2, near[0])); const y = Math.min(1 - H / 2, Math.max(H / 2, near[1])); const v = richAt(m, x, y, W, H) * mid(x, y); if (v >= c.v * Math.sqrt(EMPTY)) c = { x, y, v }; }
  const box: Box4 = [c.x - W / 2, c.y - H / 2, c.x + W / 2, c.y + H / 2]; const p = bestIn(m, 0.2, 0.14, [box[0] + 0.06, box[1] + 0.04, box[2] - 0.06, box[3] - 0.04], () => 1);
  return { t, box, best: [p.x, p.y] };
}
/** The moments of a source, guessed one after the other. Pure. */
export function guessPath(frames: readonly { t: number; m: Detail | null }[], near?: readonly [number, number] | null): Moment[] | null {
  let last: readonly [number, number] | null = near ?? null; const out: Moment[] = [];
  for (const f of frames) if (f.m) { const g = guessAt(f.m, f.t, last); out.push(g); last = [(g.box[0] + g.box[2]) / 2, (g.box[1] + g.box[3]) / 2]; }
  return out.length ? out : null;
}

/** A clip's scores with the stretches where no product was seen held down, so the long look lands on the work. Pure. */
export function seenScores(scores: readonly number[], step: number, path: readonly Moment[] | null, duration: number): number[] {
  if (!path?.length) return [...scores]; const asked = momentsOf(duration);
  return scores.map((v, i) => { const t = i * step; const near = asked.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), asked[0] ?? 0); return path.some((p) => Math.abs(p.t - near) < 0.06) ? v : v * 0.15; });
}

const SIDE = 720;
function jpeg(src: CanvasImageSource, w: number, h: number): string { const k = Math.min(1, SIDE / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8); }
function detailIn(src: CanvasImageSource, w: number, h: number): Detail | null {
  try { const k = 40 / Math.max(w, h); const cols = Math.max(8, Math.round(w * k)); const rows = Math.max(8, Math.round(h * k)); const c = document.createElement('canvas'); c.width = cols; c.height = rows; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, cols, rows); return detailOf(x.getImageData(0, 0, cols, rows).data, cols, rows); } catch { return null; }
}
interface Frame { t: number; data: string; m: Detail | null }
async function framesOf(blob: Blob, video: boolean): Promise<Frame[]> {
  if (!video) { const b = await createImageBitmap(blob); try { return [{ t: 0, data: jpeg(b, b.width, b.height), m: detailIn(b, b.width, b.height) }]; } finally { b.close(); } }
  const url = URL.createObjectURL(blob); const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    await new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error('clip')), 20_000); v.onloadeddata = () => { clearTimeout(t); res(); }; v.onerror = () => { clearTimeout(t); rej(new Error('clip')); }; v.src = url; });
    const out: Frame[] = [];
    for (const t of momentsOf(v.duration)) { await new Promise<void>((res) => { const e = setTimeout(res, 4000); v.onseeked = () => { clearTimeout(e); res(); }; v.currentTime = t; }); out.push({ t, data: jpeg(v, v.videoWidth, v.videoHeight), m: detailIn(v, v.videoWidth, v.videoHeight) }); }
    return out;
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

/** The files of a design with where the product is in each. `ask` posts the moments to the API (the salon's own route, or the station's). */
export async function withLooks<T extends { id: string; mediaType: string; blob: Blob; focus?: [number, number] | null }>(files: T[], known: readonly { id: string; look?: Look | null }[], ask: (id: string, frames: { t: number; data: string }[]) => Promise<Look>): Promise<(T & Aimed)[]> {
  const out: (T & Aimed)[] = [];
  for (const f of files) {
    let look = known.find((k) => k.id === f.id)?.look ?? null;
    let fr: Frame[] | null = null; const frames = async () => (fr ??= await framesOf(f.blob, f.mediaType === 'video').catch(() => []));
    if (look && !look.done) { const s = await frames(); if (s.length) look = await ask(f.id, s.map(({ t, data }) => ({ t, data }))).catch(() => look); }
    const a = aimedOf(look); out.push({ ...f, ...a, ...(a.subject || a.path ? {} : { guess: guessPath(await frames(), f.focus) }) });
  }
  return out;
}
