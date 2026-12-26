/**
 * rt654 — THE SHOP'S MARK ON ITS PICTURES. The owner asked that a designed picture carry the shop's logo "một cách
 * thẩm mỹ và thật tinh tế", and chose the faint seal: the logo inside a thin ring, set in a corner of the photo, light
 * enough that the work stays the subject. One mark for every picture of a shop, so its customers come to know it.
 *
 * The seal is laid on the FINISHED picture, whatever drew it (a recipe, a composition, a designer's template), so
 * there is one way to mark a picture and not one per layout. It looks before it lands: of the four corners it takes
 * the first that is calm — top right, then top left, then the bottom ones — so it never sits on the headline, on an
 * occasion's ornament or on the busiest part of the work. Pure drawing; the same file runs in the browser and in
 * the API (content/design-server).
 */
export type Corner = 'tr' | 'tl' | 'br' | 'bl';
export interface SealPic { el: unknown; w: number; h: number }
type Ctx = CanvasRenderingContext2D;

/** The order corners are tried in: the owner's choice first. */
export const CORNERS: readonly Corner[] = ['tr', 'tl', 'br', 'bl'];
/**
 * A corner is "calm" when at most this share (in percent) of its neighbouring samples differ sharply. A share, not an
 * average: a small page number or a label in an otherwise flat corner barely moves an average, and the seal was
 * landing on top of it.
 */
export const CALM = 1.5;
/** A change in brightness this large between two neighbouring samples is an edge (lettering, a plate, an ornament). */
export const EDGE = 26;

/** Where the seal sits in a corner: its centre and diameter, in the picture's own units. Pure. */
export function sealBox(W: number, H: number, corner: Corner, scale = 1): { cx: number; cy: number; d: number } {
  const d = Math.round(Math.min(W, H) * 0.2 * scale); const m = Math.round(Math.min(W, H) * 0.055);
  return { cx: corner === 'tr' || corner === 'br' ? W - m - d / 2 : m + d / 2, cy: corner === 'tr' || corner === 'tl' ? m + d / 2 : H - m - d / 2, d };
}

/** How busy a patch of picture is: the share, in percent, of neighbouring samples with an edge between them (RGBA bytes, w×h). Pure. */
export function patchEnergy(data: ArrayLike<number>, w: number, h: number): number {
  const step = Math.max(1, Math.floor(Math.min(w, h) / 36));
  const lum = (x: number, y: number) => { const i = (y * w + x) * 4; return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; };
  let edges = 0; let n = 0;
  for (let y = 0; y + step < h; y += step) for (let x = 0; x + step < w; x += step) {
    const a = lum(x, y);
    if (Math.abs(a - lum(x + step, y)) > EDGE) edges += 1;
    if (Math.abs(a - lum(x, y + step)) > EDGE) edges += 1;
    n += 2;
  }
  return n ? (edges * 100) / n : 0;
}

/** A change in brightness this large is lettering or a hard graphic edge (cream type on a dark photo, black type on paper), not the photo's own texture. */
export const HARD = 90;
/**
 * rt690 — how much LETTERING a patch holds: the share, in percent, of neighbouring samples with a HARD edge between
 * them. Big bold type has few edges for its area (its insides are flat), so by `patchEnergy` alone a headline looked
 * calmer than a photograph and the seal was laid across it. Pure.
 */
export function patchHard(data: ArrayLike<number>, w: number, h: number): number {
  const step = Math.max(1, Math.floor(Math.min(w, h) / 48));
  const lum = (x: number, y: number) => { const i = (y * w + x) * 4; return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; };
  let edges = 0; let n = 0;
  for (let y = 0; y + step < h; y += step) for (let x = 0; x + step < w; x += step) {
    const a = lum(x, y);
    if (Math.abs(a - lum(x + step, y)) > HARD) edges += 1;
    if (Math.abs(a - lum(x, y + step)) > HARD) edges += 1;
    n += 2;
  }
  return n ? (edges * 100) / n : 0;
}
/** One number for "how bad would the seal be here": lettering counts far more than texture. Pure. */
export const sealCost = (energy: number, hard: number) => hard * 6 + energy;
/** Lettering under the seal above this share means the seal is on words. */
export const WORDS = 0.6;

