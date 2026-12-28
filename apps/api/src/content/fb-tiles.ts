/**
 * rt716 → rt719 — FACEBOOK CUTS THE PICTURES OF A GRID, AND NOT ALWAYS THE SAME WAY.
 *
 * Measured on one Page, one day (28/12/2026): a post of three photos was shown once with tiles of 2:3, 2:3, 2:3 and
 * once with 1:2, 1:1, 1:1. The published measurements disagree in just the same two ways. So no shape of picture is
 * safe in a three-photo post. What every measurement agrees on is FOUR SQUARE pictures: four equal squares. That is
 * what a designed post is sent as (AutopilotService.facebookAlbum), laid out anew on a square page.
 *
 * This file holds the small tools for it: reading a stored picture, telling whether it still shows a given photo, and
 * squaring a finished cover that cannot be laid out again (a designer's uploaded artwork) by carrying its background
 * on past its edges: exactly where a colour or a frame runs to the edge, as a soft reflection where it is a photo,
 * and never repeating a word.
 *
 * Pure maths on pixels; the canvas is handed in.
 */

export type Tile = { w: number; h: number };
export const SQUARE: Tile = { w: 1, h: 1 };
/** More than this much of new background and it is no longer the same picture: it goes whole onto a soft copy of itself instead. */
export const MAX_STRETCH = 1.34;
export interface Fit { w: number; h: number; dx: number; dy: number; how: 'same' | 'extend' | 'whole' }

/** The canvas a w×h picture needs to have the tile's shape with nothing cut, and where on it the picture sits. Pure. */
export function fitTile(w: number, h: number, t: Tile): Fit {
  const want = t.w / t.h; const have = w / h;
  if (Math.abs(have / want - 1) < 0.012) return { w, h, dx: 0, dy: 0, how: 'same' };
  const W = have > want ? w : Math.round(h * want); const H = have > want ? Math.round(w / want) : h;
  const more = Math.max(W / w, H / h);
  return { w: W, h: H, dx: Math.round((W - w) / 2), dy: Math.round((H - h) / 2), how: more <= MAX_STRETCH ? 'extend' : 'whole' };
}

/** How deep into the picture a column must run straight to be carried on exactly. */
const LOOK = 48;

/** One blur of an RGB plane set (n × deep), the edges held. Box, twice, which reads as a soft lens blur. */
function soften(src: Float32Array, n: number, deep: number, r: number): Float32Array {
  let a = src;
  for (let pass = 0; pass < 2; pass += 1) {
    const h = new Float32Array(a.length); const v = new Float32Array(a.length); const k = 2 * r + 1;
    for (let c = 0; c < 3; c += 1) {
      for (let y = 0; y < deep; y += 1) {
        const o = (y * n) * 3 + c; let sum = 0;
        for (let q = -r; q <= r; q += 1) sum += a[o + Math.min(n - 1, Math.max(0, q)) * 3];
        for (let x = 0; x < n; x += 1) { h[o + x * 3] = sum / k; sum += a[o + Math.min(n - 1, x + r + 1) * 3] - a[o + Math.max(0, x - r) * 3]; }
      }
      for (let x = 0; x < n; x += 1) {
        const o = x * 3 + c; const w = n * 3; let sum = 0;
        for (let q = -r; q <= r; q += 1) sum += h[o + Math.min(deep - 1, Math.max(0, q)) * w];
        for (let y = 0; y < deep; y += 1) { v[o + y * w] = sum / k; sum += h[o + Math.min(deep - 1, y + r + 1) * w] - h[o + Math.max(0, y - r) * w]; }
      }
    }
    a = v;
  }
  return a;
}

/** Is this row crossed by many sharp light-to-dark steps, as a row of lettering is? */
function hardRow(strip: Uint8ClampedArray, n: number, y: number): boolean {
  let hard = 0; const lum = (i: number) => strip[i] * 0.299 + strip[i + 1] * 0.587 + strip[i + 2] * 0.114;
  for (let x = 2; x < n; x += 1) { const i = (y * n + x) * 4; if (Math.abs(lum(i) - lum(i - 8)) > 70) hard += 1; }
  return hard > Math.max(10, n * 0.012);
}

