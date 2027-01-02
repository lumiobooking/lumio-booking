/**
 * rt767 — THE WORK IS NEVER UNDER THE WORDS.
 *
 * The CEO (02/01/2027): "tất cả video và hình thiết kế không được che nội dung chính, sản phẩm chính; những kính lúp zoom
 * cũng phải zoom đúng sản phẩm". Until now only a post's first photo was framed on its subject, by one point, and nobody
 * looked at what the look then laid on top of it.
 *
 * Here a look is asked what it covers, by drawing it: once with a photo window filled black, once white. Wherever the two
 * drawings differ the photo is really seen — through type, tape, torn paper, whatever the look is made of. Then the photo
 * is slid and brought closer until the work lies in what is seen. The same measure says how much of the work a look shows
 * (`share`, 0–1), so the API can leave out a look that would hide it.
 */
import type { Pic } from './design-compose';

type Ctx = CanvasRenderingContext2D; type Can = HTMLCanvasElement;
export type Box4 = readonly [number, number, number, number];
/** Where the product is in a picture, 0–1 from the top left: its box, the place where it is seen best, and the small squares it was found in. */
export interface Subject { box: Box4; best: readonly [number, number]; spots?: readonly (readonly [number, number])[] }
/** A photo window of a look, in page units; (x, y, w, h) is the part the photo is seen in. */
export interface PhotoWin { at: number; i: number; x: number; y: number; w: number; h: number; rot: number; zoom: number }
/** Where the whole photo is laid, from the window's own top left, in page units. */
export interface Laid { x: number; y: number; w: number; h: number }
export interface Clear { views: Record<number, Laid>; /** how much of the work the look shows */ share: number }

const ok01 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
/** A subject as it was stored, made safe; null when there is none. Pure. */
export function cleanSubject(v: unknown): Subject | null {
  const o = (v && typeof v === 'object' ? v : {}) as { box?: unknown; best?: unknown; spots?: unknown }; const b = o.box;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(ok01) || b[2] - b[0] < 0.03 || b[3] - b[1] < 0.03) return null;
  const p = Array.isArray(o.best) && o.best.length === 2 && o.best.every(ok01) ? [o.best[0], o.best[1]] as const : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] as const;
  const spots = (Array.isArray(o.spots) ? o.spots : []).filter((s): s is [number, number] => Array.isArray(s) && s.length === 2 && s.every(ok01)).slice(0, 40);
  return { box: [b[0], b[1], b[2], b[3]], best: p, ...(spots.length ? { spots } : {}) };
}

/** The photo windows of a look (a blurred ground is none). `at` is the layer's place in the list. Pure. */
export function windowsIn(layers: readonly unknown[], photos: number): PhotoWin[] {
  return (layers as Record<string, number | string | boolean | undefined>[]).flatMap((l, at): PhotoWin[] => {
    if (l.k !== 'photo' || l.blur) return []; const x = Number(l.x); const y = Number(l.y); const w = Number(l.w); const h = Number(l.h); const i = photos ? Number(l.i ?? 0) % photos : 0;
    const m = l.polaroid ? w * 0.055 : 0; return [{ at, i, x: x + m, y: y + m, w: w - 2 * m, h: l.polaroid ? h - m - w * 0.2 : h, rot: Number(l.rot ?? 0), zoom: Number(l.zoom ?? 1) }];
  });
}

/** How much there is to see in each small square of a picture (edges and colour changes), `cols` across. Pure: from its pixels. */
export interface Detail { cols: number; rows: number; v: Float32Array }
export function detailOf(d: ArrayLike<number>, cols: number, rows: number): Detail {
  const v = new Float32Array(cols * rows); const at = (x: number, y: number) => (y * cols + x) * 4;
  for (let y = 0; y < rows; y += 1) for (let x = 0; x < cols; x += 1) { let n = 0; for (const [a, b] of [[x + 1, y], [x, y + 1]]) if (a < cols && b < rows) { const p = at(x, y); const q = at(a, b); n += Math.abs(d[p] - d[q]) + Math.abs(d[p + 1] - d[q + 1]) + Math.abs(d[p + 2] - d[q + 2]); } v[y * cols + x] = n; }
  return { cols, rows, v };
}
/** Below this part of the liveliest crop of the same size, a crop counts as empty. */
export const EMPTY = 0.5;
/**
 * rt768 — no window is left on an empty part of its photo (the CEO, 02/01/2027: a set of three whose third print showed only
 * blurred skin). For a photo whose product is not known: the crop stays where it was, unless there is next to nothing in it
 * while the same photo has plenty to show elsewhere; then it goes there. `r` is the whole photo laid in a w×h window. Pure.
 */
