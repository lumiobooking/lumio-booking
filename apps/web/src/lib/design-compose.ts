/**
 * rt592 — COMPOSED DESIGNS: each trade's own layout, not one frame for all.
 *
 * The house style (design-draw) sets words over one photo. A composition
 * places the PHOTOS too, in a layout borrowed from the trade's own world:
 * a nail salon's shade card, a kitchen's order ticket, a café's cup label,
 * a spa's slipped strips, a clinic's smile, a garden tag — plus two that suit
 * any trade (a full-bleed poster, a photo grid on a colour band). Display
 * type runs large, to the edge, sometimes on its side.
 *
 * Nothing is invented: only the post's own headline, line, salon name and
 * link are set. Drawn on a 1080×1350 canvas in the browser.
 */
import type { Subject } from './design-clear';
import { coverRect } from './design-layout';
import { drawOccasion, occasionAccent } from './design-occasion';
import { balancedLines, bodyFont, displayFont, fineFont, fontsReady, inkForFill, monoFont, softFont } from './design-draw';

export type Compose = 'poster' | 'grid' | 'ticket' | 'label' | 'swatch' | 'ritual' | 'smile' | 'tag';
export const COMPOSES: readonly Compose[] = ['poster', 'grid', 'ticket', 'label', 'swatch', 'ritual', 'smile', 'tag'];
export function isCompose(v: unknown): v is Compose { return (COMPOSES as readonly string[]).includes(String(v)); }

export interface ComposeWords { /** rt768: the one point each photo was read at, in the photos' order — for a photo whose product is not in `subjects` */ foci?: readonly (readonly [number, number] | null | undefined)[]; /** rt767: where the product is in each photo, in the photos' order (design-clear); null where it is not known */ subjects?: readonly (Subject | null | undefined)[]; /** rt621: the shop's own hand — the lettering of its headlines, the paper its designs sit on */ sig?: { voice?: string; paper?: string }; headline: string; sub: string; salon: string; link: string; accent: string; place?: 'top' | 'bottom'; focus?: [number, number]; /** rt598: the occasion the post is for ('christmas', 'tet', …) */ occasion?: string; /** rt600: the shop's language, for the words the design adds itself */ lang?: string }

type Ctx = CanvasRenderingContext2D;
type Pic = { el: CanvasImageSource; w: number; h: number };

// ------------------------------------------------------------------ pure helpers (tested)

/**
 * The largest size at which `text` sets in at most `maxLines` balanced lines
 * no wider than `maxW`. `measure(t, px)` is the width of `t` at `px`. At the
 * smallest size the lines are cut to `maxLines`. `maxH` caps the block's
 * height (lines × size × `lh`). Pure.
 */
export function fitBlock(measure: (t: string, px: number) => number, text: string, maxW: number, maxLines: number, maxPx: number, minPx: number, maxH = Infinity, lh = 1.1): { px: number; lines: string[] } {
  const step = Math.max(2, Math.round(maxPx * 0.04));
  let last: string[] = [];
  for (let px = maxPx; px >= minPx; px -= step) {
    const lines = balancedLines((t) => measure(t, px), text, maxW, 99);
    last = lines;
    if (lines.length <= maxLines && lines.length * px * lh <= maxH && lines.every((l) => measure(l, px) <= maxW)) return { px, lines };
  }
  const lines = balancedLines((t) => measure(t, minPx), text, maxW, 99);
  return { px: minPx, lines: (lines.length ? lines : last).slice(0, maxLines) };
}

/** "3 câu hỏi trước khi…" → the number that leads, and the rest. Pure. */
export function leadingNumber(text: string): { n: string; rest: string } | null {
  const m = /^\s*(\d{1,2})\s+(\S.*)$/.exec(String(text || ''));
  return m ? { n: m[1], rest: m[2].trim() } : null;
}

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [91, 63, 217];
}
const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
/** The colour lightened toward white by `t` (0–1). Pure. */
export function tint(hex: string, t: number): string { const [r, g, b] = rgb(hex); return `#${hex2(r + (255 - r) * t)}${hex2(g + (255 - g) * t)}${hex2(b + (255 - b) * t)}`; }
/** The colour darkened toward black by `t` (0–1). Pure. */
export function shade(hex: string, t: number): string { const [r, g, b] = rgb(hex); return `#${hex2(r * (1 - t))}${hex2(g * (1 - t))}${hex2(b * (1 - t))}`; }