/** The corner the seal takes: the first calm one in the owner's order; none calm → the calmest. Pure. */
export function pickCorner(energy: Record<Corner, number>, calm = CALM): Corner {
  return CORNERS.find((c) => energy[c] <= calm) ?? [...CORNERS].sort((a, b) => energy[a] - energy[b])[0];
}

/**
 * rt689 — WHAT KIND OF LOGO FILE THIS IS, read from its pixels, so every shop's logo sits well in the seal whatever
 * was uploaded. Shops send three kinds: the mark on a transparent ground; the mark on a flat coloured square (black,
 * white, the brand colour) with wide margins; a picture that fills its frame. Drawn as they are, the second kind showed
 * as a small dark square floating in a pale disc.
 *
 *   · `kind` — 'ground' (a mark on a flat square), 'mark' (on a transparent ground), 'picture' (fills its frame);
 *   · `bg`   — the flat ground's colour when the file has one (its four corners are opaque and agree), else null;
 *   · `box`  — where the mark itself is, as fractions of the file: the margins are cut off, so the mark fills the seal;
 *   · `light`— a transparent mark that is pale (white, gold) and so needs a dark disc under it.
 *
 * `px` is the logo drawn into an n×n RGBA patch, inside `rect` (the rest of the patch transparent). Pure.
 */
export interface LogoShape { kind: 'ground' | 'mark' | 'picture'; bg: [number, number, number] | null; box: { x: number; y: number; w: number; h: number }; light: boolean }
export function logoShape(px: ArrayLike<number>, n: number, rect: { x: number; y: number; w: number; h: number }): LogoShape {
  const x0 = Math.max(0, Math.round(rect.x)); const y0 = Math.max(0, Math.round(rect.y));
  const x1 = Math.min(n, Math.round(rect.x + rect.w)) - 1; const y1 = Math.min(n, Math.round(rect.y + rect.h)) - 1;
  const at = (x: number, y: number) => { const i = (y * n + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]] as const; };
  const far = (a: readonly number[], b: readonly number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const whole: LogoShape = { kind: 'mark', bg: null, box: { x: 0, y: 0, w: 1, h: 1 }, light: false };
  if (x1 - x0 < 3 || y1 - y0 < 3) return whole;
  const corners = [at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1)];
  const opaque = corners.every((c) => c[3] > 200);
  const flat = opaque && corners.every((c) => far(c, corners[0]) < 36);
  const bg: [number, number, number] | null = flat ? [0, 1, 2].map((k) => Math.round(corners.reduce((t, c) => t + c[k], 0) / 4)) as [number, number, number] : null;
  // a file that fills its frame with a picture has no ground to trim against: it is used whole
  if (opaque && !flat) return { ...whole, kind: 'picture' };
  let bx0 = x1; let by0 = y1; let bx1 = x0; let by1 = y0; let lum = 0; let count = 0;
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
    const c = at(x, y);
    const mark = bg ? c[3] > 24 && far(c, bg) > 60 : c[3] > 40;
    if (!mark) continue;
    if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    lum += c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114; count += 1;
  }
  if (!count) return { ...whole, kind: bg ? 'ground' : 'mark', bg };
  const W = x1 - x0 + 1; const H = y1 - y0 + 1;
  // a hair of margin kept round the mark, so an edge sampled one pixel short is not shaved
  const pad = 1;
  const fx0 = Math.max(0, bx0 - x0 - pad) / W; const fy0 = Math.max(0, by0 - y0 - pad) / H;
  const fx1 = Math.min(W, bx1 - x0 + 1 + pad) / W; const fy1 = Math.min(H, by1 - y0 + 1 + pad) / H;
  return { kind: bg ? 'ground' : 'mark', bg, box: { x: fx0, y: fy0, w: Math.max(0.05, fx1 - fx0), h: Math.max(0.05, fy1 - fy0) }, light: !bg && lum / count > 150 };
}

