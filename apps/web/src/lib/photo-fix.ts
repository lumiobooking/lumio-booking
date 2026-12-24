/**
 * rt596 — THE PHOTO, PUT RIGHT BEFORE IT IS DESIGNED.
 *
 * A shop's phone photo comes in as it was shot: a little dark, a little
 * yellow under the shop's lamps, a shelf line two degrees off level. An editor
 * fixes those three things before laying a design over the picture, and so
 * does this: levels, a colour cast, and a small tilt.
 *
 * Every step is conservative and does NOTHING to a photo that is already
 * fine — a correction that is not needed is a change for the worse. The limits
 * are deliberate: no more than a ±7 % pull on a colour, no more than 5° of
 * turn, and a turn only when the picture's own straight lines agree on it.
 *
 * The measuring is pure (tested); the canvas part only applies it.
 */

export interface Fix {
  /** levels: the value that becomes black and the one that becomes white (0–255) */
  black: number; white: number;
  /** below 1 brightens the middle, above 1 darkens it */
  gamma: number;
  /** per-channel multiplier that takes a colour cast off */
  gain: [number, number, number];
  /** degrees to turn the picture so its lines sit level (0 = leave) */
  turn: number;
}
export const NO_FIX: Fix = { black: 0, white: 255, gamma: 1, gain: [1, 1, 1], turn: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const luma = (r: number, g: number, b: number) => (r * 299 + g * 587 + b * 114) / 1000;

function percentile(hist: Uint32Array, total: number, p: number): number {
  const want = total * p; let acc = 0;
  for (let i = 0; i < hist.length; i += 1) { acc += hist[i]; if (acc >= want) return i; }
  return hist.length - 1;
}

/**
 * Levels and the middle tone, from the picture's own brightness spread. A
 * flat photo (nothing near black, nothing near white) is stretched a little;
 * a dark one has its middle lifted. A bright one is never darkened. Pure.
 */
export function toneFix(rgba: Uint8ClampedArray): { black: number; white: number; gamma: number } {
  const hist = new Uint32Array(256); let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) { hist[Math.round(luma(rgba[i], rgba[i + 1], rgba[i + 2]))] += 1; n += 1; }
  if (!n) return { black: 0, white: 255, gamma: 1 };
  const lo = percentile(hist, n, 0.005); const hi = percentile(hist, n, 0.995); const mid = percentile(hist, n, 0.5);
  // A picture that already reaches near both ends keeps its levels. A soft,
  // lifted look is narrowed only a little — it is often how the photo was meant.
  const black = lo > 24 ? Math.min(32, Math.round(lo * 0.7)) : 0;
  const white = hi < 222 ? Math.max(214, Math.round(hi + (255 - hi) * 0.25)) : 255;
  const m = clamp((mid - black) / Math.max(1, white - black), 0.02, 0.98);
  // Only a dark picture has its middle lifted (60 % of the way to a natural
  // 0.42). A bright, airy one is left as shot: that is a look, not a fault.
  let gamma = 1;
  if (m < 0.27) gamma = clamp(1 + 0.6 * (Math.log(0.42) / Math.log(m) - 1), 0.8, 1);
  return { black, white, gamma: Math.round(gamma * 1000) / 1000 };
}

/**
 * The colour cast, read off the brightest things in the picture — a plate, a
 * wall, a towel, a highlight — which should be close to white. Only a visible
 * cast is corrected, half-way, and never by more than 7 % a channel. When the
 * brightest things are plainly a coloured object (a yellow wall, a red sign)
 * nothing is touched. Pure.
 */