export function liven(r: { x: number; y: number; dw: number; dh: number }, w: number, h: number, m: Detail | null): { x: number; y: number; dw: number; dh: number } {
  if (!m) return r; const sx = Math.max(0, r.dw - w); const sy = Math.max(0, r.dh - h); if (sx + sy < 1) return r;
  // the middle of the window counts double: what matters stands there, not on the rim
  const rich = (ox: number, oy: number) => { let n = 0; let k = 0; for (let j = 0; j < 12; j += 1) for (let i = 0; i < 12; i += 1) { const a = Math.min(m.cols - 1, Math.floor(((ox + ((i + 0.5) / 12) * w) / r.dw) * m.cols)); const b = Math.min(m.rows - 1, Math.floor(((oy + ((j + 0.5) / 12) * h) / r.dh) * m.rows)); const g = i > 2 && i < 9 && j > 2 && j < 9 ? 2 : 1; n += m.v[b * m.cols + a] * g; k += g; } return n / k; };
  const now = rich(-r.x, -r.y); let top = now; let to = r;
  for (let j = 0; j <= 8; j += 1) for (let i = 0; i <= 8; i += 1) { const ox = (sx * i) / 8; const oy = (sy * j) / 8; const v = rich(ox, oy); if (v > top + 1e-6) { top = v; to = { ...r, x: -ox, y: -oy }; } }
  return now < top * EMPTY ? to : r;
}

const N = 22;
/** What can be seen of a window, as N×N squares of it: 1 where (nearly) all of the square is. */
function seenIn(win: PhotoWin, a: Uint8ClampedArray, b: Uint8ClampedArray, W: number, H: number, s: number): Uint8Array {
  const out = new Uint8Array(N * N); const D = new Float32Array(N * N * 25).fill(-1); const cx = win.x + win.w / 2; const cy = win.y + win.h / 2; const r = (win.rot * Math.PI) / 180; const c = Math.cos(r); const d = Math.sin(r); const Q = 5;
  for (let v = 0; v < N; v += 1) for (let u = 0; u < N; u += 1) {
    for (let j = 0; j < Q; j += 1) for (let i = 0; i < Q; i += 1) {
      const lx = ((u + (i + 0.5) / Q) / N - 0.5) * win.w; const ly = ((v + (j + 0.5) / Q) / N - 0.5) * win.h; const X = Math.floor((cx + lx * c - ly * d) * s); const Y = Math.floor((cy + lx * d + ly * c) * s);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const m = (Y * W + X) * 4; D[(v * N + u) * 25 + j * Q + i] = Math.abs(a[m] - b[m]) + Math.abs(a[m + 1] - b[m + 1]) + Math.abs(a[m + 2] - b[m + 2]);
    }
  }
  // seen at all = at least half as plainly as this window shows its photo where nothing lies on it (some looks dim the whole photo)
  const plain = [...D].filter((v) => v > 60).sort((p, q) => q - p); const least = Math.max(60, (plain[Math.floor(plain.length * 0.15)] ?? 0) * 0.55);
  for (let k = 0; k < N * N; k += 1) { let n = 0; for (let i = 0; i < 25; i += 1) if (D[k * 25 + i] > least) n += 1; out[k] = n >= 21 ? 1 : 0; }
  // the space between two strokes of a letter is not where a nail is looked at: a square shut in on both sides counts as covered
  const shut = out.slice(); for (let v = 0; v < N; v += 1) for (let u = 1; u < N - 1; u += 1) { const k = v * N + u; if (out[k] && ((!out[k - 1] && !out[k + 1]) || (v && v < N - 1 && !out[k - N] && !out[k + N]))) shut[k] = 0; }
  return shut;
}

/** The points that stand for the work: the squares it was found in, or its box filled evenly. In a close-up window only what is round its best point. */
function massOf(t: Subject, close: boolean): (readonly [number, number])[] {
  const [x0, y0, x1, y1] = t.box; const bw = x1 - x0; const bh = y1 - y0;
  if (close) { const r = 0.055; const P: [number, number][] = []; for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) P.push([t.best[0] + i * r, t.best[1] + j * r]); return P; }
  const inside = (t.spots ?? []).filter(([a, b]) => a >= x0 - 0.06 && a <= x1 + 0.06 && b >= y0 - 0.06 && b <= y1 + 0.06);
  if (inside.length >= 3) return inside.flatMap(([a, b]) => [[a - 0.02, b - 0.02], [a + 0.02, b - 0.02], [a - 0.02, b + 0.02], [a + 0.02, b + 0.02]] as const);
  return Array.from({ length: 49 }, (_, k) => [x0 + bw * (0.08 + 0.14 * (k % 7)), y0 + bh * (0.08 + 0.14 * Math.floor(k / 7))] as const);
}

