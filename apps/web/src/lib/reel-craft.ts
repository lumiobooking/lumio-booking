/**
 * rt763 — SIXTEEN MORE VIDEO TEMPLATES, MADE AT A CUTTING TABLE, AND FIVE FOR THE DAYS THAT HAD ONE.
 *
 * The CEO refused a trial of thinly typed, beige, evenly laid reels ("nhìn còn AI kiểu") and approved this one on
 * 01/01/2027 ("bổ sung vào kho nhé, không được ghi đè"): strong papers laid over each other, torn and cut edges, brush
 * and heavy letters, the trade's cut pieces and its rubber stamp — and everything put down by hand, twelve pictures a
 * second, each piece pressed a little too large before it settles. The twenty-six of rt762 (reel-topic) stay as they are.
 *
 * Ten suit ordinary posts; eleven are a day's box of cut paper, sheet behind sheet, with the camera moving in. The API
 * says which one a post gets (content/reel-topics). The footage is live: a clip plays inside its torn frame. Where a
 * clip or photo stands before a plain backdrop, the subject itself is cut out along its outline (`cutOut` measures
 * whether that comes out clean; if not, it is a round, an arch, a scalloped badge or a torn print instead). Words: only
 * the post's own, and the day's greeting. They stand on paper, and the invitation keeps off the work.
 */
import { cutEdge, drawBurst, drawPaper, drawRays, lay, poly, seedOf, tornEdge, wordsOf } from './design-hand';
import { artPiece, cl, lockPiece, make, on, linePiece, pen, piece, pr, put, sheet, stampPiece, tapePiece, type Hand } from './reel-hand';
import { Ht, W, gradeNow, ph, type Env } from './reel-frame';
import type { Face } from './design-recipe';
import type { PenShape } from './design-hand';

type Ctx = CanvasRenderingContext2D; type Can = HTMLCanvasElement; type Tones = [string, string, string]; type Pt = [number, number];

export const CRAFT_TPLS = ['desk', 'jump', 'crayon', 'layers', 'ransom', 'brushes', 'stitch', 'popup', 'scrapbook', 'stamps',
  'boxnoel', 'boxyear', 'boxtet', 'boxlove', 'boxflower', 'boxeaster', 'boxspook', 'boxthanks', 'boxmoon', 'boxfriday', 'boxfather'] as const;
export type CraftTpl = (typeof CRAFT_TPLS)[number];
const KNOWN = new Set<string>(CRAFT_TPLS);
export const isCraft = (v: unknown): v is CraftTpl => KNOWN.has(String(v));

// ------------------------------------------------------------------ the clock: everything is counted in beats

/** one beat, in the template's own seconds (reel-topic's PACE makes it 0.6 s on screen) */
export const BEAT = 0.48;
interface Time { /** its length in beats, for so many lines */ d: (n: number) => number; /** how many sources it shows */ most: number; /** moments worth a sound, in beats; the marked one is the reveal */ beats: (n: number) => number[]; flash: number; ask: (n: number) => number }
const PATCH = 3.4; const LEAF = 2.8;
const plain = (d: number, most: number, beats: number[], flash: number, ask: number): Time => ({ d: () => d, most, beats: () => beats, flash, ask: () => ask });
const box = (beats: number[] = [0.8, 1.8, 3, 9]): Time => plain(13.6, 2, beats, 2, 10.4);
export const CRAFT_TIME: Record<CraftTpl, Time> = {
  desk: plain(18, 4, [3.6, 7.2, 10.8, 14.4], 3, 15.6), jump: plain(14.6, 4, [2, 4, 6, 8], 3, 11.6), crayon: plain(15, 4, [3, 6, 9, 11.4], 3, 12.8), layers: plain(13.6, 1, [2, 4, 6, 9], 2, 10.4),
  ransom: plain(15, 3, [1, 2, 3.4, 5, 7.4], 3, 11.4), brushes: plain(15.4, 2, [1.4, 2.4, 4.4, 7.4, 11.4], 4, 12.8), popup: plain(14.6, 3, [1.4, 2.8, 3.5, 5], 3, 9.4), stamps: plain(15.4, 4, [0.6, 2, 5.7, 8.4, 10.4], 3, 12),
  stitch: { d: (n) => n * PATCH + 5.4, most: 4, beats: (n) => [...Array.from({ length: n - 1 }, (_, i) => (i + 1) * PATCH), n * PATCH + 0.4], flash: 99, ask: (n) => n * PATCH + 1.8 },
  scrapbook: { d: (n) => 3 + n * LEAF + 4.4, most: 4, beats: (n) => Array.from({ length: n + 1 }, (_, i) => 3 + i * LEAF), flash: 99, ask: (n) => 3 + n * LEAF + 1.6 },
  boxnoel: box(), boxyear: box(), boxtet: box(), boxlove: box(), boxflower: box(), boxeaster: box(), boxspook: box(), boxthanks: box(), boxmoon: box(), boxfriday: box(), boxfather: box(),
};
/** how many of the post's lines it writes */
export const craftLines = (tpl: CraftTpl, lines: number) => (tpl === 'stitch' || tpl === 'scrapbook' ? Math.max(2, Math.min(4, lines)) : 0);

// ------------------------------------------------------------------ papers and colours

/** a colour story: the strong paper, the second, the bright one, the pale sheet for words, the ink */
export interface Story { a: string; b: string; c: string; p: string; k: string }
const S = (a: string, b: string, c: string, p: string, k: string): Story => ({ a, b, c, p, k });
const STORIES: Record<string, Story[]> = {
  NAIL: [S('#E2482F', '#F6B7C3', '#F5B82E', '#FFF3E6', '#3A1226'), S('#2B4FC7', '#F8D56B', '#EE5A7B', '#FFF6E4', '#16214F'), S('#1F6B4C', '#D5BDF0', '#F47B33', '#FFF4E2', '#143126'), S('#8E2358', '#F79C7F', '#F6C944', '#FFF0E8', '#3D0F2A')],
  LASH: [S('#A8324A', '#F3C9BE', '#E9A23B', '#FFF4EA', '#3A141C'), S('#4B3A8C', '#F2C7D6', '#F0B04A', '#FFF5EC', '#211A45'), S('#B4562F', '#CFE0D2', '#F2BE4A', '#FFF6E8', '#3B2016')],
  HAIR: [S('#D1492B', '#F3C98B', '#2F6F73', '#FFF2DF', '#2C1712'), S('#2C5F86', '#F6C9A8', '#EFA32E', '#FFF5E8', '#14293C'), S('#7A2E4E', '#F0B77E', '#4E8C7A', '#FFF1E4', '#34121F')],
  SPA: [S('#4F7557', '#F0C7A6', '#D07647', '#FBF3E2', '#24382A'), S('#2F6E72', '#F3D9B1', '#E08A5A', '#FBF5E8', '#15363A'), S('#8C5A3C', '#CFDDBE', '#E3A94E', '#FCF4E4', '#3A2417')],
  MASSAGE: [S('#8A4B32', '#E8C79B', '#5E7D5A', '#FBF0DD', '#38271C'), S('#3F6250', '#EBCDA6', '#C9743F', '#FBF2E0', '#1E3228'), S('#A35A2E', '#D6DDBF', '#3F6F74', '#FCF3E2', '#3C2212')],
  DENTAL: [S('#1B7F92', '#FFCF70', '#F2704E', '#F3FBFB', '#0F3A4B'), S('#F2704E', '#BFE6E4', '#1B7F92', '#FFF8EE', '#0F3A4B'), S('#2F66B5', '#BFE3D8', '#F4A93C', '#F6FBFF', '#14305A')],
  // (never red beside green on food: it reads as Christmas all year)
  RESTAURANT: [S('#C9301E', '#F6C95A', '#F4A63A', '#FFF1D2', '#3A130E'), S('#24466B', '#F8D58A', '#E8842C', '#FFF1D2', '#14273D'), S('#A33B1F', '#F2D6A2', '#2F6068', '#FFF2DA', '#36150C')],
  FAST_FOOD: [S('#D8321C', '#FFC928', '#1D4FB8', '#FFF3D0', '#2A150C'), S('#F08A1B', '#FFE08A', '#C62B2B', '#FFF4D6', '#33160A'), S('#1D4FB8', '#FFD23F', '#F0562B', '#FFF5DA', '#12234F')],
  CAFE: [S('#3F7A4B', '#F2D492', '#E0703A', '#FFF6E1', '#24331F'), S('#C65B33', '#CFE0A8', '#F2BE4A', '#FFF6E1', '#33201A'), S('#6B3F2A', '#F3CFA0', '#3F7F78', '#FFF4E2', '#2D1A12')],
  REAL_ESTATE: [S('#1F4B66', '#F2CE8F', '#D9692F', '#FBF6EA', '#122B3B'), S('#B4532F', '#CADCDD', '#E9B04A', '#FCF5E8', '#35190E'), S('#3E6B4F', '#F0D5A6', '#D9692F', '#FBF6E8', '#1C3325')],
  SERVICE: [S('#2F6F5E', '#F6CF7C', '#E0602E', '#F8F6EC', '#16332C'), S('#D94F2A', '#BFD9DD', '#F2B437', '#FFF6E8', '#2E1812'), S('#2A4F8F', '#F7D27A', '#E5672E', '#F7F7F0', '#14264A')],
};
const ORDER = ['desk', 'jump', 'layers', 'ransom', 'popup', 'stamps', 'crayon', 'brushes', 'scrapbook', 'stitch'];
const mixHex = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
/** The colours of this video: its trade's stories turned by shop and template, so two shops side by side do not open alike; a post of a day keeps the day's inks. Pure. */
export function storyOf(tpl: string, trade: string | undefined, salon: string, hand: Pick<Hand, 'strong' | 'warm' | 'pop' | 'page' | 'ink' | 'greeting'>): Story {
  if (hand.greeting) return { a: hand.strong, b: hand.warm, c: hand.pop !== hand.strong ? hand.pop : mixHex(hand.strong, hand.page, 0.5), p: hand.page, k: hand.ink };
  const L = STORIES[String(trade ?? '').toUpperCase()] ?? STORIES.NAIL; return L[(seedOf(salon) + Math.max(0, ORDER.indexOf(tpl))) % L.length];
}

// ------------------------------------------------------------------ the hand that puts things down

const M = 40; const TAU = Math.PI * 2; const CREAM = '#FFFBF0'; const RIM = '#FFFDF6';
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const xo = (q: number) => { const v = cl(q); return v >= 1 ? 1 : 1 - 2 ** (-10 * v); };
const xio = (q: number) => { const v = cl(q); return v <= 0 ? 0 : v >= 1 ? 1 : v < 0.5 ? 2 ** (20 * v - 10) / 2 : (2 - 2 ** (-20 * v + 10)) / 2; };
const cio = (q: number) => { const v = cl(q); return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2; };
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const fat = (h: Hand): Face => (h.h === 'fine' || h.h === 'fineItalic' ? 'grand' : h.h);
const of = (c: Can): Ctx => c.getContext('2d')!;
/** the picture of the dozen a second this is; what trembles, trembles by it */
let tick = 0;
const shake = (id: number, a = 1): [number, number, number] => [(rnd(id + tick * 7.7) - 0.5) * 5 * a, (rnd(id * 3 + tick * 5.3) - 0.5) * 5 * a, (rnd(id * 5 + tick * 3.1) - 0.5) * 1.1 * a];
/** put down by hand between two pictures: too large, pressed, settled. `s` seconds since it landed */
const land = (s: number) => (s < 0 ? 0 : s < 0.083 ? 1.3 : s < 0.166 ? 0.94 : s < 0.25 ? 1.04 : 1);
const set = (x: Ctx, c: Can, cx: number, cy: number, k = 1, deg = 0, id = 1, a = 1) => { if (k <= 0) return; const j = shake(id, a); put(x, c, cx + j[0], cy + j[1], k, deg + j[2]); };

export interface Stage { e: Env; s: Story; t: number; b: number }
/** seconds since beat n */
const since = (g: Stage, n: number) => (g.b - n) * BEAT;

// ------------------------------------------------------------------ the footage: torn, cut, or cut out

type Cut = 'round' | 'torn' | 'arch' | 'scallop' | 'print';
const CUTS: Cut[] = ['round', 'torn', 'arch', 'scallop'];
function cutPath(x: Ctx, w: number, h: number, kind: Cut, seed: number, g: number) {
  const cx = w / 2; const cy = h / 2; x.beginPath();
  if (kind === 'round') {
    const n = 26; const Q = Array.from({ length: n }, (_, i): Pt => { const a = (i / n) * TAU; const k = 1 + (rnd(i + seed * 7) - 0.5) * 0.035; const c = Math.cos(a); const s = Math.sin(a); const r = 1 / (Math.abs(c) ** 2.5 + Math.abs(s) ** 2.5) ** 0.4; return [cx + c * r * k * (w / 2 - g), cy + s * r * k * (h / 2 - g)]; });
    x.moveTo((Q[n - 1][0] + Q[0][0]) / 2, (Q[n - 1][1] + Q[0][1]) / 2); for (let i = 0; i < n; i += 1) { const a = Q[i]; const b = Q[(i + 1) % n]; x.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } x.closePath();
  } else if (kind === 'scallop') { const n = 15; for (let i = 0; i <= n * 12; i += 1) { const a = (i / (n * 12)) * TAU; const k = 0.93 + 0.07 * Math.abs(Math.sin((a * n) / 2)) + (rnd(Math.floor(i / 12) + seed) - 0.5) * 0.012; x.lineTo(cx + Math.cos(a) * k * (w / 2 - g), cy + Math.sin(a) * k * (h / 2 - g)); } x.closePath(); }
  else if (kind === 'arch') { x.moveTo(g, h - g + 3); x.lineTo(g + 5, w / 2); x.arc(cx, w / 2, w / 2 - g, Math.PI, 0); x.lineTo(w - g - 4, h - g - 5); x.closePath(); }
  else poly(x, kind === 'torn' ? tornEdge(g, g, w - 2 * g, h - 2 * g, seed, 15) : cutEdge(g, g, w - 2 * g, h - 2 * g, seed, g ? 0.004 : 0.02));
}
/** a source in a piece of cut paper: its white rim and shade are made once, the footage inside it is live */
export function card(x: Ctx, g: Stage, i: number, cx: number, cy: number, w: number, h: number, kind: Cut, o: { k?: number; deg?: number; id?: number; z?: number; seed?: number; rim?: number; a?: number; fx?: number; fy?: number; /** rt767: where in the card the work is set, and how much of its height is free */ ay?: number; room?: number } = {}) {
  const k = o.k ?? 1; if (k <= 0) return; const seed = o.seed ?? i + 3; const rim = o.rim ?? (kind === 'print' ? 23 : 17); const j = shake(o.id ?? i + 1, o.a ?? 1); const n = Math.max(1, g.e.pics.length);
  // the same source a second time stands closer, so one clip does not look like the same card twice
  const z = (o.z ?? 1.1) * (1 + 0.28 * Math.min(2, Math.floor(i / n)));
  x.save(); x.translate(cx + j[0], cy + j[1]); x.rotate(((o.deg ?? 0) + j[2]) * (Math.PI / 180)); x.scale(k, k); x.translate(-w / 2, -h / 2);
  x.drawImage(piece(`card|${w}|${h}|${kind}|${seed}`, w + 2 * M, h + 2 * M, (q) => { q.translate(M, M); lay(q, 1, () => cutPath(q, w, h, kind, seed, 0), RIM); }), -M, -M);
  cutPath(x, w, h, kind, seed, rim); x.clip(); ph(x, g.e, i, 0, 0, w, h, { z, ay: o.ay ?? 0.48, room: o.room, fx: o.fx, fy: o.fy }); x.restore();
}

