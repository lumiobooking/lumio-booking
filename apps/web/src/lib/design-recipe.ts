/**
 * rt607 — LAYOUTS AS DATA.
 *
 * The designs used to be eight functions, one per layout: adding a look meant
 * writing code, so the feed could only ever show eight looks. A RECIPE is the
 * same thing written as data — a list of layers (a photo in a shape, a block
 * of colour, a line of type in a face, a strip of tape) on a 1080×1350 sheet —
 * and one renderer draws any recipe. A library can then hold dozens of looks
 * per trade, be added to without touching the renderer, and be chosen from
 * automatically (several drawn, the best kept).
 *
 * Three things make a recipe look made-by-hand rather than stamped out:
 *   • colour comes from the PHOTO (`tone`, `toneDeep`): the sheet is tinted
 *     with what the picture shows, so the two belong together;
 *   • paper has grain, cards have shadow, tape is not square;
 *   • type is fitted to its box — a long headline sets smaller, never spills.
 *
 * Only the post's own words are drawn (headline, booking line, shop, link).
 * A recipe may not invent copy: there is no layer for free text.
 */
import { coverRect } from './design-layout';
import { bodyFont, displayFont, fineFont, handFont, monoFont, softFont } from './design-draw';
import { fitBlock, shade, tint, type ComposeWords, type Pic } from './design-compose';
import { drawOccasion, occasionAccent, stream } from './design-occasion';
import { fontsReady } from './design-draw';

type Ctx = CanvasRenderingContext2D;
export const SHEET = { w: 1080, h: 1350 } as const;
/** rt608: the wide sheet (4:3, for Google). A phone shows its middle 16:9 band, so type stays between y 112 and 788. */
export const WIDE_SHEET = { w: 1200, h: 900 } as const;

/** A colour: a hex, or a name the renderer fills in from the post (`accent`) or its photo (`tone`). */
export type Tone = 'accent' | 'accentDeep' | 'accentSoft' | 'onAccent' | 'tone' | 'toneDeep' | 'paper' | 'ink' | 'cream' | 'white' | 'black' | `#${string}`;
export type Face = 'display' | 'soft' | 'softItalic' | 'fine' | 'fineItalic' | 'body' | 'bodyBold' | 'mono' | 'hand';
export type Role = 'headline' | 'cta' | 'salon' | 'link';
interface Box { x: number; y: number; w: number; h: number }

export type Layer =
  | { k: 'fill'; c: Tone }
  | { k: 'grain'; a?: number }
  | ({ k: 'photo'; i?: number; shape?: 'rect' | 'round' | 'arch' | 'circle' | 'pill'; r?: number; rot?: number; shadow?: boolean; border?: number; borderC?: Tone; blur?: number; dim?: number; zoom?: number; polaroid?: boolean } & Box)
  | ({ k: 'rect'; c: Tone; r?: number; rot?: number; a?: number; stroke?: number } & Box)
  | { k: 'ring'; x: number; y: number; r: number; c: Tone; w?: number }
  | { k: 'dot'; x: number; y: number; r: number; c: Tone }
  | { k: 'scrim'; side: 'bottom' | 'top' | 'left'; size: number; a?: number }
  | ({ k: 'text'; role: Role; face: Face; c: Tone; max: number; min?: number; lines?: number; lh?: number; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; cas?: 'upper' | 'lower'; track?: number; rot?: number; shadow?: boolean; outline?: number; chip?: Tone; arrow?: boolean } & Box)
  | { k: 'tape'; x: number; y: number; w: number; rot?: number; c?: Tone }
  | { k: 'star'; x: number; y: number; r: number; c: Tone }
  | { k: 'wave'; x: number; y: number; w: number; c: Tone; t?: number }
  | ({ k: 'checker'; n: number; c1: Tone; c2: Tone } & Box)
  | ({ k: 'plaid'; c: Tone; c2: Tone } & Box)
  | { k: 'holes'; x: number; y: number; h: number; n: number; c: Tone }
  | { k: 'zigzag'; x: number; y: number; w: number; c: Tone };

