/**
 * rt767 — before a page draws a design, the files it is made from are looked at for where the product is: a photo whole, a
 * clip at a few of its moments (it moves, so one point will not do). The API keeps the answer on the file, so this is asked
 * once a file. Nothing here may stop a design: not answered → it is framed as it was before.
 */
import { cleanSubject, type Box4, type Subject } from './design-clear';

export interface Moment { t: number; box: Box4; best: readonly [number, number] }
export interface Look { done?: boolean; subject?: unknown; path?: unknown }
export interface Aimed { subject: Subject | null; path: Moment[] | null }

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

/** A clip's scores with the stretches where no product was seen held down, so the long look lands on the work. Pure. */
export function seenScores(scores: readonly number[], step: number, path: readonly Moment[] | null, duration: number): number[] {
  if (!path?.length) return [...scores]; const asked = momentsOf(duration);
  return scores.map((v, i) => { const t = i * step; const near = asked.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), asked[0] ?? 0); return path.some((p) => Math.abs(p.t - near) < 0.06) ? v : v * 0.15; });
}

const SIDE = 720;
function jpeg(src: CanvasImageSource, w: number, h: number): string { const k = Math.min(1, SIDE / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8); }
async function framesOf(blob: Blob, video: boolean): Promise<{ t: number; data: string }[]> {
  if (!video) { const b = await createImageBitmap(blob); try { return [{ t: 0, data: jpeg(b, b.width, b.height) }]; } finally { b.close(); } }
  const url = URL.createObjectURL(blob); const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    await new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error('clip')), 20_000); v.onloadeddata = () => { clearTimeout(t); res(); }; v.onerror = () => { clearTimeout(t); rej(new Error('clip')); }; v.src = url; });
    const out: { t: number; data: string }[] = [];
    for (const t of momentsOf(v.duration)) { await new Promise<void>((res) => { const e = setTimeout(res, 4000); v.onseeked = () => { clearTimeout(e); res(); }; v.currentTime = t; }); out.push({ t, data: jpeg(v, v.videoWidth, v.videoHeight) }); }
    return out;
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

/** The files of a design with where the product is in each. `ask` posts the moments to the API (the salon's own route, or the station's). */
export async function withLooks<T extends { id: string; mediaType: string; blob: Blob }>(files: T[], known: readonly { id: string; look?: Look | null }[], ask: (id: string, frames: { t: number; data: string }[]) => Promise<Look>): Promise<(T & Aimed)[]> {
  const out: (T & Aimed)[] = [];
  for (const f of files) {
    let look = known.find((k) => k.id === f.id)?.look ?? null;
    if (look && !look.done) look = await framesOf(f.blob, f.mediaType === 'video').then((fr) => ask(f.id, fr)).catch(() => look);
    out.push({ ...f, ...aimedOf(look) });
  }
  return out;
}