/* ---- the subject cut out along its outline, where the backdrop is plain ---- */
export interface Matte { ok: boolean; why: string; mask: Can | null }
const CW = 200;
/** Lift the subject off a plain backdrop, and say whether it came off clean: an even backdrop, a subject neither tiny nor everywhere, all of a piece, with an outline a pair of scissors could follow. */
export function cutOut(el: CanvasImageSource, pw: number, pH: number): Matte {
  const no = (why: string): Matte => ({ ok: false, why, mask: null }); if (!(pw > 0 && pH > 0)) return no('empty');
  const w = CW; const h = Math.round((CW * pH) / pw); if (h < 120 || h > 480) return no('shape'); const c = make(w, h); const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(el, 0, 0, w, h); let d: Uint8ClampedArray; try { d = x.getImageData(0, 0, w, h).data; } catch { return no('read'); }
  const edge: number[] = []; for (let i = 0; i < w; i += 1) edge.push(i); for (let j = 1; j < h * 0.4; j += 1) edge.push(j * w, j * w + w - 1);
  const base = [0, 1, 2].map((k) => edge.reduce((s, m) => s + d[m * 4 + k], 0) / edge.length); const off = (m: number) => Math.abs(d[m * 4] - base[0]) + Math.abs(d[m * 4 + 1] - base[1]) + Math.abs(d[m * 4 + 2] - base[2]);
  if (edge.filter((m) => off(m) > 66).length > edge.length * 0.04) return no('backdrop');
  const bg = new Uint8Array(w * h); const Q: number[] = []; for (const m of edge) if (off(m) <= 66) { bg[m] = 1; Q.push(m); } for (let j = Math.floor(h * 0.4); j < h * 0.88; j += 1) for (const m of [j * w, j * w + w - 1]) if (!bg[m] && off(m) < 110 && Math.abs(d[m * 4] - d[m * 4 + 2] - (base[0] - base[2])) < 16) { bg[m] = 1; Q.push(m); }
  while (Q.length) { const s = Q.pop()!; const X = s % w; const Y = (s - X) / w; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = X + a; const v = Y + b; if (u < 0 || v < 0 || u >= w || v >= h) continue; const m = v * w + u; if (bg[m]) continue; const g = Math.abs(d[m * 4] - d[s * 4]) + Math.abs(d[m * 4 + 1] - d[s * 4 + 1]) + Math.abs(d[m * 4 + 2] - d[s * 4 + 2]); if (g < 14 && off(m) < 155) { bg[m] = 1; Q.push(m); } } }
  for (let n = 0; n < 2; n += 1) { const q = bg.slice(); for (let Y = 2; Y < h - 2; Y += 1) for (let X = 2; X < w - 2; X += 1) { const m = Y * w + X; let f = 0; for (let a = -2; a < 3; a += 1) for (let b = -2; b < 3; b += 1) f += q[m + a * w + b] ? 0 : 1; bg[m] = f < 13 ? 1 : 0; } for (let Y = 0; Y < h; Y += 1) for (const X of [0, 1, w - 2, w - 1]) bg[Y * w + X] = bg[Y * w + (X < 2 ? 2 : w - 3)]; }
  // a short bite at the picture's side, with the subject above and below it, is the sleeve's own shade and not the wall
  for (let X = 0; X < w; X += 1) { if (X > 11 && X < w - 12) continue; let from = -1; for (let Y = Math.floor(h * 0.4); Y < h; Y += 1) { const m = Y * w + X; if (bg[m]) continue; if (from >= 0 && Y - from > 1 && Y - from < 18) for (let v = from + 1; v < Y; v += 1) bg[v * w + X] = 0; from = Y; } }
  // its largest piece, and only that
  const part = new Int32Array(w * h); let best = 0; let most = 0; let all = 0; let id = 0; for (let m = 0; m < w * h; m += 1) { if (bg[m]) continue; all += 1; if (part[m]) continue; id += 1; let n = 0; const q = [m]; part[m] = id; while (q.length) { const s = q.pop()!; n += 1; const X = s % w; for (const u of [X ? s - 1 : -1, X < w - 1 ? s + 1 : -1, s - w, s + w]) if (u >= 0 && u < w * h && !bg[u] && !part[u]) { part[u] = id; q.push(u); } } if (n > most) { most = n; best = id; } }
  if (most < w * h * 0.16 || most > w * h * 0.72) return no('size'); if (most < all * 0.95) return no('pieces');
  let rim = 0; let rows = 0; const im = x.createImageData(w, h); for (let m = 0; m < w * h; m += 1) { const X = m % w; const Y = (m - X) / w; const me = part[m] === best; im.data[m * 4 + 3] = me ? 255 : 0; if (me && X && X < w - 1 && Y && Y < h - 1 && (part[m - 1] !== best || part[m + 1] !== best || part[m - w] !== best || part[m + w] !== best)) rim += 1; if (me && Y === h - 1) rows += 1; }
  // five fingers make a long outline; lace and a sleeve the colour of the wall make one several times as long
  if (rim / Math.sqrt(most) > 7.2) return no('ragged'); if (rows < w * 0.12) return no('floating');
  // a small hole closed in by the subject is a shade on it
  const seen = new Uint8Array(w * h); for (let m = 0; m < w * h; m += 1) { if (im.data[m * 4 + 3] || seen[m]) continue; const q = [m]; const hole = [m]; seen[m] = 1; while (q.length) { const s = q.pop()!; const X = s % w; for (const u of [X ? s - 1 : -1, X < w - 1 ? s + 1 : -1, s - w, s + w]) if (u >= 0 && u < w * h && !im.data[u * 4 + 3] && !seen[u]) { seen[u] = 1; q.push(u); hole.push(u); } } if (hole.length < 90) for (const u of hole) im.data[u * 4 + 3] = 255; }
  return { ok: true, why: '', mask: smooth(im.data, w, h) };
}
const FINE = 3;
/** The outline as scissors leave it: the small map of squares is softened, drawn three times as large and cut again at its middle, so no step of it shows on a full screen. */
function smooth(px: Uint8ClampedArray, w: number, h: number): Can {
  let a = new Float32Array(w * h); for (let m = 0; m < w * h; m += 1) a[m] = px[m * 4 + 3] / 255; const at = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let n = 0; n < 4; n += 1) { const b = new Float32Array(w * h); for (let Y = 0; Y < h; Y += 1) for (let X = 0; X < w; X += 1) { let s = 0; for (let d = -2; d < 3; d += 1) s += n % 2 ? a[at(Y + d, h) * w + X] : a[Y * w + at(X + d, w)]; b[Y * w + X] = s / 5; } a = b; }
  const W2 = w * FINE; const H2 = h * FINE; const c = make(W2, H2); const x = c.getContext('2d')!; const im = x.createImageData(W2, H2);
  for (let Y = 0; Y < H2; Y += 1) { const v = (Y + 0.5) / FINE - 0.5; const y0 = Math.floor(v); const fy = v - y0; const A = at(y0, h) * w; const B = at(y0 + 1, h) * w; for (let X = 0; X < W2; X += 1) { const u = (X + 0.5) / FINE - 0.5; const x0 = Math.floor(u); const fx = u - x0; const l = at(x0, w); const k = at(x0 + 1, w); const f = (a[A + l] * (1 - fx) + a[A + k] * fx) * (1 - fy) + (a[B + l] * (1 - fx) + a[B + k] * fx) * fy; im.data[(Y * W2 + X) * 4 + 3] = Math.max(0, Math.min(255, ((f - 0.47) / 0.14) * 255)); } }
  x.putImageData(im, 0, 0); return c;
}
/** what each source gave last, this tick; and whether this film cuts it out at all (decided the first time it is seen, so a card never turns into a cut-out half way) */
const mattes = new Map<number, { at: number; cut: boolean; mask: Can | null }>();
export function craftClear() { mattes.clear(); }
function matteOf(g: Stage, i: number): Can | null {
  const n = g.e.pics.length; if (!n) return null; const k = ((i % n) + n) % n; const p = g.e.pics[k]; if (!p || !p.w) return null; const had = mattes.get(k); if (had && (!had.cut || had.at === tick)) return had.cut ? had.mask : null;
  const m = cutOut(p.el, p.w, p.h); const now = { at: tick, cut: had ? had.cut : m.ok, mask: m.mask ?? had?.mask ?? null }; mattes.set(k, now); return now.cut ? now.mask : null;
}
/** is the subject of this source cut out in this film? */
const lifted = (g: Stage, i: number) => !!matteOf(g, i);
function sticker(x: Ctx, g: Stage, i: number, cx: number, cy: number, w: number, o: { k?: number; deg?: number; id?: number; rim?: number } = {}) {
  const k = o.k ?? 1; const mask = matteOf(g, i); const n = g.e.pics.length; const p = g.e.pics[((i % n) + n) % n]; if (k <= 0 || !mask || !p) return; const h = (w * p.h) / p.w; const R = o.rim ?? 15;
  const c = piece(`lift|${Math.ceil(w)}|${Math.ceil(h)}`, w + 2 * M, h + 2 * M, () => undefined); const y = of(c); y.save(); y.setTransform(1, 0, 0, 1, 0, 0); y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, c.width, c.height); y.imageSmoothingEnabled = true;
  for (let a = 0; a < 18; a += 1) y.drawImage(mask, M + Math.cos((a / 18) * TAU) * R, M + Math.sin((a / 18) * TAU) * R, w, h); y.globalCompositeOperation = 'source-in'; y.fillStyle = RIM; y.fillRect(0, 0, c.width, c.height); y.globalCompositeOperation = 'source-over';
  const c2 = piece(`lift2|${Math.ceil(w)}|${Math.ceil(h)}`, w, h, () => undefined); const z = of(c2); z.save(); z.setTransform(1, 0, 0, 1, 0, 0); z.globalCompositeOperation = 'source-over'; z.clearRect(0, 0, c2.width, c2.height); z.drawImage(mask, 0, 0, w, h); z.globalCompositeOperation = 'source-in'; const gr = gradeNow(); if (gr) z.filter = gr; z.drawImage(p.el, 0, 0, w, h); if (gr) z.filter = 'none'; z.restore(); y.drawImage(c2, M, M); y.restore();
  const j = shake(o.id ?? 1); x.save(); x.translate(cx + j[0], cy + j[1]); x.rotate(((o.deg ?? 0) + j[2]) * (Math.PI / 180)); x.scale(k, k); x.shadowColor = 'rgba(25,12,6,.5)'; x.shadowBlur = 20; x.shadowOffsetX = 8; x.shadowOffsetY = 13; x.drawImage(c, -c.width / 2, -c.height / 2); x.restore();
}
/** a close-up is of the clearest point of the work, never of its middle (two hands have a gap there) */
const bestOf = (g: Stage, i: number): { fx?: number; fy?: number } => { const f = g.e.foci?.[i % Math.max(1, g.e.pics.length)]; return f && Number.isFinite(f[0]) && Number.isFinite(f[1]) ? { fx: f[0], fy: f[1] } : {}; };
/** the star of a scene: cut out where it can be, else in the cut of its turn */
function hero(x: Ctx, g: Stage, i: number, cx: number, cy: number, w: number, o: { k?: number; deg?: number; id?: number; seed?: number; cut?: Cut; h?: number; z?: number; ay?: number; room?: number } = {}) {
  if (lifted(g, i)) sticker(x, g, i, cx, cy, w, o); else card(x, g, i, cx, cy, w, o.h ?? Math.round(w * 1.16), o.cut ?? CUTS[(o.seed ?? i) % 4], { ...o, seed: o.seed ?? i + 3 });
}

/**
 * rt770 — NO PICTURE TWICE ON ONE TABLE. Scenes that lay two or three prints side by side used to show the first one again when
 * the post has fewer (a real video, 11/01/2027: one hand, twice in the same frame). In its place lies a sheet of the trade's own
 * cut paper, in the same shape. `seen` = the sources already lying there.
 */
function other(x: Ctx, g: Stage, i: number, seen: readonly number[], cx: number, cy: number, w: number, h: number, kind: Cut, o: Parameters<typeof card>[8] = {}) {
  const n = Math.max(1, g.e.pics.length); const k = ((i % n) + n) % n; if (!seen.some((v) => ((v % n) + n) % n === k)) { card(x, g, i, cx, cy, w, h, kind, o); return; }
  const q = o.k ?? 1; if (q <= 0) return; const seed = o.seed ?? i + 3; const j = shake(o.id ?? i + 1, o.a ?? 1); const s = g.s; const C: [string, Pattern, string][] = [[s.c, 'dots', s.b], [s.a, 'stripes', s.c], [s.b, 'gingham', RIM]]; const c = C[seed % 3];
  const p = piece(`other|${w}|${h}|${kind}|${seed}|${c.join()}|${s.k}`, w + 2 * M, h + 2 * M, (y) => { y.translate(M, M); lay(y, 1, () => cutPath(y, w, h, kind, seed, 0), RIM); y.save(); cutPath(y, w, h, kind, seed, o.rim ?? (kind === 'print' ? 23 : 17)); y.clip(); y.drawImage(ground(c[0], c[1], c[2], seed), 0, 0); put(y, artPiece(g.e.hand.art[seed % 2], Math.round(Math.min(w, h) * 0.66), [c[0] === s.a ? s.b : s.a, s.p, s.k], g.e.hand.seed + seed), w / 2, h / 2, 1, seed % 2 ? 12 : -12); y.restore(); });
  put(x, p, cx + j[0], cy + j[1], q, (o.deg ?? 0) + j[2]);
}

// ------------------------------------------------------------------ papers

type Pattern = '' | 'gingham' | 'dots' | 'stripes' | 'rays' | 'grid' | 'terrazzo' | 'half' | 'linen' | 'crumple';
export const ground = (c: string, pat: Pattern = '', c2 = '#FFFFFF', seed = 3, w = W, h = Ht) => piece(`gd|${c}|${pat}|${c2}|${seed}|${w}|${h}`, w, h, (x) => {
  x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = c2; x.strokeStyle = c2;
  if (pat === 'gingham') { x.globalAlpha = 0.42; for (let i = 0; i < w; i += 120) x.fillRect(i, 0, 60, h); for (let j = 0; j < h; j += 120) x.fillRect(0, j, w, 60); }
  else if (pat === 'dots') { for (let j = 0; j < h / 90; j += 1) for (let i = 0; i < w / 104 + 1; i += 1) { x.beginPath(); x.arc(i * 104 + (j % 2 ? 52 : 0), j * 90 + 30, 15 + rnd(i * 7 + j) * 3, 0, TAU); x.fill(); } }
  else if (pat === 'stripes') { for (let i = 0; i < w; i += 130) x.fillRect(i, 0, 58 + rnd(i) * 6, h); }
  else if (pat === 'rays') drawRays(x, w / 2, h * 0.42, 2400, 18, c2, seed, 1);
  else if (pat === 'grid') { x.globalAlpha = 0.55; x.lineWidth = 3; for (let i = 0; i < w; i += 72) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let j = 0; j < h; j += 72) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); } }
  else if (pat === 'terrazzo') { for (let i = 0; i < (w * h) / 16000; i += 1) { x.save(); x.translate(rnd(i) * w, rnd(i + 300) * h); x.rotate(rnd(i + 77) * 6); poly(x, ([[-18, -9], [4, -20], [22, -4], [12, 16], [-12, 14]] as Pt[]).map(([a, b]): Pt => [a * (0.6 + rnd(i + 5) * 1.3), b * (0.6 + rnd(i + 6) * 1.3)])); x.fillStyle = i % 2 ? RIM : c2; x.fill(); x.restore(); } }
  else if (pat === 'half') drawPaper(x, 'halftone', 0, 0, w, h, 1.5, seed, c2, 1);
  else if (pat === 'linen') { for (let i = 0; i < w; i += 7) { x.globalAlpha = 0.1 + rnd(i) * 0.22; x.fillStyle = i % 2 ? '#FFFFFF' : '#3A2414'; x.fillRect(i, 0, 3, h); } for (let j = 0; j < h; j += 7) { x.globalAlpha = 0.1 + rnd(j + 9) * 0.22; x.fillStyle = j % 2 ? '#FFFFFF' : '#3A2414'; x.fillRect(0, j, w, 3); } }
  x.globalAlpha = 1; const v = [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16), 0) / 3; drawPaper(x, 'crumple', 0, 0, w, h, 1.2, seed, '#000', v > 195 ? 0.22 : 0.55); drawPaper(x, 'fibre', 0, 0, w, h, 1, seed, '#000', 1);
});
/** the part of a sheet on one side of a tear. side −1 above or left of it, 1 below or right */
export const torn = (src: () => Can, key: string, at: number, side: -1 | 1, way: 'h' | 'v' = 'h', slant = 0) => piece(`tn|${key}|${at}|${side}|${way}|${slant}`, W + 200, Ht + 200, (x) => {
  const L: Pt[] = []; const len = way === 'h' ? W + 200 : Ht + 200; let v = 0; for (let i = 0; i <= len; i += 22) { v = v * 0.8 + (rnd(i + at * 3 + side) - 0.5) * 26; L.push([i, 100 + at + v + (i / len - 0.5) * slant]); }
  const E = (d: number): Pt[] => { const P = L.map(([a, b]): Pt => (way === 'h' ? [a, b + d * (1 + rnd(a) * 0.5)] : [b + d * (1 + rnd(a) * 0.5), a])); return way === 'h' ? (side < 0 ? [[0, -50], ...P, [len, -50]] : [[0, Ht + 400], ...P, [len, Ht + 400]]) : side < 0 ? [[-50, 0], ...P, [-50, len]] : [[W + 400, 0], ...P, [W + 400, len]]; };
  lay(x, 1, () => poly(x, E(side < 0 ? 17 : -17)), RIM); x.save(); poly(x, E(0)); x.clip(); const c = src(); x.drawImage(c, 100, 100, W, Ht); x.drawImage(c, 0, 0, W, 2, 100, 0, W, 102); x.drawImage(c, 0, Ht - 2, W, 2, 100, Ht + 98, W, 102); x.restore();
});
const at = (x: Ctx, c: Can, dx: number, dy: number) => x.drawImage(c, -100 + dx, -100 + dy);