/** How many photos a composition can show, and the fewest it needs. Pure. */
export function photosFor(key: Compose): { min: number; max: number } {
  if (key === 'grid') return { min: 2, max: 4 };
  if (key === 'swatch') return { min: 1, max: 4 };
  return { min: 1, max: 1 };
}

// ------------------------------------------------------------------ drawing helpers

const up = (t: string) => String(t || '').toLocaleUpperCase('vi');
/** rt600: the heading of the order slip, in the shop's language. Pure. */
export function slipTitle(lang?: string): string { return lang === 'vi' ? 'PHIẾU GỌI MÓN' : lang === 'fr' ? 'COMMANDE' : 'ORDER'; }
function spacing(ctx: Ctx, px: number) { try { (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${px}px`; } catch { /* older canvas: no tracking */ } }
function fit(ctx: Ctx, font: (px: number) => string, text: string, maxW: number, maxLines: number, maxPx: number, minPx: number, maxH = Infinity, lh = 1.1) {
  return fitBlock((t, px) => { ctx.font = font(px); return ctx.measureText(t).width; }, text, maxW, maxLines, maxPx, minPx, maxH, lh);
}
/** As few lines as the words allow: two if they fit at a good size, then three, then more. */
function fitFew(ctx: Ctx, font: (px: number) => string, text: string, maxW: number, maxPx: number, tries: [number, number][], lh = 1.1) {
  let f = { px: maxPx, lines: [] as string[] };
  for (const [n, min] of tries) {
    f = fit(ctx, font, text, maxW, n, maxPx, min, Infinity, lh);
    ctx.font = font(f.px);
    if (f.lines.every((l) => ctx.measureText(l).width <= maxW) && balancedLines((t) => ctx.measureText(t).width, text, maxW, 99).length <= n) break;
  }
  return f;
}
function pic(ctx: Ctx, p: Pic | undefined, x: number, y: number, w: number, h: number, focus?: [number, number], clip?: () => void) {
  if (!p) return;
  ctx.save();
  ctx.beginPath(); if (clip) clip(); else ctx.rect(x, y, w, h); ctx.clip();
  const r = coverRect(p.w, p.h, w, h, 1, focus?.[0] ?? 0.5, focus?.[1] ?? 0.5);
  ctx.filter = 'contrast(1.05) saturate(1.06)';
  ctx.drawImage(p.el, x + r.x, y + r.y, r.dw, r.dh);
  ctx.restore();
}
/** A small tracked capital label. */
function label(ctx: Ctx, text: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.save(); ctx.font = bodyFont(px, 700); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  spacing(ctx, px * 0.16); ctx.fillText(up(text), x, y); ctx.restore();
}
function lines(ctx: Ctx, ls: string[], x: number, y: number, lh: number, align: CanvasTextAlign = 'left') {
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ls.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
}
function wrap(ctx: Ctx, text: string, maxW: number, limit: number): string[] {
  const out: string[] = []; let cur = '';
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  return out.slice(0, limit);
}
function dashed(ctx: Ctx, x0: number, x1: number, y: number, color: string, s: number) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 3 * s; ctx.setLineDash([10 * s, 8 * s]); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.restore();
}
/** A slip of paper, tilted, holding typewriter lines. Returns nothing; sized to its content. */
function slip(ctx: Ctx, s: number, x: number, bottom: number, w: number, deg: number, paper: string, ink: string, rows: { text: string; bold?: boolean; rule?: boolean; px?: number }[]) {
  const pad = 32 * s; const inner = w - pad * 2;
  const laid: { ls: string[]; px: number; bold: boolean; rule: boolean }[] = [];
  let h = pad * 2;
  for (const r of rows) {
    if (r.rule) { laid.push({ ls: [], px: 0, bold: false, rule: true }); h += 34 * s; continue; }
    if (!r.text) continue;
    const px = Math.round((r.px ?? 30) * s);
    ctx.font = monoFont(px, !!r.bold);
    const ls = wrap(ctx, r.text, inner, 4);
    laid.push({ ls, px, bold: !!r.bold, rule: false }); h += ls.length * px * 1.45;
  }
  ctx.save();
  ctx.translate(x, bottom - h); ctx.rotate((deg * Math.PI) / 180);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 44 * s; ctx.shadowOffsetY = 18 * s; ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h); ctx.restore();
  let y = pad;
  ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (const r of laid) {
    if (r.rule) { dashed(ctx, pad, w - pad, y + 14 * s, ink, s); y += 34 * s; continue; }
    ctx.font = monoFont(r.px, r.bold);
    for (const l of r.ls) { y += r.px * 1.45; ctx.fillText(l, pad, y - r.px * 0.4); }
  }
  ctx.restore();
}
/** One line of display type set on its side. `dir` 1 reads top-to-bottom (right edge), -1 bottom-to-top (left edge). Returns the column's width, or 0 when the line cannot fit. */
function sideways(ctx: Ctx, text: string, font: (px: number) => string, color: string, H: number, edgeX: number, dir: 1 | -1, maxPx: number, minPx: number, pad: number): number {
  const t = up(text);
  const f = fit(ctx, font, t, H - pad * 2, 1, maxPx, minPx);
  ctx.font = font(f.px);
  if (f.lines.length !== 1 || f.lines[0] !== t || ctx.measureText(t).width > H - pad * 2) return 0;
  ctx.save();
  ctx.fillStyle = color; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  // room for the marks above Vietnamese capitals, which rise past the em box
  if (dir === 1) { ctx.translate(edgeX - f.px * 0.1, pad); ctx.rotate(Math.PI / 2); } else { ctx.translate(edgeX + f.px * 0.1, H - pad); ctx.rotate(-Math.PI / 2); }
  ctx.fillText(t, 0, f.px * 0.08);
  ctx.restore();
  return f.px * 1.26;
}

// ------------------------------------------------------------------ the compositions

function poster(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  pic(ctx, p[0], 0, 0, W, H, w.focus);
  ctx.fillStyle = 'rgba(24,12,4,.2)'; ctx.fillRect(0, 0, W, H);
  const stripH = 224 * s; const ink = inkForFill(w.accent);
  ctx.fillStyle = w.accent; ctx.fillRect(0, H - stripH, W, stripH);
  const f = fit(ctx, displayFont, up(w.headline), W - 64 * s, 3, 380 * s, 110 * s, 620 * s);
  const lh = f.px * 1.1; const blockH = f.lines.length * lh;
  const y0 = w.place === 'bottom' ? H - stripH - blockH - 24 * s : 36 * s;
  ctx.save(); ctx.font = displayFont(f.px); ctx.fillStyle = '#FFF4E0'; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 28 * s;
  lines(ctx, f.lines, 32 * s, y0 + f.px * 1.0, lh); ctx.restore();
  // the strip: the salon set large, the line under it, the link at the right
  const sf = fit(ctx, displayFont, up(w.salon), W * 0.56, 1, 84 * s, 40 * s);
  ctx.fillStyle = ink; ctx.font = displayFont(sf.px); lines(ctx, [sf.lines[0] ?? ''], 40 * s, H - stripH + 110 * s, 0);
  ctx.font = bodyFont(28 * s, 600); lines(ctx, [w.sub], 40 * s, H - stripH + 168 * s, 0);
  ctx.font = bodyFont(28 * s, 700); lines(ctx, wrap(ctx, w.link ? `${w.link} →` : '', W * 0.36, 1), W - 40 * s, H - stripH + 168 * s, 0, 'right');
}

function grid(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  const g = 8 * s; const bandH = 286 * s; const rowH = (H - bandH - 2 * g) / 2; const half = (W - g) / 2;
  ctx.fillStyle = '#F3EFE9'; ctx.fillRect(0, 0, W, H);
  const n = Math.min(4, p.length); const y2 = rowH + g + bandH + g;
  if (n >= 4) { pic(ctx, p[0], 0, 0, half, rowH); pic(ctx, p[1], half + g, 0, half, rowH); pic(ctx, p[2], 0, y2, half, rowH); pic(ctx, p[3], half + g, y2, half, rowH); }
  else if (n === 3) { pic(ctx, p[0], 0, 0, W, rowH, w.focus); pic(ctx, p[1], 0, y2, half, rowH); pic(ctx, p[2], half + g, y2, half, rowH); }
  else { pic(ctx, p[0], 0, 0, W, rowH, w.focus); pic(ctx, p[1] ?? p[0], 0, y2, W, rowH); }
  const top = rowH + g; const ink = inkForFill(w.accent);
  ctx.fillStyle = w.accent; ctx.fillRect(0, top, W, bandH);
  let f = fit(ctx, displayFont, up(w.headline), W - 80 * s, 1, 200 * s, 110 * s);
  if (f.lines.length > 1 || (ctx.font = displayFont(f.px), ctx.measureText(f.lines[0] ?? '').width > W - 80 * s)) f = fit(ctx, displayFont, up(w.headline), W - 80 * s, 2, 98 * s, 56 * s);
  const lh = f.px * 1.1; const blockH = f.lines.length * lh;
  ctx.fillStyle = ink; ctx.font = displayFont(f.px);
  lines(ctx, f.lines, 40 * s, top + (bandH - 52 * s - blockH) / 2 + f.px * 1.0, lh);
  label(ctx, w.salon, 40 * s, top + bandH - 26 * s, 24 * s, ink);
  label(ctx, `${w.sub} →`, W - 40 * s, top + bandH - 26 * s, 24 * s, ink, 'right');
}

function ticket(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  pic(ctx, p[0], 0, 0, W, H, w.focus);
  ctx.fillStyle = 'rgba(24,12,4,.18)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 24 * s;
  const col = sideways(ctx, w.headline, displayFont, '#FFF4E0', H, W - 36 * s, 1, 340 * s, 170 * s, 28 * s);
  ctx.restore();
  // the salon on a tab of its colour
  ctx.font = bodyFont(24 * s, 700); spacing(ctx, 24 * s * 0.16);
  const tw = ctx.measureText(up(w.salon)).width; spacing(ctx, 0);
  ctx.fillStyle = w.accent; ctx.fillRect(0, 48 * s, tw + 72 * s, 60 * s);
  label(ctx, w.salon, 40 * s, 88 * s, 24 * s, inkForFill(w.accent));
  const paperW = col ? Math.min(600 * s, W - col - 90 * s) : 680 * s;
  slip(ctx, s, 44 * s, H - 150 * s, paperW, -5, '#FFFDF5', '#1E1206', [
    { text: slipTitle(w.lang), bold: true }, { text: '', rule: true },
    { text: `1 x ${up(w.headline)}`, bold: true, px: 32 }, { text: `  + ${w.sub}` }, { text: '', rule: true },
    { text: w.link ? `${w.link} →` : '', px: 24 },
  ]);
}

function labelCup(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  const ink = shade(w.accent, 0.62);
  ctx.fillStyle = tint(w.accent, 0.72); ctx.fillRect(0, 0, W, H);
  const cx = 800 * s, cy = 830 * s, r = 420 * s;
  pic(ctx, p[0], cx - r, cy - r, r * 2, r * 2, w.focus, () => ctx.arc(cx, cy, r, 0, Math.PI * 2));
  const f = fit(ctx, softFont, String(w.headline || '').toLocaleLowerCase('vi'), W - 48 * s, 2, 300 * s, 110 * s);
  ctx.save(); ctx.font = softFont(f.px); ctx.fillStyle = ink; spacing(ctx, -f.px * 0.04);
  lines(ctx, f.lines, 20 * s, 24 * s + f.px * 0.86, f.px * 0.98); ctx.restore();
  slip(ctx, s, 40 * s, H - 110 * s, 560 * s, 4, '#FFFDF5', ink, [
    { text: up(w.salon), bold: true }, { text: '', rule: true }, { text: w.sub, px: 32, bold: true }, { text: '', rule: true }, { text: w.link ? `${w.link} →` : '', px: 24 },
  ]);
}

function swatch(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  ctx.fillStyle = '#F6EFE7'; ctx.fillRect(0, 0, W, H);
  const ink = '#1B1917';
  let col = sideways(ctx, w.headline, displayFont, w.accent, H, 16 * s, -1, 300 * s, 150 * s, 24 * s);
  const headUsed = col > 0;
  if (!col) col = sideways(ctx, w.salon, displayFont, w.accent, H, 16 * s, -1, 300 * s, 90 * s, 24 * s);
  const x0 = Math.max(300 * s, 16 * s + col + 8 * s); const gap = 30 * s; const tw = (W - x0 - 40 * s - gap) / 2;
  const n = Math.min(4, p.length);
  const boxes: [number, number, number, number][] = n >= 4
    ? [[x0, 48, tw, 516], [x0 + tw + gap, 172, tw, 516], [x0, 596, tw, 516], [x0 + tw + gap, 720, tw, 452]].map(([a, b, c, d]) => [a, b * s, c, d * s] as [number, number, number, number])
    : n === 3 ? [[x0, 48 * s, tw, 516 * s], [x0 + tw + gap, 172 * s, tw, 940 * s], [x0, 596 * s, tw, 516 * s]]
      : n === 2 ? [[x0, 48 * s, tw, 900 * s], [x0 + tw + gap, 172 * s, tw, 900 * s]]
        : [[x0, 60 * s, tw * 2 + gap, 1060 * s]];
  boxes.forEach(([x, y, bw, bh], i) => {
    const ry = Math.min(bh * 0.58, bw * 0.9); const r = 28 * s;
    pic(ctx, p[i], x, y, bw, bh, i === 0 ? w.focus : undefined, () => {
      ctx.moveTo(x, y + ry); ctx.ellipse(x + bw / 2, y + ry, bw / 2, ry, 0, Math.PI, 0);
      ctx.lineTo(x + bw, y + bh - r); ctx.arcTo(x + bw, y + bh, x + bw - r, y + bh, r); ctx.lineTo(x + r, y + bh); ctx.arcTo(x, y + bh, x, y + bh - r, r); ctx.closePath();
    });
    if (n > 1) {
      const t = `N°0${i + 1}`; ctx.font = monoFont(22 * s, true); const lw = ctx.measureText(t).width + 28 * s;
      ctx.fillStyle = '#FFFDF8'; ctx.fillRect(x + 16 * s, y + bh - 68 * s, lw, 44 * s);
      ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(t, x + 30 * s, y + bh - 38 * s);
    }
  });
  if (n >= 2) {
    // a long shop name is set smaller rather than run off the edge
    let px = 22 * s;
    for (; px > 13 * s; px -= s) { ctx.font = bodyFont(px, 700); spacing(ctx, px * 0.16); const wd = ctx.measureText(up(w.salon)).width; spacing(ctx, 0); if (wd <= tw) break; }
    label(ctx, w.salon, x0 + tw + gap, 96 * s, px, ink);
  }
  const avail = W - x0 - 40 * s;
  const line = headUsed ? w.sub : w.headline;
  const f = fit(ctx, (px) => softFont(px, true), line, avail, headUsed ? 1 : 2, 76 * s, 38 * s);
  ctx.fillStyle = ink; ctx.font = softFont(f.px, true);
  const baseY = 1262 * s - (f.lines.length - 1) * f.px * 1.05;
  lines(ctx, f.lines, x0, baseY, f.px * 1.05);
  ctx.font = bodyFont(26 * s, 700); lines(ctx, wrap(ctx, w.link ? `${headUsed ? '' : `${w.sub} · `}${w.link} →` : w.sub, avail, 1), x0, 1318 * s, 0);
}

function ritual(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  const ink = '#2B2118';
  ctx.fillStyle = '#E7DCCB'; ctx.fillRect(0, 0, W, H);
  // one photo, cut in two strips that have slipped past each other
  const strip = (x: number, y: number, sw: number, sh: number, dy: number) => {
    if (!p[0]) return;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, sw, sh); ctx.clip();
    const bx = 592 * s, bw = 488 * s, bh = H + 120 * s;
    const r = coverRect(p[0].w, p[0].h, bw, bh, 1, w.focus?.[0] ?? 0.5, w.focus?.[1] ?? 0.5);
    ctx.filter = 'contrast(1.05) saturate(1.06)'; ctx.drawImage(p[0].el, bx + r.x, dy + r.y, r.dw, r.dh);
    ctx.restore();
  };
  strip(592 * s, 0, 224 * s, 1120 * s, -60 * s);
  strip(828 * s, 128 * s, 252 * s, H - 128 * s, 68 * s);
  label(ctx, w.salon, 56 * s, 84 * s, 22 * s, ink);
  const f = fitFew(ctx, fineFont, w.headline, 500 * s, 210 * s, [[2, 120 * s], [3, 92 * s], [5, 68 * s]], 0.98);
  ctx.fillStyle = ink; ctx.font = fineFont(f.px); spacing(ctx, -f.px * 0.015);
  lines(ctx, f.lines, 52 * s, 150 * s + f.px * 0.82, f.px * 0.98); spacing(ctx, 0);
  let y = 150 * s + f.lines.length * f.px * 0.98 + 56 * s;
  ctx.fillStyle = ink; ctx.fillRect(56 * s, y, 488 * s, 2 * s); y += 84 * s;
  const sf = fit(ctx, (px) => fineFont(px, true), w.sub, 488 * s, 2, 64 * s, 40 * s);
  ctx.font = fineFont(sf.px, true); lines(ctx, sf.lines, 56 * s, y, sf.px * 1.08);
  ctx.font = bodyFont(26 * s, 700); lines(ctx, wrap(ctx, w.link ? `${w.link} →` : '', 500 * s, 1), 56 * s, H - 52 * s, 0);
}

function arcText(ctx: Ctx, text: string, cx: number, cy: number, R: number, px: number, color: string) {
  ctx.save(); ctx.font = bodyFont(px, 700); ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const chars = Array.from(text.normalize('NFC'));
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = Math.PI / 2 + total / R / 2;
  chars.forEach((c, i) => {
    const ang = a - widths[i] / 2 / R;
    ctx.save(); ctx.translate(cx + R * Math.cos(ang), cy + R * Math.sin(ang)); ctx.rotate(ang - Math.PI / 2); ctx.fillText(c, 0, 0); ctx.restore();
    a -= widths[i] / R;
  });
  ctx.restore();
}

function smile(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  const ink = '#0D1F33';
  ctx.fillStyle = '#F2F6FB'; ctx.fillRect(0, 0, W, H);
  const lead = leadingNumber(w.headline);
  let curve = w.sub;
  if (lead) {
    ctx.save(); ctx.font = displayFont(1040 * s); ctx.fillStyle = w.accent; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillText(lead.n, -30 * s, 930 * s); ctx.restore();
    curve = lead.rest;
  } else {
    const f = fit(ctx, displayFont, up(w.headline), 410 * s, 5, 170 * s, 70 * s);
    ctx.fillStyle = w.accent; ctx.font = displayFont(f.px); lines(ctx, f.lines, 44 * s, 96 * s + f.px, f.px * 1.1);
  }
  const x = 472 * s, y = 112 * s, bw = 564 * s, bh = 800 * s, r = bw / 2;
  pic(ctx, p[0], x, y, bw, bh, w.focus, () => { ctx.moveTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + bw, y + bh - r); ctx.arc(x + r, y + bh - r, r, 0, Math.PI); ctx.closePath(); });
  // the words along a smile
  const R = 640 * s; let px = 70 * s;
  for (; px > 38 * s; px -= 2 * s) { ctx.font = bodyFont(px, 700); if (ctx.measureText(curve).width <= R * 1.85) break; }
  arcText(ctx, curve, W / 2, 1190 * s - R, R, px, ink);
  label(ctx, w.salon, 44 * s, H - 48 * s, 22 * s, ink);
  const chip = lead ? `${w.sub} →` : (w.link ? `${w.link} →` : '');
  if (chip) {
    ctx.font = bodyFont(28 * s, 700); const cw = ctx.measureText(chip).width + 72 * s;
    ctx.fillStyle = '#FFD84A'; ctx.fillRect(W - cw, H - 96 * s, cw, 96 * s);
    ctx.fillStyle = ink; lines(ctx, [chip], W - 36 * s, H - 36 * s, 0, 'right');
  }
}

function tag(ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) {
  const ink = shade(w.accent, 0.6);
  ctx.fillStyle = '#EFE6D2'; ctx.fillRect(0, 0, W, H);
  const x = 300 * s, y = 48 * s, bw = 732 * s, bh = 808 * s, r = bw / 2;
  pic(ctx, p[0], x, y, bw, bh, w.focus, () => { ctx.moveTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + bw, y + bh); ctx.lineTo(x, y + bh); ctx.closePath(); });
  // the string, then the kraft tag
  ctx.save(); ctx.strokeStyle = '#6B4A2B'; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(212 * s, 180 * s); ctx.bezierCurveTo(180 * s, 120 * s, 220 * s, 80 * s, 244 * s, 44 * s); ctx.stroke(); ctx.restore();
  ctx.save(); ctx.translate(68 * s, 160 * s); ctx.rotate((-8 * Math.PI) / 180);
  const tw = 360 * s; const pad = 28 * s; const inner = tw - pad * 2;
  ctx.font = monoFont(30 * s, true); const a = wrap(ctx, w.salon, inner, 3);
  ctx.font = monoFont(25 * s); const b = wrap(ctx, w.sub, inner, 3);
  const th = 76 * s + a.length * 42 * s + 20 * s + b.length * 36 * s + pad;
  ctx.save(); ctx.shadowColor = 'rgba(40,30,10,.3)'; ctx.shadowBlur = 28 * s; ctx.shadowOffsetY = 12 * s; ctx.fillStyle = '#C9A46A'; ctx.fillRect(0, 0, tw, th); ctx.restore();
  ctx.fillStyle = '#EFE6D2'; ctx.beginPath(); ctx.arc(tw / 2, 34 * s, 12 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2B1E10'; ctx.font = monoFont(30 * s, true); lines(ctx, a, pad, 76 * s + 30 * s, 42 * s);
  ctx.font = monoFont(25 * s); lines(ctx, b, pad, 76 * s + a.length * 42 * s + 20 * s + 26 * s, 36 * s);
  ctx.restore();
  let f = fit(ctx, (px) => softFont(px, true), w.headline, W - 80 * s, 2, 264 * s, 96 * s);
  const room = 400 * s; if (f.lines.length * f.px * 0.98 > room) f = { ...f, px: room / (f.lines.length * 0.98) };
  ctx.save(); ctx.fillStyle = ink; ctx.font = softFont(f.px, true); spacing(ctx, -f.px * 0.035);
  lines(ctx, f.lines, 44 * s, 812 * s + f.px * 0.8, f.px * 0.98); ctx.restore();
  ctx.fillStyle = ink; ctx.fillRect(56 * s, H - 104 * s, W - 104 * s, 2 * s);
  label(ctx, w.salon, 56 * s, H - 50 * s, 22 * s, ink);
  ctx.font = bodyFont(26 * s, 700); lines(ctx, wrap(ctx, w.link ? `${w.link} →` : '', W * 0.5, 1), W - 48 * s, H - 50 * s, 0, 'right');
}

/** The drawing kit, for the other shapes of the same designs (design-wide). */
export const kit = { up, spacing, fit, fitFew, pic, label, lines, wrap, slip };
export type { Pic };

const DRAW: Record<Compose, (ctx: Ctx, W: number, H: number, s: number, p: Pic[], w: ComposeWords) => void> = {
  poster, grid, ticket, label: labelCup, swatch, ritual, smile, tag,
};

/** Draw one composition on a canvas. A composition short of photos falls back to the poster. */
export function drawCompose(ctx: Ctx, W: number, H: number, key: Compose, pics: Pic[], words: ComposeWords) {
  const k: Compose = pics.length >= photosFor(key).min ? key : 'poster';
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  // rt598: for an occasion the season's colour stands in for the shop's, then the ornament and seal go on top
  DRAW[k](ctx, W, H, W / 1080, pics, { ...words, accent: occasionAccent(words.occasion, words.accent) });
  ctx.restore();
  drawOccasion(ctx, W, H, words.occasion, { compose: k, shape: 'feed', place: words.place, headline: words.headline, focus: words.focus, lang: words.lang });
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
}

/** The composed cover: 1080×1350 JPEG. */
export async function designComposed(photos: Blob[], words: ComposeWords, key: Compose): Promise<Blob> {
  const urls: string[] = [];
  try {
    await fontsReady();
    const pics: Pic[] = [];
    for (const b of photos.slice(0, photosFor(key).max)) {
      const u = URL.createObjectURL(b); urls.push(u);
      const img = await loadImg(u); pics.push({ el: img, w: img.naturalWidth, h: img.naturalHeight });
    }
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const ctx = c.getContext('2d')!;
    drawCompose(ctx, c.width, c.height, key, pics, words);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', 0.92));
  } finally { for (const u of urls) URL.revokeObjectURL(u); }
}