/**
 * How many rows from the edge may be repeated beyond it. A row crossed by
 * many sharp light-to-dark steps is taken for words, and it stops before
 * them; where the edge is quiet ground it also stops before the first thing
 * standing on it (a frame's line, a strip of tape), so neither shows twice. Pure.
 */
export function clearDepth(strip: Uint8ClampedArray, n: number, deep: number): number {
  const lum = (i: number) => strip[i] * 0.299 + strip[i + 1] * 0.587 + strip[i + 2] * 0.114;
  let rough = 0; const calmRows = Math.min(6, deep);
  for (let y = 0; y < calmRows; y += 1) for (let x = 6; x < n; x += 3) if (Math.abs(lum((y * n + x) * 4) - lum((y * n + x - 6) * 4)) > 14) rough += 1;
  const quiet = rough < calmRows * (n / 3) * 0.04;
  for (let y = 0; y < deep; y += 1) {
    if (quiet && y + 3 < deep) {
      let step = 0; for (let x = 0; x < n; x += 1) if (Math.abs(lum(((y + 3) * n + x) * 4) - lum((y * n + x) * 4)) > 14) step += 1;
      if (step > n * 0.03) return Math.max(6, y);
    }
    if (hardRow(strip, n, y)) return Math.max(6, y - 6);
  }
  return deep;
}

/** What one edge of a picture looks like: its colours along the edge, and where it is a photo rather than a colour running straight in. */
function readEdge(strip: Uint8ClampedArray, n: number, deep: number): { edge: Float32Array; loose: Float32Array } {
  const rows = Math.min(3, deep); const look = Math.min(LOOK, deep);
  // the edge itself, averaged over a few rows so a speck of noise is not drawn out into a line
  const edge = new Float32Array(n * 3);
  for (let x = 0; x < n; x += 1) for (let c = 0; c < 3; c += 1) { let v = 0; for (let y = 0; y < rows; y += 1) v += strip[(y * n + x) * 4 + c]; edge[x * 3 + c] = v / rows; }
  // does the column run straight into the picture? A photo's quiet column among busy ones does not count as straight
  const raw = new Float32Array(n);
  for (let x = 0; x < n; x += 1) {
    let dev = 0; let seen = 0;
    for (let y = rows; y < look; y += 2) { const i = (y * n + x) * 4; dev += Math.abs(strip[i] - edge[x * 3]) + Math.abs(strip[i + 1] - edge[x * 3 + 1]) + Math.abs(strip[i + 2] - edge[x * 3 + 2]); seen += 3; }
    raw[x] = seen ? dev / seen : 0;
  }
  const near = 14; const step = new Float32Array(n);
  for (let x = 0; x < n; x += 1) { let busy = 0; let all = 0; for (let q = Math.max(0, x - near); q <= Math.min(n - 1, x + near); q += 1) { all += 1; if (raw[q] > 1.5) busy += 1; } step[x] = busy / all > 0.35 ? 1 : 0; }
  const loose = new Float32Array(n); // 0 = straight, 1 = a photo, eased between the two
  for (let x = 0; x < n; x += 1) { let v = 0; let all = 0; for (let q = Math.max(0, x - 6); q <= Math.min(n - 1, x + 6); q += 1) { v += step[q]; all += 1; } loose[x] = v / all; }
  return { edge, loose };
}

/**
 * How much is going on along an edge: near 0 for a colour, paper, a wall or a
 * dark cloth; high where a hand or a dish is cut by it. Going on past a quiet
 * edge cannot be seen, going on past a busy one can. Pure.
 */
export function edgeCost(strip: Uint8ClampedArray, n: number, deep: number): number {
  const { edge, loose } = readEdge(strip, n, deep); const at = new Float32Array(n * 3); const r = 5;
  for (let x = 0; x < n; x += 1) for (let c = 0; c < 3; c += 1) { let v = 0; let k = 0; for (let q = Math.max(0, x - r); q <= Math.min(n - 1, x + r); q += 1) { v += edge[q * 3 + c]; k += 1; } at[x * 3 + c] = v / k; }
  let sum = 0;
  for (let x = 12; x < n; x += 1) sum += loose[x] * Math.min(120, Math.abs(at[x * 3] - at[(x - 12) * 3]) + Math.abs(at[x * 3 + 1] - at[(x - 12) * 3 + 1]) + Math.abs(at[x * 3 + 2] - at[(x - 12) * 3 + 2]));
  return sum / n;
}
/** Of the new background, the share that goes before the picture (above it, or left of it): half and half when both edges are quiet, otherwise mostly to the quieter one. Pure. */
export function shareOf(before: number, after: number): number {
  const a = Math.max(0, before - QUIET); const b = Math.max(0, after - QUIET);
  if (a + b < 1) return 0.5;
  return Math.min(1, Math.max(0, 0.5 + 0.75 * ((b - a) / (a + b))));
}
const QUIET = 5;