// ------------------------------------------------------------------ crayon, brush, thread

const crayon = (w: number, h: number, c: string, v: number, lw = 24, gap = 23) => piece(`cry|${w}|${h}|${c}|${v}|${lw}`, w, h, (x) => {
  x.strokeStyle = c; x.lineCap = 'round'; x.lineJoin = 'round';
  for (let r = 0; r < 2; r += 1) { x.globalAlpha = r ? 0.55 : 0.95; x.lineWidth = lw * (r ? 0.7 : 1); x.beginPath(); let y = -40 + rnd(v) * 20; for (let s = 0; y < h + w * 0.3; s += 1) { const a = s % 2 ? w * (0.985 + rnd(s + v * 9) * 0.03) : w * (-0.015 + rnd(s + v * 9) * 0.03); const b = y - (s % 2 ? w * 0.16 : 0); if (s) x.lineTo(a, b); else x.moveTo(a, b); y += gap * (0.55 + rnd(s * 3 + v) * 0.5) * (r ? 1.7 : 1); } x.stroke(); }
  x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < (w * h) / 260; i += 1) { const q = rnd(i + v * 99) * 4.4; x.globalAlpha = 0.55; x.fillRect(rnd(i * 3 + v) * w, rnd(i * 5 + v * 3) * h, q, q * 0.8); }
});
function bristles(x: Ctx, X: number, Y: number, len: number, th: number, deg: number, c: string, seed: number, k: number, /** a window cut by the brush has no stray hairs left across the work */ solid = false) {
  if (k <= 0) return; x.save(); x.translate(X, Y); x.rotate((deg * Math.PI) / 180); x.lineCap = 'round'; x.strokeStyle = c; const n = Math.round(th / 4.4);
  for (let i = 0; i < n; i += 1) { const u = i / (n - 1) - 0.5; const y = u * th + (rnd(i + seed) - 0.5) * 5; const a = (rnd(i * 3 + seed) * 0.045 + Math.abs(u) ** 3 * 0.25) * len; const b = len * (k * (1.02 - rnd(i * 7 + seed) * 0.1 - Math.abs(u) ** 3 * 0.2)); if (b <= a) continue; const dry = !solid && rnd(i * 11 + seed) > 0.95; x.globalAlpha = dry ? 0.5 : 1; x.lineWidth = dry ? 3 : Math.abs(u) > 0.44 ? 5 : 15; x.beginPath(); x.moveTo(a, y + Math.sin(seed) * 6); x.bezierCurveTo(len * 0.3, y + Math.sin(seed + 1) * 22, len * 0.65, y + Math.sin(seed + 2) * 22, b, y + Math.sin(seed + 3) * 8); x.stroke(); }
  x.restore();
}
function thread(x: Ctx, P: Pt[], c: string, k: number, o: { st?: number; gap?: number; w?: number; needle?: boolean } = {}) {
  if (k <= 0) return; const seg: number[] = []; let L = 0; for (let i = 1; i < P.length; i += 1) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(d); L += d; } const st = o.st ?? 34; const gap = o.gap ?? 16; const w = o.w ?? 8;
  const pt = (d: number): Pt => { let j = 0; let a = 0; while (j < seg.length - 1 && a + seg[j] < d) { a += seg[j]; j += 1; } const u = Math.min(1, (d - a) / (seg[j] || 1)); return [mix(P[j][0], P[j + 1][0], u), mix(P[j][1], P[j + 1][1], u)]; };
  const end = L * k; x.save(); x.lineCap = 'round';
  for (let pos = 0; pos < end; pos += st + gap) { const a = pt(pos); const b = pt(Math.min(end, pos + st)); x.fillStyle = 'rgba(30,15,8,.5)'; for (const q of [a, b]) { x.beginPath(); x.arc(q[0], q[1], w * 0.62, 0, TAU); x.fill(); } for (const [dx, dy, col, lw] of [[2, 5, 'rgba(30,15,8,.35)', w], [0, 0, c, w], [0, -1.5, 'rgba(255,255,255,.4)', w * 0.28]] as const) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(a[0] + dx, a[1] + dy); x.lineTo(b[0] + dx, b[1] + dy); x.stroke(); } }
  if (k < 1 && o.needle !== false) { const a = pt(Math.max(0, end - 10)); const b = pt(end); x.translate(b[0], b[1]); x.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 7; x.beginPath(); x.moveTo(4, 7); x.lineTo(122, 1); x.stroke(); x.strokeStyle = '#D9D9DE'; x.beginPath(); x.moveTo(0, 0); x.lineTo(120, -6); x.stroke(); x.strokeStyle = '#8D8D95'; x.lineWidth = 3; x.beginPath(); x.ellipse(10, 0, 11, 3, 0, 0, TAU); x.stroke(); }
  x.restore();
}

// ------------------------------------------------------------------ words, and what is the shop's

const lock = (g: Stage, t: string, w: number, h: number, max: number, paper: string, c: string, c2: string) => lockPiece(g.e.hand, t, w, h, max, on(c, paper, 4.5), on(c2, paper, 3), { align: 'left' });
const word = (t: string, w: number, max: number, c: string, face: Face = 'display', lines = 1) => linePiece(face, t, w, max, c, { lines, align: 'center' });
function title(x: Ctx, g: Stage, cx: number, cy: number, w: number, h: number, c2: string, deg: number, s: number, max = 250) {
  if (s < 0 || !g.e.w.headline) return; const k = land(s); set(x, sheet(w + 70, h + 50, g.s.p, 9, 'torn'), cx, cy, k, deg, 61); set(x, lock(g, g.e.w.headline, w, h, max, g.s.p, g.s.k, c2), cx, cy, k, deg, 61);
}
/** the invitation on a taped slip */
function ask(x: Ctx, g: Stage, s: number, cx: number, cy: number, deg: number, paper: string, ink = CREAM) {
  if (s < 0 || !g.e.w.sub) return; const t = word(`${g.e.w.sub} →`, 640, 66, on(ink, paper, 4.5), 'bodyBold'); const k = land(s); const w = Math.round(t.width + 84); const X = Math.max(40 + w / 2, Math.min(W - 40 - w / 2, cx)); set(x, sheet(w, 128, paper, 21, 'cut'), X, cy, k, deg, 91); set(x, t, X, cy + 2, k, deg, 91);
  if (s > 0.25) set(x, tapePiece(150, '#F3E2B0', 5), X - t.width / 2 - 6, cy - 58, 1, deg - 28, 92);
}
/** the shop's name on a scrap; a post of a day carries its greeting there */
function tag(x: Ctx, g: Stage, cx: number, cy: number, s: number, from = 30) {
  const t = g.e.hand.greeting || g.e.w.day || g.e.w.salon; if (s < 0 || !t) return; const c = linePiece(g.e.hand.greeting || g.e.w.day ? 'brush' : 'bodyBold', t, 560, g.e.hand.greeting || g.e.w.day ? 62 : 46, on(g.s.k, CREAM, 4.5)); const w = Math.round(c.width + 54); const X = Math.max(from + w / 2, cx);
  set(x, sheet(w, Math.max(88, Math.round(c.height * 0.94)), CREAM, 5, 'cut'), X, cy, 1, -3, 77); set(x, c, X, cy, 1, -3, 77);
}
const stamp = (x: Ctx, g: Stage, X: number, Y: number, r: number, c: string, paper: string, s: number, id = 5) => { if (s >= 0 && g.e.w.salon) set(x, stampPiece(g.e.hand, g.e.w.salon, r, c, paper), X, Y, land(s), 12, id); };
const art = (g: Stage, n: string, size: number, tones: Tones, seed = 0) => artPiece(n, size, tones, g.e.hand.seed + seed);
const mark = (x: Ctx, shape: PenShape, X: number, Y: number, w: number, h: number, c: string, th: number, s: number, seed: number, deg = 0) => { if (s >= 0) set(x, pen(shape, w, h, c, th, seed), X, Y, 1, deg, seed * 13); };
const burstOf = (r: number, c: string, n = 18) => piece(`bp|${r}|${c}|${n}`, r * 2 + 80, r * 2 + 80, (x) => drawBurst(x, r + 40, r + 40, r, n, c, 1, 4));
/** the headline in so many pieces, no piece a lone "a" where it can be helped, closing marks left off. Pure. */
export function share(text: string, n: number, /** rt770: the shop's name, never cut in two */ name?: string): string[] { const w = wordsOf(text, name); if (!w.length) return []; const m = Math.min(n, w.length); return Array.from({ length: m }, (_, i) => w.slice(Math.round((i * w.length) / m), Math.round(((i + 1) * w.length) / m)).join(' ').replace(/[,.;:]+$/, '')); }
const cam = (x: Ctx, cx: number, cy: number, z: number, deg: number, f: () => void) => { x.save(); x.translate(W / 2, Ht / 2); x.scale(z, z); x.rotate((deg * Math.PI) / 180); x.translate(-cx, -cy); f(); x.restore(); };
/** paper tooth over the whole picture, and a breath of light from one picture to the next */
const tooth = (n: number) => piece(`tooth|${n}`, 270, 480, (x) => { const d = x.createImageData(270, 480); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (rnd(i + n * 977) + rnd(i * 3 + n * 31) - 1) * 120; d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); });
function film(x: Ctx) { x.save(); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.13; x.drawImage(tooth(tick % 3), 0, 0, W, Ht); x.globalCompositeOperation = 'source-over'; x.globalAlpha = rnd(tick * 3) * 0.035; x.fillStyle = '#000'; x.fillRect(0, 0, W, Ht); x.restore(); }
const flakes = (t: number, n: number, f: (X: number, Y: number, d: number, i: number) => void) => { for (let i = 0; i < n; i += 1) { const d = 0.5 + rnd(i); f(rnd(i * 13) * W + Math.sin(t * d + i) * 40, ((rnd(i * 7) + t * 0.07 * d) % 1.15) * Ht - 80, d, i); } };

// ------------------------------------------------------------------ ten for ordinary posts

