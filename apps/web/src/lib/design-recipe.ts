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
import { clearViews, detailOf, liven, type Clear, type Detail, type Laid } from './design-clear';
import { coverRect } from './design-layout';
import { bodyFont, brushFont, displayFont, fineFont, grandFont, handFont, markerFont, monoFont, signFont, softFont, swashFont } from './design-draw';
import { fitBlock, shade, tint, type ComposeWords, type Pic } from './design-compose';
import { drawOccasion, isOccasion, OCCASION_LOOK, occasionAccent, sealWords, stream, type Occasion } from './design-occasion';
import { drawArt } from './design-art';
import { cutEdge, drawBurst, drawPaper, drawPen, drawRays, drawScan, drawStamp, drawTape, drawWindow, lay, poly, printArt, seedOf, setLock, tornEdge, type PenShape } from './design-hand';
import { fontsReady } from './design-draw';

type Ctx = CanvasRenderingContext2D;
export const SHEET = { w: 1080, h: 1350 } as const;
/** rt608: the wide sheet (4:3, for Google). A phone shows its middle 16:9 band, so type stays between y 112 and 788. */
export const WIDE_SHEET = { w: 1200, h: 900 } as const;

/**
 * rt719: the square sheet, for Facebook. Its three-photo grid comes in two forms (a 2:3 first tile, or a 1:2 one with
 * two squares; both measured on the same Page on 28/12/2026), so no one shape fits it. Four square pictures are shown
 * as four equal squares, and nothing is cut.
 */
export const SQUARE_SHEET = { w: 1080, h: 1080 } as const;

/**
 * rt720: the tall cover of a three-photo Facebook post (1:2). One form of that grid shows all of it, the other its
 * middle 1080×1620: everything set on the page stands inside that middle, and only grounds and photos run past it.
 */
export const LEAD_SHEET = { w: 1080, h: 2160, inner: 1620 } as const;

/** A colour: a hex, or a name the renderer fills in from the post (`accent`) or its photo (`tone`). */
export type Tone = 'accent' | 'accentDeep' | 'accentSoft' | 'onAccent' | 'tone' | 'toneDeep' | 'paper' | 'ink' | 'cream' | 'white' | 'black' | `#${string}`;
export type Face = 'display' | 'soft' | 'softItalic' | 'fine' | 'fineItalic' | 'body' | 'bodyBold' | 'mono' | 'hand' | 'sign' | 'brush' | 'swash' | 'marker' | 'grand';
/** greet / event / greeting: the day's fixed greeting ("Merry", "CHRISTMAS", both) — nothing when the post is for no day */
export type Role = 'headline' | 'cta' | 'salon' | 'link' | 'greet' | 'event' | 'greeting';
interface Box { x: number; y: number; w: number; h: number }

export type Layer =
  | { k: 'fill'; c: Tone }
  | { k: 'grain'; a?: number }
  | ({ k: 'photo'; i?: number; shape?: 'rect' | 'round' | 'arch' | 'circle' | 'pill'; r?: number; rot?: number; shadow?: boolean; border?: number; borderC?: Tone; blur?: number; dim?: number; zoom?: number; polaroid?: boolean; /** rt741: the edge cut with scissors, or torn; `edge` = the white paper left around the picture */ cut?: number; torn?: number; edge?: number; /** rt691: printed in two inks (shadows, lights), like a risograph */ duo?: [Tone, Tone] } & Box)
  | ({ k: 'rect'; c: Tone; r?: number; rot?: number; a?: number; stroke?: number; shadow?: boolean; cut?: number; torn?: number } & Box)
  | { k: 'ring'; x: number; y: number; r: number; c: Tone; w?: number }
  | { k: 'dot'; x: number; y: number; r: number; c: Tone }
  | { k: 'scrim'; side: 'bottom' | 'top' | 'left'; size: number; a?: number }
  | ({ k: 'text'; role: Role; face: Face; c: Tone; max: number; min?: number; lines?: number; lh?: number; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; cas?: 'upper' | 'lower'; track?: number; rot?: number; shadow?: boolean; outline?: number; chip?: Tone; arrow?: boolean; /** rt691: each letter on its own scrap of paper */ tiles?: boolean; /** a highlighter stroke behind each line */ mark?: Tone; /** a second, shifted print of the line in this ink */ echo?: Tone; /** room kept clear inside the box, each side */ pad?: number; /** rt741: set as a lock-up (one word large, the others around it) */ lock?: { face2: Face; c2: Tone; off?: Tone; mark?: 'under' | 'ring' | 'swipe'; markC?: Tone; worn?: boolean; small?: number; caps?: boolean; caps2?: boolean } } & Box)
  | { k: 'tape'; x: number; y: number; w: number; rot?: number; c?: Tone; hand?: boolean }
  | { k: 'star'; x: number; y: number; r: number; c: Tone }
  | { k: 'wave'; x: number; y: number; w: number; c: Tone; t?: number }
  | ({ k: 'checker'; n: number; c1: Tone; c2: Tone } & Box)
  | ({ k: 'plaid'; c: Tone; c2: Tone } & Box)
  | { k: 'holes'; x: number; y: number; h: number; n: number; c: Tone }
  | { k: 'zigzag'; x: number; y: number; w: number; c: Tone }
  // rt691 — things made by hand: torn paper, ruled sheets, pen marks, tags, stubs, cut shapes, photo corners
  | { k: 'torn'; y: number; c: Tone; side?: 'bottom' | 'top'; seed?: number }
  | ({ k: 'sheet'; kind: 'grid' | 'dots' | 'lines'; c: Tone; gap?: number } & Box)
  | ({ k: 'doodle'; shape: 'arrow' | 'circle' | 'underline' | 'star' | 'check' | 'box' | 'clip'; c: Tone; rot?: number; t?: number; flip?: boolean } & Box)
  | ({ k: 'tag'; c: Tone; rot?: number } & Box)
  | ({ k: 'stub'; c: Tone; rot?: number; cut?: number } & Box)
  | ({ k: 'blob'; c: Tone; rot?: number; seed?: number; shadow?: boolean } & Box)
  | ({ k: 'corners'; c: Tone; size?: number } & Box)
  // rt740 — a piece of our own cut-paper art (design-art), in up to three tones
  | ({ k: 'art'; s: string; c: Tone; c2?: Tone; c3?: Tone; rot?: number; flip?: boolean; shadow?: boolean; /** rt741: printed like a linocut */ ink?: boolean } & Box)
  // rt741 — the workbench (design-hand)
  | { k: 'paper'; kind: 'fibre' | 'fold' | 'crumple' | 'halftone'; c?: Tone; a?: number }
  | { k: 'scan' }
  | ({ k: 'window'; shape: string; c: Tone; kind?: 'fibre' | 'crumple' } & Box)
  | { k: 'burst'; x: number; y: number; r: number; n?: number; c: Tone; deep?: number }
  | { k: 'rays'; x: number; y: number; r: number; n?: number; c: Tone; a?: number }
  | ({ k: 'pen'; shape: PenShape; c: Tone; t?: number; rot?: number; flip?: boolean } & Box)
  | { k: 'stamp'; x: number; y: number; r: number; c: Tone; s: string; rot?: number; ground?: Tone };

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
  /** rt740: made for one day of the year — it says the day itself, so no seal or ornament is laid over it */
  event?: boolean;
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