export interface Recipe {
  key: string;
  name: { vi: string; en: string };
  /** how many photos it shows at least, and at most */
  photos: [number, number];
  layers: Layer[];
  /** rt608: where an occasion's seal sits (centre, as a share of the sheet) — on the photo, clear of the type */
  seal: [number, number];
  /** rt608: the same look on the wide sheet (1200×900), and its seal */
  wide: Layer[];
  sealWide: [number, number];
}

// ------------------------------------------------------------------ colour (pure)

const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
const rgbOf = (hex: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); const n = m ? parseInt(m[1], 16) : 0x777777; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lumOf = (hex: string) => { const [r, g, b] = rgbOf(hex); return (r * 299 + g * 587 + b * 114) / 255000; };

/**
 * The two colours a photo lends its sheet: a pale tint and a deep shade of
 * what the picture mostly is. A grey picture lends a warm neutral rather than
 * plain grey. `avg` is the photo's average colour. Pure.
 */
export function photoTones(avg: [number, number, number]): { tone: string; toneDeep: string } {
  const [r, g, b] = avg; const hi = Math.max(r, g, b); const lo = Math.min(r, g, b);
  const sat = hi ? (hi - lo) / hi : 0;
  // little colour to go on: lean it warm so the sheet reads as paper, not as concrete
  const base: [number, number, number] = sat < 0.12 ? [r * 1.04, g, b * 0.93] : [r, g, b];
  const mix = (c: [number, number, number], to: number, k: number) => `#${c.map((v) => hex2(v + (to - v) * k)).join('')}`;
  return { tone: mix(base, 255, 0.8), toneDeep: mix(base, 0, 0.66) };
}

/** Every named colour for one post. Pure. */
/** rt621: the paper a shop's designs sit on — four stocks, all light enough to carry dark ink. */
export const PAPERS: Record<string, { paper: string; cream: string }> = {
  cream: { paper: '#F4EFE8', cream: '#FFF6E6' }, cool: { paper: '#EEF0EE', cream: '#F8F9F5' },
  blush: { paper: '#F6ECE9', cream: '#FFF2EC' }, sand: { paper: '#EFE6D8', cream: '#FBF0DC' },
};
export function paletteOf(accent: string, avg: [number, number, number] | null, paper?: string): Record<string, string> {
  const t = avg ? photoTones(avg) : { tone: '#EFE7DC', toneDeep: '#2A211B' };
  return { accent, accentDeep: shade(accent, 0.45), accentSoft: tint(accent, 0.78), onAccent: inkOn(accent), ...t, ...(PAPERS[String(paper)] ?? PAPERS.cream), ink: '#1B1917', white: '#FFFFFF', black: '#0E0D0C' };
}

/**
 * rt621: the face a HEADLINE is set in for this shop. A recipe names a face;
 * the shop's voice turns it — so one layout on two shops is not the same
 * poster. Only headlines turn: the small print, the hand and the mono keep
 * their part in the layout. Pure.
 */
export function voicedFace(face: Face, role: Role, voice?: string): Face {
  if (role !== 'headline' || face === 'hand' || face === 'mono') return face;
  const italic = face === 'softItalic' || face === 'fineItalic';
  if (voice === 'soft') return italic ? 'softItalic' : 'soft';
  if (voice === 'fine') return italic ? 'fineItalic' : 'fine';
  if (voice === 'bold') return italic ? 'bodyBold' : face === 'bodyBold' ? 'bodyBold' : 'display';
  return face;
}
export function colourOf(c: Tone, pal: Record<string, string>): string { return c.startsWith('#') ? c : pal[c] ?? '#000000'; }
/** Ink that reads on a fill: dark on light, cream on dark. Pure. */
export function inkOn(fill: string): string { return lumOf(fill) > 0.58 ? '#1B1917' : '#FFF6E6'; }

const FACE: Record<Face, (px: number) => string> = {
  display: displayFont, soft: (px) => softFont(px), softItalic: (px) => softFont(px, true), fine: (px) => fineFont(px), fineItalic: (px) => fineFont(px, true),
  body: (px) => bodyFont(px, 500), bodyBold: (px) => bodyFont(px, 700), mono: (px) => monoFont(px, true), hand: handFont,
};