const LEG = 3.6;
const DRAW: Record<string, (x: Ctx, g: Stage) => void> = {
  /** one large table of papers, and the camera walks over it */
  desk(x, g) {
    const { s, e, b, t } = g; const ST = [[700, 820, 1, -2], [1980, 900, 1.02, 2.5], [1960, 2380, 0.98, -3], [640, 2420, 1.3, 3], [700, 4160, 1, -1]]; const i = Math.min(4, Math.floor(b / LEG)); const k = i ? xio(since(g, i * LEG) / 0.7) : 1; const A = ST[Math.max(0, i - 1)]; const B = ST[i];
    const z = mix(A[2], B[2], k) * (1 - (i ? 0.3 * Math.sin(Math.PI * k) : 0)) + 0.018 * since(g, i * LEG); const L = (n: number, d = 0) => since(g, n * LEG + d); const near = (n: number) => i === n || i === n + 1;
    cam(x, mix(A[0], B[0], k), mix(A[1], B[1], k), z, mix(A[3], B[3], k), () => {
      if (i <= 1 || i === 3) x.drawImage(ground(s.p, 'grid', s.b, 3, 1000, 1700), -500, -700, 2000, 2900); if (i <= 2) x.drawImage(ground(s.a, '', '#FFFFFF', 5, 1000, 1400), 1290, -700, 2200, 2500); if (i >= 1) x.drawImage(ground(s.b, 'gingham', RIM, 6, 1150, 950), 1180, 1560, 2300, 1900); if (i !== 1) x.drawImage(ground(s.c, '', '#FFFFFF', 8, 980, 950), -700, 1500, 1960, 1900); if (i >= 2) x.drawImage(ground(s.a, 'dots', s.b, 7, 1450, 1000), -700, 3230, 2900, 2000);
      const edge = (X: number, Y: number, len: number, deg: number) => { x.save(); x.translate(X, Y); x.rotate((deg * Math.PI) / 180); x.drawImage(piece(`ed|${len}`, len, 90, (q) => lay(q, 1, () => poly(q, tornEdge(-20, 20, len + 40, 34, len % 97, 15)), RIM)), 0, -45); x.restore(); };
      if (i <= 1) edge(1290, -700, 2200, 90); edge(-700, 1510, 1960, 0); if (i >= 1) edge(1180, 1570, 2300, 0); if (i >= 2) { edge(1215, 1560, 1700, 90); edge(-700, 3240, 2900, 0); }
      if (near(0)) { set(x, piece(`disc|${s.c}|${s.b}`, 1100, 1100, (q) => { lay(q, 1, () => { q.beginPath(); q.arc(550, 550, 500, 0, TAU); }, s.c); q.save(); q.beginPath(); q.arc(550, 550, 496, 0, TAU); q.clip(); drawRays(q, 550, 550, 700, 16, s.b, 3, 0.9); drawPaper(q, 'fibre', 0, 0, 1100, 1100, 1, 4, '#000', 1); q.restore(); }), 700, 820, 1, tick * 1.2, 1); title(x, g, 690, 520, 800, 330, s.c, -3, L(0), 240); hero(x, g, 0, 720, 1230, 760, { k: land(L(0) + 0.1), deg: 4, id: 3, seed: 3 }); set(x, art(g, e.hand.art[0], 330, [s.a, s.b, s.k]), 330, 1170, land(L(0, 1)), -16, 4); stamp(x, g, 1060, 890, 118, s.k, s.b, L(0, 1.8)); mark(x, 'spark', 300, 830, 130, 130, s.k, 13, L(0, 1.4), 4, -20); tag(x, g, 440, 262, L(0), 196); }
      if (near(1)) { set(x, burstOf(560, s.b, 24), 1980, 960, land(L(1, 0.5)), tick * 2, 11); hero(x, g, 1, 1990, 1030, 980, { k: land(L(1, 0.9)), deg: -4, id: 12, seed: 5 }); set(x, tapePiece(260, CREAM, 7), 1640, 560, land(L(1, 1.3)), -32, 13); mark(x, 'crown', 2010, 300, 250, 170, s.b, 17, L(1, 1.8), 6, -6); mark(x, 'squiggle', 2330, 1540, 260, 90, s.p, 14, L(1, 2.2), 8, -12); }
      if (near(2)) { set(x, art(g, e.hand.art[1], 430, [s.a, s.c, s.k]), 2290, 3080, land(L(2, 2.1)), 12, 39); ([[1740, 2080, -8, 580, 700], [2210, 2200, 7, 580, 700], [1890, 2790, -3, 720, 840]] as const).forEach((v, j) => { other(x, g, j + 2, [0, 1, 2].slice(0, j).map((u) => u + 2), v[0], v[1], v[3], v[4], 'print', { k: land(L(2, 0.3 + j * 0.7)), deg: v[2], id: 20 + j, z: 1.15, seed: j + 4 }); if (L(2, 0.7 + j * 0.7) > 0) set(x, tapePiece(190, j % 2 ? s.a : s.c, j + 3), v[0] - 120 + j * 90, v[1] - 340, 1, -14 + j * 17, 30 + j); }); mark(x, 'heart', 1560, 2660, 170, 160, s.c, 16, L(2, 2.6), 9, -10); }
      if (near(3)) { card(x, g, 0, 640, 2420, 900, 900, 'round', { k: land(L(3, 0.4)), deg: -3, id: 40, z: 2, seed: 8, ...bestOf(g, 0) }); mark(x, 'ring', 660, 2430, 560, 520, s.b, 20, L(3, 1.2), 5); }
      if (i >= 4) { card(x, g, 1, 720, 4230, 900, 830, 'torn', { k: land(L(4, 0.3)), deg: 3, id: 50, seed: 12 }); title(x, g, 690, 3600, 860, 330, s.c, -2.5, L(4, 0.5), 240); stamp(x, g, 1090, 3830, 120, s.k, s.p, L(4, 1.5), 51); ask(x, g, L(4, 1.2), 700, 4680, -3, s.k); }
    }); void t;
  },
  /** the subject cut out, jumping on paper that changes colour with the beat */
  jump(x, g) {
    const { s, b } = g; const G: [string, Pattern, string][] = [[s.a, 'rays', s.c], [s.b, 'dots', s.p], [s.c, 'stripes', s.b], [s.k, 'half', s.a]]; const gr = (i: number) => ground(...G[((i % 4) + 4) % 4]);
    if (b < 8) {
      const ws = share(g.e.w.headline, 4, g.e.w.salon); const i = Math.floor(b / 2); const l = since(g, i * 2); const k = xo(l / 0.3); const up = i % 2 === 1; if (!i) x.drawImage(gr(0), 0, 0); else if (k > 0.6) x.drawImage(gr(i), 0, 0); else { x.drawImage(gr(i - 1), 0, 0); at(x, torn(() => gr(i), `j${i}${s.a}`, 960, up ? 1 : -1, up ? 'v' : 'h', 260), up ? (1 - k) * 1100 : 0, up ? 0 : -(1 - k) * 2000); }
      const hit = b % 2 >= 1; hero(x, g, i, up ? 560 : 550, up ? 690 : 1260, up ? 900 : 1000, { k: land(l), deg: (up ? 5 : -5) + (hit ? -7 : 0), id: i + 2, seed: i + 2, ay: up ? 0.4 : 0.56, room: 0.66 });
      const w = (ws[i] ?? '').toLocaleUpperCase('vi'); const paper = [s.p, s.c, s.p, s.b][i]; if (w) { const c = word(w, 860, 330, on(s.k, paper, 5)); const Y = up ? 1210 : 520; set(x, sheet(Math.round(c.width + 80), Math.round(c.height * 0.86), paper, i + 3, 'torn'), 540, Y, land(l - 0.16), hit ? 3 : -4, 31); set(x, c, 540, Y + 16, land(l - 0.16), hit ? 3 : -4, 31); }
      const m = [s.b, s.c, s.a, s.p][i]; if (b % 2 >= 0.5) { mark(x, (['burst', 'crown', 'spark', 'squiggle'] as const)[i], up ? 230 : 880, [820, 300, 980, 1480][i], 230, 200, m, 16, 1, i + 4, -12); if (hit) mark(x, (['squiggle', 'spark', 'under', 'burst'] as const)[i], [200, 870, 240, 880][i], [900, 420, 760, 350][i], 220, 150, m, 14, 1, i + 9, 10); } return;
    }
    x.drawImage(gr(0), 0, 0); const L = (n: number) => since(g, n); set(x, burstOf(500, s.b, 22), 540, 1290, land(L(8)), tick * 2, 3); const few = g.e.pics.length; if (few > 1) hero(x, g, 1, 235, 1260, 640, { k: land(L(8.8)), deg: -13, id: 5, seed: 7 }); else other(x, g, 1, [0], 235, 1260, 560, 650, 'arch', { k: land(L(8.8)), deg: -13, id: 5, seed: 7 }); if (few > 2) hero(x, g, 2, 850, 1230, 640, { k: land(L(9.4)), deg: 12, id: 6, seed: 4 }); else other(x, g, 2, [0, 1], 850, 1230, 560, 650, 'round', { k: land(L(9.4)), deg: 12, id: 6, seed: 4 }); hero(x, g, 0, 545, 1330, 880, { k: land(L(8)), deg: -2, id: 7, seed: 6 });
    title(x, g, 540, 470, 860, 390, s.a, -2.5, L(8.4), 270); tag(x, g, 300, 206, L(8.8)); mark(x, 'spark', 960, 800, 140, 140, s.p, 15, L(10.4), 4, 20); ask(x, g, L(11.6), 720, 758, -3, s.k);
  },
  /** every picture printed and coloured in by hand */
  crayon(x, g) {
    const { s, b } = g; const v = tick % 3; const C = [s.a, s.b, s.c, s.a]; x.drawImage(ground(CREAM, '', '#FFFFFF', 4), 0, 0);
    if (b < 11.4) {
      const i = Math.min(3, Math.floor(b / 2.85)); const l = since(g, i * 2.85); const Y = 230; const H = 1440; const k = pr(l + 0.17, 0, 0.45); x.drawImage(crayon(960, H, C[i], v + i * 4), 0, 0, 960, H * k, 60, Y, 960, H * k);
      const big = i % 2 === 1; if (lifted(g, i)) { const p = g.e.pics[i % g.e.pics.length]!; const w = big ? 1080 : 940; sticker(x, g, i, 540 + (big ? -20 : 0), Y + H - ((w * p.h) / p.w) / 2 - 16, w, { k: l < 0.1 ? 1.05 : 1, deg: big ? -2 : 2, id: i + 4, rim: 12 }); } else card(x, g, i, 540, Y + H - 650 + 30, 880, 1130, CUTS[(i + 1) % 4], { k: l < 0.1 ? 1.06 : 1, deg: big ? -3 : 2, id: i + 4, z: big ? 1.4 : 1.1, seed: i + 5, rim: 14 });
      x.save(); x.strokeStyle = s.k; x.lineWidth = 9; x.lineCap = 'round'; for (let r = 0; r < 2; r += 1) { const j = (n: number) => (rnd(n + v * 7 + r * 3) - 0.5) * 14; x.beginPath(); ([[56, Y - 6], [1026, Y + 2], [1020, Y + H + 6], [52, Y + H], [56, Y - 8]] as const).forEach(([a, c], n) => (n ? x.lineTo(a + j(n), c + j(n + 9)) : x.moveTo(a + j(n), c + j(n + 9)))); x.stroke(); } x.restore();
      const w = share(g.e.w.headline, 4, g.e.w.salon)[i]; if (w && l > 0.25) { const c = linePiece('marker', w, 860, 210, on(s.k, CREAM, 5)); const X = 86 + c.width / 2; set(x, sheet(Math.round(c.width + 50), Math.round(c.height * 0.84), CREAM, i + 2, 'torn'), X, 390, 1, -3, 21); set(x, c, X, 400, 1, -3, 21); }
      ([[250, 'spark'], [540, 'squiggle'], [830, 'spark']] as const).forEach(([a, n], j) => mark(x, n, a, 1780, 130, 90, C[(i + 1) % 4], 11, 1, j + 3)); return;
    }
    x.drawImage(crayon(W, Ht, s.b, v, 26, 27), 0, 0); const L = (n: number) => since(g, n); if (lifted(g, 0)) sticker(x, g, 0, 540, 1090, 1040, { k: land(L(11.4)), deg: -3, id: 5 }); else card(x, g, 0, 560, 1200, 860, 998, 'arch', { k: land(L(11.4)), deg: -3, id: 5, seed: 6 }); title(x, g, 530, 450, 850, 330, s.a, -2, L(11.7), 250); tag(x, g, 320, 202, L(12)); mark(x, 'heart', 940, 790, 150, 140, s.a, 14, L(12.6), 7); ask(x, g, L(12.8), 540, lifted(g, 0) ? 1640 : 1610, -3, s.a);
  },
  /** three sheets, ripped away one after another */
  layers(x, g) {
    const { s, e, b, t } = g; const G: [string, Pattern, string, string][] = [[s.a, 'rays', s.c, s.p], [s.b, 'gingham', RIM, s.k], [s.c, 'dots', s.b, s.p]]; const ws = share(e.w.headline, 3, e.w.salon).map((w) => w.toLocaleUpperCase('vi'));
    const face = (j: number) => piece(`ly|${j}|${ws[j] ?? ''}|${s.a}`, W, Ht, (q) => { const f = G[j]; q.drawImage(ground(f[0], f[1], f[2], j + 3), 0, 0); put(q, art(g, e.hand.art[j % 2], 520, [G[(j + 1) % 3][0], s.p, s.k], j), j % 2 ? 230 : 850, 1560, 1, j % 2 ? 16 : -14); if (ws[j]) { put(q, word(ws[j], 900, 420, on(f[3], f[0], 4.5), 'display', 2), 540, 800, 1, -5); } });
    if (b > 5.6) { x.save(); x.translate(540, 960); const z = mix(1.25, 1.08, pr(t, 5.6 * BEAT, 1.4)); x.scale(z, z); x.translate(-540, -960); ph(x, e, 0, 0, 0, W, Ht, { z: 1.04 + 0.01 * t, ay: 0.33, room: 0.46, lift: true }); x.restore(); }
    for (let j = 2; j >= 0; j -= 1) {
      const st = 2 + j * 2; const l = since(g, st); if (l > 0.85 || (j > 0 && since(g, st - 2) < 0)) continue; if (l < 0) { x.drawImage(face(j), b >= st - 0.35 ? Math.sin(t * 70) * 6 : 0, 0); continue; }
      const k = cio(l / 0.66); const way = j % 2 ? 'h' : 'v'; const d = k * (way === 'v' ? 980 : 1400); for (const sd of [-1, 1] as const) { const c = torn(() => face(j), `l${j}${s.a}${ws[j] ?? ''}`, way === 'v' ? 540 : 900, sd, way, j === 1 ? 300 : 160); x.save(); x.translate(540, 960); x.rotate(sd * k * 0.13); x.translate(-540, -960); at(x, c, way === 'v' ? sd * d : 0, way === 'h' ? sd * d : -sd * k * 100); x.restore(); }
    }
    if (b > 6.8) { const k = xo(since(g, 6.8) / 0.5); at(x, torn(() => ground(G[0][0], G[0][1], G[0][2], 3), `r0${s.a}`, 46, -1, 'v', 20), -(1 - k) * 120, 0); at(x, torn(() => ground(G[1][0], G[1][1], G[1][2], 4), `r1${s.a}`, 1030, 1, 'v', -20), (1 - k) * 120, 0); at(x, torn(() => ground(G[2][0], G[2][1], G[2][2], 5), `r2${s.a}`, 92, -1, 'h', 26), 0, -(1 - k) * 160); }
    if (b > 9) { const q = (1 - xo(since(g, 9) / 0.5)) * 900; at(x, torn(() => ground(s.p, '', '#FFFFFF', 5), `ft${s.p}`, 1120, 1, 'h', -70), 0, q); set(x, lock(g, e.w.headline, 880, 270, 215, s.p, s.k, s.a), 532, 1345 + q, 1, -1.5, 6, 0.5); ask(x, g, since(g, 10.4), 400, 1566, -2.5, s.a); set(x, art(g, e.hand.art[0], 380, [s.a, s.b, s.k]), 890, 1700, land(since(g, 10.8)), 14, 8); stamp(x, g, 940, 1110, 112, s.k, s.b, since(g, 11.2), 9); tag(x, g, 320, 240, e.hand.greeting ? since(g, 9.6) : -1); }
  },
  /** the headline cut out of magazines, a letter at a time */
  ransom(x, g) {
    const { s, e, b } = g; x.drawImage(ground(s.b, 'terrazzo', s.a), 0, 0); const F: Face[] = ['display', 'soft', 'mono', 'grand', 'sign']; const P: [string, string][] = [[s.a, s.p], [CREAM, s.k], [s.k, s.p], [s.c, s.k], ['#FFFFFF', s.a]];
    const R: string[][] = [[]]; let n = 0; for (const w of e.w.headline.toLocaleUpperCase('vi').split(/\s+/).filter(Boolean)) { if (n + w.length > 9 && R[R.length - 1].length) { R.push([]); n = 0; } R[R.length - 1].push(w); n += w.length + 1; }
    const long = Math.max(1, ...R.map((r) => r.join(' ').length)); const cw = Math.min(190, 930 / long, 800 / (R.length * 1.35)); const high = R.length * cw * 1.35; const y = 330; const top = y + high; const total = R.reduce((a, r) => a + r.join('').length, 0); const per = Math.min(0.24, 3.6 / Math.max(1, total));
    // what lies under the words: there from the first picture, large; then pinned below them
    const pin = (X: number, Y: number, k: number, id: number) => set(x, piece(`pin|${s.a}`, 110, 110, (q) => { q.fillStyle = 'rgba(30,10,5,.35)'; q.beginPath(); q.ellipse(64, 72, 20, 14, 0.5, 0, TAU); q.fill(); const r = q.createRadialGradient(48, 44, 2, 54, 52, 26); r.addColorStop(0, '#FFFFFF'); r.addColorStop(0.25, s.a); r.addColorStop(1, s.k); q.fillStyle = r; q.beginPath(); q.arc(54, 52, 24, 0, TAU); q.fill(); }), X, Y, k, 0, id);
    const mv = xio(since(g, 4.6) / 0.55); const Y0 = Math.max(1000, top + 470); card(x, g, 0, 540, Y0, 840, 980, 'round', { deg: mix(4, -5, mv), id: 5, seed: 4, z: mix(1.4, 1.1, mv), ay: 0.4, room: 0.56 }); if (mv >= 1) pin(540, Y0 - 470, land(since(g, 5.8)), 15);
    ([[300, 1510, 8, 7], [800, 1530, -9, 9]] as const).forEach(([X, Y, deg, st], j) => { const k = land(since(g, st)); other(x, g, j + 1, j ? [0, 1] : [0], X, Math.max(Y, top + 760), 440, 510, 'print', { k, deg, id: j + 6, z: 1.15, seed: j + 3 }); pin(X - 30, Math.max(Y, top + 760) - 234, land(since(g, st) - 0.15), j + 16); });
    let c = 0; R.forEach((r, ri) => { const str = r.join(' '); let X = 540 - (str.length * cw) / 2 + cw / 2; for (const ch of str) { if (ch !== ' ') { const l = since(g, 0.3 + c * per); const [paper, ink] = P[(c * 3 + ri) % 5]; if (l >= 0) { const Y = y + ri * cw * 1.35 + (rnd(c * 3) - 0.5) * 18; const deg = (rnd(c * 5) - 0.5) * 15; set(x, sheet(Math.round(cw * 0.96), Math.round(cw * (1.16 + rnd(c) * 0.2)), paper, c % 7, c % 3 ? 'cut' : 'torn'), X, Y, land(l), deg, c + 40); set(x, linePiece(F[(c * 2 + ri) % 5], ch, cw * 1.2, Math.round(cw * 0.98), on(ink, paper, 5)), X, Y + cw * 0.06, land(l), deg, c + 40); } c += 1; } X += cw; } });
    ask(x, g, since(g, 11.4), 540, Math.min(1500, top + 14), -3, s.k); stamp(x, g, 560, 1690, 112, s.k, s.p, since(g, 12), 8); tag(x, g, 320, 210, e.hand.greeting ? since(g, 6) : -1);
  },
  /** the picture painted onto the page, a stroke at a time */
  brushes(x, g) {
    const { s, e, b } = g; x.drawImage(ground(CREAM, '', '#FFFFFF', 4), 0, 0);
    const pass = (b0: number, i: number, cols: string[], seed: number) => {
      const c = piece('brushmask', W, Ht, () => undefined); const q = of(c); q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, Ht); const whole = since(g, b0 + 5) > 0.5;
      for (let j = 0; j < 6; j += 1) { const k = xo(since(g, b0 + j) / 0.42); if (k <= 0) continue; const y = 150 + j * 322; const r = j % 2; const edge = (to: Ctx, kk: number, th: number, dy: number, col: string, sd: number) => bristles(to, r ? 1150 : -70, y + (r ? 40 : -30) + dy, 1210, th, r ? 185 : -5, col, sd, kk, col === '#000'); if (k >= 1) x.drawImage(piece(`st|${seed + j}|${cols[j % cols.length]}`, W, 560, (z) => { z.translate(0, 280 - y); edge(z, 1, 372, 18, cols[j % cols.length], seed + j); }), 0, y - 280); else edge(x, k, 372, 18, cols[j % cols.length], seed + j); if (!whole) { if (k >= 1) q.drawImage(piece(`sm|${seed + j}`, W, 560, (z) => { z.translate(0, 280 - y); edge(z, 1, 350, 0, '#000', seed + j + 40); }), 0, y - 280); else edge(q, k, 350, 0, '#000', seed + j + 40); } }
      if (whole) q.drawImage(piece(`sa|${seed}`, W, Ht, (z) => { for (let j = 0; j < 6; j += 1) { const r = j % 2; bristles(z, r ? 1150 : -70, 150 + j * 322 + (r ? 40 : -30), 1210, 350, r ? 185 : -5, '#000', seed + j + 40, 1, true); } }), 0, 0);
      const f = piece('brushfoot', W, Ht, () => undefined); const fq = of(f); fq.save(); fq.setTransform(1, 0, 0, 1, 0, 0); fq.clearRect(0, 0, W, Ht); ph(fq, e, i, 0, 0, W, Ht, { z: 1.06, ay: b > 6.4 ? 0.3 : 0.42, room: b > 6.4 ? 0.42 : 0.7, lift: b > 6.4 }); fq.restore(); q.globalCompositeOperation = 'source-in'; q.drawImage(f, 0, 0); q.restore(); x.drawImage(c, 0, 0);
    };
    pass(-0.8, 0, [s.a, s.b, s.c], 3); if (b > 6.6) pass(6.6, 1, [s.c, s.a, s.b], 23);
    const bb = b < 6.4 ? b + 0.8 : b - 6.6; const j = Math.floor(bb); if (j >= 0 && j < 6 && b < 12.4) { const f = xo(((bb % 1) * BEAT) / 0.42); set(x, art(g, e.hand.art[0], 430, [s.a, s.p, s.k], 3), j % 2 ? mix(1000, 90, f) : mix(90, 990, f), 190 + j * 322, 1, j % 2 ? -38 : 30, 9); } if (b > 5.2 && b < 6.6) mark(x, 'burst', 880, 350, 240, 220, s.p, 18, 1, 5);
    if (b > 11.4) { const k = xo(since(g, 11.4) / 0.5); bristles(x, -56, 1119, 1240, 420, -4, 'rgba(40,10,15,.25)', 7, k); bristles(x, -60, 1110, 1240, 420, -4, s.a, 7, k); set(x, lock(g, e.w.headline, 900, 310, 240, s.a, s.p, s.b), 540, 1085, land(since(g, 11.9)), -4, 5); tag(x, g, 320, 262, since(g, 12.2)); ask(x, g, since(g, 12.8), 540, 1420, -3, s.k); }
  },
  /** patches sewn to cloth, one for each step */
  stitch(x, g) {
    const { s, e, b, t } = g; const L = e.w.lines; const n = Math.max(2, Math.min(4, L.length)); const fin = n * PATCH; const C = [s.a, s.c, s.a, s.c];
    if (b < fin) {
      const i = Math.floor(b / PATCH); const cy = mix(Math.max(0, i - 1) * 930, i * 930, i ? xio(since(g, i * PATCH) / 0.6) : 1); cam(x, 540, 880 + cy, 1.03, Math.sin(t * 0.4) * 0.8, () => {
        const c = ground(s.b, 'linen', '#FFFFFF', 3); for (let j = Math.floor(cy / 1919) - 1; j < Math.floor(cy / 1919) + 3; j += 1) for (const k of [-1, 0, 1]) x.drawImage(c, k * 1079, j * 1919 - 200);
        for (let j = Math.max(0, i - 1); j <= i; j += 1) {
          const l = since(g, j * PATCH); const X = [560, 520, 570, 530][j]; const Y = 760 + j * 930; const d = [-3, 3, -2, 2][j]; card(x, g, j, X, Y, 860, 740, 'round', { k: land(l), deg: d, id: j + 1, a: 0, seed: j + 5, rim: 14 });
          x.save(); x.translate(X, Y); x.rotate((d * Math.PI) / 180); thread(x, Array.from({ length: 41 }, (_, u): Pt => { const a = -Math.PI / 2 + (u / 40) * TAU; const c2 = Math.cos(a); const s2 = Math.sin(a); const r = 1 / (Math.abs(c2) ** 5 + Math.abs(s2) ** 5) ** 0.2; return [c2 * r * 376, s2 * r * 318]; }), C[j], pr(l, 0.3, 1)); x.restore();
          const w = L[j]; const side = j % 2 ? -1 : 1; if (w && l > 0.55) { const f = word(w, 720, 104, on(s.p, s.k, 5), fat(e.hand), w.length > 16 ? 2 : 1); const w2 = Math.round(f.width + 80); const X2 = Math.max(60 + w2 / 2, Math.min(1020 - w2 / 2, X + side * 180)); const h2 = Math.round(f.height + 10); set(x, sheet(w2, h2, s.k, j + 4, 'cut'), X2, Y + 390, land(l - 0.55), -d, j + 21, 0); set(x, f, X2, Y + 392, land(l - 0.55), -d, j + 21, 0); x.save(); x.translate(X2, Y + 390); x.rotate((-d * Math.PI) / 180); const a = w2 / 2 - 14; const c2 = h2 / 2 - 12; thread(x, [[-a, -c2], [a, -c2], [a, c2], [-a, c2], [-a, -c2]], s.b, pr(l, 0.75, 0.4), { w: 5, st: 18, gap: 12, needle: false }); x.restore(); }
          if (l > 0.55) set(x, piece(`btn|${C[j]}|${s.k}`, 150, 150, (o) => { lay(o, 1, () => { o.beginPath(); o.arc(75, 75, 54, 0, TAU); }, C[j]); o.strokeStyle = 'rgba(0,0,0,.25)'; o.lineWidth = 5; o.beginPath(); o.arc(75, 75, 42, 0, TAU); o.stroke(); o.strokeStyle = CREAM; o.lineWidth = 6; o.beginPath(); o.moveTo(62, 62); o.lineTo(88, 88); o.moveTo(88, 62); o.lineTo(62, 88); o.stroke(); }), X - side * 390, Y - 320, land(l - 0.55), 0, j + 31, 0);
        }
      }); return;
    }
    x.drawImage(ground(s.b, 'linen', '#FFFFFF', 3), 0, 0); const k = (d: number) => since(g, fin + d); ([[290, 470, -6, 520, 600, 'round'], [800, 500, 5, 520, 600, 'torn'], [560, 1560, -2, 900, 560, 'round']] as const).forEach((v, j) => other(x, g, j === 2 ? n - 1 : j, j === 2 ? [0, 1] : j ? [0] : [], v[0], v[1], v[3], v[4], v[5], { k: land(k(j * 0.35)), deg: v[2], id: j + 50, a: 0.3, seed: j + 5, rim: 14 })); thread(x, [[-20, 770], [200, 815], [420, 760], [640, 815], [860, 760], [1100, 805]], s.c, pr(k(0.4), 0, 0.7), { w: 10, st: 42 });
    if (k(0.8) >= 0) { set(x, sheet(900, 540, s.p, 6, 'cut'), 540, 1080, land(k(0.8)), -2, 7, 0); x.save(); x.translate(540, 1080); x.rotate((-2 * Math.PI) / 180); thread(x, [[-424, -244], [424, -244], [424, 244], [-424, 244], [-424, -244]], s.a, pr(k(0.8), 0.2, 0.8), { w: 7 }); x.restore(); set(x, lock(g, e.w.headline, 780, 300, 220, s.p, s.k, s.a), 540, 1040, land(k(1)), -2, 7, 0); } tag(x, g, 300, 236, e.hand.greeting ? k(1.2) : -1); ask(x, g, k(1.8), 540, 1345, -2, s.a);
  },
  /** a pop-up book: everything stands up off the fold */
  popup(x, g) {
    const { s, e, b, t } = g; const open = xo(since(g, 0) / 0.6 + 0.12); const z = mix(0.9, 1, cio(since(g, 0) / 2)) + 0.018 * t; const sway = Math.sin(t * 0.8) * 14; const fold = 1240; x.fillStyle = s.k; x.fillRect(0, 0, W, Ht); x.save(); x.translate(540, 960); x.scale(z, z); x.translate(-540, -960);
    x.save(); x.translate(-120, fold); x.scale(1, mix(0.05, 1, open)); x.drawImage(piece(`pw|${s.a}|${s.c}`, W + 240, 1500, (q) => { q.drawImage(ground(s.a, 'rays', s.c), 0, -260, W + 240, 1920); const d = q.createLinearGradient(0, 1180, 0, 1500); d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(20,5,0,.5)'); q.fillStyle = d; q.fillRect(0, 0, W + 240, 1500); }), 0, -1500); x.restore();
    x.drawImage(piece(`pf|${s.b}`, W + 240, 900, (q) => { q.drawImage(ground(s.b, 'gingham', RIM), 0, 0, W + 240, 1400); const d = q.createLinearGradient(0, 0, 0, 300); d.addColorStop(0, 'rgba(40,15,5,.5)'); d.addColorStop(1, 'rgba(40,15,5,0)'); q.fillStyle = d; q.fillRect(0, 0, W + 240, 900); }), -120, fold);
    const stand = (w: number, h: number, cx: number, foot: number, n: number, depth: number, deg: number, f: () => void) => { const l = since(g, n); if (l < 0) return; const k = l < 0.083 ? 0.25 : l < 0.166 ? 0.7 : l < 0.25 ? 1.1 : 1; const X = cx + sway * depth; x.save(); x.globalAlpha = 0.3; x.fillStyle = '#2A0D05'; x.beginPath(); x.ellipse(X + 30, foot + 8, w * 0.42, 26 * depth, 0, 0, TAU); x.fill(); x.restore(); x.save(); x.translate(X, foot); x.rotate((deg * Math.PI) / 180); x.scale(1, k); x.translate(0, -h / 2); f(); x.restore(); };
    stand(960, 960, 540, 1160, -0.5, 0.3, 0, () => put(x, burstOf(440, s.b, 26), 0, 0)); stand(760, 900, 540, fold + 70, -0.2, 0.7, -1, () => card(x, g, 0, 0, 0, 760, 900, 'arch', { id: 3, seed: 5, ay: 0.6, room: 0.52 }));
    stand(440, 440, 150, fold + 240, 1.4, 1.4, -9, () => put(x, art(g, e.hand.art[0], 440, [s.c, CREAM, s.k]), 0, 0)); stand(420, 420, 940, fold + 250, 1.9, 1.5, 9, () => put(x, art(g, e.hand.art[1], 420, [s.a, CREAM, s.k], 1), 0, 0)); stand(470, 540, 280, fold + 470, 2.8, 2.1, -5, () => other(x, g, 1, [0], 0, 0, 470, 540, 'torn', { id: 9, seed: 9 })); stand(470, 540, 830, fold + 480, 3.5, 2.2, 5, () => other(x, g, 2, [0, 1], 0, 0, 470, 540, 'arch', { id: 10, seed: 10 })); x.restore();
    if (b > 5.4) { x.strokeStyle = 'rgba(255,250,240,.9)'; x.lineWidth = 5; for (const [a, c] of [[230, 226], [850, 856]]) { x.beginPath(); x.moveTo(a, 300); x.lineTo(c, -10); x.stroke(); } } title(x, g, 540, 480, 880, 330, s.a, -2, since(g, 5), 250); tag(x, g, 540, 208, since(g, 5.6)); mark(x, 'spark', 130, 800, 140, 130, s.p, 15, since(g, 7), 4, -14); ask(x, g, since(g, 9.4), 540, 1690, -3, s.k);
  },
  /** a scrapbook: a page for each thing the post names, and they turn */
  scrapbook(x, g) {
    const { s, e, b } = g; const L = e.w.lines; const n = Math.max(2, Math.min(4, L.length)); const G: [string, Pattern, string][] = [[s.a, 'dots', s.c], [s.b, 'grid', RIM], [s.p, 'gingham', s.b], [s.c, 'stripes', s.a], [s.b, 'dots', s.p]];
    const page = (x: Ctx, p: number, l: number) => {
      const last = p === n + 1; const bg = last ? ([s.a, 'rays', s.c] as [string, Pattern, string]) : G[p]; x.drawImage(ground(bg[0], bg[1], bg[2], p + 2), 0, 0); x.drawImage(piece(`rings|${s.k}`, 60, Ht, (q) => { q.fillStyle = 'rgba(30,12,5,.16)'; q.fillRect(0, 0, 26, Ht); for (let j = 0; j < 15; j += 1) { q.fillStyle = s.k; q.beginPath(); q.arc(34, 90 + j * 128, 13, 0, TAU); q.fill(); q.strokeStyle = '#D8D9DD'; q.lineWidth = 9; q.beginPath(); q.moveTo(-10, 84 + j * 128); q.lineTo(34, 88 + j * 128); q.stroke(); } }), 0, 0);
      if (!p || last) { hero(x, g, p ? 1 : 0, 580, 1230, 880, { k: land(l - 0.05), deg: p ? 3 : -3, id: p + 3, seed: p + 3 }); title(x, g, 560, 520, 820, 370, s.c, -2.5, l, 250); stamp(x, g, p ? 180 : 890, p ? 1640 : 880, 120, s.k, s.b, l - 0.3, p + 5); if (last) ask(x, g, l - 0.5, 690, 806, -3, s.k); else { set(x, art(g, e.hand.art[0], 330, [s.b, s.p, s.k]), 220, 1560, land(l - 0.4), -14, 6); tag(x, g, 330, 236, e.hand.greeting ? l - 0.3 : -1); } return; }
      const i = p - 1; const le = p % 2 === 1; const dark = p % 2 === 0; card(x, g, i, le ? 590 : 560, 760, 800, 900, 'print', { k: land(l), deg: le ? -3.5 : 3, id: p + 8, seed: p + 4, rim: 27 }); set(x, tapePiece(240, dark ? s.a : CREAM, p), le ? 330 : 830, 320, land(l - 0.15), le ? -24 : 22, p + 9); other(x, g, i + 1, [i], le ? 850 : 250, 1200, 400, 400, 'round', { k: land(l - 0.25), deg: le ? 9 : -9, id: p + 10, z: 1.6, seed: p + 9 });
      if (L[i]) { const paper = dark ? s.k : s.p; const f = word(L[i], 780, 140, on(dark ? s.p : s.k, paper, 5), fat(e.hand), L[i].length > 24 ? 3 : 2); set(x, sheet(Math.round(f.width + 80), Math.round(f.height + 26), paper, p + 3, 'torn'), 540, 1430, land(l - 0.38), le ? -2 : 2, p + 11); set(x, f, 540, 1434, land(l - 0.38), le ? -2 : 2, p + 11); } set(x, art(g, e.hand.art[i % 2], 320, [s.c === bg[0] ? s.b : s.c, s.p, s.k], p), le ? 870 : 220, 1750, land(l - 0.5), le ? 12 : -12, p + 12);
    };
    const p = b < 3 ? 0 : Math.min(n + 1, 1 + Math.floor((b - 3) / LEAF)); const l = b < 3 ? since(g, 0) : since(g, 3 + (p - 1) * LEAF); const TN = 0.46; if (!p || l >= TN) { page(x, p, p ? l - TN + 0.26 : l + 0.1); return; }
    page(x, p, 0.12); const k = cio(l / TN); const old = piece('leaf', W, Ht, () => undefined);
    if (leaf.c !== old || leaf.at !== `${p}|${tick}`) { leaf = { c: old, at: `${p}|${tick}` }; const q = of(old); q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, W, Ht); page(q, p - 1, 9); q.restore(); }
    x.fillStyle = `rgba(20,8,0,${0.35 * (1 - k)})`; x.fillRect(0, 0, W, Ht); const N = 36; for (let i = 0; i < N; i += 1) { const fold = (u: number) => u * W * Math.cos(k * Math.PI * (0.55 + 0.45 * u) * 0.98) + Math.sin(k * Math.PI) * u * 60; const u = i / N; const X = fold(u); const wd = fold((i + 1) / N) - X; const th = k * Math.PI * (0.55 + 0.45 * u); const up = Math.sin(th) * u * 130; if (wd > 0.3) { x.drawImage(old, u * W, 0, W / N, Ht, X, -up * 0.6, wd + 1.4, Ht + up * 1.2); x.fillStyle = `rgba(20,8,0,${Math.min(0.45, Math.max(0, Math.sin(th) * 0.4))})`; x.fillRect(X, -up * 0.6, wd + 1.4, Ht + up * 1.2); } else if (wd < -0.3) { x.fillStyle = CREAM; x.fillRect(X + wd, -up * 0.6, -wd + 1.4, Ht + up * 1.2); x.fillStyle = `rgba(60,30,10,${0.05 + Math.max(0, Math.sin(th)) * 0.25})`; x.fillRect(X + wd, -up * 0.6, -wd + 1.4, Ht + up * 1.2); } }
  },
  /** a sheet of stamps; one is torn off and postmarked */
  stamps(x, g) {
    const { s, e, b } = g; const C = [s.a, s.c, s.k, s.b, s.a, s.c]; x.drawImage(ground(s.b, 'stripes', s.p), 0, 0); set(x, sheet(980, 1560, '#E9DCC0', 3, 'cut'), 540, 960, 1, -2, 1, 0);
    const one = (i: number, cx: number, cy: number, w: number, h: number, c: string, k: number, deg: number, id: number, z: number) => {
      if (k <= 0) return; const m = w * 0.075; const j = shake(id); x.save(); x.translate(cx + j[0], cy + j[1]); x.rotate(((deg + j[2]) * Math.PI) / 180); x.scale(k, k); x.translate(-w / 2, -h / 2);
      x.drawImage(piece(`perf|${w}|${h}|${c}|${e.w.salon}`, w + 2 * M, h + 2 * M, (q) => { const r = Math.max(7, w / 38); const nx = Math.round(w / (r * 2.9)); const ny = Math.round(h / (r * 2.9)); const sx = w / nx; const sy = h / ny; lay(q, 1, () => { q.beginPath(); q.moveTo(M, M); for (let a = 0; a < nx; a += 1) { q.lineTo(M + a * sx + sx / 2 - r, M); q.arc(M + a * sx + sx / 2, M, r, Math.PI, 0, true); } q.lineTo(M + w, M); for (let a = 0; a < ny; a += 1) { q.lineTo(M + w, M + a * sy + sy / 2 - r); q.arc(M + w, M + a * sy + sy / 2, r, -Math.PI / 2, Math.PI / 2, true); } q.lineTo(M + w, M + h); for (let a = nx - 1; a >= 0; a -= 1) { q.lineTo(M + a * sx + sx / 2 + r, M + h); q.arc(M + a * sx + sx / 2, M + h, r, 0, Math.PI, true); } q.lineTo(M, M + h); for (let a = ny - 1; a >= 0; a -= 1) { q.lineTo(M, M + a * sy + sy / 2 + r); q.arc(M, M + a * sy + sy / 2, r, Math.PI / 2, -Math.PI / 2, true); } q.closePath(); }, CREAM); q.fillStyle = c; q.fillRect(M + m, M + m, w - 2 * m, h - 2 * m); if (e.w.salon) { const f = linePiece('bodyBold', e.w.salon.toLocaleUpperCase('vi'), 4000, 72, on(CREAM, c, 4)); const k2 = Math.min((w * 0.08) / 72, (w - 2.6 * m) / f.width); q.drawImage(f, M + w / 2 - (f.width * k2) / 2, M + h - m - w * 0.07 - (f.height * k2) / 2, f.width * k2, f.height * k2); } drawPaper(q, 'fibre', M, M, w, h, 0.8, 4, '#000', 0.7); }), -M, -M);
      ph(x, e, i, m * 1.5, m * 1.5, w - 3 * m, h - 3 * m - w * 0.13, { z }); x.restore();
    };
    const Q = [[310, 420], [770, 410], [316, 938], [776, 928], [322, 1456], [782, 1446]]; const pick = 2; Q.forEach((v, i) => { const out = i === pick && b >= 5.6; if (!out) one(i, v[0], v[1], 430, 480, C[i], land(since(g, i * 0.7 - 1.5)), -2 + (rnd(i) - 0.5) * 1.4, i + 3, 1.15 + rnd(i) * 0.4); });
    if (b < 5.6) return; const k = xio(since(g, 5.7) / 0.6); const f = xio(since(g, 10) / 0.45); if (b > 10) at(x, torn(() => ground(s.a, 'rays', s.c), `st${s.a}`, 720, -1, 'h', -60), 0, -(1 - f) * 1000); const Y = mix(mix(Q[pick][1], 900, k), 1075, f); one(pick, mix(Q[pick][0], 540, k), Y, 900, 1120, C[pick], mix(0.48, 1, k) * mix(1, 0.8, f), mix(-2, b < 6.1 ? -9 : 3, k), 21, 1.1);
    const l = since(g, 8.4); if (l >= 0) set(x, piece(`pm|${s.k}|${e.w.salon}|${e.hand.stamp}`, 760, 420, (q) => { q.globalAlpha = 0.86; q.strokeStyle = on(s.k, '#E9DCC0', 4); q.lineWidth = 9; q.lineCap = 'round'; for (let i = 0; i < 6; i += 1) { q.beginPath(); for (let u = 0; u <= 30; u += 1) { const Y2 = 70 + i * 50 + Math.sin(u * 0.75 + i * 0.2) * 13; if (u) q.lineTo(300 + u * 15, Y2); else q.moveTo(300, Y2); } q.stroke(); } if (e.w.salon) q.drawImage(stampPiece(e.hand, e.w.salon, 150, s.k), 0, 20); q.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i += 1) { q.globalAlpha = 0.7; q.fillRect(rnd(i) * 760, rnd(i + 50) * 420, rnd(i + 9) * 5, rnd(i + 4) * 4); } }), mix(560, 860, f), Y - mix(500, 400, f), l < 0.09 ? 1.5 : 1, -13, 22, 0.3);
    if (b > 10.4) { set(x, lock(g, e.w.headline, 880, 330, 240, s.a, s.p, s.b), 535, 395, land(since(g, 10.5)), -1.5, 31); tag(x, g, 300, 190, e.hand.greeting ? since(g, 11) : -1); ask(x, g, since(g, 12), 540, 1565, -3, s.c); }
  },
};
/** the page being turned, as it stood a moment ago */
let leaf: { c: Can | null; at: string } = { c: null, at: '' };