/** rt691: the faces cut-out letters are taken from, in turn — as if from different headlines. */
const TILE_FACES: Face[] = ['display', 'soft', 'mono', 'display', 'softItalic'];
export const FACE: Record<Face, (px: number) => string> = {
  display: displayFont, soft: (px) => softFont(px), softItalic: (px) => softFont(px, true), fine: (px) => fineFont(px), fineItalic: (px) => fineFont(px, true),
  body: (px) => bodyFont(px, 500), bodyBold: (px) => bodyFont(px, 700), mono: (px) => monoFont(px, true), hand: handFont, sign: signFont, brush: brushFont, swash: swashFont, marker: markerFont, grand: grandFont,
};

/** "Merry Christmas" in English; Vietnamese and French keep small letters but for the names. Pure. */
export function greetingLine(occasion: Occasion, a: string, b: string): string {
  const low = b.toLocaleLowerCase('vi'); const up = (x: string) => x.charAt(0).toLocaleUpperCase('vi') + x.slice(1);
  if (b === OCCASION_LOOK[occasion].en[1]) return `${a} ${low.replace(/(^|[\s-])(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toLocaleUpperCase('vi'))}`;
  return `${a} ${low.split(' ').map((x) => (/^(valentine|halloween|friday|noël|pâques|st-valentin)$/.test(x) ? up(x) : x)).join(' ')}`;
}

