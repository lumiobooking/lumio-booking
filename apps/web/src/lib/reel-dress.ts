/**
 * rt693 — A REEL WEARS ITS TRADE. The four formats (reel-format.ts) say how a
 * reel is CUT; the dress says what it is MADE OF — the same materials as the
 * trade's photo posts (rt691, rt692), so a shop's pictures and its videos read
 * as one hand:
 *   craft — nail, lash, hair: the hook on a torn strip of paper taped down, a pen ring and a paper tag at the
 *           pay-off, an instant photo taped to kraft paper to end on;
 *   dish  — restaurants: the hook in cut-out letters that land one by one, a paper ticket for the invitation,
 *           the name huge on a dark card with a round badge to end on;
 *   calm  — spa, massage: fine italic words arriving quietly, a moon to end on;
 *   steps — clinic, service: the invitation on a round button, a clean white card to end on;
 *   print — café: opens in two inks and wipes to colour, a paper tag, an arch in two inks to end on.
 * Why these (trend reading of 26/12/2026, claude/de-xuat-video-theo-nganh-2026-12-26.md): hook on the first frame,
 * close hand-work shots for beauty, the finished dish first and little text for food, slow and restrained for a
 * spa, clear numbered points for a clinic.
 * Painters only (canvas); only the post's own words are drawn. No import from reel-format (it imports this).
 */
import { coverRect, ease } from './design-layout';
import { bodyFont, displayFont, fineFont, handFont, monoFont, softFont } from './design-draw';
import { fitBlock } from './design-compose';

type Ctx = CanvasRenderingContext2D;
type Pal = Record<string, string>;
export type ReelDress = 'craft' | 'dish' | 'calm' | 'steps' | 'print';
export const REEL_DRESSES: readonly ReelDress[] = ['craft', 'dish', 'calm', 'steps', 'print'];
export function isReelDress(v: unknown): v is ReelDress { return (REEL_DRESSES as readonly string[]).includes(String(v)); }
export const DRESS_NAMES: Record<ReelDress, { vi: string; en: string }> = {
  craft: { vi: 'Giấy xé, băng dính, bút khoanh', en: 'Torn paper, tape, pen ring' },
  dish: { vi: 'Chữ cắt dán, vé giấy', en: 'Cut-out letters, paper ticket' },
  calm: { vi: 'Chữ nghiêng mảnh, vầng trăng', en: 'Fine italic, a moon' },
  steps: { vi: 'Thẻ trắng, nút tròn', en: 'White card, round button' },
  print: { vi: 'In hai màu mực, thẻ giấy', en: 'Two inks, paper tag' },
};
export interface DressWords { headline: string; sub: string; salon: string; link: string; proof?: string; tag?: string; /** rt701: the work's place on screen is known (the last shot is framed on it), so a pen may ring it */ ring?: boolean }
/** rt701: how many MAKES each dress has — the same trade's materials put together another way, so two reels of one shop (and a reel designed again) do not wear the same hook and invitation */
export const DRESS_MAKES = 3;

const KRAFT = '#D8C2A0'; const PRINT = '#FCFAF4'; const INK = '#2A211A'; const TAG = '#C9A877'; const PEN = '#D23B2A'; const PAPER = '#F3E9D2';
const up = (t: string) => String(t || '').toLocaleUpperCase('vi');
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const backOut = (x: number) => { const q = clamp(x) - 1; return 1 + 2.2 * q * q * q + 1.2 * q * q; };
const fit = (ctx: Ctx, face: (px: number) => string, text: string, maxW: number, lines: number, maxPx: number, minPx: number, maxH: number, lh: number) =>
  fitBlock((t, px) => { ctx.font = face(px); return ctx.measureText(t).width; }, text, maxW, lines, maxPx, minPx, maxH, lh);