// ------------------------------------------------------------------ eleven for the days: a box of cut paper, sheet behind sheet

interface Box { /** the sky and its pattern, the greeting's slip and its letters, the last sheet with its two inks, the invitation and its letters, the piece lying on that sheet */ sky: string; pat?: Pattern; sky2?: string; slip: string; say: string; end: string; e1: string; e2: string; cta: string; ctaInk: string; art: string; tones: Tones; cut: Cut; size: [number, number]; y: number; greetY?: number; first?: number; tall?: boolean; disc?: [string, number]; back: (x: Ctx, g: Stage, go: Go) => void; front: (x: Ctx, g: Stage, go: Go) => void }
interface Go { deep: (d: number, f: () => void) => void; rise: (n: number) => number }
const layer = (key: string, f: (q: Ctx) => void) => piece(`dl|${key}`, W + 360, Ht + 160, (q) => { q.translate(180, 80); f(q); });
const lower = (x: Ctx, go: Go, key: string, n: number, f: (q: Ctx) => void, dx = 0) => x.drawImage(layer(key, f), -180 + dx, -80 + go.rise(n));
function ridge(q: Ctx, y: number, amp: number, seed: number, c: string, rim = false, inside?: (q: Ctx) => void) {
  const P: Pt[] = [[-200, Ht + 200]]; for (let i = 0; i <= 46; i += 1) P.push([-200 + i * 33, y + Math.sin(i * 0.28 + seed) * amp + Math.sin(i * 0.71 + seed * 2) * amp * 0.35 + (rnd(i + seed) - 0.5) * 5]); P.push([W + 200, Ht + 200]); lay(q, 1.5, () => poly(q, P), c);
  if (rim) { q.strokeStyle = 'rgba(255,253,246,.9)'; q.lineWidth = 7; q.beginPath(); P.slice(1, -1).forEach(([a, b], i) => (i ? q.lineTo(a, b) : q.moveTo(a, b))); q.stroke(); } q.save(); poly(q, P); q.clip(); drawPaper(q, 'fibre', -180, y - amp * 2, W + 360, Ht - y + amp * 2 + 200, 1.1, seed, '#000', 1); inside?.(q); q.restore();
}
const disc = (c: string, r: number, more?: (q: Ctx) => void, key = '') => piece(`ds|${c}|${r}|${key}`, r * 2 + 120, r * 2 + 120, (q) => { lay(q, 1, () => { q.beginPath(); q.arc(r + 60, r + 60, r, 0, TAU); }, c); q.save(); q.beginPath(); q.arc(r + 60, r + 60, r, 0, TAU); q.clip(); more?.(q); drawPaper(q, 'fibre', 60, 60, r * 2, r * 2, 1, 3, '#000', 1); q.restore(); });
const string = (x: Ctx, X: number, len: number, c = 'rgba(255,246,225,.85)') => { x.strokeStyle = c; x.lineWidth = 4; x.beginPath(); x.moveTo(X, -60); x.lineTo(X, len); x.stroke(); };
const pine = (q: Ctx, X: number, Y: number, w: number, c: string, snow = true) => { for (let j = 2; j >= 0; j -= 1) { const y = Y - j * w * 0.5; lay(q, 1, () => poly(q, [[X, y - w * 0.85], [X + w * (0.62 - j * 0.13), y], [X + w * 0.2, y - 14], [X, y + 8], [X - w * 0.22, y - 12], [X - w * (0.62 - j * 0.13), y]]), c); } if (!snow) return; q.fillStyle = 'rgba(255,253,246,.85)'; for (let j = 0; j < 3; j += 1) { q.beginPath(); q.moveTo(X, Y - j * w * 0.5 - w * 0.85); q.lineTo(X + w * 0.16, Y - j * w * 0.5 - w * 0.58); q.lineTo(X, Y - j * w * 0.5 - w * 0.64); q.lineTo(X - w * 0.17, Y - j * w * 0.5 - w * 0.56); q.fill(); } };
const house = (q: Ctx, X: number, Y: number, w: number, c: string, roof: string) => { lay(q, 1, () => poly(q, [[X, Y], [X, Y - w], [X + w / 2, Y - w * 1.55], [X + w, Y - w], [X + w, Y]]), c); lay(q, 1, () => poly(q, [[X - 16, Y - w * 0.96], [X + w / 2, Y - w * 1.66], [X + w + 16, Y - w * 0.96], [X + w / 2, Y - w * 1.42]]), roof); q.fillStyle = '#FFD66B'; for (const [a, d] of [[0.18, 0.72], [0.6, 0.72], [0.18, 0.38]]) q.fillRect(X + w * a, Y - w * d, w * 0.2, w * 0.22); q.fillRect(X + w * 0.58, Y - w * 0.4, w * 0.24, w * 0.4); };
const cloud = (q: Ctx, X: number, Y: number, r: number, c: string, line: string) => { const A = [[-1.7, 0.25, 0.55], [-0.9, 0, 0.8], [0, -0.3, 1], [1, -0.02, 0.82], [1.8, 0.28, 0.55]]; for (const [a, d, k] of A) lay(q, 1, () => { q.beginPath(); q.arc(X + a * r, Y + d * r, r * k, 0, TAU); }, c); q.strokeStyle = line; q.lineWidth = 7; for (const [a, d, k] of A) for (const u of [0.74, 0.48, 0.24]) { q.beginPath(); q.arc(X + a * r, Y + d * r, r * k * u, Math.PI, TAU); q.stroke(); } };
const bloom = (c1: string, c2: string, c3: string) => piece(`bf|${c1}|${c2}`, 520, 520, (q) => { for (let r = 0; r < 3; r += 1) { const n = 9 - r * 2; for (let i = 0; i < n; i += 1) { const a = (i / n) * TAU + r * 0.4; const R = [150, 98, 50][r]; lay(q, 0.7, () => { q.beginPath(); q.ellipse(260 + Math.cos(a) * R, 260 + Math.sin(a) * R, [78, 58, 36][r], [56, 44, 28][r], a, 0, TAU); }, [c1, c2, c3][r]); } } q.fillStyle = '#F4B640'; q.beginPath(); q.arc(260, 260, 26, 0, TAU); q.fill(); });
const petal = (x: Ctx, X: number, Y: number, d: number, i: number, t: number, c: string) => { x.save(); x.translate(X, Y); x.rotate(t * d + i); x.fillStyle = c; x.beginPath(); x.ellipse(0, 0, 18 * d, 11 * d, 0, 0, TAU); x.fill(); x.restore(); };
const hang = (x: Ctx, g: Stage, n: string, tones: Tones, L: readonly (readonly [number, number, number, number])[], from: number, line?: string) => L.forEach(([X, len, size, i]) => { const l = since(g, from + i * 0.35); if (l < 0) return; const sw = Math.sin(g.t * 1.2 + i) * 9; string(x, X + sw, len, line); set(x, art(g, n, size, tones, i), X + sw, len + size * 0.34, land(l), sw * 0.6, i + 60); });