/** The words for a role. The booking line gets its arrow only where the recipe asks. Pure. */
export function wordsFor(role: Role, w: ComposeWords): string {
  return String((role === 'headline' ? w.headline : role === 'cta' ? w.sub : role === 'salon' ? w.salon : w.link) ?? '').trim();
}

/** Which photo a layer shows when the post has fewer than the recipe would like: they go round again. Pure. */
export function photoIndex(i: number | undefined, have: number): number { return have > 0 ? (i ?? 0) % have : 0; }

/** Can this recipe be drawn with this many photos? Pure. */
export function recipeFits(r: Recipe, photos: number): boolean { return photos >= r.photos[0]; }

// ------------------------------------------------------------------ drawing (browser)

/** rt612: how a small scratch canvas is made — the page's own by default; the server hands in its own maker. */
let scratch: ((w: number, h: number) => HTMLCanvasElement) | null = null;
export function setScratchCanvas(make: typeof scratch) { scratch = make; }

function averageOf(p: Pic): [number, number, number] | null {
  try {
    const c = scratch ? scratch(12, 12) : document.createElement('canvas'); c.width = 12; c.height = 12;
    const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(p.el, 0, 0, 12, 12);
    const d = x.getImageData(0, 0, 12, 12).data; let r = 0; let g = 0; let b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4; return [r / n, g / n, b / n];
  } catch { return null; }
}

function shapePath(ctx: Ctx, shape: string, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (shape === 'circle') { ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); return; }
  if (shape === 'arch') { const q = w / 2; ctx.moveTo(x, y + q); ctx.arc(x + q, y + q, q, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); return; }
  const rr = shape === 'pill' ? Math.min(w, h) / 2 : shape === 'round' ? r : 0;
  if (!rr) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr); ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}

function turned(ctx: Ctx, cx: number, cy: number, deg: number | undefined, draw: () => void) {
  ctx.save(); if (deg) { ctx.translate(cx, cy); ctx.rotate((deg * Math.PI) / 180); ctx.translate(-cx, -cy); } draw(); ctx.restore();
}

function drawPhoto(ctx: Ctx, l: Extract<Layer, { k: 'photo' }>, s: number, pics: Pic[], pal: Record<string, string>, focus?: [number, number]) {
  const p = pics[photoIndex(l.i, pics.length)]; if (!p) return;
  const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s;
  turned(ctx, x + w / 2, y + h / 2, l.rot, () => {
    let px = x; let py = y; let pw = w; let ph = h;
    if (l.polaroid) {
      // a white card with a wide bottom margin; the photo sits inside it
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 34 * s; ctx.shadowOffsetY = 14 * s;
      ctx.fillStyle = '#FDFBF7'; ctx.fillRect(x, y, w, h); ctx.restore();
      const m = w * 0.055; px = x + m; py = y + m; pw = w - m * 2; ph = h - m - w * 0.2;
    } else if (l.shadow) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 44 * s; ctx.shadowOffsetY = 18 * s; ctx.fillStyle = '#000';
      shapePath(ctx, l.shape ?? 'rect', px, py, pw, ph, (l.r ?? 0) * s); ctx.fill(); ctx.restore();
    }
    if (l.border && !l.polaroid) {
      const b = l.border * s; ctx.fillStyle = colourOf(l.borderC ?? 'white', pal);
      shapePath(ctx, l.shape ?? 'rect', px - b, py - b, pw + b * 2, ph + b * 2, ((l.r ?? 0) + l.border) * s); ctx.fill();
    }
    ctx.save(); shapePath(ctx, l.polaroid ? 'rect' : l.shape ?? 'rect', px, py, pw, ph, (l.r ?? 0) * s); ctx.clip();
    const lead = photoIndex(l.i, pics.length) === 0;
    const r = coverRect(p.w, p.h, pw, ph, l.zoom ?? 1, lead ? focus?.[0] ?? 0.5 : 0.5, lead ? focus?.[1] ?? 0.5 : 0.5);
    ctx.filter = `${l.blur ? `blur(${l.blur * s}px) ` : ''}contrast(1.05) saturate(1.07)${l.dim ? ` brightness(${1 - l.dim})` : ''}`;
    ctx.drawImage(p.el, px + r.x, py + r.y, r.dw, r.dh);
    ctx.restore();
  });
}