/** A small repeatable stream, so a torn edge is the same on every frame (an edge that crawls reads as a fault). */
function stream(seed: number): () => number { let a = (seed * 7919 + 17) >>> 0; return () => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return (a & 0x7fffffff) / 0x7fffffff; }; }
const track = (ctx: Ctx, px: number) => { try { (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${px}px`; } catch { /* no tracking */ } };

function torn(ctx: Ctx, x: number, y: number, w: number, h: number, k: number, fill: string, seed: number) {
  const r = stream(seed); const n = 30; const j = 16 * k;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24 * k; ctx.shadowOffsetY = 8 * k; ctx.fillStyle = fill; ctx.beginPath();
  for (let i = 0; i <= n; i += 1) ctx.lineTo(x + (w * i) / n, y + (r() - 0.5) * j);
  for (let i = 0; i <= 8; i += 1) ctx.lineTo(x + w + (r() - 0.5) * j, y + (h * i) / 8);
  for (let i = n; i >= 0; i -= 1) ctx.lineTo(x + (w * i) / n, y + h + (r() - 0.5) * j);
  for (let i = 8; i >= 0; i -= 1) ctx.lineTo(x + (r() - 0.5) * j, y + (h * i) / 8);
  ctx.closePath(); ctx.fill(); ctx.restore();
}
function tape(ctx: Ctx, x: number, y: number, w: number, k: number, deg: number) {
  ctx.save(); ctx.translate(x + w / 2, y + 19 * k); ctx.rotate((deg * Math.PI) / 180); ctx.fillStyle = 'rgba(236,220,170,.86)'; ctx.fillRect(-w / 2, -19 * k, w, 38 * k); ctx.restore();
}
function tagShape(ctx: Ctx, x: number, y: number, w: number, h: number, k: number) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 20 * k; ctx.shadowOffsetY = 8 * k; ctx.fillStyle = TAG; ctx.beginPath();
  ctx.moveTo(x, y + h / 2); ctx.lineTo(x + h * 0.5, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + h * 0.5, y + h); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(x + h * 0.42, y + h / 2, h * 0.08, 0, Math.PI * 2); ctx.fill();
}
/** A ring drawn by a pen: not quite round, and it overshoots where it began. `p` 0→1 draws it on. */
function penRing(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, p: number, k: number) {
  if (p <= 0) return; const n = Math.round(60 * clamp(p));
  ctx.save(); ctx.strokeStyle = PEN; ctx.lineWidth = 10 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  for (let i = 0; i <= n; i += 1) { const a = -2.3 + (i / 60) * Math.PI * 2.12; const q = 1 + 0.04 * Math.sin(i * 0.5) + i * 0.0012; ctx.lineTo(cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q); }
  ctx.stroke(); ctx.restore();
}
/** Two inks over whatever is already drawn in this box: the darks take `dark`, the lights `light` (a risograph look). */
export function twoInk(ctx: Ctx, x: number, y: number, w: number, h: number, dark: string, light: string) {
  ctx.save();
  ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = dark; ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = light; ctx.fillRect(x, y, w, h);
  ctx.restore();
}
/** The café's opening: the shot is printed in two inks and the colour is wiped in from the left near its end. `p` 0→1 is the wipe. */
export function printWipe(ctx: Ctx, W: number, H: number, k: number, p: number, pal: Pal) {
  const x = W * clamp(p); if (x >= W) return;
  ctx.save(); ctx.beginPath(); ctx.rect(x, 0, W - x, H); ctx.clip(); twoInk(ctx, x, 0, W - x, H, pal.accentDeep, '#F7E7C6'); ctx.restore();
  if (p > 0) { ctx.fillStyle = PAPER; ctx.fillRect(x - 5 * k, 0, 10 * k, H); }
}
function shade(ctx: Ctx, W: number, H: number, from: number, to: number, a: number) {
  if (a <= 0) return; const g = ctx.createLinearGradient(0, H * from, 0, H * to);
  g.addColorStop(0, 'rgba(10,8,6,0)'); g.addColorStop(0.3, `rgba(10,8,6,${a})`); g.addColorStop(0.7, `rgba(10,8,6,${a})`); g.addColorStop(1, 'rgba(10,8,6,0)');
  ctx.fillStyle = g; ctx.fillRect(0, H * from, W, H * (to - from));
}

/**
 * The hook, in the dress's own material. `out` 1→0 is the hook leaving; `alt` turns where it sits (the reel's seed);
 * `make` (rt701) turns WHAT it is made of: torn print / kraft label / sticky note for a nail shop, cut letters / label
 * strips / a kraft board for a kitchen, and where the quiet trades set their line.
 * Returns false when this dress keeps the format's own hook (the clinic's).
 */
export function dressHook(ctx: Ctx, W: number, H: number, dress: ReelDress, T: number, out: number, alt: number, w: DressWords, pal: Pal, x0: number, wide: number, make = 0): boolean {
  const k = W / 1080; if (out <= 0) return dress !== 'steps'; const mk = ((Math.floor(make) % DRESS_MAKES) + DRESS_MAKES) % DRESS_MAKES;
  if (dress === 'craft') {
    // rt701: a torn print taped on (0), a kraft label pinned on (1), or a sticky note (2)
    const note = mk === 2; const bw = note ? wide * 0.8 : wide; const bx = note ? x0 + wide * 0.1 : x0;
    const f = fit(ctx, handFont, w.headline, bw * 0.86, note ? 4 : 3, (note ? 112 : 136) * k, 60 * k, H * (note ? 0.26 : 0.2), 1);
    const bh = f.lines.length * f.px + f.px * (note ? 1.4 : 0.8); const [fy, deg] = ([[0.5, -3], [0.42, 3], [0.56, -2]] as const)[alt % 3]; const by = H * fy - (note ? bh * 0.3 : 0); const enter = ease((T - 0.1) / 0.38);
    ctx.save(); ctx.globalAlpha = out; ctx.translate(W / 2, by + bh / 2); ctx.rotate(((note ? -deg : deg) * Math.PI) / 180); ctx.translate(-W / 2 - (1 - enter) * W * 1.1, -(by + bh / 2));
    torn(ctx, bx - 20 * k, by, bw + 40 * k, bh, mk === 0 ? k : k * 0.45, note ? '#F7E58A' : mk === 1 ? KRAFT : PRINT, 5 + mk);
    if (note) tape(ctx, bx + bw / 2 - 90 * k, by - 20 * k, 180 * k, k, -4);
    else if (mk === 1) { ctx.fillStyle = PEN; ctx.beginPath(); ctx.arc(bx + 34 * k, by + 34 * k, 15 * k, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(bx + 30 * k, by + 29 * k, 5 * k, 0, Math.PI * 2); ctx.fill(); }
    else tape(ctx, x0 + wide - 130 * k, by - 20 * k, 160 * k, k, 8);
    ctx.fillStyle = INK; ctx.font = handFont(f.px); ctx.textAlign = note ? 'center' : 'left';
    f.lines.forEach((line, n) => ctx.fillText(line, note ? bx + bw / 2 : bx + (mk === 1 ? 70 : 30) * k, by + f.px * (note ? 1.25 : 1.02) + n * f.px));
    ctx.restore(); return true;
  }
  if (dress === 'dish' && mk > 0) {
    // rt701: label strips, one line to a strip (1) — or one kraft board with the line ruled under (2)
    const f = fit(ctx, displayFont, up(w.headline), wide * 0.9, 4, 112 * k, 54 * k, H * 0.3, 1.2); const lh = f.px * 1.2; const top = H * ([0.42, 0.3, 0.5] as const)[alt % 3] - (f.lines.length * lh) / 2;
    ctx.save(); ctx.globalAlpha = out; ctx.font = displayFont(f.px); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    if (mk === 2) {
      const enter = ease((T - 0.1) / 0.4); const bh = f.lines.length * lh + f.px * 0.9; ctx.translate(W / 2, top + bh / 2); ctx.rotate((-2 * Math.PI) / 180); ctx.translate(-W / 2, -(top + bh / 2) + (1 - enter) * H * 0.5);
      torn(ctx, x0 - 20 * k, top - f.px * 0.35, wide + 40 * k, bh, k * 0.5, KRAFT, 8); ctx.fillStyle = INK; f.lines.forEach((line, n) => ctx.fillText(line, x0 + 34 * k, top + f.px * 0.72 + n * lh));
      ctx.fillStyle = pal.accent; ctx.fillRect(x0 + 34 * k, top + f.lines.length * lh - f.px * 0.08, wide * 0.42 * ease((T - 0.5) / 0.4), 10 * k);
    } else f.lines.forEach((line, n) => {
      const land = backOut((T - 0.1 - n * 0.16) / 0.34); if (land <= 0) return; const tw = ctx.measureText(line).width; const y = top + n * lh; const [bg, fg] = n % 2 ? [INK, '#F6EFE0'] : [pal.accent, pal.onAccent];
      ctx.save(); ctx.translate(x0 - (1 - land) * W, y + lh / 2); ctx.rotate(((n % 2 ? 1.5 : -1.5) * Math.PI) / 180); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 14 * k; ctx.shadowOffsetY = 6 * k; ctx.fillStyle = bg; ctx.fillRect(-14 * k, -lh * 0.46, tw + f.px * 0.7, lh * 0.92);
      ctx.shadowColor = 'transparent'; ctx.fillStyle = fg; ctx.fillText(line, f.px * 0.3 - 14 * k, f.px * 0.36); ctx.restore();
    });
    ctx.restore(); return true;
  }
  if (dress === 'dish') {
    // cut-out letters: every letter on its own scrap of paper, from different "headlines", landing one after another
    const faces = [displayFont, (px: number) => softFont(px), (px: number) => monoFont(px, true), displayFont, (px: number) => softFont(px, true)];
    const words = up(w.headline).split(/\s+/).filter(Boolean);
    const wordW = (word: string, px: number) => Array.from(word).reduce((s, ch, i) => { ctx.font = faces[i % 5](px); return s + ctx.measureText(ch).width + px * 0.44; }, 0);
    const lay = (px: number) => { const rows: string[][] = [[]]; let x = 0; for (const word of words) { const ww = wordW(word, px); if (x > 0 && x + ww > wide) { rows.push([]); x = 0; } rows[rows.length - 1].push(word); x += ww + px * 0.42; } return rows; };
    let px = 104 * k; let rows = lay(px); while (rows.length > 4 && px > 50 * k) { px -= 6 * k; rows = lay(px); }
    const lh = px * 1.34; const top = H * ([0.42, 0.3, 0.5] as const)[alt % 3] - (rows.length * lh) / 2;
    shade(ctx, W, H, Math.max(0, top / H - 0.12), Math.min(1, (top + rows.length * lh) / H + 0.12), 0.5 * out);
    const scraps: [string, string][] = [[INK, '#F6EFE0'], [pal.accent, pal.onAccent], ['#F6EFE0', INK], ['#F2C230', INK]];
    let n = 0; ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    rows.forEach((row, r) => {
      let cx = x0; const base = top + px * 0.92 + r * lh;
      for (const word of row) {
        Array.from(word).forEach((ch, i) => {
          ctx.font = faces[i % 5](px); const cw = ctx.measureText(ch).width + px * 0.36; const pop = backOut((T - 0.1 - n * 0.035) / 0.22); const [bg, fg] = scraps[n % scraps.length]; const tilt = (((n * 7) % 5) - 2) * 2.4; n += 1;
          if (pop > 0) {
            ctx.save(); ctx.globalAlpha = out; ctx.translate(cx + cw / 2, base - px * 0.36); ctx.rotate((tilt * Math.PI) / 180); ctx.scale(pop, pop);
            ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 4 * k; ctx.fillStyle = bg; ctx.fillRect(-cw / 2, -px * 0.56, cw, px * 1.12);
            ctx.shadowColor = 'transparent'; ctx.fillStyle = fg; ctx.fillText(ch, 0, px * 0.36); ctx.restore();
          }
          cx += cw + px * 0.08;
        });
        cx += px * 0.42;
      }
    });
    ctx.restore(); return true;
  }
  if (dress === 'calm' || dress === 'print') {
    const calm = dress === 'calm'; const face = calm ? (px: number) => fineFont(px, true) : (px: number) => softFont(px, true);
    const f = fit(ctx, face, w.headline, wide * (calm ? 1 : 0.94), 4, (calm ? 150 : 116) * k, 56 * k, H * 0.3, 1.06);
    // rt701: the quiet trade's line sits in the middle (0), higher and set to the left (1), or lower (2)
    const left = calm && mk === 1; const top = H * (calm ? ([0.44, 0.34, 0.52] as const)[mk] : ([0.3, 0.42, 0.36] as const)[(alt + mk) % 3]) - (calm ? (f.lines.length * f.px * 1.06) / 2 : 0);
    shade(ctx, W, H, Math.max(0, top / H - 0.1), Math.min(1, (top + f.lines.length * f.px * 1.06) / H + 0.1), 0.42 * out);
    ctx.save(); ctx.font = face(f.px); ctx.fillStyle = calm ? '#FFF8EC' : PAPER; ctx.textAlign = calm && !left ? 'center' : 'left'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18 * k; ctx.shadowOffsetY = 3 * k;
    f.lines.forEach((line, n) => { const a = ease((T - 0.25 - n * 0.45) / 0.7); ctx.globalAlpha = Math.max(0, Math.min(a, out)); ctx.fillText(line, calm && !left ? W / 2 : x0, top + f.px * 0.86 + n * f.px * 1.06 + (1 - a) * 20 * k); });
    ctx.restore(); return true;
  }
  return false;
}

/**
 * The invitation at the pay-off, in the dress's own material. `since` is seconds since the pay-off began.
 * Returns false when this dress keeps the format's own invitation (the clinic's round button).
 */
export function dressInvite(ctx: Ctx, W: number, H: number, dress: ReelDress, since: number, w: DressWords, pal: Pal, x0: number, wide: number, make = 0): boolean {
  const k = W / 1080; const cta = String(w.sub || '').trim(); if (dress === 'steps') return false; if (since <= 0 || !cta) return true; const mk = ((Math.floor(make) % DRESS_MAKES) + DRESS_MAKES) % DRESS_MAKES;
  if (dress === 'craft' || dress === 'print') {
    // rt695/rt701: the pen rings the work only when its place on screen is known (the shot is framed on it) — a ring round a towel reads as a mistake
    if (dress === 'craft' && w.ring === true) penRing(ctx, W * 0.5, H * 0.46, W * 0.31, H * 0.115, (since - 0.15) / 0.7, k);
    const f = fit(ctx, handFont, cta, wide * 0.74, 1, 84 * k, 44 * k, H * 0.06, 1); ctx.font = handFont(f.px); const tw = ctx.measureText(f.lines[0] ?? cta).width;
    const th = 140 * k; const tagW = Math.min(wide, tw + th * 1.5); const land = backOut((since - 0.4) / 0.45); if (land <= 0) return true;
    const cx = x0 + wide / 2; const cy = H * 0.7;
    if (mk === 1) { // rt701: a strip of print taped down at both ends (craft) / a stamped box (print), the line underlined by hand
      const sw = Math.min(wide, tw + 150 * k); const sh = 128 * k;
      ctx.save(); ctx.globalAlpha = clamp(land); ctx.translate(cx, cy); ctx.rotate(((3 - 5 * clamp(land)) * Math.PI) / 180); ctx.translate(-cx, -cy + (1 - land) * H * 0.3);
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 20 * k; ctx.shadowOffsetY = 8 * k; ctx.fillStyle = dress === 'print' ? PAPER : PRINT; ctx.fillRect(cx - sw / 2, cy - sh / 2, sw, sh); ctx.shadowColor = 'transparent';
      if (dress === 'print') { ctx.strokeStyle = pal.accentDeep; ctx.lineWidth = 5 * k; ctx.strokeRect(cx - sw / 2 + 10 * k, cy - sh / 2 + 10 * k, sw - 20 * k, sh - 20 * k); }
      else { tape(ctx, cx - sw / 2 - 40 * k, cy - 19 * k, 110 * k, k, -80); tape(ctx, cx + sw / 2 - 70 * k, cy - 19 * k, 110 * k, k, 84); }
      ctx.fillStyle = '#2B2118'; ctx.font = handFont(f.px); ctx.textAlign = 'center'; ctx.fillText(f.lines[0] ?? cta, cx, cy + f.px * 0.3);
      ctx.strokeStyle = dress === 'print' ? pal.accentDeep : PEN; ctx.lineWidth = 7 * k; ctx.lineCap = 'round'; ctx.beginPath(); const uw = tw * clamp((since - 0.8) / 0.4); for (let i = 0; i <= 12; i += 1) ctx.lineTo(cx - tw / 2 + (uw * i) / 12, cy + f.px * 0.52 + Math.sin(i * 1.1) * 4 * k); if (uw > 0) ctx.stroke();
      ctx.restore(); return true;
    }
    if (mk === 2 && dress === 'craft') { // rt701: a sticker in the shop's colour with a white edge
      const px = Math.min(f.px * 0.82, 70 * k); ctx.font = bodyFont(px, 700); const sw = Math.min(wide, ctx.measureText(cta).width + px * 2.2); const sh = px * 2.1;
      ctx.save(); ctx.globalAlpha = clamp(land); ctx.translate(cx, cy); ctx.rotate((-3 * Math.PI) / 180); ctx.scale(land, land); ctx.translate(-cx, -cy);
      const rr = (x: number, y: number, ww: number, hh: number) => { const r = hh / 2; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + ww, y, x + ww, y + hh, r); ctx.arcTo(x + ww, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + ww, y, r); ctx.closePath(); };
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 20 * k; ctx.shadowOffsetY = 8 * k; ctx.fillStyle = '#FFFFFF'; rr(cx - sw / 2 - 10 * k, cy - sh / 2 - 10 * k, sw + 20 * k, sh + 20 * k); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.fillStyle = pal.accent; rr(cx - sw / 2, cy - sh / 2, sw, sh); ctx.fill(); ctx.fillStyle = pal.onAccent; ctx.textAlign = 'center'; ctx.fillText(cta, cx, cy + px * 0.35);
      ctx.restore(); return true;
    }
    ctx.save(); ctx.globalAlpha = clamp(land); ctx.translate(cx, cy); ctx.rotate(((-14 + 10 * clamp(land)) * Math.PI) / 180); ctx.translate(-cx + (1 - land) * W * 0.8, -cy);
    tagShape(ctx, cx - tagW / 2, cy - th / 2, tagW, th, k); ctx.fillStyle = '#2B2118'; ctx.font = handFont(f.px); ctx.textAlign = 'center'; ctx.fillText(f.lines[0] ?? cta, cx + th * 0.2, cy + f.px * 0.32);
    ctx.restore(); return true;
  }
  if (dress === 'dish' && mk > 0) {
    // rt701: a round badge stamped on (1), or one label strip across (2)
    const land = backOut((since - 0.2) / 0.5); if (land <= 0) return true;
    if (mk === 1) {
      const r = 200 * k; const cx = x0 + wide - r - 10 * k; const cy = H * 0.745 - r - 10 * k; const f = fit(ctx, displayFont, up(cta), r * 1.5, 2, 92 * k, 40 * k, r * 0.9, 1.04);
      ctx.save(); ctx.globalAlpha = clamp(land); ctx.translate(cx, cy); ctx.rotate((-9 * Math.PI) / 180); ctx.scale(1.6 - 0.6 * clamp(land), 1.6 - 0.6 * clamp(land));
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 26 * k; ctx.shadowOffsetY = 10 * k; ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.setLineDash([10 * k, 10 * k]); ctx.strokeStyle = pal.onAccent; ctx.lineWidth = 4 * k; ctx.beginPath(); ctx.arc(0, 0, r - 18 * k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = pal.onAccent; ctx.font = displayFont(f.px); ctx.textAlign = 'center'; const top = -(f.lines.length * f.px * 1.04) / 2; f.lines.forEach((line, n) => ctx.fillText(line, 0, top + f.px * 0.86 + n * f.px * 1.04));
      ctx.restore(); return true;
    }
    const sh = 170 * k; const cy = H * 0.745 - sh; const f = fit(ctx, displayFont, `${up(cta)}  \u2192`, wide - 90 * k, 1, 100 * k, 44 * k, sh * 0.7, 1);
    ctx.save(); ctx.globalAlpha = clamp(land); ctx.translate(W / 2, cy); ctx.rotate((-2.5 * Math.PI) / 180); ctx.translate(-W / 2 - (1 - land) * W, -cy);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24 * k; ctx.shadowOffsetY = 10 * k; ctx.fillStyle = pal.accent; ctx.fillRect(x0 - 14 * k, cy - sh / 2, wide + 28 * k, sh); ctx.shadowColor = 'transparent';
    ctx.fillStyle = pal.onAccent; ctx.font = displayFont(f.px); ctx.textAlign = 'left'; ctx.fillText(f.lines[0] ?? '', x0 + 30 * k, cy + f.px * 0.36);
    ctx.restore(); return true;
  }
  if (dress === 'dish') {
    // a paper ticket: the invitation large, the link small under it, a perforation and a notch each side
    const land = backOut((since - 0.2) / 0.5); if (land <= 0) return true;
    const x = x0 - 14 * k; const tw = wide + 28 * k; const th = 290 * k; const y = H * 0.745 - th; const q = 30 * k; const cx = x + tw / 2; const cy = y + th / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((-3 * Math.PI) / 180); ctx.translate(-cx, -cy + (1 - land) * H * 0.5);
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 30 * k; ctx.shadowOffsetY = 12 * k; ctx.fillStyle = '#F6EFE0'; ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + tw, y); ctx.lineTo(x + tw, cy - q); ctx.arc(x + tw, cy, q, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(x + tw, y + th); ctx.lineTo(x, y + th); ctx.lineTo(x, cy + q); ctx.arc(x, cy, q, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent';
    const cut = x + tw * 0.84; const f = fit(ctx, displayFont, up(cta), cut - x - 110 * k, 2, 104 * k, 48 * k, th * 0.6, 1.04);
    ctx.fillStyle = pal.accentDeep; ctx.font = displayFont(f.px); ctx.textAlign = 'left';
    const linkH = w.link ? 44 * k : 0; const top = cy - (f.lines.length * f.px * 1.04 + linkH) / 2;
    f.lines.forEach((line, n) => ctx.fillText(line, x + 60 * k, top + f.px * 0.88 + n * f.px * 1.04));
    if (w.link) { ctx.fillStyle = '#2B241E'; ctx.font = monoFont(30 * k); ctx.fillText(w.link.slice(0, 40), x + 60 * k, top + f.lines.length * f.px * 1.04 + 36 * k); }
    ctx.setLineDash([12 * k, 12 * k]); ctx.strokeStyle = 'rgba(40,30,20,.5)'; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.moveTo(cut, y + 16 * k); ctx.lineTo(cut, y + th - 16 * k); ctx.stroke();
    ctx.restore(); return true;
  }
  // calm: one quiet line in tracked capitals under a short rule
  const a = ease((since - 0.2) / 0.8); shade(ctx, W, H, 0.6, 0.8, 0.4 * a);
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#FFF8EC'; ctx.fillRect(W / 2 - 40 * k, H * 0.672, 80 * k, 2 * k);
  const px = 34 * k; ctx.font = bodyFont(px, 500); ctx.textAlign = 'center'; track(ctx, px * 0.22); ctx.fillText(`${up(cta)}  \u2192`, W / 2, H * 0.712);
  // rt701: on its second make the line sits inside a fine oval
  if (mk === 1) { const tw = ctx.measureText(`${up(cta)}  \u2192`).width; ctx.strokeStyle = '#FFF8EC'; ctx.lineWidth = 2 * k; const hw = tw / 2 + px * 1.3; const hh = px * 1.3; const cy2 = H * 0.712 - px * 0.34; ctx.beginPath(); ctx.moveTo(W / 2 - hw + hh, cy2 - hh); ctx.arcTo(W / 2 + hw, cy2 - hh, W / 2 + hw, cy2 + hh, hh); ctx.arcTo(W / 2 + hw, cy2 + hh, W / 2 - hw, cy2 + hh, hh); ctx.arcTo(W / 2 - hw, cy2 + hh, W / 2 - hw, cy2 - hh, hh); ctx.arcTo(W / 2 - hw, cy2 - hh, W / 2 + hw, cy2 - hh, hh); ctx.closePath(); ctx.stroke(); }
  track(ctx, 0); ctx.restore();
  return true;
}

function lastIn(ctx: Ctx, last: CanvasImageSource | null, W: number, H: number, x: number, y: number, w: number, h: number, zoom = 1.05) {
  ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h); if (!last) return;
  const c = coverRect(W, H, w, h, zoom, 0.5, 0.45); ctx.drawImage(last, x + c.x, y + c.y, c.dw, c.dh);
}
function pill(ctx: Ctx, text: string, cx: number, y: number, k: number, fill: string, ink: string, a: number, left = false) {
  if (a <= 0 || !text) return; const px = 44 * k; ctx.save(); ctx.globalAlpha = a; ctx.font = bodyFont(px, 700); const tw = ctx.measureText(text).width; const w = tw + px * 2; const h = px * 2.3; const x = left ? cx : cx - w / 2;
  ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x + h / 2, y); ctx.arcTo(x + w, y, x + w, y + h, h / 2); ctx.arcTo(x + w, y + h, x, y + h, h / 2); ctx.arcTo(x, y + h, x, y, h / 2); ctx.arcTo(x, y, x + w, y, h / 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText(text, x + px, y + h * 0.64); ctx.restore();
}
function small(ctx: Ctx, text: string | undefined, x: number, y: number, k: number, ink: string, a: number, align: CanvasTextAlign, face = monoFont(28 * k)) {
  if (!text || a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = ink; ctx.textAlign = align; ctx.font = face; ctx.fillText(text.slice(0, 46), x, y); ctx.restore();
}

/**
 * The end card in the dress's own material: who it was and how to book. `last` is the reel's final frame; `dark`
 * paints that frame far out of focus and dimmed (the format's own backdrop, lent by reel-format).
 */
export function dressEnd(ctx: Ctx, W: number, H: number, dress: ReelDress, t: number, last: CanvasImageSource | null, w: DressWords, pal: Pal, dark: () => void): void {
  const k = W / 1080; const cta = w.sub ? `${w.sub} \u2192` : ''; const x0 = W * 0.08; const wide = W * 0.78; const cx = W * 0.47;
  ctx.save(); ctx.textBaseline = 'alphabetic';
  if (dress === 'craft') {
    ctx.fillStyle = KRAFT; ctx.fillRect(0, 0, W, H);
    const e = ease(t / 0.5); const pw = W * 0.76; const ph = H * 0.515; const px = (W - pw) / 2; const py = H * 0.156; const deg = -10 + 7 * e; const s = 1.25 - 0.25 * e;
    ctx.save(); ctx.globalAlpha = e; ctx.translate(W / 2, py + ph / 2); ctx.scale(s, s); ctx.rotate((deg * Math.PI) / 180); ctx.translate(-W / 2, -(py + ph / 2));
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 40 * k; ctx.shadowOffsetY = 16 * k; ctx.fillStyle = PRINT; ctx.fillRect(px, py, pw, ph); ctx.shadowColor = 'transparent';
    const m = pw * 0.055; const foot = pw * 0.2; ctx.save(); ctx.beginPath(); ctx.rect(px + m, py + m, pw - 2 * m, ph - m - foot); ctx.clip(); lastIn(ctx, last, W, H, px + m, py + m, pw - 2 * m, ph - m - foot); ctx.restore();
    const f = fit(ctx, handFont, w.salon, pw - 2 * m, 1, 108 * k, 48 * k, foot * 0.8, 1); ctx.fillStyle = INK; ctx.font = handFont(f.px); ctx.textAlign = 'center'; ctx.fillText(f.lines[0] ?? w.salon, W / 2, py + ph - foot * 0.5 + f.px * 0.32);
    tape(ctx, px + 40 * k, py - 14 * k, 240 * k, k, -9); ctx.restore();
    pill(ctx, cta, W / 2, H * 0.69, k, INK, '#FFFFFF', ease((t - 0.5) / 0.3)); small(ctx, w.link, W / 2, H * 0.772, k, INK, ease((t - 0.7) / 0.3), 'center');
    small(ctx, w.proof, W / 2, H * 0.805, k, INK, ease((t - 0.95) / 0.4) * 0.9, 'center', bodyFont(30 * k, 600));
  } else if (dress === 'dish') {
    dark(); ctx.fillStyle = 'rgba(12,10,8,.35)'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(246,239,224,.5)'; ctx.lineWidth = 3 * k; ctx.strokeRect(50 * k, 50 * k, W - 100 * k, H - 100 * k);
    const f = fit(ctx, displayFont, up(w.salon), wide, 3, 230 * k, 80 * k, H * 0.3, 1.04); const top = H * 0.27;
    ctx.fillStyle = '#F6EFE0'; ctx.font = displayFont(f.px); ctx.textAlign = 'left';
    f.lines.forEach((line, n) => { const a = ease((t - n * 0.12) / 0.4); ctx.globalAlpha = a; ctx.fillText(line, x0, top + f.px * 0.9 + n * f.px * 1.04 + (1 - a) * 40 * k); }); ctx.globalAlpha = 1;
    const land = backOut((t - 0.45) / 0.45);
    if (land > 0 && w.sub) {
      const R = 170 * k; ctx.save(); ctx.translate(W * 0.66, H * 0.64); ctx.scale(land, land); ctx.rotate(((-12 + Math.sin(t * 1.5) * 3) * Math.PI) / 180);
      ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = pal.onAccent; ctx.lineWidth = 4 * k; ctx.beginPath(); ctx.arc(0, 0, R * 0.88, 0, Math.PI * 2); ctx.stroke();
      const b = fit(ctx, (px) => bodyFont(px, 700), w.sub, R * 1.5, 3, 50 * k, 28 * k, R * 1.1, 1.14); ctx.fillStyle = pal.onAccent; ctx.font = bodyFont(b.px, 700); ctx.textAlign = 'center';
      b.lines.forEach((line, n) => ctx.fillText(line, 0, -((b.lines.length - 1) * b.px * 1.14) / 2 + b.px * 0.34 + n * b.px * 1.14)); ctx.restore();
    }
    small(ctx, w.link, x0, H * 0.735, k, '#F6EFE0', ease((t - 0.8) / 0.3), 'left'); small(ctx, w.proof, x0, H * 0.77, k, '#F6EFE0', ease((t - 1) / 0.4) * 0.9, 'left', bodyFont(30 * k, 600));
  } else if (dress === 'calm') {
    ctx.fillStyle = pal.toneDeep; ctx.fillRect(0, 0, W, H); ctx.fillStyle = 'rgba(20,14,10,.35)'; ctx.fillRect(0, 0, W, H);
    const s = 0.9 + 0.1 * ease((t - 0.1) / 1.2); const R = 360 * k * s; const cy = H * 0.395;
    ctx.save(); ctx.globalAlpha = ease(t / 0.8); ctx.strokeStyle = 'rgba(255,248,236,.5)'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(W / 2, cy, R + 26 * k, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, cy, R, 0, Math.PI * 2); ctx.clip(); lastIn(ctx, last, W, H, W / 2 - R, cy - R, R * 2, R * 2, 1.1); ctx.restore();
    const f = fit(ctx, (px) => fineFont(px), up(w.salon), wide, 2, 66 * k, 36 * k, H * 0.08, 1.1); ctx.save(); ctx.globalAlpha = ease((t - 0.7) / 0.6); ctx.fillStyle = '#FFF8EC'; ctx.font = fineFont(f.px); ctx.textAlign = 'center'; track(ctx, f.px * 0.3);
    f.lines.forEach((line, n) => ctx.fillText(line, W / 2, H * 0.65 + n * f.px * 1.1)); track(ctx, 0); ctx.restore();
    if (cta) { const px = 30 * k; ctx.save(); ctx.globalAlpha = ease((t - 1) / 0.6); ctx.fillStyle = '#D9CBB8'; ctx.font = bodyFont(px, 500); ctx.textAlign = 'center'; track(ctx, px * 0.22); ctx.fillText(up(cta), W / 2, H * 0.65 + f.lines.length * f.px * 1.1 + 30 * k); track(ctx, 0); ctx.restore(); }
    small(ctx, w.link, W / 2, H * 0.735, k, '#D9CBB8', ease((t - 1.2) / 0.6), 'center', monoFont(24 * k)); small(ctx, w.proof, W / 2, H * 0.765, k, '#D9CBB8', ease((t - 1.3) / 0.5) * 0.9, 'center', bodyFont(28 * k, 600));
  } else if (dress === 'steps') {
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = pal.accent; ctx.fillRect(0, 0, W, H * 0.021);
    ctx.fillStyle = pal.accentSoft; ctx.beginPath(); ctx.arc(W * 0.76, H * 0.33, 330 * k, 0, Math.PI * 2); ctx.fill();
    const s = backOut(t / 0.5); if (s > 0) { ctx.save(); ctx.translate(W * 0.445, H * 0.365); ctx.scale(s, s); ctx.beginPath(); ctx.arc(0, 0, 300 * k, 0, Math.PI * 2); ctx.clip(); lastIn(ctx, last, W, H, -300 * k, -300 * k, 600 * k, 600 * k, 1.15); ctx.restore(); }
    const f = fit(ctx, (px) => bodyFont(px, 700), w.salon, wide, 2, 104 * k, 52 * k, H * 0.12, 1.08); ctx.save(); ctx.globalAlpha = ease((t - 0.3) / 0.3); ctx.fillStyle = pal.ink; ctx.font = bodyFont(f.px, 700); ctx.textAlign = 'left';
    f.lines.forEach((line, n) => ctx.fillText(line, x0, H * 0.61 + n * f.px * 1.08)); ctx.restore();
    const below = H * 0.61 + (f.lines.length - 1) * f.px * 1.08;
    pill(ctx, cta, x0, below + 40 * k, k, pal.accent, pal.onAccent, ease((t - 0.55) / 0.3), true); small(ctx, w.link, x0, below + 200 * k, k, pal.ink, ease((t - 0.8) / 0.3), 'left'); small(ctx, w.proof, x0, below + 250 * k, k, pal.ink, ease((t - 1) / 0.4) * 0.9, 'left', bodyFont(30 * k, 600));
  } else {
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    const x = W * 0.176; const y = H * 0.14; const aw = W * 0.648; const ah = H * 0.458;
    ctx.save(); ctx.beginPath(); ctx.moveTo(x, y + ah); ctx.lineTo(x, y + aw / 2); ctx.arc(x + aw / 2, y + aw / 2, aw / 2, Math.PI, 0); ctx.lineTo(x + aw, y + ah); ctx.closePath(); ctx.clip();
    lastIn(ctx, last, W, H, x, y, aw, ah, 1.08 + t * 0.01); twoInk(ctx, x, y, aw, ah, pal.accentDeep, '#F7E7C6'); ctx.restore();
    const star = (sx: number, sy: number, r: number, p: number) => { if (p <= 0) return; ctx.save(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 5 * k; ctx.lineJoin = 'round'; ctx.beginPath(); const n = Math.round(5 * clamp(p)); for (let i = 0; i <= n; i += 1) { const a = (i * 4 * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } ctx.stroke(); ctx.restore(); };
    star(W * 0.11, H * 0.19, 50 * k, (t - 0.3) / 0.5); star(W * 0.89, H * 0.54, 60 * k, (t - 0.5) / 0.5);
    const f = fit(ctx, (px) => softFont(px), w.salon, wide, 2, 120 * k, 54 * k, H * 0.1, 1.06); ctx.save(); ctx.globalAlpha = ease((t - 0.2) / 0.4); ctx.fillStyle = pal.accentDeep; ctx.font = softFont(f.px); ctx.textAlign = 'center';
    f.lines.forEach((line, n) => ctx.fillText(line, W / 2, H * 0.672 + n * f.px * 1.06)); ctx.restore();
    const below = H * 0.672 + (f.lines.length - 1) * f.px * 1.06;
    if (cta) { ctx.save(); ctx.globalAlpha = ease((t - 0.5) / 0.3); ctx.fillStyle = pal.accent; ctx.font = bodyFont(44 * k, 700); ctx.textAlign = 'center'; ctx.fillText(cta, W / 2, below + 82 * k); ctx.restore(); }
    small(ctx, w.link, W / 2, below + 146 * k, k, pal.accentDeep, ease((t - 0.7) / 0.3), 'center', monoFont(26 * k)); small(ctx, w.proof, W / 2, below + 196 * k, k, pal.accentDeep, ease((t - 0.95) / 0.4) * 0.9, 'center', bodyFont(28 * k, 600));
  }
  void cx; ctx.restore();
}