/** The words for a role. The booking line gets its arrow only where the recipe asks. Pure. */
export function wordsFor(role: Role, w: ComposeWords): string {
  if (role === 'greet' || role === 'event' || role === 'greeting') {
    if (!isOccasion(w.occasion)) return '';
    const [a, b] = sealWords(w.occasion, w.headline, w.lang);
    return role === 'greet' ? a : role === 'event' ? b : greetingLine(w.occasion, a, b);
  }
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

/** rt768: what there is to see where, once a photo. */
const details = new WeakMap<object, Detail | null>();
function detailIn(p: Pic): Detail | null {
  const k = p.el as object; if (details.has(k)) return details.get(k)!; let out: Detail | null = null;
  try {
    const cols = p.w >= p.h ? 40 : Math.max(8, Math.round((40 * p.w) / p.h)); const rows = p.w >= p.h ? Math.max(8, Math.round((40 * p.h) / p.w)) : 40;
    const c = scratch ? scratch(cols, rows) : document.createElement('canvas'); c.width = cols; c.height = rows; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(p.el, 0, 0, cols, rows);
    out = detailOf(x.getImageData(0, 0, cols, rows).data, cols, rows);
  } catch { /* a picture that cannot be read is framed as it was */ }
  details.set(k, out); return out;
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

function drawPhoto(ctx: Ctx, l: Extract<Layer, { k: 'photo' }>, s: number, pics: Pic[], pal: Record<string, string>, focus?: [number, number], seed = 1, /** rt767: where the photo was found to show its subject best */ laid?: Laid, foci?: ComposeWords['foci']) {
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
    const hand = l.cut || l.torn;
    if (hand) { // rt741: a print cut out with scissors, or torn off — the white paper shows around it
      const b = (l.edge ?? 0) * s; const edge = l.torn ? tornEdge(px - b, py - b, pw + b * 2, ph + b * 2, seed + l.torn, 11 * s) : cutEdge(px - b, py - b, pw + b * 2, ph + b * 2, seed + (l.cut ?? 0));
      lay(ctx, s, () => poly(ctx, edge), '#FBF8F1');
      ctx.save(); poly(ctx, l.torn ? tornEdge(px, py, pw, ph, seed + l.torn + 5, 7 * s) : b ? cutEdge(px, py, pw, ph, seed + 9, 0.004) : edge); ctx.clip();
    } else { ctx.save(); shapePath(ctx, l.polaroid ? 'rect' : l.shape ?? 'rect', px, py, pw, ph, (l.r ?? 0) * s); ctx.clip(); }
    const at = photoIndex(l.i, pics.length); const own = (at === 0 ? focus : undefined) ?? foci?.[at] ?? undefined; // rt768: every photo by its own point, not the first alone
    const r = laid ? { x: laid.x * s, y: laid.y * s, dw: laid.w * s, dh: laid.h * s } : liven(coverRect(p.w, p.h, pw, ph, l.zoom ?? 1, own?.[0] ?? 0.5, own?.[1] ?? ((l.zoom ?? 1) > 1.25 ? 0.34 : 0.5)), pw, ph, l.blur ? null : detailIn(p)); // rt741: a close-up with no marked subject looks a little above the middle, where a face or the work is
    ctx.filter = `${l.blur ? `blur(${l.blur * s}px) ` : ''}contrast(1.05) saturate(1.07)${l.dim ? ` brightness(${1 - l.dim})` : ''}`;
    if (l.duo) ctx.filter = 'grayscale(1) contrast(1.25)';
    ctx.drawImage(p.el, px + r.x, py + r.y, r.dw, r.dh);
    if (l.duo) { // two inks: the darks take the first, the lights the second
      ctx.filter = 'none';
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = colourOf(l.duo[0], pal); ctx.fillRect(px, py, pw, ph);
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = colourOf(l.duo[1], pal); ctx.fillRect(px, py, pw, ph);
      ctx.globalCompositeOperation = 'source-over';
    }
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

/** rt741: capitals suit the faces drawn as capitals; the scripts and the serifs keep small letters. */
/** a thin script gets a little more ink, so it still reads on a phone */
export const FAT: Partial<Record<Face, number>> = { brush: 0.02, fineItalic: 0.012, fine: 0.012 };
export const CAPS: ReadonlySet<Face> = new Set<Face>(['display', 'sign']);
/** The shop's voice turns a lock-up's large word between faces that can all carry it (the everyday soft and fine ones are too light at that size). Pure. */
export function lockFace(face: Face, voice?: string): Face { return voice === 'soft' ? 'swash' : voice === 'fine' ? 'grand' : voice === 'bold' ? 'sign' : face; }
const lin = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const lumRgb = (c: readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: readonly number[], b: readonly number[]) => { const x = lumRgb(a); const y = lumRgb(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** rt741: an ink that still reads on this ground — itself when it does, else brought towards cream or near-black until it does. Pure. */
export function legible(ink: string, ground: readonly number[], want: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(ink)) return ink;
  const c = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)); if (ratio(c, ground) >= want) return ink;
  const light = [255, 248, 236]; const dark = [27, 20, 16]; const own = lumRgb(c) >= lumRgb(ground) ? light : dark; const to = ratio(own, ground) >= 2.3 ? own : own === light ? dark : light; let out = to; // cream stays cream on a strong colour
  for (let t = 0.15; t < 1; t += 0.15) { const m = c.map((v, i) => Math.round(v + (to[i] - v) * t)); if (ratio(m, ground) >= want) { out = m; break; } }
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** What lies on the page where type is about to be set, averaged; null when it cannot be read. */
function groundUnder(ctx: Ctx, l: Box, s: number): number[] | null {
  try {
    const cv = (ctx as { canvas?: { width: number; height: number } }).canvas; if (!cv) return null;
    const x = Math.max(0, Math.floor(l.x * s)); const y = Math.max(0, Math.floor(l.y * s)); const w = Math.min(cv.width - x, Math.ceil(l.w * s)); const h = Math.min(cv.height - y, Math.ceil(l.h * s)); if (w < 2 || h < 2) return null;
    const d = ctx.getImageData(x, y, w, h).data; const sum = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4 * 37) { sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n += 1; }
    return n ? sum.map((v) => v / n) : null;
  } catch { return null; }
}
/** On a hand-made sheet every line of type is checked against what it really lies on, once the photos are down. */
function onGround(ctx: Ctx, l: Extract<Layer, { k: 'text' }>, s: number, pal: Record<string, string>): Extract<Layer, { k: 'text' }> {
  const g = groundUnder(ctx, l, s); if (!g) return l;
  const fix = (c: Tone, want: number): Tone => { const hex = colourOf(c, pal); const out = legible(hex, g, want); return out === hex ? c : (out as Tone); };
  return { ...l, c: fix(l.c, l.role === 'headline' ? 2.4 : 2.9), ...(l.lock ? { lock: { ...l.lock, c2: fix(l.lock.c2, 2.8) } } : {}) };
}
/** Vietnamese stacks two marks on a vowel: a brush or a marker holds that for a few words, not for a sentence. Pure. */
export function viFace(face: Face, text: string, role: Role): Face {
  if (!/[\u1EA0-\u1EF9ăâđêôơư]/i.test(text.normalize('NFC'))) return face;
  return face === 'marker' ? 'hand' : face === 'brush' && role === 'headline' && text.length > 26 ? 'softItalic' : face;
}
function drawLock(ctx: Ctx, l: Extract<Layer, { k: 'text' }>, s: number, text: string, w: ComposeWords, pal: Record<string, string>, seed: number) {
  const f2 = viFace(l.lock!.face2, text, l.role); const k = { ...l.lock!, face2: f2, small: f2 === l.lock!.face2 ? l.lock!.small : 0.44 }; const big = l.role === 'headline' ? lockFace(l.face, w.sig?.voice) : l.face; const make = scratch ?? ((a: number, b: number) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; });
  const x = l.x * s; const y = l.y * s; const bw = l.w * s; const bh = l.h * s;
  turned(ctx, x + bw / 2, y + bh / 2, l.rot, () => setLock(ctx, make, text, x, y, bw, bh, l.max * s, { name: w.salon, big: FACE[big], small: FACE[k.face2], bigCaps: k.caps ?? CAPS.has(big), smallCaps: k.caps2 ?? CAPS.has(k.face2), c: colourOf(l.c, pal), c2: colourOf(k.c2, pal), off: k.off ? colourOf(k.off, pal) : undefined, align: l.align ?? 'left', mark: k.mark, markC: k.markC ? colourOf(k.markC, pal) : undefined, worn: k.worn, smallScale: k.small, fatBig: FAT[big], fatSmall: FAT[k.face2] }, s, seed, l.valign ?? 'top'));
}
function drawText(ctx: Ctx, l: Extract<Layer, { k: 'text' }>, s: number, w: ComposeWords, pal: Record<string, string>, seed = 1) {
  let text = wordsFor(l.role, w); if (!text) return;
  if (l.lock) return drawLock(ctx, l, s, text, w, pal, seed);
  const vf = viFace(l.face, text, l.role); if (vf !== l.face) return drawText(ctx, { ...l, face: vf }, s, w, pal, seed);
  if (l.arrow) text = `${text} →`;
  if (l.cas === 'upper') text = text.toLocaleUpperCase('vi'); else if (l.cas === 'lower') text = text.toLocaleLowerCase('vi');
  const face = FACE[voicedFace(l.face, l.role, w.sig?.voice)]; const lh = l.lh ?? 1.08; const track = l.track ?? 0;
  const inset = (l.pad ?? 0) * s; const x = l.x * s + inset; const y = l.y * s; const bw = l.w * s - inset * 2; const bh = l.h * s;
  const setTrack = (px: number) => { (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${px * track}px`; };
  const tile = (i: number) => TILE_FACES[i % TILE_FACES.length];
  const tileW = (ch: string, i: number, px: number) => { ctx.font = FACE[tile(i)](px); return ctx.measureText(ch).width + px * 0.36; };
  const measure = (t: string, px: number) => {
    if (l.tiles) return Array.from(t).reduce((sum, ch, i) => sum + (ch === ' ' ? px * 0.42 : tileW(ch, i, px) + px * 0.08), 0);
    ctx.font = face(px); setTrack(px); return ctx.measureText(t).width;
  };
  const pad = l.chip ? 0.36 : 0;
  const f = fitBlock(measure, text, bw * (l.chip ? 0.9 : 1), l.lines ?? 3, l.max * s, (l.min ?? Math.max(18, l.max * 0.34)) * s, bh / (1 + pad * 0.5), lh);
  const blockH = f.lines.length * f.px * lh;
  const top = l.valign === 'bottom' ? y + bh - blockH : l.valign === 'middle' ? y + (bh - blockH) / 2 : y;
  const align = l.align ?? 'left'; const ax = align === 'center' ? x + bw / 2 : align === 'right' ? x + bw : x;
  turned(ctx, x + bw / 2, y + bh / 2, l.rot, () => {
    ctx.font = face(f.px); setTrack(f.px); ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    const ink = colourOf(l.c, pal);
    if (l.tiles) { // rt691: cut-out letters — each on its own scrap, each a little askew
      const scraps: [string, string][] = [[pal.ink, pal.cream], [pal.accent, pal.onAccent], [pal.cream, pal.ink], ['#F2C230', pal.ink], [pal.toneDeep, pal.cream]];
      let n = 0;
      f.lines.forEach((line, i) => {
        const lw = measure(line, f.px); let cx = align === 'center' ? ax - lw / 2 : align === 'right' ? ax - lw : ax;
        const base = top + f.px * 0.84 + i * f.px * lh;
        Array.from(line).forEach((ch, j) => {
          if (ch === ' ') { cx += f.px * 0.42; return; }
          const w = tileW(ch, j, f.px); const [bg, fg] = scraps[n % scraps.length]; const tilt = ((n * 7) % 5 - 2) * 2.2; n += 1;
          turned(ctx, cx + w / 2, base - f.px * 0.36, tilt, () => {
            ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = f.px * 0.1; ctx.shadowOffsetY = f.px * 0.04;
            ctx.fillStyle = bg; ctx.fillRect(cx, base - f.px * 0.92, w, f.px * 1.12); ctx.restore();
            ctx.font = FACE[tile(j)](f.px); ctx.textAlign = 'center'; ctx.fillStyle = fg; ctx.fillText(ch, cx + w / 2, base);
          });
          cx += w + f.px * 0.08;
        });
      });
      return;
    }
    f.lines.forEach((line, i) => {
      const base = top + f.px * 0.84 + i * f.px * lh;
      if (l.mark) {
        const lw = ctx.measureText(line).width; const lx = align === 'center' ? ax - lw / 2 : align === 'right' ? ax - lw : ax;
        ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = colourOf(l.mark, pal); ctx.fillRect(lx - f.px * 0.12, base - f.px * 0.46, lw + f.px * 0.24, f.px * 0.6); ctx.restore();
      }
      if (l.echo) { ctx.fillStyle = colourOf(l.echo, pal); ctx.fillText(line, ax + f.px * 0.07, base + f.px * 0.07); }
      if (l.chip) {
        const lw = ctx.measureText(line).width; const px = f.px * pad; const lx = align === 'center' ? ax - lw / 2 : align === 'right' ? ax - lw : ax;
        ctx.fillStyle = colourOf(l.chip, pal); ctx.fillRect(lx - px, base - f.px * 0.9, lw + px * 2, f.px * 1.24);
      }
      if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = f.px * 0.22; }
      if (l.outline) { ctx.lineWidth = l.outline * s; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.strokeText(line, ax, base); }
      else { ctx.fillStyle = ink; ctx.fillText(line, ax, base); if (l.face === 'brush') { ctx.lineWidth = f.px * 0.02; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.strokeText(line, ax, base); } }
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
 * rt691 — THE HAND-MADE LAYERS. What a person with paper, scissors, tape and a
 * pen leaves behind: an edge that was torn, a ruled sheet, a pen mark that is
 * not quite round, a tag on a string, a ticket stub, a shape cut from coloured
 * paper, the corners that hold a print in an album. Each is drawn from a
 * seeded stream, so the same recipe draws the same sheet every time (the
 * browser and the API must agree) and yet no line is ruler-straight.
 */
function drawCraft(ctx: Ctx, l: Layer, s: number, W: number, H: number, pal: Record<string, string>) {
  const soft = (blur: number, dy: number, a = 0.3) => { ctx.shadowColor = `rgba(0,0,0,${a})`; ctx.shadowBlur = blur * s; ctx.shadowOffsetY = dy * s; };
  if (l.k === 'torn') {
    const rnd = stream(l.seed ?? 7); const top = l.side === 'top'; const y = l.y * s; const n = 46;
    ctx.save(); soft(18, top ? 6 : -6, 0.28); ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath(); ctx.moveTo(0, top ? 0 : H);
    for (let i = 0; i <= n; i += 1) ctx.lineTo((W * i) / n, y + (rnd() - 0.5) * 30 * s + Math.sin(i * 0.9) * 6 * s);
    ctx.lineTo(W, top ? 0 : H); ctx.closePath(); ctx.fill(); ctx.restore();
  } else if (l.k === 'sheet') {
    const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s; const gap = (l.gap ?? 54) * s;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = colourOf(l.c, pal); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2 * s; ctx.globalAlpha = 0.5;
    if (l.kind === 'dots') { for (let yy = y + gap / 2; yy < y + h; yy += gap) for (let xx = x + gap / 2; xx < x + w; xx += gap) { ctx.beginPath(); ctx.arc(xx, yy, 2.6 * s, 0, Math.PI * 2); ctx.fill(); } }
    else {
      ctx.beginPath();
      for (let yy = y + gap; yy < y + h; yy += gap) { ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); }
      if (l.kind === 'grid') for (let xx = x + gap; xx < x + w; xx += gap) { ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); }
      ctx.stroke();
    }
    ctx.restore();
  } else if (l.k === 'doodle') {
    const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s;
    turned(ctx, x + w / 2, y + h / 2, l.rot, () => {
      ctx.save(); if (l.flip) { ctx.translate(x * 2 + w, 0); ctx.scale(-1, 1); }
      ctx.lineWidth = (l.t ?? 7) * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = colourOf(l.c, pal); ctx.beginPath();
      const P = (u: number, v: number): [number, number] => [x + w * u, y + h * v];
      if (l.shape === 'arrow') { ctx.moveTo(...P(0, 0.08)); ctx.bezierCurveTo(...P(0.3, -0.05), ...P(0.72, 0.3), ...P(0.94, 0.94)); ctx.moveTo(...P(0.94, 0.94)); ctx.lineTo(...P(0.62, 0.78)); ctx.moveTo(...P(0.94, 0.94)); ctx.lineTo(...P(1, 0.56)); }
      else if (l.shape === 'circle') { ctx.moveTo(...P(0.1, 0.56)); ctx.bezierCurveTo(...P(0.02, 0.1), ...P(0.52, -0.04), ...P(0.84, 0.12)); ctx.bezierCurveTo(...P(1.1, 0.3), ...P(0.98, 0.9), ...P(0.52, 0.98)); ctx.bezierCurveTo(...P(0.1, 1.02), ...P(-0.06, 0.62), ...P(0.16, 0.34)); }
      else if (l.shape === 'underline') { ctx.moveTo(...P(0, 0.4)); ctx.bezierCurveTo(...P(0.3, 0.1), ...P(0.6, 0.7), ...P(1, 0.3)); ctx.moveTo(...P(0.12, 0.86)); ctx.bezierCurveTo(...P(0.4, 0.6), ...P(0.7, 1), ...P(0.92, 0.74)); }
      else if (l.shape === 'star') { for (let i = 0; i <= 5; i += 1) { const a = (i * 4 * Math.PI) / 5 - Math.PI / 2; const q = P(0.5 + Math.cos(a) * 0.48, 0.5 + Math.sin(a) * 0.48); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); } }
      else if (l.shape === 'check') { ctx.moveTo(...P(0.06, 0.56)); ctx.lineTo(...P(0.36, 0.92)); ctx.bezierCurveTo(...P(0.5, 0.5), ...P(0.74, 0.2), ...P(0.98, 0.04)); }
      else if (l.shape === 'box') { ctx.moveTo(...P(0.06, 0.08)); ctx.bezierCurveTo(...P(0.4, 0.02), ...P(0.7, 0.1), ...P(0.96, 0.05)); ctx.bezierCurveTo(...P(0.99, 0.4), ...P(0.93, 0.7), ...P(0.97, 0.95)); ctx.bezierCurveTo(...P(0.6, 0.99), ...P(0.3, 0.92), ...P(0.05, 0.97)); ctx.bezierCurveTo(...P(0.02, 0.6), ...P(0.09, 0.3), ...P(0.06, 0.08)); }
      else { ctx.moveTo(...P(0.3, 0.8)); ctx.lineTo(...P(0.3, 0.22)); ctx.bezierCurveTo(...P(0.3, -0.04), ...P(0.78, -0.04), ...P(0.78, 0.22)); ctx.lineTo(...P(0.78, 0.84)); ctx.bezierCurveTo(...P(0.78, 1.06), ...P(0.06, 1.06), ...P(0.06, 0.84)); ctx.lineTo(...P(0.06, 0.32)); }
      ctx.stroke(); ctx.restore();
    });
  } else if (l.k === 'tag') {
    const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s; const nose = h * 0.5;
    turned(ctx, x + w / 2, y + h / 2, l.rot, () => {
      ctx.save(); soft(18, 8); ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath();
      ctx.moveTo(x, y + h / 2); ctx.lineTo(x + nose, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + nose, y + h); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = pal.paper; ctx.beginPath(); ctx.arc(x + nose * 0.86, y + h / 2, h * 0.09, 0, Math.PI * 2); ctx.fill();
    });
  } else if (l.k === 'stub') {
    const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s; const q = h * 0.1;
    turned(ctx, x + w / 2, y + h / 2, l.rot, () => {
      ctx.save(); soft(26, 10, 0.4); ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h / 2 - q); ctx.arc(x + w, y + h / 2, q, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h / 2 + q); ctx.arc(x, y + h / 2, q, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); ctx.fill(); ctx.restore();
      if (l.cut) { ctx.save(); ctx.setLineDash([10 * s, 10 * s]); ctx.lineWidth = 3 * s; ctx.strokeStyle = 'rgba(40,30,20,.5)'; ctx.beginPath(); ctx.moveTo(x + l.cut * s, y + 12 * s); ctx.lineTo(x + l.cut * s, y + h - 12 * s); ctx.stroke(); ctx.restore(); }
    });
  } else if (l.k === 'blob') {
    const cx = (l.x + l.w / 2) * s; const cy = (l.y + l.h / 2) * s; const rx = (l.w / 2) * s; const ry = (l.h / 2) * s; const rnd = stream(l.seed ?? 3); const n = 9;
    const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; const k = 0.82 + rnd() * 0.3; return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k] as const; });
    turned(ctx, cx, cy, l.rot, () => {
      ctx.save(); if (l.shadow) soft(20, 8); ctx.fillStyle = colourOf(l.c, pal); ctx.beginPath();
      const mid = (a: readonly [number, number], b: readonly [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
      const m0 = mid(pts[n - 1], pts[0]); ctx.moveTo(m0[0], m0[1]);
      for (let i = 0; i < n; i += 1) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
      ctx.closePath(); ctx.fill(); ctx.restore();
    });
  } else if (l.k === 'corners') {
    const x = l.x * s; const y = l.y * s; const w = l.w * s; const h = l.h * s; const q = (l.size ?? 70) * s; ctx.fillStyle = colourOf(l.c, pal);
    for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + q * dx, py); ctx.lineTo(px, py + q * dy); ctx.closePath(); ctx.fill(); }
  }
}

/**
 * rt717/rt719 — THE SAME LOOK, LAID OUT FOR A SHEET OF ANOTHER HEIGHT. Not the finished 4:5 picture with room added
 * around it (opened large, that sits lost in the middle), and not cut either: every part is set again for the page.
 * Photos, cards and frames take the new height; what has a shape of its own (a circle, a badge, tape, a pen mark, a
 * line) keeps it and moves with the part it belongs to. Pure.
 */
export function sheetLayers(layers: readonly Layer[], h: number): Layer[] {
  const q = h / SHEET.h; const r1 = (v: number) => Math.round(v * 10) / 10;
  const grow = <T extends { y: number; h: number }>(l: T): T => ({ ...l, y: r1(l.y * q), h: r1(l.h * q) });
  const keep = <T extends { y: number; h: number }>(l: T): T => ({ ...l, y: r1((l.y + l.h / 2) * q - l.h / 2) });
  // type set on a thing (a tag, a badge, the white foot of a polaroid) goes where that thing goes
  const carried = (t: Extract<Layer, { k: 'text' }>, at: number): number | null => {
    const cx = t.x + t.w / 2; const cy = t.y + t.h / 2;
    for (let i = at - 1; i >= 0; i -= 1) {
      const b = layers[i];
      if (b.k === 'dot') { if (b.r <= 180 && Math.hypot(cx - b.x, cy - b.y) < b.r) return b.y * (q - 1); continue; }
      if (b.k !== 'tag' && b.k !== 'stub' && b.k !== 'blob' && b.k !== 'photo' && b.k !== 'rect') continue;
      if (!(cx > b.x && cx < b.x + b.w && cy > b.y && cy < b.y + b.h)) continue;
      if (b.k === 'blob' && !(t.x >= b.x && t.x + t.w <= b.x + b.w && t.y >= b.y && t.y + t.h <= b.y + b.h)) continue; // a shape behind the page, not a label
      if (b.k === 'photo') return b.polaroid && cy > b.y + b.h - b.w * 0.24 ? (b.y + b.h) * (q - 1) : null;
      return b.k === 'rect' ? null : (b.y + b.h / 2) * (q - 1); // a card grows, and its type with it
    }
    return null;
  };
  return layers.map((l, at): Layer => {
    if (l.k === 'text') { const dy = carried(l, at); if (dy !== null) return { ...l, y: r1(l.y + dy) }; }
    switch (l.k) {
      case 'fill': case 'grain': return l;
      case 'scrim': return l.side === 'left' ? l : { ...l, size: r1(l.size * q) };
      case 'photo': return l.shape !== 'circle' ? grow(l) : q >= 1 ? keep(l) : { ...l, x: r1(l.x + (l.w * (1 - q)) / 2), w: r1(l.w * q), y: r1(l.y * q), h: r1(l.h * q) };
      case 'rect': return l.h <= 16 || (l.r && Math.abs(l.w - l.h) < 8 && l.r >= l.h / 2 - 2) ? keep(l) : grow(l);
      case 'text': return Math.abs(l.rot ?? 0) === 90 ? keep(l) : grow(l);
      // a large disc or ring goes with the round photo it sits behind; a badge keeps its size
      case 'ring': case 'dot': return { ...l, y: r1(l.y * q), r: q < 1 && l.r > 180 ? r1(l.r * q) : l.r };
      case 'holes': return { ...l, y: r1(l.y * q), h: r1(l.h * q), n: Math.round(l.n * q) };
      case 'checker': case 'plaid': case 'sheet': case 'corners': return grow(l);
      case 'doodle': case 'tag': case 'stub': case 'blob': return keep(l);
      // rt741: a large piece keeps its shape on a shorter page — smaller all round, not squashed
      case 'art': case 'window': case 'pen':
        if (l.k === 'art' && l.s === 'bubble') return grow(l); // it holds the headline, which keeps its width
        return q < 1 && l.h > (l.k === 'window' ? 0 : 300) ? { ...l, x: r1(l.x + (l.w * (1 - q)) / 2), w: r1(l.w * q), y: r1(l.y * q), h: r1(l.h * q) } : keep(l);
      case 'stamp': case 'burst': case 'rays': return { ...l, y: r1(l.y * q), r: q < 1 ? r1(l.r * (l.k === 'rays' ? 1 : 0.5 + q / 2)) : l.r };
      case 'paper': case 'scan': return l;
      default: return { ...l, y: r1(l.y * q) };
    }
  });
}

/** rt720: does this look fill a tall page — a wide photo running off its top or foot? One set on plain ground would stand lost in it, and that post shows four squares instead. Pure. */
export function fillsLead(r: Recipe): boolean {
  if (r.layers.some((l) => l.k === 'window')) return false; // a hole in a card is a picture of its own size
  return r.layers.some((l) => l.k === 'photo' && !l.polaroid && !l.border && !l.rot && (!l.shape || l.shape === 'rect') && l.w >= SHEET.w * 0.5 && (l.y <= 1 || l.y + l.h >= SHEET.h - 1) && l.h >= SHEET.h * 0.5);
}

/** rt720: a look for LEAD_SHEET — laid out on the middle, with what touched the page's top or bottom edge carried on to the new one. Pure. */
export function leadLayers(layers: readonly Layer[]): Layer[] {
  const off = (LEAD_SHEET.h - LEAD_SHEET.inner) / 2; const end = LEAD_SHEET.inner - 1;
  return sheetLayers(layers, LEAD_SHEET.inner).map((l): Layer => {
    if (l.k === 'fill' || l.k === 'grain' || l.k === 'paper' || l.k === 'scan') return l;
    if (l.k === 'scrim') return l.side === 'left' ? l : { ...l, size: l.size + off };
    if (l.k === 'holes') { const top = l.y <= 40; const bottom = l.y + l.h >= end - 40; const h = l.h + (top ? off : 0) + (bottom ? off : 0); return { ...l, y: top ? l.y : l.y + off, h, n: Math.round((l.n * h) / l.h) }; }
    if ((l.k === 'photo' && !l.polaroid && !l.border && (!l.shape || l.shape === 'rect') && !l.rot) || (l.k === 'rect' && !l.stroke && !l.rot && !l.r) || l.k === 'checker' || l.k === 'plaid' || l.k === 'sheet') {
      const top = l.y <= 1; const bottom = l.y + l.h >= end;
      return { ...l, y: top ? l.y : l.y + off, h: l.h + (top ? off : 0) + (bottom ? off : 0) };
    }
    return { ...l, y: l.y + off };
  });
}

/**
 * Draw one recipe onto a W×H canvas: the feed sheet (4:5), or with `shape`
 * 'wide' the wide one (4:3). For an occasion the season's colour stands in for
 * the shop's and the seal goes where the recipe says.
 */
export function drawRecipe(ctx: Ctx, W: number, H: number, recipe: Recipe, pics: Pic[], words: ComposeWords, shape: 'feed' | 'wide' | 'square' | 'lead' = 'feed', /** rt767: a drawing made only to be measured keeps the real one's colours */ tone?: [number, number, number] | null) {
  const wide = shape === 'wide'; const layers = wide ? recipe.wide : shape === 'square' ? sheetLayers(recipe.layers, SQUARE_SHEET.h) : shape === 'lead' ? leadLayers(recipe.layers) : recipe.layers;
  const s = W / (wide ? WIDE_SHEET.w : SHEET.w); const pal = paletteOf(occasionAccent(words.occasion, words.accent), tone !== undefined ? tone : pics[0] ? averageOf(pics[0]) : null, words.sig?.paper);
  const views = tone === undefined && words.subjects?.some(Boolean) ? clearOf(recipe, pics.map((p) => ({ w: p.w, h: p.h })), words, shape, pics[0] ? averageOf(pics[0]) : null).views : {};
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const post = seedOf(`${words.headline}|${words.salon}`) % 9973; const make = scratch ?? ((a: number, b: number) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; });
  const made = layers.some((l) => l.k === 'scan');
  for (const [at, l] of layers.entries()) {
    const seed = post + at * 31;
    if (l.k === 'fill') { ctx.fillStyle = colourOf(l.c, pal); ctx.fillRect(0, 0, W, H); }
    else if (l.k === 'grain') grain(ctx, W, H, l.a ?? 0.05);
    else if (l.k === 'photo') drawPhoto(ctx, l, s, pics, pal, words.focus, seed, views[at], words.foci);
    else if (l.k === 'rect') {
      turned(ctx, (l.x + l.w / 2) * s, (l.y + l.h / 2) * s, l.rot, () => {
        if (l.cut || l.torn) { const e = l.torn ? tornEdge(l.x * s, l.y * s, l.w * s, l.h * s, seed + l.torn, 11 * s) : cutEdge(l.x * s, l.y * s, l.w * s, l.h * s, seed + (l.cut ?? 0)); if (l.torn) lay(ctx, s, () => poly(ctx, tornEdge(l.x * s - 5 * s, l.y * s - 5 * s, l.w * s + 10 * s, l.h * s + 10 * s, seed + l.torn! + 3, 12 * s)), '#FFFDF6'); if (l.torn) { ctx.fillStyle = colourOf(l.c, pal); poly(ctx, e); ctx.fill(); } else lay(ctx, s, () => poly(ctx, e), colourOf(l.c, pal)); ctx.save(); poly(ctx, e); ctx.clip(); drawPaper(ctx, 'fibre', l.x * s, l.y * s, l.w * s, l.h * s, s, seed, '#000', 0.8); ctx.restore(); return; }
        ctx.globalAlpha = l.a ?? 1; shapePath(ctx, l.r ? 'round' : 'rect', l.x * s, l.y * s, l.w * s, l.h * s, (l.r ?? 0) * s);
        if (l.stroke) { ctx.lineWidth = l.stroke * s; ctx.strokeStyle = colourOf(l.c, pal); ctx.stroke(); }
        else { if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 26 * s; ctx.shadowOffsetY = 10 * s; } ctx.fillStyle = colourOf(l.c, pal); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
      });
    } else if (l.k === 'ring') { ctx.beginPath(); ctx.arc(l.x * s, l.y * s, l.r * s, 0, Math.PI * 2); ctx.lineWidth = (l.w ?? 3) * s; ctx.strokeStyle = colourOf(l.c, pal); ctx.stroke(); }
    else if (l.k === 'dot') { ctx.beginPath(); ctx.arc(l.x * s, l.y * s, l.r * s, 0, Math.PI * 2); ctx.fillStyle = colourOf(l.c, pal); ctx.fill(); }
    else if (l.k === 'scrim') {
      const z = l.size * s; const a = l.a ?? 0.6;
      const g = l.side === 'bottom' ? ctx.createLinearGradient(0, H - z, 0, H) : l.side === 'top' ? ctx.createLinearGradient(0, z, 0, 0) : ctx.createLinearGradient(z, 0, 0, 0);
      g.addColorStop(0, 'rgba(14,10,8,0)'); g.addColorStop(1, `rgba(14,10,8,${a})`); ctx.fillStyle = g;
      if (l.side === 'bottom') ctx.fillRect(0, H - z, W, z); else if (l.side === 'top') ctx.fillRect(0, 0, W, z); else ctx.fillRect(0, 0, z, H);
    } else if (l.k === 'text') { const t = wide ? l : gridSafe(l); drawText(ctx, made ? onGround(ctx, t, s, pal) : t, s, words, pal, seed); }
    else if (l.k === 'tape' && l.hand) drawTape(ctx, l.x * s, l.y * s, l.w * s, colourOf(l.c ?? '#EBDCAF', pal), s, seed, (l.rot ?? 0) + ((seed % 7) - 3) * 0.6);
    else if (l.k === 'paper') drawPaper(ctx, l.kind, 0, 0, W, H, s, seed, colourOf(l.c ?? 'ink', pal), l.a ?? 1);
    else if (l.k === 'scan') drawScan(ctx, W, H, s, seed);
    else if (l.k === 'window') drawWindow(ctx, make, W, H, { x: l.x * s, y: l.y * s, w: l.w * s, h: l.h * s }, l.shape, colourOf(l.c, pal), s, seed, l.kind);
    else if (l.k === 'burst') drawBurst(ctx, l.x * s, l.y * s, l.r * s, l.n ?? 18, colourOf(l.c, pal), s, seed, l.deep);
    else if (l.k === 'rays') drawRays(ctx, l.x * s, l.y * s, l.r * s, l.n ?? 16, colourOf(l.c, pal), seed, l.a);
    else if (l.k === 'pen') drawPen(ctx, l.shape, l.x * s, l.y * s, l.w * s, l.h * s, colourOf(l.c, pal), (l.t ?? 8) * s, seed, { turn: (l.rot ?? 0) + ((seed % 5) - 2) * 0.5, flip: l.flip });
    else if (l.k === 'stamp') drawStamp(ctx, make, words.salon, l.s, l.x * s, l.y * s, l.r * s, colourOf(l.c, pal), s, seed, FACE.bodyBold, l.rot ?? -10, l.ground ? colourOf(l.ground, pal) : undefined);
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
    } else if (l.k === 'art' && l.ink) printArt(ctx, make, l.s, l.x * s, l.y * s, l.w * s, l.h * s, [colourOf(l.c, pal), colourOf(l.c2 ?? l.c, pal), colourOf(l.c3 ?? 'cream', pal)], { turn: (l.rot ?? 0) + ((seed % 5) - 2) * 0.7, flip: l.flip, seed, s, lift: l.shadow });
    else if (l.k === 'art') drawArt(ctx, l.s, l.x * s, l.y * s, l.w * s, l.h * s, [colourOf(l.c, pal), colourOf(l.c2 ?? l.c, pal), colourOf(l.c3 ?? 'cream', pal)], { turn: l.rot, flip: l.flip, shadow: l.shadow ? 16 * s : 0 });
    else drawCraft(ctx, l, s, W, H, pal);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (!recipe.event) drawOccasion(ctx, W, H, words.occasion, { compose: 'recipe', shape: wide ? 'wide' : 'feed', headline: words.headline, lang: words.lang, spot: wide ? recipe.sealWide : shape === 'lead' ? [recipe.seal[0], 0.125 + recipe.seal[1] * 0.75] : recipe.seal });
}

const pages = { feed: SHEET, wide: WIDE_SHEET, square: SQUARE_SHEET, lead: LEAD_SHEET };
/** rt767: where each photo goes in this look so that its subject is seen, and how much of it then is. Only the photos' sizes are needed. */
export function clearOf(recipe: Recipe, sizes: readonly { w: number; h: number }[], words: ComposeWords, shape: 'feed' | 'wide' | 'square' | 'lead' = 'feed', tone: [number, number, number] | null = null): Clear {
  const make = scratch ?? ((a: number, b: number) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; });
  const layers = shape === 'wide' ? recipe.wide : shape === 'square' ? sheetLayers(recipe.layers, SQUARE_SHEET.h) : shape === 'lead' ? leadLayers(recipe.layers) : recipe.layers;
  return clearViews(layers, pages[shape], sizes.slice(0, recipe.photos[1]), words.subjects ?? [], make, (x, w, h, pics) => drawRecipe(x, w, h, recipe, pics, words, shape, tone));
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