export function castFix(rgba: Uint8ClampedArray): [number, number, number] {
  const hist = new Uint32Array(256); let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) { hist[Math.round(luma(rgba[i], rgba[i + 1], rgba[i + 2]))] += 1; n += 1; }
  if (n < 64) return [1, 1, 1];
  const cut = Math.max(120, percentile(hist, n, 0.95));
  let r = 0; let g = 0; let b = 0; let k = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const R = rgba[i]; const G = rgba[i + 1]; const B = rgba[i + 2];
    if (luma(R, G, B) < cut || Math.max(R, G, B) >= 252) continue;   // blown pixels say nothing about colour
    r += R; g += G; b += B; k += 1;
  }
  if (k < n * 0.01) return [1, 1, 1];
  r /= k; g /= k; b /= k;
  const hiC = Math.max(r, g, b); const loC = Math.min(r, g, b);
  const sat = hiC ? (hiC - loC) / hiC : 0;
  if (sat < 0.07 || sat > 0.22) return [1, 1, 1];                     // no cast to speak of, or a coloured thing (skin, wood, a wall)
  const grey = (r + g + b) / 3;
  const half = (c: number) => Math.round(clamp(1 + 0.5 * (grey / Math.max(1, c) - 1), 0.93, 1.07) * 1000) / 1000;
  const out: [number, number, number] = [half(r), half(g), half(b)];
  // a pull too small to see is not worth re-saving the picture for
  return out.every((v) => Math.abs(v - 1) < 0.03) ? [1, 1, 1] : out;
}

/**
 * How far the picture's straight lines sit off level, in degrees (positive =
 * the picture leans clockwise), or 0 when there is nothing sure to go on.
 *
 * Shelves, counters, door frames and table edges make many edges that all
 * point the same way. Their direction is read from the brightness gradient;
 * a turn is proposed only when a good share of the strong edges agree on one
 * angle within ±6° of level — standing at least 2.5× clear of the picture's
 * other edges — and that angle is at least 1.2° off. A hand, a
 * bowl or a face has no such lines and is left alone. `gray` is w×h. Pure.
 */
export function tiltOf(gray: Uint8ClampedArray | Uint8Array, w: number, h: number): number {
  if (w < 24 || h < 24) return 0;
  const BIN = 0.5; const SPAN = 10; const nb = Math.round((SPAN * 2) / BIN) + 1;
  const mags: number[] = []; const devs: number[] = [];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const gx = gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1];
      const gy = gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1];
      const m = Math.hypot(gx, gy);
      if (m < 60) continue;
      // the edge's own direction, folded so level and plumb lines both read 0
      let d = (Math.atan2(gy, gx) * 180) / Math.PI;
      d = ((d % 90) + 90) % 90; if (d > 45) d -= 90;
      mags.push(m); devs.push(d);
    }
  }
  if (mags.length < (w * h) * 0.01) return 0;
  // only the strong edges vote
  const sorted = [...mags].sort((a, b) => a - b); const floor = sorted[Math.floor(sorted.length * 0.6)];
  const hist = new Float64Array(nb); let all = 0;
  for (let k = 0; k < mags.length; k += 1) {
    if (mags[k] < floor) continue;
    all += mags[k];
    if (Math.abs(devs[k]) <= SPAN) hist[Math.round((devs[k] + SPAN) / BIN)] += mags[k];
  }
  if (!all) return 0;
  const at = (i: number) => (i < 0 || i >= nb ? 0 : hist[i]);
  const win = (i: number) => at(i - 2) + at(i - 1) + at(i) + at(i + 1) + at(i + 2);   // 2.5° wide
  let best = 0; let bestW = 0;
  for (let i = 2; i < nb - 2; i += 1) { const v = win(i); if (v > bestW) { bestW = v; best = i; } }
  // what a picture with no lines at all would put in such a window
  const flat = [...hist].sort((x, y) => x - y)[Math.floor(nb / 2)] * 5;
  // the peak's own centre of mass, to a finer step than the bins
  let num = 0; let den = 0;
  for (let i = best - 3; i <= best + 3; i += 1) { num += at(i) * (i * BIN - SPAN); den += at(i); }
  const deg = den ? num / den : 0;
  const level = win(Math.round(SPAN / BIN));
  // the lines stand well clear of the rest, are plainly off level, and no set of level lines rivals them
  if (bestW < flat * 2.5 || bestW / all < 0.08 || Math.abs(deg) < 1.2 || Math.abs(deg) > 6 || level > bestW * 0.75) return 0;
  return Math.round(clamp(deg, -5, 5) * 10) / 10;
}