/** The logo's pixels, read on the picture's own canvas (a patch is borrowed and put back), so this runs in the browser and on the server alike. */
function readLogo(ctx: Ctx, logo: SealPic): LogoShape | null {
  const n = 72;
  try {
    const keep = ctx.getImageData(0, 0, n, n);
    const k = Math.min(n / logo.w, n / logo.h); const w = logo.w * k; const h = logo.h * k; const x = (n - w) / 2; const y = (n - h) / 2;
    ctx.save(); ctx.globalAlpha = 1; ctx.clearRect(0, 0, n, n);
    ctx.drawImage(logo.el as CanvasImageSource, x, y, w, h);
    const px = ctx.getImageData(0, 0, n, n).data;
    ctx.restore(); ctx.putImageData(keep, 0, 0);
    return logoShape(px, n, { x, y, w, h });
  } catch { return null; }
}

/** Lays the seal on the picture already drawn on `ctx` (W×H) and says where it went. */
export function drawLogoSeal(ctx: Ctx, W: number, H: number, logo: SealPic): Corner {
  // rt689: read the logo file first — its ground, its margins — so the mark fills the seal instead of floating in it
  const shape = readLogo(ctx, logo);
  // rt690: each corner is judged for texture AND for lettering; a corner with words under it is the last choice. When
  // every corner at full size has words, the seal is drawn smaller and the corners are judged again — a smaller mark
  // beside the headline, not a full one across it.
  const look = (scale: number) => {
    const cost = {} as Record<Corner, number>; const hard = {} as Record<Corner, number>; const light = {} as Record<Corner, number>;
    for (const c of CORNERS) {
      const b = sealBox(W, H, c, scale); const x = Math.round(b.cx - b.d / 2); const y = Math.round(b.cy - b.d / 2);
      try {
        const px = ctx.getImageData(x, y, b.d, b.d).data;
        hard[c] = patchHard(px, b.d, b.d);
        cost[c] = sealCost(patchEnergy(px, b.d, b.d), hard[c]);
        let t = 0; for (let i = 0; i < px.length; i += 4 * 53) t += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
        light[c] = t / Math.max(1, Math.ceil(px.length / (4 * 53)));
      } catch { cost[c] = c === 'tr' ? 0 : 100; hard[c] = 0; light[c] = 128; }
    }
    const corner = pickCorner(cost);
    return { corner, hard: hard[corner], light: light[corner], scale };
  };
  let at = look(1);
  if (at.hard > WORDS) { const small = look(0.62); if (small.hard < at.hard) at = small; }
  const corner = at.corner; const light = { [corner]: at.light } as Record<Corner, number>;
  const { cx, cy, d } = sealBox(W, H, corner, at.scale);
  // on a pale ground a white ring disappears: the ring turns dark there
  const pale = light[corner] > 176;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = Math.max(2, d * 0.02); ctx.strokeStyle = pale ? 'rgba(27,25,23,0.78)' : 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(cx, cy, d / 2 - ctx.lineWidth, 0, Math.PI * 2); ctx.stroke();
  // the disc: the logo's own ground when it has one (a black square logo becomes a black round badge), else white —
  // or dark under a pale mark, which would vanish on white. It fills the ring but for a thin breath of the picture.
  const r = d * 0.41;
  const bg = shape?.bg ?? null;
  if (bg) ctx.globalAlpha = 1;   // the logo's own ground is solid, so the mark's rectangle does not show against it
  ctx.fillStyle = bg ? `rgb(${bg[0]},${bg[1]},${bg[2]})` : shape?.light ? 'rgba(27,25,23,0.9)' : 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.globalAlpha = 1;
  const box = shape?.box ?? { x: 0, y: 0, w: 1, h: 1 };
  const sw = logo.w * box.w; const sh = logo.h * box.h;
  if (shape?.kind === 'picture') {
    // a picture that fills its frame: it covers the disc, cut round
    const k = Math.max((r * 2) / logo.w, (r * 2) / logo.h);
    ctx.drawImage(logo.el as CanvasImageSource, cx - (logo.w * k) / 2, cy - (logo.h * k) / 2, logo.w * k, logo.h * k);
  } else {
    // the mark alone (margins cut off), whole inside the disc: a round mark may reach nearer the edge than a wide wordmark's corners can
    const side = r * 2 * 0.72; const k = Math.min(side / sw, side / sh);
    ctx.drawImage(logo.el as CanvasImageSource, logo.w * box.x, logo.h * box.y, sw, sh, cx - (sw * k) / 2, cy - (sh * k) / 2, sw * k, sh * k);
  }
  ctx.restore();
  return corner;
}