/**
 * rt627 — WORDS STAY WHERE FACEBOOK'S PHOTO GRID STILL SHOWS THEM.
 *
 * A post of several pictures is shown on Facebook as a grid, and each tile is
 * cut from the middle of its picture: in the usual three-picture grid a 4:5
 * cover keeps only the middle five-sixths of its width (a real post,
 * 24/12/2026: the shop's name down the left edge was cut in half). So on the
 * tall sheet no word may sit in the outer tenth of the width: a text box that
 * reaches into it is pulled in and narrowed (its words then fit themselves to
 * the narrower box, as they always do). A name set up the side keeps its
 * length and moves in as a whole. Pictures, plates and colour still run to
 * the edge — only the words move. Pure.
 */
export const GRID_SAFE_X = 0.12; // the grid keeps the middle five-sixths (0.083 cut a side); the rest is breathing room
export function gridSafe<T extends Extract<Layer, { k: 'text' }>>(l: T): T {
  const lo = SHEET.w * GRID_SAFE_X; const hi = SHEET.w * (1 - GRID_SAFE_X);
  if (Math.abs(l.rot ?? 0) === 90) { // set up the side: what it covers across the sheet is its height, around its centre
    const cx = l.x + l.w / 2; const half = l.h / 2;
    const dx = cx - half < lo ? lo - (cx - half) : cx + half > hi ? hi - (cx + half) : 0;
    return dx ? { ...l, x: l.x + dx } : l;
  }
  const x0 = Math.max(l.x, lo); const x1 = Math.min(l.x + l.w, hi);
  if (x0 === l.x && x1 === l.x + l.w) return l;
  if (x1 - x0 < 120) return l; // a box that would all but vanish is left as drawn rather than crushed
  return { ...l, x: x0, w: x1 - x0 };
}