/** The whole reading of one picture. `rgba` and `w×h` are a small copy (≈ 256 px on the long side). Pure. */
export function readFix(rgba: Uint8ClampedArray, w: number, h: number): Fix {
  const tone = toneFix(rgba);
  const gain = castFix(rgba);
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < gray.length; i += 1) gray[i] = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  return { ...tone, gain, turn: tiltOf(gray, w, h) };
}

/** Does this fix change anything? Pure. */
export function isNoFix(f: Fix): boolean {
  return f.black === 0 && f.white === 255 && f.gamma === 1 && f.turn === 0 && f.gain.every((g) => g === 1);
}

/** The three look-up tables (r, g, b) that apply the cast, the levels and the middle tone in one pass. Pure. */
export function fixTables(f: Fix): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] {
  const span = Math.max(1, f.white - f.black);
  const one = (gain: number) => {
    const t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v += 1) t[v] = Math.round(255 * clamp((v * gain - f.black) / span, 0, 1) ** f.gamma);
    return t;
  };
  return [one(f.gain[0]), one(f.gain[1]), one(f.gain[2])];
}

/**
 * After a turn of `deg`, how much of a w×h picture is left as an upright
 * rectangle of the same shape — the scale (≤ 1) of the largest one that fits
 * inside the turned picture. Pure.
 */
export function keptAfterTurn(w: number, h: number, deg: number): number {
  const a = Math.abs((deg * Math.PI) / 180);
  if (!a || !w || !h) return 1;
  const long = Math.max(w, h); const short = Math.min(w, h);
  return 1 / (Math.cos(a) + (long / short) * Math.sin(a));
}

// ------------------------------------------------------------------ canvas (browser only)

const LONG_MAX = 2400;

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}

/**
 * The photo, put right: read, then corrected on a canvas no longer than 2400 px.
 * A photo that needs nothing comes back as it was (the same Blob), so a good
 * picture is never re-compressed for no reason. Any failure also returns the
 * original — a fix must never be why a post has no picture.
 */
export async function fixPhoto(photo: Blob): Promise<{ blob: Blob; fix: Fix }> {
  const url = URL.createObjectURL(photo);
  try {
    const img = await loadImg(url);
    const sw = img.naturalWidth; const sh = img.naturalHeight;
    if (!sw || !sh) return { blob: photo, fix: NO_FIX };
    const k = 256 / Math.max(sw, sh);
    const small = document.createElement('canvas'); small.width = Math.max(24, Math.round(sw * k)); small.height = Math.max(24, Math.round(sh * k));
    const sctx = small.getContext('2d', { willReadFrequently: true })!;
    sctx.drawImage(img, 0, 0, small.width, small.height);
    const fix = readFix(sctx.getImageData(0, 0, small.width, small.height).data, small.width, small.height);
    if (isNoFix(fix)) return { blob: photo, fix };
    const r = Math.min(1, LONG_MAX / Math.max(sw, sh));
    const keep = keptAfterTurn(sw, sh, fix.turn);
    const c = document.createElement('canvas'); c.width = Math.round(sw * r * keep); c.height = Math.round(sh * r * keep);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(c.width / 2, c.height / 2); ctx.rotate((-fix.turn * Math.PI) / 180);
    ctx.drawImage(img, (-sw * r) / 2, (-sh * r) / 2, sw * r, sh * r);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fix.black !== 0 || fix.white !== 255 || fix.gamma !== 1 || fix.gain.some((g) => g !== 1)) {
      const [tr, tg, tb] = fixTables(fix);
      const d = ctx.getImageData(0, 0, c.width, c.height); const p = d.data;
      for (let i = 0; i + 3 < p.length; i += 4) { p[i] = tr[p[i]]; p[i + 1] = tg[p[i + 1]]; p[i + 2] = tb[p[i + 2]]; }
      ctx.putImageData(d, 0, 0);
    }
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', 0.95));
    return { blob, fix };
  } catch {
    return { blob: photo, fix: NO_FIX };
  } finally { URL.revokeObjectURL(url); }
}