/**
 * The band that carries a picture on past one edge. `strip` is RGBA, `n`
 * pixels along the edge and `deep` pixels into the picture, row 0 being the
 * edge itself. Returns RGBA, `n` × `pad`, row 0 again touching the picture.
 */
export function carryOn(strip: Uint8ClampedArray, n: number, deep: number, pad: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n * pad * 4); const { edge, loose } = readEdge(strip, n, deep);
  // neighbours of the same colour are evened out, so the faint noise of a flat colour is not drawn out into threads
  const even = new Float32Array(n * 3);
  for (let x = 0; x < n; x += 1) {
    let a = 0; let b = 0; let c = 0; let k = 0;
    for (let q = Math.max(0, x - 24); q <= Math.min(n - 1, x + 24); q += 1) {
      if (Math.abs(edge[q * 3] - edge[x * 3]) + Math.abs(edge[q * 3 + 1] - edge[x * 3 + 1]) + Math.abs(edge[q * 3 + 2] - edge[x * 3 + 2]) > 24) continue;
      a += edge[q * 3]; b += edge[q * 3 + 1]; c += edge[q * 3 + 2]; k += 1;
    }
    even[x * 3] = a / k; even[x * 3 + 1] = b / k; even[x * 3 + 2] = c / k;
  }
  // a photo goes on as its own reflection, out of focus the farther it gets
  const some = loose.some((v) => v > 0); const free = Math.min(deep, 64, clearDepth(strip, n, deep));
  const base = new Float32Array(n * free * 3);
  if (some) for (let i = 0, j = 0; i < n * free * 4; i += 4, j += 3) { base[j] = strip[i]; base[j + 1] = strip[i + 1]; base[j + 2] = strip[i + 2]; }
  const near1 = Math.max(2, Math.round(n * 0.006)); const far1 = Math.max(4, Math.round(n * 0.026));
  const levels = some ? [base, soften(base, n, free, near1), soften(base, n, free, far1)] : [];
  let seed = 7;
  for (let y = 0; y < pad; y += 1) {
    const t = Math.min(1, (y + 1) / Math.min(pad, 150)); const span = 2 * free; const m = y % span; const from = m < free ? m : span - 1 - m;
    const u = t < 0.3 ? t / 0.3 : (t - 0.3) / 0.7; const [la, lb] = t < 0.3 ? [levels[0], levels[1]] : [levels[1], levels[2]];
    for (let x = 0; x < n; x += 1) {
      const i = (y * n + x) * 4; const k = loose[x]; const j = (from * n + x) * 3;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff; const grain = k * t * (((seed >> 16) % 7) - 3) * 0.7;
      for (let c = 0; c < 3; c += 1) { const e = even[x * 3 + c]; out[i + c] = k ? e * (1 - k) + (la[j + c] * (1 - u) + lb[j + c] * u) * k + grain : e; }
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * rt721: per scanned row of an RGBA picture, the most strokes of one even ink standing close together, each with a
 * sharp edge either side. Lettering has many, row after row; a nail, a dish or a room has none or a few. Pure.
 */
export function inkRows(px: Uint8ClampedArray, w: number, h: number): number[] {
  const L = new Float32Array(w * h); for (let i = 0; i < w * h; i += 1) L[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
  const rows: number[] = []; const win = Math.round(w * 0.3);
  for (let y = 0; y < h; y += 2) {
    const o = y * w; const runs: [number, number][][] = [[], []]; let last: { x: number; s: number } | null = null;
    for (let x = 3; x < w; x += 1) {
      const d = L[o + x] - L[o + x - 2]; const size = Math.abs(d);
      if (size < 55 || size < Math.abs(L[o + x - 1] - L[o + x - 3]) || (x + 1 < w && Math.abs(L[o + x + 1] - L[o + x - 1]) > size)) continue;
      const s = d > 0 ? 1 : -1;
      if (last && last.s !== s && x - last.x >= 2 && x - last.x <= w * 0.09) {
        const a = last.x + 1; let lo = 255; let hi = 0; let sum = 0; let k = 0;
        for (let q = a; q <= Math.max(a, x - 3); q += 1) { const v = L[o + q]; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; k += 1; }
        if (hi - lo < 34) runs[last.s > 0 ? 0 : 1].push([a, sum / k]);
      }
      last = { x, s };
    }
    let best = 0;
    for (const r of runs) for (let i = 0; i < r.length; i += 1) { let c = 0; for (let j = i; j < r.length && r[j][0] - r[i][0] < win; j += 1) if (Math.abs(r[j][1] - r[i][1]) < 22) c += 1; best = Math.max(best, c); }
    rows.push(best);
  }
  return rows;
}
/** Do those rows make a line of words? Five strokes or more, over a dozen pixels of height (one row may miss). Pure. */
export function readsAsWords(rows: readonly number[]): boolean {
  let run = 0; let miss = 0;
  for (const v of rows) { if (v >= 5) { run += 1; miss = 0; if (run >= 6) return true; } else { miss += 1; if (miss > 1) run = 0; } }
  return false;
}

/** A stored picture's bytes, or null: https only, an image, at most 15 MB. */
export async function fetchPicture(url: string): Promise<Buffer | null> {
  if (!/^https:\/\//i.test(url)) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  const type = String(res.headers.get('content-type') ?? '').toLowerCase(); const len = Number(res.headers.get('content-length') ?? 0);
  if (!res.ok || !type.startsWith('image/') || len > 15_000_000) { void res.body?.cancel().catch(() => undefined); return null; }
  const b = Buffer.from(await res.arrayBuffer()); return b.length && b.length <= 15_000_000 ? b : null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What is needed of a canvas library: @napi-rs/canvas on the server. */
export interface CanvasLib { createCanvas(w: number, h: number): any; loadImage(b: Buffer): Promise<any> }

/**
 * One picture, given the tile's shape, as a JPEG; null when it already has it.
 * The result is no larger than Facebook keeps (2048 on the long side).
 */
export async function toTile(lib: CanvasLib, picture: Buffer | any, t: Tile, o: { /** a laid-out cover keeps its balance: neither side gets quite all of the room */ balanced?: boolean } = {}): Promise<Buffer | null> {
  const img = Buffer.isBuffer(picture) ? await lib.loadImage(picture) : picture;
  const k = Math.min(1, 1620 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)); const h = Math.max(1, Math.round(img.height * k));
  const f = fitTile(w, h, t); if (f.how === 'same') return null;
  const c = lib.createCanvas(f.w, f.h); const ctx = c.getContext('2d');
  if (f.how === 'whole') {
    const z = Math.max(f.w / w, f.h / h) * 1.2;
    ctx.save(); ctx.filter = 'blur(36px) brightness(0.6) saturate(1.1)'; ctx.drawImage(img, (f.w - w * z) / 2, (f.h - h * z) / 2, w * z, h * z); ctx.restore();
    ctx.drawImage(img, f.dx, f.dy, w, h);
    return c.toBuffer('image/jpeg', 92) as Buffer;
  }
  const deep = Math.min(Math.max(LOOK, f.dy || f.dx), f.dy ? h : w);
  // which way to go on: read both edges off the picture alone, then set it where the quieter one gets the room
  const one = lib.createCanvas(w, h); const oc = one.getContext('2d'); oc.fillStyle = '#ffffff'; oc.fillRect(0, 0, w, h); oc.drawImage(img, 0, 0, w, h);
  const take = (read: (i: number, d: number) => [number, number], n: number, src: any) => { const strip = new Uint8ClampedArray(n * deep * 4); for (let d = 0; d < deep; d += 1) for (let i = 0; i < n; i += 1) { const [x, y] = read(i, d); const q = (y * src.width + x) * 4; const o = (d * n + i) * 4; strip[o] = src.data[q]; strip[o + 1] = src.data[q + 1]; strip[o + 2] = src.data[q + 2]; strip[o + 3] = 255; } return strip; };
  const upright = f.dy > 0; const n = upright ? w : h; const total = upright ? f.h - h : f.w - w;
  const A = take(upright ? (i, d) => [i, d] : (i, d) => [d, i], n, upright ? oc.getImageData(0, 0, w, deep) : oc.getImageData(0, 0, deep, h));
  const B = take(upright ? (i, d) => [i, deep - 1 - d] : (i, d) => [deep - 1 - d, i], n, upright ? oc.getImageData(0, h - deep, w, deep) : oc.getImageData(w - deep, 0, deep, h));
  const costs = [edgeCost(A, n, deep), edgeCost(B, n, deep)];
  const share = shareOf(costs[0], costs[1]);
  const first = Math.round(total * (o.balanced ? Math.min(0.88, Math.max(0.12, share)) : share)); const last = total - first;
  ctx.drawImage(one, upright ? 0 : first, upright ? first : 0);
  const lay = (strip: Uint8ClampedArray, pad: number, x0: number, y0: number, write: (i: number, d: number) => [number, number]) => {
    if (pad < 1) return;
    const band = carryOn(strip, n, deep, pad); const dst = ctx.createImageData(upright ? n : pad, upright ? pad : n);
    for (let d = 0; d < pad; d += 1) for (let i = 0; i < n; i += 1) { const [x, y] = write(i, d); const q = (d * n + i) * 4; const o = (y * dst.width + x) * 4; dst.data[o] = band[q]; dst.data[o + 1] = band[q + 1]; dst.data[o + 2] = band[q + 2]; dst.data[o + 3] = 255; }
    ctx.putImageData(dst, x0, y0);
  };
  lay(A, first, 0, 0, upright ? (i, d) => [i, first - 1 - d] : (i, d) => [first - 1 - d, i]);
  lay(B, last, upright ? 0 : first + w, upright ? first + h : 0, upright ? (i, d) => [i, d] : (i, d) => [d, i]);
  return c.toBuffer('image/jpeg', 92) as Buffer;
}

/** rt721: is there lettering on this picture? A picture with words may not be cut; a plain photo may. */
export async function hasWords(lib: CanvasLib, picture: Buffer): Promise<boolean> {
  const img = await lib.loadImage(picture); const w = 720; const h = Math.max(1, Math.min(2400, Math.round((img.height * w) / img.width)));
  const c = lib.createCanvas(w, h); const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
  return readsAsWords(inkRows(x.getImageData(0, 0, w, h).data, w, h));
}
/** rt721: a picture a little taller than 4:5 brought to 4:5, whole, its background carried on at the sides. Null: it is not taller, or so tall that it would stand small in the middle. */
export async function shorten(lib: CanvasLib, picture: Buffer): Promise<Buffer | null> {
  const img = await lib.loadImage(picture); const more = img.height / img.width / 1.25;
  return more > 1.012 && more <= MAX_STRETCH ? toTile(lib, img, { w: 4, h: 5 }, { balanced: true }) : null;
}
/** rt721: a plain photo as a square, cut around its middle; `zoom` over 1 comes in closer. One so long that a square would lose a good part of it goes on whole. */
export async function cutSquare(lib: CanvasLib, photo: Buffer, zoom = 1): Promise<Buffer> {
  const img = await lib.loadImage(photo); const long = Math.max(img.width, img.height) / Math.min(img.width, img.height);
  if (long > MAX_STRETCH && zoom <= 1) return (await toTile(lib, img, SQUARE, { balanced: true })) ?? photo;
  const side = Math.min(img.width, img.height) / zoom; const c = lib.createCanvas(1080, 1080);
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 1080, 1080);
  return c.toBuffer('image/jpeg', 92) as Buffer;
}

/** Do two pictures show the same thing? Compared as a few hundred greys, so a re-saved or slightly corrected copy still matches. */
export async function samePicture(lib: CanvasLib, a: Buffer, b: Buffer): Promise<boolean> {
  const grey = async (p: Buffer) => { const c = lib.createCanvas(16, 20); const x = c.getContext('2d'); x.drawImage(await lib.loadImage(p), 0, 0, 16, 20); const d = x.getImageData(0, 0, 16, 20).data; return Array.from({ length: 320 }, (_, i) => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114); };
  const [p, q] = [await grey(a), await grey(b)]; const mean = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length; const [mp, mq] = [mean(p), mean(q)];
  return p.reduce((s, v, i) => s + Math.abs(v - mp - (q[i] - mq)), 0) / 320 < 14;
}
/* eslint-enable */