function drawText(ctx: Ctx, l: Extract<Layer, { k: 'text' }>, s: number, w: ComposeWords, pal: Record<string, string>) {
  let text = wordsFor(l.role, w); if (!text) return;
  if (l.arrow) text = `${text} →`;
  if (l.cas === 'upper') text = text.toLocaleUpperCase('vi'); else if (l.cas === 'lower') text = text.toLocaleLowerCase('vi');
  const face = FACE[voicedFace(l.face, l.role, w.sig?.voice)]; const lh = l.lh ?? 1.08; const track = l.track ?? 0;
  const x = l.x * s; const y = l.y * s; const bw = l.w * s; const bh = l.h * s;
  const setTrack = (px: number) => { (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${px * track}px`; };
  const measure = (t: string, px: number) => { ctx.font = face(px); setTrack(px); return ctx.measureText(t).width; };
  const pad = l.chip ? 0.36 : 0;
  const f = fitBlock(measure, text, bw * (l.chip ? 0.9 : 1), l.lines ?? 3, l.max * s, (l.min ?? Math.max(18, l.max * 0.34)) * s, bh / (1 + pad * 0.5), lh);
  const blockH = f.lines.length * f.px * lh;
  const top = l.valign === 'bottom' ? y + bh - blockH : l.valign === 'middle' ? y + (bh - blockH) / 2 : y;
  const align = l.align ?? 'left'; const ax = align === 'center' ? x + bw / 2 : align === 'right' ? x + bw : x;
  turned(ctx, x + bw / 2, y + bh / 2, l.rot, () => {
    ctx.font = face(f.px); setTrack(f.px); ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    const ink = colourOf(l.c, pal);
    f.lines.forEach((line, i) => {
      const base = top + f.px * 0.84 + i * f.px * lh;
      if (l.chip) {
        const lw = ctx.measureText(line).width; const px = f.px * pad; const lx = align === 'center' ? ax - lw / 2 : align === 'right' ? ax - lw : ax;
        ctx.fillStyle = colourOf(l.chip, pal); ctx.fillRect(lx - px, base - f.px * 0.9, lw + px * 2, f.px * 1.24);
      }
      if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = f.px * 0.22; }
      if (l.outline) { ctx.lineWidth = l.outline * s; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.strokeText(line, ax, base); }
      else { ctx.fillStyle = ink; ctx.fillText(line, ax, base); }
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    });
    setTrack(0);
  });
}

function grain(ctx: Ctx, W: number, H: number, a: number) {
  const rnd = stream(41); ctx.save();
  for (let i = 0; i < 2600; i += 1) { ctx.globalAlpha = a * (0.4 + rnd() * 0.6); ctx.fillStyle = rnd() > 0.5 ? '#000' : '#fff'; const q = 1 + rnd() * 2.2; ctx.fillRect(rnd() * W, rnd() * H, q, q); }
  ctx.restore();
}

/**
 * Draw one recipe onto a W×H canvas: the feed sheet (4:5), or with `shape`
 * 'wide' the wide one (4:3). For an occasion the season's colour stands in for
 * the shop's and the seal goes where the recipe says.
 */
export function drawRecipe(ctx: Ctx, W: number, H: number, recipe: Recipe, pics: Pic[], words: ComposeWords, shape: 'feed' | 'wide' = 'feed') {
  const wide = shape === 'wide'; const layers = wide ? recipe.wide : recipe.layers;
  const s = W / (wide ? WIDE_SHEET.w : SHEET.w); const pal = paletteOf(occasionAccent(words.occasion, words.accent), pics[0] ? averageOf(pics[0]) : null, words.sig?.paper);
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  for (const l of layers) {
    if (l.k === 'fill') { ctx.fillStyle = colourOf(l.c, pal); ctx.fillRect(0, 0, W, H); }
    else if (l.k === 'grain') grain(ctx, W, H, l.a ?? 0.05);
    else if (l.k === 'photo') drawPhoto(ctx, l, s, pics, pal, words.focus);
    else if (l.k === 'rect') {
      turned(ctx, (l.x + l.w / 2) * s, (l.y + l.h / 2) * s, l.rot, () => {
        ctx.globalAlpha = l.a ?? 1; shapePath(ctx, l.r ? 'round' : 'rect', l.x * s, l.y * s, l.w * s, l.h * s, (l.r ?? 0) * s);
        if (l.stroke) { ctx.lineWidth = l.stroke * s; ctx.strokeStyle = colourOf(l.c, pal); ctx.stroke(); } else { ctx.fillStyle = colourOf(l.c, pal); ctx.fill(); }
      });
    } else if (l.k === 'ring') { ctx.beginPath(); ctx.arc(l.x * s, l.y * s, l.r * s, 0, Math.PI * 2); ctx.lineWidth = (l.w ?? 3) * s; ctx.strokeStyle = colourOf(l.c, pal); ctx.stroke(); }
    else if (l.k === 'dot') { ctx.beginPath(); ctx.arc(l.x * s, l.y * s, l.r * s, 0, Math.PI * 2); ctx.fillStyle = colourOf(l.c, pal); ctx.fill(); }
    else if (l.k === 'scrim') {
      const z = l.size * s; const a = l.a ?? 0.6;
      const g = l.side === 'bottom' ? ctx.createLinearGradient(0, H - z, 0, H) : l.side === 'top' ? ctx.createLinearGradient(0, z, 0, 0) : ctx.createLinearGradient(z, 0, 0, 0);
      g.addColorStop(0, 'rgba(14,10,8,0)'); g.addColorStop(1, `rgba(14,10,8,${a})`); ctx.fillStyle = g;
      if (l.side === 'bottom') ctx.fillRect(0, H - z, W, z); else if (l.side === 'top') ctx.fillRect(0, 0, W, z); else ctx.fillRect(0, 0, z, H);
    } else if (l.k === 'text') drawText(ctx, wide ? l : gridSafe(l), s, words, pal);
    else if (l.k === 'tape') {
      const w = l.w * s; const h = w * 0.3;
      turned(ctx, l.x * s, l.y * s, l.rot, () => { ctx.globalAlpha = 0.82; ctx.fillStyle = colourOf(l.c ?? '#F3E7C2', pal); ctx.fillRect(l.x * s - w / 2, l.y * s - h / 2, w, h); ctx.globalAlpha = 0.16; ctx.fillStyle = '#000'; ctx.fillRect(l.x * s - w / 2, l.y * s - h / 2, w * 0.04, h); ctx.fillRect(l.x * s + w * 0.46, l.y * s - h / 2, w * 0.04, h); });
    } else if (l.k === 'star') {
      const r = l.r * s; const cx = l.x * s; const cy = l.y * s; ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath();
      for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; const q = i % 2 ? r * 0.22 : r; ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
      ctx.closePath(); ctx.fill();
    } else if (l.k === 'wave') {
      const w = l.w * s; ctx.beginPath(); ctx.moveTo(l.x * s, l.y * s);
      for (let i = 1; i <= 16; i += 1) ctx.lineTo(l.x * s + (w * i) / 16, l.y * s + Math.sin(i * 1.25) * 7 * s);
      ctx.lineWidth = (l.t ?? 6) * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = colourOf(l.c, pal); ctx.stroke();
    } else if (l.k === 'checker') {
      const q = (l.w * s) / l.n; const rows = Math.max(1, Math.round((l.h * s) / q));
      for (let r = 0; r < rows; r += 1) for (let c = 0; c < l.n; c += 1) { ctx.fillStyle = colourOf((r + c) % 2 ? l.c1 : l.c2, pal); ctx.fillRect(l.x * s + c * q, l.y * s + r * q, q + 0.5, q + 0.5); }
    } else if (l.k === 'plaid') {
      const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s; const a = colourOf(l.c, pal); const b = colourOf(l.c2, pal);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = a; ctx.fillRect(x, y, w, h);
      const step = 120 * s;
      for (let q = -step; q < Math.max(w, h) + step; q += step) {
        ctx.globalAlpha = 0.34; ctx.fillStyle = b; ctx.fillRect(x + q, y, 46 * s, h); ctx.fillRect(x, y + q, w, 46 * s);
        ctx.globalAlpha = 0.5; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x + q + 70 * s, y, 4 * s, h); ctx.fillRect(x, y + q + 70 * s, w, 4 * s);
      }
      ctx.restore();
    } else if (l.k === 'holes') {
      ctx.fillStyle = colourOf(l.c, pal); const gap = (l.h * s) / l.n;
      for (let i = 0; i < l.n; i += 1) { shapePath(ctx, 'round', l.x * s, l.y * s + i * gap + gap * 0.25, 30 * s, gap * 0.5, 6 * s); ctx.fill(); }
    } else if (l.k === 'zigzag') {
      const w = l.w * s; const n = 36; const q = w / n; ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath(); ctx.moveTo(l.x * s, l.y * s);
      for (let i = 0; i < n; i += 1) { ctx.lineTo(l.x * s + q * (i + 0.5), l.y * s - q * 0.6); ctx.lineTo(l.x * s + q * (i + 1), l.y * s); }
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  drawOccasion(ctx, W, H, words.occasion, { compose: 'recipe', shape, headline: words.headline, lang: words.lang, spot: wide ? recipe.sealWide : recipe.seal });
}

/** The cover drawn from a recipe: 1080×1350 JPEG. */
export async function designRecipe(photos: Blob[], words: ComposeWords, recipe: Recipe, shape: 'feed' | 'wide' = 'feed'): Promise<Blob> {
  const urls: string[] = [];
  try {
    await fontsReady();
    const pics: Pic[] = [];
    for (const b of photos.slice(0, recipe.photos[1])) {
      const u = URL.createObjectURL(b); urls.push(u);
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = u; });
      pics.push({ el: img, w: img.naturalWidth, h: img.naturalHeight });
    }
    const sheet = shape === 'wide' ? WIDE_SHEET : SHEET;
    const c = document.createElement('canvas'); c.width = sheet.w; c.height = sheet.h;
    drawRecipe(c.getContext('2d')!, c.width, c.height, recipe, pics, words, shape);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export'))), 'image/jpeg', 0.92));
  } finally { for (const u of urls) URL.revokeObjectURL(u); }
}
