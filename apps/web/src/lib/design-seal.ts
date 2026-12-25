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
export function sealBox(W: number, H: number, corner: Corner): { cx: number; cy: number; d: number } {
  const d = Math.round(Math.min(W, H) * 0.2); const m = Math.round(Math.min(W, H) * 0.055);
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

/** The corner the seal takes: the first calm one in the owner's order; none calm → the calmest. Pure. */
export function pickCorner(energy: Record<Corner, number>, calm = CALM): Corner {
  return CORNERS.find((c) => energy[c] <= calm) ?? [...CORNERS].sort((a, b) => energy[a] - energy[b])[0];
}

/** Lays the seal on the picture already drawn on `ctx` (W×H) and says where it went. */
export function drawLogoSeal(ctx: Ctx, W: number, H: number, logo: SealPic): Corner {
  const energy = {} as Record<Corner, number>; const light = {} as Record<Corner, number>;
  for (const c of CORNERS) {
    const b = sealBox(W, H, c); const x = Math.round(b.cx - b.d / 2); const y = Math.round(b.cy - b.d / 2);
    try {
      const px = ctx.getImageData(x, y, b.d, b.d).data;
      energy[c] = patchEnergy(px, b.d, b.d);
      let s = 0; for (let i = 0; i < px.length; i += 4 * 53) s += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
      light[c] = s / Math.max(1, Math.ceil(px.length / (4 * 53)));
    } catch { energy[c] = c === 'tr' ? 0 : 100; light[c] = 128; }
  }
  const corner = pickCorner(energy);
  const { cx, cy, d } = sealBox(W, H, corner);
  // on a pale ground a white ring disappears: the ring and the disc turn dark there
  const pale = light[corner] > 176;
  ctx.save();
  ctx.globalAlpha = 0.86;
  ctx.lineWidth = Math.max(2, d * 0.02); ctx.strokeStyle = pale ? 'rgba(27,25,23,0.78)' : 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(cx, cy, d / 2 - ctx.lineWidth, 0, Math.PI * 2); ctx.stroke();
  const r = d * 0.34;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // the logo whole, inside the disc (a wide wordmark is fitted to the disc's width, not cropped)
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const side = r * 2 * 0.74; const k = Math.min(side / logo.w, side / logo.h);
  ctx.globalAlpha = 0.95;
  ctx.drawImage(logo.el as CanvasImageSource, cx - (logo.w * k) / 2, cy - (logo.h * k) / 2, logo.w * k, logo.h * k);
  ctx.restore();
  return corner;
}