const BOXES: Record<string, Box> = {
  boxnoel: { sky: '#12324A', pat: 'half', sky2: '#1D4A63', slip: '#C4262E', say: '#FFF3DC', end: '#FFF3DC', e1: '#12324A', e2: '#C4262E', cta: '#C4262E', ctaInk: '#FFF3DC', art: 'bauble', tones: ['#C4262E', '#F3C14B', '#12324A'], cut: 'round', size: [800, 800], y: 890, disc: ['#F6E2AE', 450],
    back: (x, g, go) => go.deep(0.3, () => lower(x, go, 'n1', 0, (q) => ridge(q, 1120, 50, 2, '#2F6076', true))),
    front: (x, g, go) => { go.deep(1, () => lower(x, go, 'n2', 0.4, (q) => { pine(q, 90, 1380, 230, '#1F6B52'); pine(q, 980, 1400, 260, '#1F6B52'); pine(q, 830, 1440, 170, '#2F8565'); ridge(q, 1400, 36, 5, '#E8F1F2'); })); go.deep(1.9, () => lower(x, go, 'n3', 0.8, (q) => { house(q, 50, 1740, 230, '#C4262E', '#FFF8EA'); house(q, 770, 1760, 260, '#E58B3A', '#FFF8EA'); house(q, 330, 1790, 190, '#F3E3C4', '#1F6B52'); ridge(q, 1720, 26, 8, RIM); pine(q, 620, 1830, 150, '#1F6B52'); ridge(q, 1800, 20, 3, '#E4EEF0'); })); hang(x, g, 'bauble', ['#C4262E', '#F3C14B', '#FFF3DC'], [[150, 430, 220, 0]], 1.6); hang(x, g, 'snow', [RIM, RIM, '#BFD9E2'], [[930, 520, 220, 1]], 1.6); flakes(g.t, 34, (X, Y, d) => { x.fillStyle = '#FFFFFF'; poly(x, [0, 1, 2, 3, 4, 5, 6].map((j): Pt => [X + Math.cos(j) * 9 * d, Y + Math.sin(j) * 9 * d])); x.fill(); }); } },
  boxyear: { sky: '#1C1B4D', pat: 'half', sky2: '#2C2A72', slip: '#F5C23E', say: '#1C1B4D', end: '#F5C23E', e1: '#1C1B4D', e2: '#B3261E', cta: '#1C1B4D', ctaInk: '#FFF3D0', art: 'clock', tones: ['#1C1B4D', '#FFF3D0', '#B3261E'], cut: 'scallop', size: [800, 800], y: 900, disc: ['#F7D980', 450],
    back: (x, g, go) => { go.deep(0.3, () => ([[190, 430, 190, '#F5C23E', 0.6], [900, 520, 230, '#EE6A4D', 1.1], [520, 250, 150, '#8FD3E8', 1.6]] as const).forEach(([X, Y, r, c, n], i) => { const k = xo(since(g, n) / 0.5); if (k > 0) set(x, piece(`fw|${c}|${r}`, r * 2 + 60, r * 2 + 60, (q) => { for (let a = 0; a < 16; a += 1) { q.save(); q.translate(r + 30, r + 30); q.rotate((a / 16) * TAU); lay(q, 0.7, () => poly(q, [[r * 0.3, -5], [r * (a % 2 ? 0.72 : 0.96), -11], [r * (a % 2 ? 0.78 : 1), 0], [r * (a % 2 ? 0.72 : 0.96), 11], [r * 0.3, 5]]), c); q.restore(); } }), X, Y, k, tick * 2, i + 20); })); },
    front: (x, g, go) => { const city = (q: Ctx, y: number, c: string, seed: number, lit: string) => { let X = -180; for (let i = 0; X < W + 180; i += 1) { const w = 90 + rnd(i + seed) * 90; const h = 120 + rnd(i * 3 + seed) * 300; lay(q, 1, () => poly(q, [[X, Ht + 100], [X, y - h], [X + w * 0.5, y - h - (i % 3 ? 0 : 60)], [X + w, y - h], [X + w, Ht + 100]]), c); q.fillStyle = lit; for (let a = 0; a < 3; a += 1) for (let b = 0; b < 9; b += 1) if (rnd(i * 7 + a * 3 + b + seed) > 0.45) q.fillRect(X + 16 + a * ((w - 40) / 3 + 6), y - h + 34 + b * 52, (w - 60) / 3, 26); X += w + 6; } }; go.deep(1, () => lower(x, go, 'y1', 0.5, (q) => city(q, 1560, '#3B3A92', 2, '#F7D980'))); go.deep(1.9, () => lower(x, go, 'y2', 0.9, (q) => city(q, 1800, '#12113A', 9, '#F5C23E'))); flakes(g.t * 2, 34, (X, Y, d, i) => { x.save(); x.translate(X, Y); x.rotate(g.t * 3 * d + i); x.fillStyle = ['#F5C23E', '#EE6A4D', '#8FD3E8', '#FFF3D0'][i % 4]; x.fillRect(-9 * d, -6 * d, 18 * d, 12 * d); x.restore(); }); } },
  boxtet: { sky: '#F4B92E', pat: 'rays', sky2: '#F7CB5B', slip: '#FFF3D6', say: '#B3121D', end: '#B3121D', e1: '#FFF0CC', e2: '#F8C84A', cta: '#F4B92E', ctaInk: '#5B0A10', art: 'lixi', tones: ['#D9222C', '#F8C84A', '#FFF0CC'], cut: 'scallop', size: [800, 800], y: 900, greetY: 300, disc: ['#D9222C', 430],
    back: (x, g, go) => go.deep(0.4, () => lower(x, go, 't1', 0.2, (q) => { cloud(q, 130, 1270, 130, '#FFF3D6', '#D9222C'); cloud(q, 960, 1230, 150, '#FFF3D6', '#D9222C'); })),
    front: (x, g, go) => { go.deep(1.2, () => lower(x, go, 't2', 0.6, (q) => ridge(q, 1480, 34, 4, '#C81A25', true, (y) => { y.strokeStyle = '#F8C84A'; y.lineWidth = 5; for (let j = 0; j < 5; j += 1) for (let i = 0; i < 14; i += 1) for (const r of [48, 32, 16]) { y.beginPath(); y.arc(-60 + i * 100 + (j % 2 ? 50 : 0), 1590 + j * 62, r, Math.PI, TAU); y.stroke(); } }))); const branch = piece('branch', 760, 900, (q) => { q.lineCap = 'round'; const B = (P: Pt[], w: number) => { for (const [dx, c] of [[6, 'rgba(50,15,10,.3)'], [0, '#5A2418']] as const) { q.strokeStyle = c; q.lineWidth = w; q.beginPath(); P.forEach(([a, b], i) => (i ? q.lineTo(a + dx, b + dx * 1.6) : q.moveTo(a + dx, b + dx * 1.6))); q.stroke(); } }; B([[-20, 200], [120, 240], [240, 210], [380, 290], [560, 270]], 26); B([[240, 210], [330, 120], [450, 90]], 15); B([[380, 290], [440, 400], [560, 450]], 14); B([[120, 240], [160, 380], [260, 470]], 14); [[120, 230, 52], [250, 190, 64], [380, 290, 58], [560, 262, 60], [450, 84, 50], [335, 125, 40], [560, 450, 54], [445, 395, 42], [262, 472, 54], [165, 375, 40], [20, 205, 44]].forEach(([X, Y, r], i) => { for (let p = 0; p < 5; p += 1) { const a = (p / 5) * TAU + r; lay(q, 0.6, () => { q.beginPath(); q.ellipse(X + Math.cos(a) * r * 0.55, Y + Math.sin(a) * r * 0.55, r * 0.52, r * 0.44, a, 0, TAU); }, i % 3 ? '#F06A8A' : '#FFD3DC'); } q.fillStyle = '#F8C84A'; q.beginPath(); q.arc(X, Y, r * 0.24, 0, TAU); q.fill(); }); }); go.deep(2, () => { for (const [X, Y, f, n] of [[-60, 1180, 1, 1], [1140, 1060, -1, 1.5]]) if (since(g, n) >= 0) { x.save(); x.translate(X, Y); x.scale(f, 1); x.rotate(Math.sin(g.t * 0.9 + n) * 0.02); x.drawImage(branch, 0, 0); x.restore(); } hang(x, g, 'lantern', ['#D9222C', '#F8C84A', '#FFF0CC'], [[150, 470, 300, 0], [930, 560, 300, 1]], 1.8, '#7A0E14'); }); flakes(g.t, 18, (X, Y, d, i) => petal(x, X, Y, d, i, g.t, i % 2 ? '#F06A8A' : '#FFE1E7')); } },
  boxlove: { sky: '#FBD0D8', slip: '#FFF5F0', say: '#C01840', end: '#C01840', e1: '#FFF0EE', e2: '#FFB9C6', cta: '#FFF0EE', ctaInk: '#C01840', art: 'letter', tones: ['#FF8FA3', '#FFF5F0', '#6A0E28'], cut: 'torn', size: [980, 1136], y: 1000, tall: true,
    back: () => undefined,
    front: (x, g, go) => { const heart = (q: Ctx, X: number, Y: number, s: number) => { q.beginPath(); q.moveTo(X, Y + s * 0.95); q.bezierCurveTo(X - s * 0.35, Y + s * 0.62, X - s * 1.12, Y + s * 0.2, X - s * 1.02, Y - s * 0.38); q.bezierCurveTo(X - s * 0.94, Y - s * 0.92, X - s * 0.24, Y - s * 0.98, X, Y - s * 0.42); q.bezierCurveTo(X + s * 0.24, Y - s * 0.98, X + s * 0.94, Y - s * 0.92, X + s * 1.02, Y - s * 0.38); q.bezierCurveTo(X + s * 1.12, Y + s * 0.2, X + s * 0.35, Y + s * 0.62, X, Y + s * 0.95); q.closePath(); }; ['#F79BB0', '#F0627F', '#DB2F55', '#A81238'].forEach((c, i) => { const l = since(g, 0.5 + i * 0.6); if (l < 0) return; const k = xo(l / 0.5); const s = 400 + i * 95; const sh = layer(`v${i}`, (q) => { const m = make(W + 360, Ht + 160); const y = of(m); y.translate(180, 80); y.fillStyle = c; y.fillRect(-180, -80, W + 360, Ht + 160); drawPaper(y, 'fibre', -180, -80, W + 360, Ht + 160, 1.1, i + 3, '#000', 1); if (i % 2) { y.fillStyle = 'rgba(255,255,255,.28)'; for (let j = 0; j < 60; j += 1) { heart(y, rnd(j + i * 9) * 1300 - 100, rnd(j * 3 + i) * 2000 - 60, 22); y.fill(); } } y.lineWidth = 16; y.strokeStyle = RIM; heart(y, 540, 930, s); y.stroke(); y.globalCompositeOperation = 'destination-out'; y.fillStyle = '#000'; heart(y, 540, 930, s); y.fill(); q.save(); q.shadowColor = 'rgba(70,5,20,.55)'; q.shadowBlur = 36; q.shadowOffsetY = 18; q.drawImage(m, -180, -80); q.restore(); }); go.deep(0.9 + i * 0.9, () => { x.save(); x.translate(540, 930); const z = mix(1.9, 1, k); x.scale(z, z); x.rotate((1 - k) * 0.2 + Math.sin(g.t * 0.8 + i) * 0.012); x.translate(-540, -930); x.drawImage(sh, -180, -80); x.restore(); }); }); hang(x, g, 'heart', ['#FFF0EE', '#FFFFFF', '#C01840'], [[150, 380, 210, 0], [930, 480, 210, 1]], 3); if (since(g, 4) >= 0) set(x, art(g, 'heart', 260, ['#FFF0EE', '#FFFFFF', '#C01840'], 2), 880, 1580, land(since(g, 4)), Math.sin(g.t * 1.4) * 9, 62); } },
  boxflower: { sky: '#F7C6D4', pat: 'dots', sky2: '#FCE3EA', slip: '#FFF8EC', say: '#9C2B5E', end: '#5C1F49', e1: '#FFF1E2', e2: '#F7B7C9', cta: '#F4B640', ctaInk: '#3E1230', art: 'bouquet', tones: ['#E9527F', '#FFF1E2', '#3F7A55'], cut: 'arch', size: [760, 1000], y: 1020,
    back: (x, g, go) => { go.deep(0.2, () => set(x, piece('arch', 980, 1400, (q) => { lay(q, 1, () => { q.beginPath(); q.moveTo(60, 1380); q.lineTo(60, 480); q.arc(490, 480, 430, Math.PI, 0); q.lineTo(920, 1380); q.closePath(); }, '#FFF1E2'); drawPaper(q, 'fibre', 60, 50, 860, 1330, 1, 3, '#000', 1); }), 540, 1060, 1, 0, 2)); go.deep(0.4, () => lower(x, go, 'f0', 0.2, (q) => ridge(q, 1380, 40, 4, '#7FB58C'))); },
    front: (x, g, go) => { go.deep(1.1, () => lower(x, go, 'f1', 0.5, (q) => ridge(q, 1560, 36, 7, '#3F7A55'))); ([[120, 1470, 1, ['#E9527F', '#F58CAB', '#FFD0DB']], [955, 1440, 1.05, ['#F4B640', '#F9CF7B', '#FFF1E2']], [330, 1690, 0.85, ['#FFF8EC', '#FBD3DF', '#E9527F']], [780, 1700, 0.95, ['#B04BA0', '#D487C6', '#F7C6D4']], [80, 1180, 0.62, ['#FFF8EC', '#F9CF7B', '#F4B640']], [1000, 1130, 0.66, ['#E9527F', '#F58CAB', '#FFF1E2']]] as const).forEach((f, i) => { const l = since(g, 0.8 + i * 0.4); if (l < 0) return; const k = xo(l / 0.4); go.deep(1.4 + i * 0.25, () => { x.strokeStyle = '#2F5E41'; x.lineWidth = 16; x.lineCap = 'round'; x.beginPath(); x.moveTo(f[0] + (i % 2 ? -30 : 30), 1960); x.quadraticCurveTo(f[0] + (i % 2 ? 40 : -40), mix(1960, f[1] + 200, k), f[0], mix(1960, f[1], k)); x.stroke(); set(x, bloom(f[3][0], f[3][1], f[3][2]), f[0], mix(1960, f[1], k), f[2] * mix(0.3, 1, k), Math.sin(g.t * 0.8 + i) * 5 + (1 - k) * 60, i + 30); }); }); flakes(g.t, 12, (X, Y, d, i) => petal(x, X, Y, d, i, g.t, i % 2 ? '#E9527F' : '#FFF8EC')); } },
  boxeaster: { sky: '#A9DCEB', pat: 'half', sky2: '#C9ECF4', slip: '#FFF8E2', say: '#3B7A57', end: '#FFE9A6', e1: '#2F5E46', e2: '#D9557A', cta: '#D9557A', ctaInk: '#FFF8E2', art: 'egg', tones: ['#D9557A', '#FFF8E2', '#3B7A57'], cut: 'round', size: [790, 790], y: 880, disc: ['#FFD764', 445],
    back: (x, g, go) => go.deep(0.35, () => lower(x, go, 'e1', 0, (q) => { cloud(q, 150, 560, 90, '#FFFFFF', '#CFEAF2'); cloud(q, 950, 700, 100, '#FFFFFF', '#CFEAF2'); ridge(q, 1240, 54, 3, '#A8D58A', true); })),
    front: (x, g, go) => { go.deep(1, () => lower(x, go, 'e2', 0.4, (q) => ridge(q, 1420, 44, 6, '#74B96B', true))); go.deep(1.7, () => { lower(x, go, 'e3', 0.8, (q) => ridge(q, 1640, 30, 9, '#3F8F5A')); ([[170, 1560, 330, 'tulips', ['#D9557A', '#FFF8E2', '#2F5E46'], 1.2], [920, 1590, 340, 'egg', ['#8C6BC9', '#FFD764', '#FFF8E2'], 1.6], [400, 1710, 250, 'egg', ['#F28A5B', '#FFF8E2', '#D9557A'], 2], [680, 1720, 270, 'tulips', ['#F2B632', '#FFF8E2', '#2F5E46'], 2.4]] as const).forEach((v, i) => set(x, art(g, v[3], v[2], [v[4][0], v[4][1], v[4][2]], i), v[0], v[1], land(since(g, v[5])), (i % 2 ? 7 : -7) + Math.sin(g.t + i) * 2, i + 60)); }); flakes(g.t, 12, (X, Y, d, i) => petal(x, X, Y, d, i, g.t, i % 2 ? '#FFD0DB' : '#FFFFFF')); } },
  boxspook: { sky: '#3B1B5A', pat: 'half', sky2: '#54307A', slip: '#F27A1A', say: '#1C0B2B', end: '#F27A1A', e1: '#1C0B2B', e2: '#FFF1D6', cta: '#1C0B2B', ctaInk: '#FFC04A', art: 'pumpkin', tones: ['#1C0B2B', '#FFC04A', '#F27A1A'], cut: 'round', size: [780, 780], y: 850, disc: ['#FFC04A', 430],
    back: (x, g, go) => go.deep(0.4, () => lower(x, go, 'h1', 0.2, (q) => ridge(q, 1260, 60, 2, '#7A3FA0', true))),
    front: (x, g, go) => { const tree = (q: Ctx, X: number, Y: number, f: number) => { const B = (a: number, b: number, an: number, len: number, w: number) => { if (len < 26) return; const c = a + Math.cos(an) * len * f; const d = b + Math.sin(an) * len; const nx = (-Math.sin(an) * w) / 2; const ny = ((Math.cos(an) * w) / 2) * f; poly(q, [[a - nx, b - ny], [c - nx * 0.62, d - ny * 0.62], [c + nx * 0.62, d + ny * 0.62], [a + nx, b + ny]]); q.fill(); const s = rnd(len + w + X); B(c, d, an - 0.38 - s * 0.25, len * 0.72, w * 0.62); B(c, d, an + 0.42 + s * 0.2, len * 0.66, w * 0.58); }; q.fillStyle = '#2A1242'; B(X, Y, -Math.PI / 2 - 0.1, 200, 54); }; go.deep(1.1, () => lower(x, go, 'h2', 0.5, (q) => { tree(q, 40, 1500, 1); tree(q, 1040, 1500, -1); ridge(q, 1430, 40, 5, '#2A1242'); })); go.deep(1.9, () => { lower(x, go, 'h3', 0.9, (q) => { for (let i = -1; i < 13; i += 1) { const X = i * 96; lay(q, 1, () => poly(q, [[X, 1900], [X, 1600], [X + 28, 1555], [X + 56, 1600], [X + 56, 1900]]), '#12061F'); } lay(q, 1, () => poly(q, [[-200, 1690], [1300, 1676], [1300, 1716], [-200, 1730]]), '#12061F'); }); for (const [X, Y, s, i] of [[170, 1640, 360, 0], [900, 1660, 330, 1]]) set(x, art(g, 'pumpkin', s, ['#F27A1A', '#FFC04A', '#1C0B2B'], i), X, Y, land(since(g, 1.4 + i * 0.4)), i ? 6 : -6, i + 60); });
      // the bats keep to the sky beside the moon: never across the work
      for (let i = 0; i < 5; i += 1) { const l = since(g, 1.8 + i * 0.3); if (l <= 0) continue; const X = (i % 2 ? 965 : 115) + Math.sin(g.t * 1.3 + i * 2) * 42; const Y = 470 + i * 88 + Math.sin(g.t * 3 + i) * 22; x.save(); x.translate(X, Y); x.scale(1, Math.floor(g.t * 6 + i) % 2 ? 0.72 : 1.05); put(x, art(g, 'bat', 150 + Math.round(rnd(i) * 50), ['#12061F', '#FFC04A', '#12061F'], i), 0, 0, 1, Math.sin(g.t * 2 + i) * 8); x.restore(); } } },
  boxthanks: { sky: '#E98A2B', pat: 'rays', sky2: '#F0A044', slip: '#FFF1D2', say: '#8A3413', end: '#6E2C14', e1: '#FFEFD0', e2: '#F5B04A', cta: '#F5B04A', ctaInk: '#4A1B0A', art: 'pumpkin', tones: ['#E98A2B', '#FFEFD0', '#8A3413'], cut: 'scallop', size: [800, 800], y: 890, disc: ['#FBE3AE', 440],
    back: (x, g, go) => go.deep(0.4, () => lower(x, go, 'a1', 0.1, (q) => { ridge(q, 1230, 50, 2, '#C9601F', true); })),
    front: (x, g, go) => { go.deep(1, () => lower(x, go, 'a2', 0.5, (q) => { for (const [X, Y, r, c] of [[90, 1330, 150, '#A8401A'], [250, 1390, 110, '#D9772B'], [980, 1330, 170, '#B5481C'], [820, 1400, 110, '#E3A03A']] as const) { lay(q, 1, () => poly(q, [[X - 14, Y + 260], [X - 10, Y], [X + 10, Y], [X + 14, Y + 260]]), '#4A1B0A'); lay(q, 1, () => { q.beginPath(); q.arc(X, Y, r, 0, TAU); }, c); } ridge(q, 1500, 38, 6, '#8A3413'); })); go.deep(1.8, () => { lower(x, go, 'a3', 0.9, (q) => ridge(q, 1700, 26, 9, '#E3A03A', true)); ([[130, 1610, 340, 'wheat', ['#F5C766', '#FFEFD0', '#8A3413'], 1.3], [940, 1620, 350, 'wheat', ['#F5C766', '#FFEFD0', '#8A3413'], 1.6], [310, 1730, 260, 'pumpkin', ['#E5742A', '#FFEFD0', '#4A1B0A'], 2], [770, 1740, 290, 'pumpkin', ['#D9542A', '#FFEFD0', '#4A1B0A'], 2.3]] as const).forEach((v, i) => set(x, art(g, v[3], v[2], [v[4][0], v[4][1], v[4][2]], i), v[0], v[1], land(since(g, v[5])), (i % 2 ? 8 : -8) + Math.sin(g.t + i) * 2, i + 60)); }); flakes(g.t, 9, (X, Y, d, i) => put(x, art(g, 'oak', 80, [['#C9601F', '#F5B04A', '#8A3413'][i % 3], '#FFEFD0', '#4A1B0A'], i % 3), X, Y, 0.7 + d * 0.4, g.t * 50 * d + i * 40)); } },
  boxmoon: { sky: '#14305C', pat: 'half', sky2: '#1F467E', slip: '#F7C64F', say: '#14305C', end: '#F7E2B0', e1: '#14305C', e2: '#D33A22', cta: '#D33A22', ctaInk: '#FFF3D0', art: 'moon', tones: ['#F7C64F', '#FFF3D0', '#D33A22'], cut: 'round', size: [830, 830], y: 890, greetY: 300, disc: ['#F9DE95', 480],
    back: () => undefined,
    front: (x, g, go) => { const sw = Math.sin(g.t * 0.5); go.deep(1, () => lower(x, go, 'm1', 0.4, (q) => { cloud(q, 120, 1400, 170, '#FFF3D0', '#D33A22'); cloud(q, 960, 1370, 180, '#FFF3D0', '#D33A22'); }, -sw * 14)); go.deep(1.8, () => lower(x, go, 'm2', 0.8, (q) => { cloud(q, 540, 1660, 210, '#E4572E', '#F7C64F'); cloud(q, 60, 1720, 190, '#F7C64F', '#14305C'); cloud(q, 1030, 1730, 200, '#F7C64F', '#14305C'); }, sw * 18)); hang(x, g, 'lantern', ['#E4572E', '#F7C64F', '#FFF3D0'], [[125, 420, 290, 0], [960, 330, 260, 1], [1010, 880, 170, 2], [62, 930, 160, 3]], 1.4); } },
  boxfriday: { sky: '#17171A', pat: 'stripes', sky2: '#232328', slip: '#FFD21F', say: '#17171A', end: '#FFD21F', e1: '#17171A', e2: '#D2271B', cta: '#17171A', ctaInk: '#FFD21F', art: 'pricetag', tones: ['#D2271B', '#FFF6D6', '#17171A'], cut: 'torn', size: [820, 900], y: 930,
    back: (x, g, go) => go.deep(0.2, () => set(x, burstOf(560, '#FFD21F', 26), 540, 900, land(since(g, 0.2) + 0.2), tick * 1.5, 2)),
    front: (x, g, go) => { const bag = (q: Ctx, X: number, Y: number, w: number, c: string, c2: string) => { q.strokeStyle = c2; q.lineWidth = 12; q.beginPath(); q.arc(X + w / 2, Y - w * 1.18, w * 0.22, Math.PI, 0); q.stroke(); lay(q, 1, () => poly(q, [[X, Y + 200], [X + 8, Y - w * 1.2], [X + w - 8, Y - w * 1.19], [X + w, Y + 200]]), c); q.fillStyle = 'rgba(0,0,0,.12)'; q.fillRect(X + w * 0.78, Y - w * 1.18, w * 0.2, w * 1.5); q.fillStyle = c2; q.beginPath(); q.arc(X + w * 0.42, Y - w * 0.62, w * 0.17, 0, TAU); q.fill(); }; go.deep(1, () => lower(x, go, 'b1', 0.5, (q) => { bag(q, -40, 1620, 300, '#D2271B', '#FFD21F'); bag(q, 800, 1640, 320, '#FFF6D6', '#D2271B'); })); go.deep(1.8, () => lower(x, go, 'b2', 0.9, (q) => { bag(q, 170, 1800, 290, '#FFD21F', '#17171A'); bag(q, 590, 1810, 270, '#D2271B', '#FFF6D6'); lay(q, 1, () => poly(q, [[-200, 1800], [1300, 1786], [1300, 2100], [-200, 2100]]), '#0B0B0D'); })); hang(x, g, 'pricetag', ['#FFD21F', '#17171A', '#FFF6D6'], [[130, 420, 220, 0], [950, 470, 240, 1]], 1.6, 'rgba(255,246,214,.7)'); } },
  boxfather: { sky: '#CFE1EA', pat: 'stripes', sky2: '#DCEAF1', slip: '#FFF8EA', say: '#1F3A55', end: '#1F3A55', e1: '#F4F8FB', e2: '#F0B56B', cta: '#C9762F', ctaInk: '#FFF8EA', art: 'heart', tones: ['#C9762F', '#F4F8FB', '#1F3A55'], cut: 'round', size: [790, 790], y: 880, disc: ['#F2B65A', 445],
    back: (x, g, go) => go.deep(0.35, () => lower(x, go, 'd1', 0.1, (q) => { lay(q, 1, () => poly(q, [[-200, 2000], [-200, 1180], [90, 800], [330, 1130], [480, 980], [760, 1260], [960, 820], [1300, 1200], [1300, 2000]]), '#7FA3B8'); q.fillStyle = '#F4F8FB'; for (const P of [[[90, 800], [170, 910], [110, 890], [60, 930], [6, 906]], [[960, 820], [1050, 924], [985, 905], [930, 950], [905, 940]]] as Pt[][]) { poly(q, P); q.fill(); } })),
    front: (x, g, go) => { go.deep(1, () => lower(x, go, 'd2', 0.5, (q) => { for (const [X, Y, w] of [[60, 1440, 210], [230, 1480, 150], [1010, 1450, 230], [850, 1490, 150]]) pine(q, X, Y, w, '#2F5B6E', false); ridge(q, 1450, 34, 5, '#3E7186', true); })); go.deep(1.8, () => lower(x, go, 'd3', 0.9, (q) => { ridge(q, 1660, 30, 8, '#1F3A55', true); })); const tie = (c: string, c2: string) => piece(`tie|${c}`, 200, 470, (q) => { lay(q, 1, () => poly(q, [[74, 40], [126, 40], [118, 96], [82, 96]]), c); lay(q, 1, () => poly(q, [[82, 92], [118, 92], [156, 370], [100, 430], [44, 370]]), c); q.save(); poly(q, [[82, 92], [118, 92], [156, 370], [100, 430], [44, 370]]); q.clip(); q.strokeStyle = c2; q.lineWidth = 16; for (let i = 0; i < 7; i += 1) { q.beginPath(); q.moveTo(20, 160 + i * 56); q.lineTo(180, 100 + i * 56); q.stroke(); } q.restore(); }); ([[120, 380, '#C9762F', '#FFF8EA', 0], [960, 470, '#1F3A55', '#F0B56B', 1]] as const).forEach(([X, len, c, c2, i]) => { const l = since(g, 1.5 + i * 0.4); if (l < 0) return; const s = Math.sin(g.t * 1.3 + i) * 5; string(x, X, len, 'rgba(31,58,85,.5)'); set(x, tie(c, c2), X, len + 190, land(l), s, i + 60); }); } },
};
function theatre(x: Ctx, g: Stage, key: string) {
  const o = BOXES[key]; const { e, t, b } = g; const sway = Math.sin(t * 0.7); const up = b < 9 ? 0 : xo(since(g, 9) / 0.5); /* rt767: the scene moves up as the last sheet comes */ x.drawImage(ground(o.sky, o.pat ?? '', o.sky2 ?? '#FFFFFF', 3), 0, 0);
  const go: Go = { deep: (d, f) => { x.save(); x.translate(540, 960); const z = 1 + 0.016 * t * d; x.scale(z, z); x.translate(-540 + sway * 16 * d, -960 - (o.tall ? up * 190 : 0)); f(); x.restore(); }, rise: (n) => { const l = since(g, n); return l < 0 ? 900 : mix(900, 0, xo((l + 0.06) / 0.5)); } };
  if (o.disc) { const [c, r] = o.disc; go.deep(0.15, () => set(x, disc(c, r), 540, o.y, 1, 0, 2)); } o.back(x, g, go);
  // the work is there from the first picture: a reel is judged before its first second is out
  go.deep(0.5, () => { if (!o.tall && lifted(g, 0)) sticker(x, g, 0, 540, 1000 - up * 170, 880, { deg: -2, id: 3, k: land(since(g, 0) + 0.1) }); else card(x, g, 0, 540, o.y - (o.tall ? 0 : up * 170), o.size[0], o.size[1], o.cut, { deg: -2, id: 3, k: land(since(g, 0) + 0.1), seed: 5, ay: mix(0.48, o.tall ? 0.3 : 0.46, up), room: mix(0.8, o.tall ? 0.42 : 0.64, up) }); }); o.front(x, g, go);
  const say = e.hand.greeting || e.w.day; if (say && b > 2.6 && b < 9.2) { const s = since(g, 2.6); const c = linePiece('brush', say, 800, 150, on(o.say, o.slip, 4.5)); const Y = o.greetY ?? 330; set(x, sheet(Math.round(c.width + 80), Math.round(c.height * 0.9), o.slip, 7, 'torn'), 540, Y, land(s), -3, 41); set(x, c, 540, Y + 6, land(s), -3, 41); }
  if (b < 9) return; const q = (1 - xo(since(g, 9) / 0.5)) * 1000; at(x, torn(() => ground(o.end, 'crumple', '#FFFFFF', 6), `end${key}`, 1060, 1, 'h', -70), 0, q);
  if (say) { const c = linePiece('brush', say, 660, 100, on(o.e2, o.end, 3)); set(x, c, 92 + c.width / 2, 1160 + q, 1, -3, 42, 0.5); } set(x, lock(g, e.w.headline, 900, 215, 190, o.end, o.e1, o.e2), 540, 1335 + q, 1, -1, 43, 0.5);
  ask(x, g, since(g, 10.4), 400, 1572, -2.5, o.cta, o.ctaInk); set(x, art(g, o.art, 380, o.tones), 905, 1715, land(since(g, 10.8)), 14, 44); stamp(x, g, 945, 1040, 104, o.e1, o.end, since(g, 11.2), 45);
}

/** One frame, `t` in the template's own seconds and `T` on the screen's clock: twelve pictures a second, whatever the file's own rate. */
export function paintCraft(x: Ctx, tpl: CraftTpl, t: number, T: number, e: Env) {
  const step = Math.floor(T * 12 + 1e-6) / 12; const u = T > 0 ? (t / T) * step : 0; tick = Math.floor(T * 6 + 1e-6); if (step < 0.05) craftClear();
  const g: Stage = { e, s: storyOf(tpl, e.trade, e.w.salon, e.hand), t: u, b: u / BEAT + 1e-6 }; const h = { ...e.hand, ...(e.hand.greeting ? {} : { strong: g.s.a, onStrong: g.s.p, ink: g.s.k }) }; g.e = { ...e, hand: h }; if (tpl in BOXES) theatre(x, g, tpl); else DRAW[tpl](x, g); film(x);
}