/** A window counts as a close-up from here on: it shows one nail, one dish, not the whole of the work. */
export const CLOSE_UP = 1.45;
/** The best place for a photo of pw×ph in a window, given what of the window is seen. Pure. */
export function placeIn(win: Pick<PhotoWin, 'w' | 'h' | 'zoom'>, seen: Uint8Array, pw: number, ph: number, t: Subject): { laid: Laid; share: number } {
  const close = win.zoom >= CLOSE_UP; const mass = massOf(t, close); const cover = Math.max(win.w / pw, win.h / ph); const want = close ? win.zoom : 1;
  const P = close ? t.best : [(t.box[0] + t.box[2]) / 2, (t.box[1] + t.box[3]) / 2] as const;
  let top: { laid: Laid; share: number; score: number } | null = null;
  for (const z of close ? [want, want * 1.2, want * 0.85] : [1, 1.1, 1.22, 1.36, 1.5]) {
    const w = pw * cover * z; const h = ph * cover * z; const sx = w - win.w; const sy = h - win.h;
    const own = (span: number, p: number, full: number, box: number) => Math.min(span, Math.max(0, p * full - box / 2));
    const X = [...new Set([own(sx, P[0], w, win.w), ...Array.from({ length: 9 }, (_, i) => (sx * i) / 8)])]; const Y = [...new Set([own(sy, P[1], h, win.h), ...Array.from({ length: 9 }, (_, i) => (sy * i) / 8)])];
    for (const ox of X) for (const oy of Y) {
      let n = 0; for (const [a, b] of mass) { const u = Math.floor(((a * w - ox) / win.w) * N); const v = Math.floor(((b * h - oy) / win.h) * N); if (u >= 0 && v >= 0 && u < N && v < N && seen[v * N + u]) n += 1; }
      const share = n / mass.length; const off = Math.hypot((P[0] * w - ox) / win.w - 0.5, (P[1] * h - oy) / win.h - 0.5);
      const score = share - off * 0.09 - Math.abs(z - want) * 0.06; if (!top || score > top.score + 1e-9) top = { laid: { x: -ox, y: -oy, w, h }, share, score };
    }
  }
  return { laid: top!.laid, share: top!.share };
}

/**
 * Where each photo of a look goes, and how much of the work is then seen. `paint` draws the look at page size × `s` with the
 * pictures it is given; only its photo windows may change between two calls. A photo with no subject known is left to the look.
 */
export function clearViews(layers: readonly unknown[], page: { w: number; h: number }, sizes: readonly { w: number; h: number }[], subjects: readonly (Subject | null | undefined)[], make: (w: number, h: number) => Can, paint: (ctx: Ctx, W: number, H: number, pics: Pic[]) => void): Clear {
  const wins = windowsIn(layers, sizes.length).filter((w) => subjects[w.i]); const views: Record<number, Laid> = {}; if (!wins.length) return { views, share: 1 };
  const s = 0.25; const W = Math.round(page.w * s); const H = Math.round(page.h * s);
  const flat = (c: string): Pic => { const k = make(8, 8); const q = k.getContext('2d')!; q.fillStyle = c; q.fillRect(0, 0, 8, 8); return { el: k as never, w: 8, h: 8 }; }; const grey = flat('#808080'); const black = flat('#000000'); const white = flat('#FFFFFF');
  const shot = (i: number, p: Pic) => { const c = make(W, H); const x = c.getContext('2d', { willReadFrequently: true }) as Ctx; paint(x, W, H, sizes.map((_, j) => (j === i ? p : grey))); return x.getImageData(0, 0, W, H).data; };
  const maps = new Map<number, [Uint8ClampedArray, Uint8ClampedArray]>(); let sum = 0; let all = 0; let main = 1; let area = 0;
  for (const w of wins) {
    const m = maps.get(w.i) ?? [shot(w.i, black), shot(w.i, white)] as [Uint8ClampedArray, Uint8ClampedArray]; maps.set(w.i, m);
    const r = placeIn(w, seenIn(w, m[0], m[1], W, H, s), sizes[w.i].w, sizes[w.i].h, subjects[w.i]!); views[w.at] = r.laid; const a = w.w * w.h; sum += r.share * a; all += a; if (a > area) { area = a; main = r.share; }
  }
  return { views, share: Math.min(main, sum / all + 0.1) };
}
