/**
 * rt762 — VIDEO TEMPLATES BY SUBJECT AND BY DAY.
 *
 * The photo posts had sixty sheets a trade made for a subject or a day (rt740); the reels had five ways of cutting and
 * no template at all for "three steps", "a tip", "which one?" or Christmas. The CEO approved a trial of twenty-six on
 * 01/01/2027: fifteen for a post's subject, eleven for its day. Each is one small film with its own idea — paper torn
 * open on the work, a magazine turning its page, a red envelope opening — in the hand of the post's own trade
 * (reel-hand: its faces, colours, cut pieces) and, for a day, in the day's inks with its greeting.
 *
 * The API says which one a post gets (content/reel-topics); this file only draws. Time is counted in the template's own
 * seconds (`PACE` slower on screen, so the words can be read) and the last beat holds a little longer. Only the post's
 * own words are drawn: headline, lines, invitation, shop — plus the day's greeting. Words stand on paper, not on the work.
 */
import type { Pic } from './design-compose';
import { BEAT, CRAFT_TIME, CRAFT_TPLS, craftLines, isCraft, paintCraft, type CraftTpl } from './reel-craft';
import { WIPE, chaptersLong, paintChapter, wipe, type Chapters } from './reel-chapter';
import { Ht, W, boxOf, frameOn, ph, topicGrade, type Env, type View } from './reel-frame';
import { FACE, greetingLine, type Face } from './design-recipe';
import { cutEdge, drawBurst, drawPaper, drawRays, drawWindow, lay, poly, printArt, tornEdge, wordsOf } from './design-hand';
import { sealWords } from './design-occasion';
import { artPiece, back, burst, cl, handAsk, handOf, linePiece, lockPiece, make, on, out3, pen, piece, pr, put, sheet, stampPiece, tapePiece, type Hand } from './reel-hand';

type Ctx = CanvasRenderingContext2D;
type Tones = [string, string, string];

export const REEL_TPLS = ['tear', 'before', 'steps', 'choose', 'loupe', 'palette', 'list', 'magazine', 'notebook', 'film', 'letter', 'postcards', 'coupon', 'date', 'bigtype',
  'noel', 'newyear', 'tet', 'valentine', 'flowers', 'easter', 'halloween', 'thanks', 'moon', 'friday', 'father',
  // rt763: made at the cutting table (reel-craft), beside these, not in their place
  ...CRAFT_TPLS] as const;
export type ReelTpl = (typeof REEL_TPLS)[number]; type DrawnHere = Exclude<ReelTpl, CraftTpl>;
export { topicGrade };
export function isReelTpl(v: unknown): v is ReelTpl { return (REEL_TPLS as readonly string[]).includes(String(v)); }

export interface TopicStory { kind: string; lines: string[] }
export interface TopicWords { headline: string; sub: string; salon: string; lang?: string; occasion?: string; trade?: string; story?: TopicStory | null }

/** How much slower the film runs than it is written, and how long its last frame stays. */
export const PACE = 1.25; export const HOLD = 1.6;

/** What is written in a template: its lines (steps, tips, items), and whether they are counted. Pure. */
export function topicWords(tpl: ReelTpl, w: TopicWords): { headline: string; title: string; lines: string[]; num: boolean; quoted: boolean; ba: [string, string] } {
  const s = w.story; const all = (s?.lines ?? []).filter((l) => typeof l === 'string' && l.trim()); const ask = s?.kind === 'ask' && all.length >= 2;
  const ba: [string, string] = s?.kind === 'ba' && all.length >= 2 ? [all[0], all[1]] : w.lang === 'vi' ? ['Trước', 'Sau'] : w.lang === 'fr' ? ['Avant', 'Après'] : ['Before', 'After'];
  const headline = (tpl === 'choose' || tpl === 'ransom') && ask ? all[0] : w.headline; const lines = (ask ? all.slice(1) : s?.kind === 'ba' ? [] : all).slice(0, 4);
  return { headline, title: ask ? all[0] : w.headline, lines, num: !ask, quoted: /[“”"«»]/.test(headline), ba };
}

// ------------------------------------------------------------------ when each thing happens

type Beat = { at: number; kind: 'cut' | 'reveal' };
interface Film { /** its length, in its own seconds, for so many lines */ d: (n: number) => number; /** up to when each stretch runs and which sources it shows; the one the film is about is marked */ segs: (n: number, lines: number) => { to: number; src: number[]; hero?: boolean }[]; beats: (lines: number) => Beat[]; /** the invitation lands */ ask: (n: number) => number }
const two = (n: number) => (n > 1 ? 1 : 0); const upTo = (n: number, m: number) => Array.from({ length: Math.min(n, m) }, (_, i) => i);
const cuts = (...at: number[]): Beat[] => at.map((a) => ({ at: a, kind: 'cut' })); const reveal = (at: number): Beat => ({ at, kind: 'reveal' });
const day = (d: number, fin: number, ask: number, beats: Beat[], from = 0): Film => ({ d: () => d, segs: (n) => [...(from ? [{ to: from, src: [0] }, { to: fin, src: [two(n)] }] : [{ to: fin, src: [0], hero: true }]), { to: d, src: [two(n)], ...(from ? { hero: true } : {}) }], beats: () => beats, ask: () => ask });
const stepEnd = (n: number) => 0.55 + n * 0.95 + 0.9; const listEnd = (n: number) => 0.9 + n * 0.9; const PAGE = 1.75;
const FILM: Record<DrawnHere, Film> = {
  tear: { d: () => 5.6, segs: (n) => [{ to: 3.7, src: [0], hero: true }, { to: 5.6, src: [two(n)] }], beats: () => [...cuts(1.35), reveal(1.9), ...cuts(3.7)], ask: () => 3.9 },
  before: { d: () => 5.8, segs: () => [{ to: 5.8, src: [1, 0], hero: true }], beats: () => [...cuts(1.1), reveal(3.2), ...cuts(3.7)], ask: () => 4.3 },
  steps: { d: (n) => stepEnd(n) + 2.1, segs: (n, l) => [{ to: stepEnd(l) + 2.1, src: [...new Set(upTo(99, l).map((i) => i % n))], hero: true }], beats: (l) => [...cuts(...upTo(99, l).map((i) => 0.55 + i * 0.95)), reveal(stepEnd(l))], ask: (n) => stepEnd(n) + 0.75 },
  choose: { d: () => 5.8, segs: (n) => [{ to: 5.8, src: n > 1 ? [0, 1] : [0], hero: true }], beats: () => cuts(0.35, 1.6, 2.6), ask: () => 4.2 },
  loupe: { d: () => 5.8, segs: () => [{ to: 5.8, src: [0], hero: true }], beats: () => [...cuts(1.95), reveal(4)], ask: () => 4.5 },
  palette: { d: () => 6, segs: (n) => [{ to: 3.1, src: [0], hero: true }, { to: 6, src: [two(n)] }], beats: () => cuts(0.35, 3.1), ask: () => 4.9 },
  list: { d: (n) => listEnd(n) + 1.9, segs: (n, l) => [{ to: listEnd(l), src: [0] }, { to: listEnd(l) + 1.9, src: [two(n)], hero: true }], beats: (l) => [...cuts(...upTo(99, l).map((i) => 1.1 + i * 0.9)), reveal(listEnd(l))], ask: (n) => listEnd(n) + 0.5 },
  magazine: { d: () => 6, segs: (n) => [{ to: 6, src: n > 1 ? [0, 1] : [0], hero: true }], beats: () => cuts(2.5), ask: () => 4.4 },
  notebook: { d: (n) => PAGE * n + 1.9, segs: (n, l) => [{ to: PAGE * l, src: [...new Set(upTo(99, l).map((i) => i % n))] }, { to: PAGE * l + 1.9, src: [0], hero: true }], beats: (l) => cuts(...upTo(99, l).slice(1).map((i) => i * PAGE - 0.4), PAGE * l), ask: (n) => PAGE * n + 0.55 },
  film: { d: () => 5.8, segs: (n) => [{ to: 5.8, src: upTo(n, 5), hero: true }], beats: () => [...cuts(2.6), reveal(4.3)], ask: () => 4.5 },
  letter: { d: () => 6, segs: () => [{ to: 6, src: [0], hero: true }], beats: () => cuts(0.7, 1.15, 3.4), ask: () => 4.5 },
  postcards: { d: () => 6, segs: (n) => [{ to: 6, src: upTo(n, 4), hero: true }], beats: () => [...cuts(0.1, 0.82, 1.54), reveal(3.1)], ask: () => 4 },
  coupon: { d: () => 5.8, segs: () => [{ to: 5.8, src: [0], hero: true }], beats: () => [...cuts(0.8), reveal(2.35)], ask: () => 3.2 },
  date: { d: () => 5.6, segs: () => [{ to: 5.6, src: [0], hero: true }], beats: () => [...cuts(0.5), reveal(1.7)], ask: () => 2.9 },
  bigtype: { d: () => 5.4, segs: (n) => [{ to: 2.6, src: upTo(n, 4) }, { to: 5.4, src: [0], hero: true }], beats: () => [...cuts(0.5, 1, 1.5), reveal(2.6)], ask: () => 3.2 },
  noel: day(5.8, 3.3, 3.85, [...cuts(1), reveal(1.75)]), newyear: day(6.3, 3.7, 4.25, [...cuts(0.5, 1.1), reveal(3.1)]), tet: day(6.4, 4, 4.55, [...cuts(0.8, 1.25), reveal(3.3)]),
  valentine: day(6.1, 3.8, 4.35, [...cuts(0.9), reveal(2.9)], 2.6), flowers: day(6.3, 4, 4.55, [...cuts(0.3, 1.05), reveal(3.3)]), easter: day(5.8, 3.4, 3.95, [...cuts(1.1), reveal(1.7)]),
  halloween: day(6.2, 3.9, 4.45, [...cuts(1.2), reveal(2.7)]), thanks: day(5.8, 3.4, 3.9, [...cuts(1.5), reveal(3.4)]), moon: day(6.6, 4.2, 4.75, [...cuts(0.5, 1.05), reveal(3.5)]),
  friday: day(5.4, 2.6, 3.5, [...cuts(0.38, 1.1), reveal(2.6)]), father: day(5.8, 3.2, 3.75, [...cuts(1.2), reveal(1.9)]),
};
/** How many lines a template shows (a template without lines counts none). Pure. */
/** rt763: the cutting table counts in beats; its sources are all on the table at once */
const craftFilm = (tpl: CraftTpl): Film => { const c = CRAFT_TIME[tpl]; return { d: (l) => c.d(l) * BEAT, segs: (n, l) => [{ to: c.d(l) * BEAT, src: upTo(n, c.most), hero: true }], beats: (l) => c.beats(l).map((b, i) => ({ at: b * BEAT, kind: i === c.flash ? 'reveal' : 'cut' })), ask: (l) => c.ask(l) * BEAT }; };
const filmOf = (tpl: ReelTpl): Film => (isCraft(tpl) ? craftFilm(tpl) : FILM[tpl]);
const shown = (tpl: ReelTpl, lines: number) => (isCraft(tpl) ? craftLines(tpl, lines) : tpl === 'steps' || tpl === 'notebook' || tpl === 'list' ? Math.max(2, Math.min(4, lines)) : 0);

/** rt770: the moment (in the template's own seconds) its body is done and its ending has not begun: where chapters stand. Pure. */
const SEAM: Partial<Record<ReelTpl, number>> = { before: 4.2, choose: 4.1, loupe: 3.9, magazine: 4.3, film: 4.2, letter: 4.4, postcards: 3.9, coupon: 3.1, date: 2.8, desk: 14.4 * BEAT, jump: 8 * BEAT, crayon: 11.4 * BEAT, layers: 8.95 * BEAT, ransom: 11.2 * BEAT, brushes: 11.35 * BEAT, popup: 9.2 * BEAT, stamps: 9.9 * BEAT };
export function seamOf(tpl: ReelTpl, lines = 0): number {
  const l = shown(tpl, lines); const f = filmOf(tpl); const own = SEAM[tpl]; const segs = f.segs(3, l);
  const at = own ?? (tpl === 'steps' ? stepEnd(l) : tpl === 'stitch' ? l * 3.4 * BEAT : tpl === 'scrapbook' ? (3 + l * 2.8) * BEAT : isCraft(tpl) ? 8.9 * BEAT : segs.length > 1 ? segs[segs.length - 2].to : f.ask(l) - 0.1);
  return Math.round(at * PACE * 100) / 100;
}
/** rt770: does the template write the post's lines itself? Pure. */
export const writesLines = (tpl: ReelTpl, lines: number): boolean => shown(tpl, lines) > 0;

export interface TopicCut { shots: { src: number; srcs: number[]; at: number; len: number; hero: boolean }[]; beats: { at: number; flash: boolean }[]; total: number; ask: number }
/** The film laid out on the clock: its stretches one after another, the moments worth a sound, when the invitation comes. Pure. */
export function topicCut(tpl: ReelTpl, sources: number, lines = 0): TopicCut {
  const f = filmOf(tpl); const n = Math.max(1, Math.min(5, Math.floor(sources) || 1)); const l = shown(tpl, lines); const r = (v: number) => Math.round(v * 100) / 100;
  const segs = f.segs(n, l); const total = r(f.d(l) * PACE + HOLD); let at = 0;
  const shots = segs.map((s, i) => { const to = i === segs.length - 1 ? total : r(s.to * PACE); const srcs = [...new Set(s.src.map((u) => u % n))]; const shot = { src: srcs[0], srcs, at, len: r(to - at), hero: !!s.hero }; at = to; return shot; });
  return { shots, total, ask: r(f.ask(l) * PACE), beats: [{ at: 0, flash: false }, ...f.beats(l).map((b) => ({ at: r(b.at * PACE), flash: b.kind === 'reveal' }))] };
}

// ------------------------------------------------------------------ the materials

const CREAM = '#FFFDF7'; const LIGHT = '#FFF6E6';
const io = (q: number) => { const v = cl(q); return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2; };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const fat = (h: Hand): Face => (h.h === 'fine' || h.h === 'fineItalic' ? 'grand' : h.h);
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const left = (c: HTMLCanvasElement, x: number) => x + c.width / 2;
const of = (c: HTMLCanvasElement): Ctx => c.getContext('2d')!;

const full = (x: Ctx, e: Env, i: number, t: number, o: View = {}) => ph(x, e, i, 0, 0, W, Ht, { z: 1.04 + Math.max(0, t) * 0.022, ay: 0.44, ...o });
/** a whole sheet of paper */
const ground = (e: Env, c: string, tex: 'fibre' | 'crumple' = 'fibre', extra?: (q: Ctx) => void, key = '') => piece(`gr|${c}|${tex}|${key}|${e.hand.seed}`, W, Ht, (x) => { x.fillStyle = c; x.fillRect(0, 0, W, Ht); extra?.(x); drawPaper(x, 'fold', 0, 0, W, Ht, 1, e.hand.seed, '#000', 0.7); drawPaper(x, tex, 0, 0, W, Ht, 1, e.hand.seed, '#000', 1); });
interface Lock { c?: string; c2?: string; align?: 'left' | 'center'; mark?: 'under' | 'swipe'; markC?: string }
const lockC = (e: Env, t: string, w: number, h: number, max: number, g: string, o: Lock = {}) => lockPiece(e.hand, t, w, h, max, on(o.c ?? e.hand.ink, g, 4.5), on(o.c2 ?? e.hand.strong, g, 3), { align: o.align ?? 'left', mark: o.mark, markC: o.markC });
/** a print: white border, the photo inside */
function print(x: Ctx, e: Env, i: number, cx: number, cy: number, w: number, h: number, deg: number, k = 1, o: View & { b?: number; foot?: number } = {}) {
  if (k <= 0) return; const b = o.b ?? 18; x.save(); x.translate(cx, cy); x.rotate((deg * Math.PI) / 180); x.scale(k, k); const s = sheet(Math.round(w), Math.round(h), CREAM, e.hand.seed + i * 7 + 50, 'cut');
  x.drawImage(s, -s.width / 2, -s.height / 2); ph(x, e, i, -w / 2 + b, -h / 2 + b, w - 2 * b, h - 2 * b - (o.foot ?? 0), { z: o.z ?? 1.06, ay: o.ay, room: o.room }); x.restore();
}
function strip(x: Ctx, e: Env, text: string, cx: number, cy: number, k: number, deg: number, o: { left?: number; g?: string; c?: string; px?: number; w?: number; lines?: number } = {}) {
  if (!text || k <= 0) return; const g = o.g ?? e.hand.strong; const f = linePiece(fat(e.hand), text, o.w ?? 720, o.px ?? 72, on(o.c ?? e.hand.onStrong, g, 4), { lines: o.lines ?? 1, align: 'center' });
  const w = Math.round(f.width + 64); const h = Math.round(f.height + 22); const at = o.left !== undefined ? o.left + w / 2 : cx; put(x, sheet(w, h, g, e.hand.seed + text.length, 'cut'), at, cy, k, deg); put(x, f, at, cy + 4, k, deg);
}
function greet(x: Ctx, e: Env, cx: number, cy: number, k: number, deg: number, c: string, px = 96) { if (!e.hand.greeting || k <= 0) return; put(x, linePiece('brush', e.hand.greeting, 820, px, c), cx, cy, k, deg); }
/** the side of the page the work of source i is not on */
const toSide = (e: Env, i: number, l: number, r: number) => { const n = e.pics.length; const b = boxOf(e, n ? i % n : 0); return b && (b[0] + b[2]) / 2 > 0.52 ? l : r; };
const dark = (e: Env): Env => ({ ...e, hand: { ...e.hand, strong: e.hand.ink, onStrong: CREAM } });
const ask = (x: Ctx, e: Env, t: number, y = 1360, arrow = true) => handAsk(x, W, e.hand, t, e.w.sub, y, arrow);
/** the shop's name on a scrap of paper, readable on a phone */
function tag(x: Ctx, e: Env, y = 250) { if (!e.w.salon) return; const s = linePiece('bodyBold', e.w.salon, 520, 40, e.hand.ink); const w = Math.round(s.width + 44); put(x, sheet(w, 76, e.hand.page, 5, 'cut'), 86 + w / 2, y, 1, -2); put(x, s, 86 + w / 2, y, 1, -2); }
function shade(x: Ctx, y0: number, y1: number, a: number) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(14,9,6,0)'); g.addColorStop(1, `rgba(14,9,6,${a})`); x.fillStyle = g; x.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); }
/** half of a painted sheet, its inner edge torn: side −1 left or top, 1 right or bottom; way 'v' parts it left from right, 'h' top from bottom */
function half(e: Env, key: string, paint: (q: Ctx) => void, side: -1 | 1, way: 'v' | 'h' = 'v', at = 0.5): HTMLCanvasElement {
  return piece(`half|${key}|${side}|${way}|${e.hand.seed}|${e.hand.page}`, W + 160, Ht + 160, (x) => {
    const c = make(W + 160, Ht + 160); const q = of(c); q.save(); q.translate(80, 80); paint(q); q.restore();
    const edge = (y: Ctx, inset: number) => { const B: [number, number, number, number] = way === 'v' ? (side < 0 ? [-200, -200, 80 + W * at + 200 + inset, Ht + 600] : [80 + W * at - inset, -200, W + 400, Ht + 600]) : side < 0 ? [-200, -200, W + 600, 80 + Ht * at + 200 + inset] : [-200, 80 + Ht * at - inset, W + 600, Ht + 400]; poly(y, tornEdge(...B, side + 9, 15)); };
    lay(x, 1, () => edge(x, 14), '#FFFDF6'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = '#000'; edge(q, 0); q.fill(); x.drawImage(c, 0, 0);
  });
}
const halfAt = (x: Ctx, c: HTMLCanvasElement, dx: number, dy: number) => x.drawImage(c, -80 + dx, -80 + dy);
/** small cut pieces falling */
function bits(x: Ctx, T: number, n: number, colors: string[], o: { v?: number; s?: number; shape?: 'snow' | 'petal' } = {}) {
  for (let i = 0; i < n; i += 1) {
    const sp = (o.v ?? 260) * (0.6 + rnd(i) * 0.9); const y = ((rnd(i + 40) * 2300 + T * sp) % 2300) - 180; const X = rnd(i + 9) * W + Math.sin(T * 1.6 + i) * 46; const s = (o.s ?? 26) * (0.6 + rnd(i + 3) * 0.9);
    x.save(); x.translate(X, y); x.rotate(T * (rnd(i + 5) - 0.5) * 5 + i); x.fillStyle = colors[i % colors.length];
    if (o.shape) { x.globalAlpha = 0.9; x.beginPath(); if (o.shape === 'snow') x.arc(0, 0, s * 0.45, 0, 7); else x.ellipse(0, 0, s * 0.75, s * 0.42, 0, 0, 7); x.fill(); } else x.fillRect(-s / 2, -s / 3, s, s * 0.62); x.restore();
  }
}
const art = (e: Env, name: string, size: number, tones: Tones, salt = 0) => artPiece(name, size, tones, e.hand.seed + salt);
const line = (g: Ctx, P: [number, number][], c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); P.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); };
/** a figure or a letter on a jagged sticker */
const badge = (h: Hand, text: string, r: number, px: number, ground_: string, points: number, seed: number) => piece(`bd|${text}|${r}|${ground_}`, 2.6 * r, 2.6 * r, (q) => { const m = 1.3 * r; drawBurst(q, m, m, r, points, ground_, 1, seed); q.font = FACE[fat(h)](px); q.fillStyle = on(LIGHT, ground_, 2.4); q.textAlign = 'center'; const b = q.measureText(text); q.fillText(text, m, m + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); });

/** One scratch frame, for a page being turned: painted afresh each time, never one canvas a frame. */
let scratch: HTMLCanvasElement | null = null;
const blank = (): HTMLCanvasElement => { scratch ??= make(W, Ht); const q = of(scratch); q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, W, Ht); return scratch; };

/** Colours read off the work itself: the patch round the point the post is about, the widest spread of tones in it first, shadow and glare left out. */
const read = new WeakMap<object, string[]>();
function inks(e: Env, i: number): string[] {
  const n = e.pics.length; const k = n ? i % n : 0; const p = e.pics[k]; if (!p || !p.w) return [e.hand.strong, e.hand.warm, e.hand.pop, e.hand.ink, e.hand.strong]; const key = p.el as unknown as object; const had = read.get(key); if (had) return had;
  const [fx, fy] = e.foci?.[k] ?? [0.5, 0.5]; const c = make(36, 36); const q = of(c); const sw = p.w * 0.34; const sh = p.h * 0.26; const sx = Math.max(0, Math.min(p.w - sw, p.w * fx - sw / 2)); const sy = Math.max(0, Math.min(p.h - sh, p.h * fy - sh / 2)); q.drawImage(p.el, sx, sy, sw, sh, 0, 0, 36, 36);
  const d = q.getImageData(0, 0, 36, 36).data; const bins = new Map<string, { n: number; r: number; g: number; b: number; near: number }>();
  for (let j = 0; j < d.length; j += 4) {
    const [r, g, b] = [d[j], d[j + 1], d[j + 2]]; const hi = Math.max(r, g, b); const lo = Math.min(r, g, b); if (hi < 46 || lo > 246) continue;
    // skin is not the work: orange to red of middling strength, its shadows and its pinks. It is left only a whisper, so a bare nail still gives its own nudes
    const sat = (hi - lo) / Math.max(1, hi); const skin = r === hi && r > g && g >= b - 14 && sat > 0.13 && sat < 0.66 && r > 88; const px = (j / 4) % 36; const py = Math.floor(j / 4 / 36);
    const near = 1 - Math.min(1, Math.hypot(px - 18, py - 18) / 24); const id = `${r >> 5},${g >> 5},${b >> 5}`; const o = bins.get(id) ?? { n: 0, r: 0, g: 0, b: 0, near: 0 }; const w = skin ? 0.03 : 1; o.n += w; o.near += w * near; o.r += r * w; o.g += g * w; o.b += b * w; bins.set(id, o);
  }
  const all = [...bins.values()].reduce((a, o) => a + o.n, 0);
  const L = [...bins.values()].filter((o) => o.n > all * 0.02).map((o) => ({ c: [o.r / o.n, o.g / o.n, o.b / o.n], s: o.near + o.n * 0.2 })).sort((a, b) => b.s - a.s); const out: number[][] = [];
  for (const min of [46, 30, 18]) for (const v of L) { if (out.length < 5 && out.every((u) => Math.hypot(u[0] - v.c[0], u[1] - v.c[1], u[2] - v.c[2]) > min)) out.push(v.c); }
  const names = out.map((v) => `rgb(${v.map((a) => Math.round(a)).join(',')})`); read.set(key, names); return names;
}

/**
 * The last beat, five ways, so two videos of a shop do not end alike. The words stand on paper, never over the work.
 * i = the source, q = seconds into it, gr = the day's greeting when the hand carries none.
 */
function finish(x: Ctx, e: Env, i: number, q: number, way: number, gr?: string) {
  const h = e.hand; const k = out3(pr(q, 0, 0.5)); const b = back(pr(q, 0.15, 0.4)); const G = gr ?? h.greeting; const head = (w: number, hh: number, max: number, g: string, o: Lock) => lockC(e, e.w.headline, w, hh, max, g, o);
  const say = (w: number, px: number, c: string) => linePiece('brush', G, w, px, c); const invite = (y: number, d = false) => ask(x, d ? dark(e) : e, q - 0.55, y, false);
  if (way === 0) { // the work above, a torn sheet rising under it
    ph(x, e, i, 0, 0, W, 1060, { z: 1.05 + q * 0.02, ay: 0.46, room: 0.74 }); const c = half(e, 'f0', (g) => { g.drawImage(ground(e, h.page), 0, 0); put(g, art(e, h.art[0], 560, [h.strong, h.warm, h.ink]), 820, 1690, 1, -14); put(g, art(e, h.art[1], 380, [h.pop, h.page, h.ink], 2), 200, 1760, 1, 12); }, 1, 'h', 0.5); halfAt(x, c, 0, (1 - k) * 960);
    x.save(); x.translate(0, (1 - k) * 960); if (G) { const s = say(780, 94, on(h.pop, h.page)); put(x, s, left(s, 92), 1055, 1, -3, pr(q, 0.1, 0.3)); } put(x, head(900, G ? 250 : 300, 230, h.page, { c2: h.pop }), 532, G ? 1238 : 1180); x.restore(); tag(x, e); invite(1440);
  } else if (way === 1) { // a print on the shop's warm paper, its words on a card
    x.drawImage(ground(e, h.warm, 'crumple'), 0, 0); put(x, art(e, h.art[0], 520, [h.strong, h.page, h.ink]), 860, 1690, b, -14); put(x, art(e, h.art[1], 380, [h.ink, h.page, h.strong], 2), 190, 1740, b, 12); const kk = back(pr(q + 0.1, 0, 0.45)); print(x, e, i, 540, 600, 900, 900, -2.5, mix(1.25, 1, kk), { z: 1.06 + q * 0.02, b: 24 }); put(x, tapePiece(260, CREAM, 4), 250, 160, 1, -12);
    put(x, sheet(930, G ? 400 : 330, h.strong, 9, 'cut'), 510, 1180, b, -2.5); if (G) { const s = say(700, 86, on(h.warm, h.strong)); put(x, s, left(s, 105), 1065, b, -4); } put(x, head(820, G ? 200 : 260, 190, h.strong, { c: h.onStrong, c2: h.warm }), 510, G ? 1235 : 1180, b, -2.5); put(x, stampPiece(h, e.w.salon, 112, h.ink, h.page), 900, 960, back(pr(q, 0.45, 0.35)), 12); invite(1462, true);
  } else if (way === 2) { // a torn sheet let down from the top over the work
    ph(x, e, i, 0, 560, W, 1360, { z: 1.05 + q * 0.02, ay: 0.38, room: 0.56, lift: true }); const g = h.strong; const c = half(e, 'f2', (u) => { u.drawImage(ground(e, g, 'crumple'), 0, 0); drawRays(u, 900, 120, 900, 16, h.ink, 3, 0.14); }, -1, 'h', 0.325); halfAt(x, c, 0, -(1 - k) * 660);
    x.save(); x.translate(0, -(1 - k) * 660); if (G) { const s = say(780, 92, on(h.warm, g)); put(x, s, left(s, 92), 140, 1, -3); } put(x, head(890, G ? 280 : 400, 230, g, { c: h.onStrong, c2: h.warm }), 535, G ? 390 : 330); x.restore(); put(x, art(e, h.art[0], 250, [h.warm, h.page, h.ink]), toSide(e, i, 170, 900), 640, b, 12); ask(x, e, q - 0.5, 1590);
  } else if (way === 3) { // the shop's name up the side, a torn note over the work
    ph(x, e, i, 300 * k, 0, W - 300 * k, Ht, { z: 1.05 + q * 0.02, ay: 0.3, room: 0.4, lift: true }); const c = half(e, 'f3', (g) => g.drawImage(ground(e, h.ink, 'fibre'), 0, 0), -1, 'v', 0.3); halfAt(x, c, -(1 - k) * 420, 0);
    const v = piece(`v|${e.w.salon}|${h.warm}`, 260, 1060, (g) => { g.translate(130, 530); g.rotate(-Math.PI / 2); const s = linePiece(fat(h), e.w.salon, 1000, 210, on(h.warm, h.ink)); g.drawImage(s, -s.width / 2, -s.height / 2); }); put(x, v, 165 - (1 - k) * 420, 640); put(x, art(e, h.art[0], 400, [h.warm, h.page, h.pop]), 150 - (1 - k) * 420, 1660, 1, -12);
    put(x, sheet(800, G ? 400 : 310, h.page, 8, 'torn'), 610, 1235, b, -2); if (G) { const s = say(640, 84, on(h.pop, h.page)); put(x, s, left(s, 265), 1085, b, -3); } put(x, head(680, G ? 200 : 240, 180, h.page, { c2: h.pop }), 610, G ? 1250 : 1200, b, -2); if (q > 0.55) { x.save(); x.translate(190, 0); invite(1470); x.restore(); }
  } else { // the work in a round window, the words centred under it
    x.drawImage(ground(e, h.page), 0, 0); const R = 430 * back(pr(q + 0.2, 0, 0.45)); x.save(); lay(x, 1, () => { x.beginPath(); x.arc(540, 560, R + 22, 0, 7); }, h.strong); x.restore(); x.save(); x.beginPath(); x.arc(540, 560, R, 0, 7); x.clip(); ph(x, e, i, 110, 130, 860, 860, { z: 1.08 + q * 0.02 }); x.restore();
    put(x, art(e, h.art[0], 560, [h.strong, h.warm, h.ink]), 200, 1700, b, -14); put(x, art(e, h.art[1], 500, [h.pop, h.page, h.ink], 2), 890, 1710, b, 14); if (G) greet(x, e, 540, 1085, b, -3, on(h.pop, h.page), 98); put(x, head(900, G ? 190 : 270, 200, h.page, { align: 'center' }), 540, G ? 1245 : 1190, 1, 0, pr(q, 0.2, 0.3));
    if (e.w.sub) { const s = linePiece('bodyBold', `${e.w.sub} →`, 700, 60, h.onStrong); const kw = back(pr(q, 0.55, 0.4)); put(x, sheet(Math.round(s.width + 90), 126, h.strong, 21, 'cut'), 540, 1430, kw, -2); put(x, s, 540, 1430, kw, -2); }
  }
}

// ------------------------------------------------------------------ the films

type Draw = (x: Ctx, t: number, e: Env) => void;
const DRAW: Record<DrawnHere, Draw> = {
  /** the shop's sheet torn in two, the work behind it */
  tear(x, t, e) {
    const h = e.hand; const more = e.pics.length > 1; if (t < 3.7) full(x, e, 0, 0, { z: 1.22 + Math.max(0, t - 1.3) * 0.022 - out3(pr(t, 1.3, 1.6)) * 0.16 }); else full(x, e, more ? 1 : 0, 0, { z: (more ? 1.1 : 1.4) + (t - 3.7) * 0.022, ay: 0.4, room: 0.58, lift: true });
    const k = io(pr(t, 1.35, 0.95)); const paint = (q: Ctx) => { q.drawImage(ground(e, h.strong, 'crumple'), 0, 0); put(q, art(e, h.art[0], 560, [h.warm, h.page, h.ink]), 800, 1560, 1, -16); put(q, lockC(e, e.w.headline, 920, 760, 400, h.strong, { c: h.onStrong, c2: h.warm }), 510, 800); put(q, tapePiece(260, h.warm, 3), 230, 420, 1, -9); };
    if (k < 1) { const a = half(e, 'tear', paint, -1); const b = half(e, 'tear', paint, 1); const j = t > 0.9 && t < 1.35 ? Math.sin(t * 90) * 5 : 0; x.save(); x.translate(j, 0); halfAt(x, a, -k * 760, k * 60); halfAt(x, b, k * 760, -k * 30); x.restore(); }
    if (t > 1.9) { const s = out3(pr(t, 1.9, 0.5)); const sheetOf = (q: Ctx) => q.drawImage(ground(e, h.page), 0, 0); halfAt(x, half(e, 'rim', sheetOf, -1, 'v', 0.055), -(1 - s) * 120, 0); halfAt(x, half(e, 'rim', sheetOf, 1, 'v', 0.965), (1 - s) * 120, 0); tag(x, e); }
    if (t > 3.9) ask(x, e, t - 3.9, 1590);
  },
  /** a torn edge drawn across: the hand as it came in, the hand as it left. Source 0 is before, 1 after */
  before(x, t, e) {
    const h = e.hand; const V: View = { ay: 0.33, room: 0.5, lift: true }; full(x, e, 1, t, V); const d = t < 1.1 ? mix(1080, 930, Math.sin(t * 3) * 0.5 + 0.5) : t < 2.2 ? mix(930, 430, io(pr(t, 1.1, 1.1))) : t < 3 ? mix(430, 620, io(pr(t, 2.2, 0.8))) : mix(620, -80, io(pr(t, 3, 0.9)));
    if (d > -60) {
      x.save(); poly(x, tornEdge(-200, -200, 200 + d, 2400, 5, 13)); x.clip(); x.filter = 'saturate(.45) brightness(.94)'; full(x, e, 0, t, V); x.filter = 'none'; x.restore();
      x.save(); x.beginPath(); x.rect(d - 26, -10, 52, 1950); x.clip(); x.drawImage(piece('rip', 90, 2000, (q) => lay(q, 1, () => poly(q, tornEdge(26, -60, 30, 2200, 8, 12)), CREAM)), d - 41, -20); x.restore();
      put(x, piece(`grip${h.pop}`, 190, 190, (q) => { drawBurst(q, 95, 95, 74, 18, h.pop, 1, 4); line(q, [[72, 72], [50, 95], [72, 118]], LIGHT, 11); line(q, [[118, 72], [140, 95], [118, 118]], LIGHT, 11); }), d, 960);
    }
    tag(x, e, 130); if (d > 420) strip(x, e, e.w.ba[0], 0, 1130, back(pr(t, 0.15, 0.35)), -3, { left: 90, g: h.page, c: h.ink, px: 86 }); if (d < 640) strip(x, e, e.w.ba[1], 0, 1130, back(pr(t, 1.9, 0.35)) * (1 - pr(t, 3.55, 0.15)), 3, { left: 560, px: 86, w: 420 });
    const hk = back(pr(t, 3.7, 0.4)); if (hk > 0) { halfAt(x, half(e, 'bf', (g) => { g.drawImage(ground(e, h.page), 0, 0); put(g, art(e, h.art[0], 560, [h.strong, h.warm, h.ink]), 840, 1720, 1, -14); }, 1, 'h', 0.58), 0, (1 - hk) * 900); put(x, lockC(e, e.w.headline, 880, 230, 220, h.page, { c2: h.pop }), 530, 1265 + (1 - hk) * 900, 1, -1); } if (t > 4.3) ask(x, e, t - 4.3, 1530, false);
  },
  /** two to four prints dropped on the table, each numbered and named, then the finished work */
  steps(x, t, e) {
    const h = e.hand; const L = e.w.lines; const N = Math.max(2, L.length); const end = stepEnd(N); const ch = N === 4 ? 310 : N === 3 ? 400 : 560; const gap = N === 4 ? 306 : N === 3 ? 400 : 590; const y0 = N === 4 ? 566 : N === 3 ? 620 : 700;
    x.drawImage(ground(e, h.page), 0, 0); put(x, art(e, h.art[0], 520, [h.strong, h.warm, h.ink]), 860, 1730, 1, -14); put(x, art(e, h.art[1], 360, [h.pop, h.page, h.ink], 2), 190, 1760, 1, 14); put(x, lockC(e, e.w.headline, 920, 310, 220, h.page), 540, 250, 1, 0, out3(pr(t + 0.3, 0, 0.35)));
    for (let i = 0; i < L.length; i += 1) {
      const s = 0.55 + i * 0.95; if (t < s) continue; const k = back(pr(t, s, 0.4)); const y = y0 + i * gap; const odd = i % 2 === 1; const cx = odd ? 580 : 500; const last = i === L.length - 1;
      print(x, e, i, cx, y - (1 - k) * 700, 930, ch, odd ? 2.2 : -2.2, 1, { z: 1.25 + pr(t, s, 3) * 0.12, b: 14, ay: 0.38, room: 0.66 }); put(x, badge(h, String(i + 1), 84, 112, h.pop, 17, 9 + i), odd ? 1000 : 84, y - ch * 0.4, back(pr(t, s + 0.2, 0.35)), -8);
      strip(x, e, L[i], cx + (odd ? -90 : 90), y + ch * 0.37, back(pr(t, s + 0.28, 0.35)), odd ? -2 : 2, { g: last ? h.strong : CREAM, c: last ? h.onStrong : h.ink, px: 66, w: 640 });
    }
    if (t > end) { const k = io(pr(t, end, 0.6)); x.save(); x.beginPath(); x.rect(540 - 540 * k, 1440 - 1440 * k, 1080 * k, 390 * (1 - k) + 1920 * k); x.clip(); finish(x, e, L.length - 1, t - end - 0.2, 2); x.restore(); }
  },
  /** two pictures and a question on the strip between them, each side leaning in to be looked at */
  choose(x, t, e) {
    const h = e.hand; const r = t < 1.6 ? 0.5 : t < 2.6 ? mix(0.5, 0.66, io(pr(t, 1.6, 0.45))) : t < 3.8 ? mix(0.66, 0.34, io(pr(t, 2.6, 0.5))) : mix(0.34, 0.5, io(pr(t, 3.8, 0.45))); const y = Ht * r;
    ph(x, e, 0, 0, 0, W, y + 40, { z: 1.08 + t * 0.01 }); ph(x, e, 1, 0, y - 10, W, Ht - y + 10, { z: 1.08 + t * 0.01, ay: 0.42 }); put(x, sheet(1220, 300, h.page, 7, 'torn'), 540, y, 1, -3); put(x, lockC(e, e.w.headline, 800, 220, 170, h.page, { c2: h.pop }), 510, y, 1, -3);
    for (const [name, cy, i] of [['A', y - 330, 0], ['B', y + 350, 1]] as const) {
      const big = (i === 0 && t > 1.6 && t < 2.6) || (i === 1 && t > 2.6 && t < 3.8); const X = toSide(e, i, 150, 930); put(x, badge(h, name, 128, 190, i ? h.strong : h.pop, 20, i + 3), X, Math.max(430, cy), back(pr(t, 0.35 + i * 0.2, 0.4)) * (big ? 1.28 : 1), i ? 9 : -9);
      if (big) put(x, pen('spark', 150, 150, LIGHT, 16, 3), X + (X > 540 ? -190 : 190), Math.max(430, cy) - 120, 1, X > 540 ? -50 : 40);
    }
    tag(x, e, 130); if (t > 4.2) ask(x, e, t - 4.2, 1600, false);
  },
  /** a magnifying glass on the work, moving along it and never off it, then opening to the whole frame */
  loupe(x, t, e) {
    const h = e.hand; const p = e.pics[0]; const f0 = e.foci?.[0]; const V: View = { z: 1.04, ay: 0.36, room: 0.46, lift: true, ...(f0 && Number.isFinite(f0[0]) && Number.isFinite(f0[1]) ? { fx: f0[0], fy: f0[1] } : {}) }; ph(x, e, 0, 0, 0, W, Ht, V); x.fillStyle = 'rgba(18,11,8,.34)'; x.fillRect(0, 0, W, Ht);
    // rt767: where the work really lies on this page, at this moment of the clip. The glass shows what is under its own middle, so its
    // middle is kept on the work's clearest point
    const box = boxOf(e, 0) ?? [0.38, 0.42, 0.62, 0.58]; const v = frameOn(p?.w || W, p?.h || Ht, W, Ht, box, V); const at = (u: number, w: number): [number, number] => [v.x + (box[0] + (box[2] - box[0]) * u) * v.w, v.y + (box[1] + (box[3] - box[1]) * w) * v.h];
    // (never across the gap between two nails or two dishes: it breathes round the one clearest point)
    const best: [number, number] = f0 && f0[0] >= box[0] && f0[0] <= box[2] && f0[1] >= box[1] && f0[1] <= box[3] ? [v.x + f0[0] * v.w, v.y + f0[1] * v.h] : at(0.5, 0.5);
    const calm = 1 - io(pr(t, 2.6, 0.9)); const reach = Math.min(46, (box[2] - box[0]) * v.w * 0.12); const fx = best[0] + Math.cos(t * 1.5) * reach * calm; const fy = best[1] + Math.sin(t * 1.5) * reach * 0.8 * calm;
    const grow = io(pr(t, 4, 0.6)); const R = mix(330, 1500, grow); const land = back(pr(t + 0.25, 0, 0.5)); const z = mix(1.55 + pr(t, 0, 3.6) * 0.35, 1.06, grow);
    x.save(); x.beginPath(); x.arc(fx, fy, R * land, 0, 7); x.clip(); x.translate(fx, fy); x.scale(z, z); x.translate(-fx, -fy); ph(x, e, 0, 0, 0, W, Ht, V); x.restore();
    if (grow < 1) put(x, piece(`lens${h.strong}`, 900, 1100, (q) => { q.save(); q.translate(450, 400); q.rotate(0.7); lay(q, 1, () => { q.beginPath(); q.roundRect(-38, 360, 76, 330, 34); }, h.strong); q.restore(); q.save(); q.shadowColor = 'rgba(20,10,5,.5)'; q.shadowBlur = 30; q.shadowOffsetY = 14; q.strokeStyle = CREAM; q.lineWidth = 40; q.beginPath(); q.arc(450, 400, 345, 0, 7); q.stroke(); q.restore(); q.strokeStyle = h.ink; q.lineWidth = 7; q.beginPath(); q.arc(450, 400, 322, 0, 7); q.stroke(); }), fx, fy + 150 * (R / 330), (R / 330) * land);
    tag(x, e); if (t < 4) { const k = back(pr(t + 0.3, 0, 0.4)); put(x, sheet(1240, 420, h.page, 14, 'torn'), 540, 1490 + (1 - k) * 600, 1, -1.6); put(x, lockC(e, e.w.headline, 860, 300, 230, h.page, { c2: h.pop }), 510, 1470 + (1 - k) * 600, 1, -1.6); } else ask(x, e, t - 4.5, 1590);
  },
  /** the colours of the work brushed out under it */
  palette(x, t, e) {
    const h = e.hand; const n = t < 3.1 ? 0 : 1; const q = n ? t - 3.1 : t; x.drawImage(ground(e, h.page), 0, 0); ph(x, e, n, 0, 0, W, 1060, { z: 1.1 + q * 0.02, ay: 0.42 }); halfAt(x, half(e, 'pal', (g) => g.drawImage(ground(e, h.page), 0, 0), 1, 'h', 0.535), 0, 0);
    inks(e, n).forEach((v, i) => {
      if (n && i === 2) return; const k = io(pr(q, 0.35 + i * 0.28, 0.34)); if (k <= 0) return; const Y = 1160 + i * 150; x.save(); x.beginPath(); x.rect(60, Y - 80, 920 * k, 160); x.clip();
      put(x, piece(`br|${v}|${i}`, 980, 150, (g) => { g.strokeStyle = v; g.lineCap = 'round'; for (let s = 0; s < 16; s += 1) { g.globalAlpha = 0.72 + rnd(s) * 0.28; g.lineWidth = 8 + rnd(s + i) * 12; g.beginPath(); const y = 26 + s * 6.6; g.moveTo(44 + rnd(s * 3 + i) * 50, y + rnd(s) * 6); g.quadraticCurveTo(480, y - 10 + rnd(s + 8) * 20, 820 + rnd(s * 5 + i) * 120, y + rnd(s + 2) * 10); g.stroke(); } }), 500, Y, 1, -1); x.restore();
      if (k < 1) put(x, art(e, h.art[0], 210, [h.strong, h.page, h.ink], i), 90 + 880 * k, Y - 70, 1, 38);
    });
    const k = back(pr(t + 0.3, 0, 0.4)); put(x, sheet(940, 300, h.strong, 6, 'cut'), 500, 960, k, -2.5); put(x, lockC(e, e.w.headline, 840, 240, 210, h.strong, { c: h.onStrong, c2: h.warm }), 500, 960, k, -2.5); tag(x, e); if (t > 4.9) ask(x, dark(e), t - 4.9, 1440, false);
  },
  /** a list written by hand, each item ticked as it comes */
  list(x, t, e) {
    const h = e.hand; const L = e.w.lines; const end = listEnd(Math.max(2, L.length)); if (t > end) { finish(x, e, 1, t - end, 2); return; }
    ph(x, e, 0, 0, 0, W, 900, { z: 1.08 + t * 0.02, ay: 0.38, room: 0.62 }); const k = out3(pr(t + 0.3, 0, 0.45)); halfAt(x, half(e, 'ls', (g) => { g.drawImage(ground(e, h.page), 0, 0); put(g, art(e, h.art[0], L.length > 3 ? 400 : 520, [h.strong, h.warm, h.ink]), L.length > 3 ? 900 : 850, L.length > 3 ? 1790 : 1720, 1, -14); }, 1, 'h', 0.42), 0, (1 - k) * 500);
    put(x, sheet(920, 300, h.strong, 6, 'cut'), 500, 790, k, -2.5); put(x, lockC(e, e.w.headline, 820, 230, 190, h.strong, { c: h.onStrong, c2: h.warm }), 500, 790, k, -2.5); tag(x, e);
    L.forEach((w, i) => {
      const Y = 1060 + i * 150; const s0 = 0.7 + i * 0.9; const a = out3(pr(t, s0, 0.35)); if (a <= 0) return; x.save(); x.globalAlpha = a; x.drawImage(piece(`bx${h.ink}`, 110, 110, (g) => line(g, [[14, 16], [94, 12], [97, 95], [12, 98], [14, 14]], h.ink, 8)), 90, Y - 55); const ln = linePiece(h.n, w, 720, 92, h.ink);
      x.beginPath(); x.rect(0, Y - 90, 235 + (ln.width + 20) * a, 180); x.clip(); put(x, ln, 225 + ln.width / 2, Y); x.restore();
      const c = pr(t, s0 + 0.4, 0.3); if (c > 0) { x.save(); x.translate(145, Y); x.beginPath(); x.rect(-95, -95, 190 * c, 190); x.clip(); x.drawImage(piece(`tk${h.pop}`, 190, 190, (g) => line(g, [[40, 95], [80, 140], [165, 25]], h.pop, 18)), -95, -100); x.restore(); }
    });
  },
  /** the shop's magazine: its cover, and the page inside as it is turned */
  magazine(x, t, e) {
    const h = e.hand; const name = e.w.salon; const k = io(pr(t, 2.5, 0.8));
    const cover = (q: Ctx) => {
      ph(q, e, 0, 0, 0, W, Ht, { z: 1.04 + t * 0.02, ay: 0.4, room: 0.34, lift: true }); shade(q, 560, 0, 0.62); put(q, linePiece(fat(h), name, 980, 270, LIGHT, { align: 'center' }), 540, 300); const o = out3(pr(t, 0.1, 0.45));
      halfAt(q, half(e, 'mg', (g) => { g.drawImage(ground(e, h.strong, 'crumple'), 0, 0); put(g, art(e, h.art[1], 430, [h.warm, h.page, h.ink]), 860, 1730, 1, -12); }, 1, 'h', 0.6), 0, (1 - o) * 840); put(q, lockC(e, e.w.headline, 880, 330, 230, h.strong, { c: h.onStrong, c2: h.warm }), 530, 1350 + (1 - o) * 840); put(q, burst(h), 940, 1120, back(pr(t, 0.5, 0.4)), 10);
    };
    if (k <= 0) { cover(x); return; }
    x.drawImage(ground(e, h.page), 0, 0); put(x, art(e, h.art[0], 560, [h.strong, h.warm, h.ink]), 880, 1660, 1, -14); ph(x, e, 1, 60, 640, 690, 980, { z: 1.1 + (t - 2.8) * 0.02, ay: 0.42, room: 0.68 }); put(x, sheet(290, 700, h.strong, 8, 'cut'), 860, 1000, 1, 0); put(x, piece(`vt|${name}|${h.onStrong}`, 300, 620, (q) => { q.translate(150, 310); q.rotate(Math.PI / 2); const s = linePiece(fat(h), name, 560, 120, h.onStrong); q.drawImage(s, -s.width / 2, -s.height / 2); }), 860, 1000);
    put(x, lockC(e, e.w.headline, 940, 420, 260, h.page, { c2: h.pop }), 540, 380); if (t > 4.4) ask(x, dark(e), t - 4.4, 1480, false);
    if (k < 1) { const c = blank(); cover(of(c)); const w = W * Math.cos((k * Math.PI) / 2); x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 60; x.shadowOffsetX = 20; for (let i = 0; i < 40; i += 1) { const s = i / 40; const rise = Math.sin((s * Math.PI) / 2) * k * 90; x.drawImage(c, s * W, 0, W / 40 + 1, Ht, s * w, -rise, w / 40 + 1, Ht + rise * 2); x.shadowColor = 'transparent'; } x.restore(); x.fillStyle = `rgba(0,0,0,${0.35 * k})`; x.fillRect(0, 0, w, Ht); }
  },
  /** a notebook, a page for each tip (or the answer to a question), turned over the top */
  notebook(x, t, e) {
    const h = e.hand; const L = e.w.lines; const N = Math.max(1, L.length);
    if (t >= PAGE * N) { finish(x, e, 0, t - PAGE * N, 1); return; }
    const page = (q: Ctx, i: number, lt: number) => {
      q.drawImage(piece(`nb|${h.page}`, W, Ht, (g) => { g.drawImage(ground(e, CREAM), 0, 0); g.strokeStyle = 'rgba(70,110,160,.28)'; g.lineWidth = 3; for (let y = 250; y < 1900; y += 86) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.strokeStyle = 'rgba(216,67,47,.45)'; g.beginPath(); g.moveTo(170, 0); g.lineTo(170, Ht); g.stroke(); for (let y = 130; y < 1900; y += 170) { g.fillStyle = 'rgba(50,34,22,.55)'; g.beginPath(); g.arc(76, y, 25, 0, 7); g.fill(); } }), 0, 0);
      put(q, art(e, h.art[0], 420, [h.strong, h.warm, h.ink]), 900, 1740, 1, -14); print(q, e, i, 600, 670, 820, 780, i % 2 ? 2.4 : -2.4, 1, { z: 1.15 + lt * 0.03 }); put(q, tapePiece(240, h.warm, i + 2), 600, 295, 1, i % 2 ? 6 : -7);
      const s = linePiece(h.n, L[i] ?? '', 800, 168, h.ink, { lines: 2 }); const k = cl(pr(lt, 0.3, 0.7)); q.save(); q.beginPath(); q.rect(190, 1080, (s.width + 20) * k, 520); q.clip(); q.drawImage(s, 200, 1110); q.restore(); if (k >= 1) put(q, pen('under', Math.round(Math.min(620, s.width)), 70, h.pop, 12, i + 2), 200 + Math.min(620, s.width) / 2, 1110 + s.height + 16);
      if (e.w.num) put(q, badge(h, String(i + 1), 78, 104, h.pop, 15, i), 950, 1030, back(pr(lt, 0.2, 0.35)), 8);
    };
    const i = Math.min(N - 1, Math.floor(t / PAGE)); const lt = t - i * PAGE; const k = i < N - 1 ? io(pr(lt, PAGE - 0.42, 0.42)) : 0;
    if (k > 0) { page(x, i + 1, 0); const c = blank(); page(of(c), i, lt); x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 50; x.drawImage(c, 0, 0, W, Ht, -k * 60, 0, W + k * 120, Ht * (1 - k)); x.restore(); } else page(x, i, lt);
    strip(x, e, e.w.title, 0, 180, 1, -1.5, { left: 190, px: 74, w: 760, lines: e.w.title.length > 26 ? 2 : 1 });
  },
  /** a strip of film running, one frame ringed in wax pencil, then that frame whole */
  film(x, t, e) {
    const h = e.hand; x.drawImage(ground(e, h.ink), 0, 0); const fh = 700; const pos = t < 2.6 ? out3(pr(t, 0, 2.6)) * fh * 4 : fh * 4; const z = io(pr(t, 3.7, 0.7)); const sc = mix(1, 1.62, z); x.save(); x.translate(540, 960); x.scale(sc, sc); x.rotate((-4 * (1 - z) * Math.PI) / 180); x.translate(-540, -960); x.fillStyle = '#14100E'; x.fillRect(130, -900, 820, 4200);
    for (let y = -880; y < 3000; y += 92) { const Y = ((((y + pos) % 92) + 92) % 92) + Math.floor(y / 92) * 92; x.fillStyle = h.page; x.beginPath(); x.roundRect(152, Y, 46, 54, 9); x.fill(); x.beginPath(); x.roundRect(882, Y, 46, 54, 9); x.fill(); }
    for (let i = -1; i < 7; i += 1) { const Y = 960 - fh / 2 + i * fh - pos; if (Y < -1200 || Y > 2900) continue; ph(x, e, i + 1, 222, Y + 16, 636, fh - 32, { z: 1.12 + pr(t, 2.6, 3) * 0.05 }); } x.restore();
    if (z < 1) { x.globalAlpha = 1 - z; if (t > 2.6) put(x, pen('ring', 820, 700, h.pop, 20, 4), 545, 965, back(pr(t, 2.6, 0.35)), -4); const k = back(pr(t + 0.3, 0, 0.4)); put(x, sheet(840, 250, h.page, 5, 'torn'), 500, 360 - (1 - k) * 500, 1, -2); put(x, lockC(e, e.w.headline, 740, 190, 150, h.page, { c2: h.pop }), 500, 360 - (1 - k) * 500, 1, -2); x.globalAlpha = 1; } else { full(x, e, 5, t - 4.4, { z: 1.12, ay: 0.4, room: 0.55, lift: true }); tag(x, e); }
    if (t > 4.5) ask(x, e, t - 4.5, 1590);
  },
  /** a letter drawn out of its envelope and written line by line. The quotation mark is there only when the words are a quotation */
  letter(x, t, e) {
    const h = e.hand; const say = e.w.headline; full(x, e, 0, t, { ay: 0.235, room: 0.34, lift: true }); x.drawImage(piece('ltsh', W, Ht, (q) => shade(q, 620, Ht, 0.5)), 0, 0); const S = 0.78; const inn = back(pr(t + 0.2, 0, 0.5)); const open = io(pr(t, 0.7, 0.5)); const rise = out3(pr(t, 1.15, 0.8)); const ey = 1290 + (1 - inn) * 900 + io(pr(t, 4.3, 0.6)) * 900;
    put(x, piece(`env${h.warm}`, 960, 640, (q) => { lay(q, 1, () => poly(q, cutEdge(40, 60, 860, 540, 5, 0.01)), h.warm); drawPaper(q, 'fibre', 40, 60, 860, 540, 1, 3, '#000', 0.9); }), 500, ey, 1, -2);
    const L = piece(`let|${h.pop}|${e.w.quoted}`, 840, 860, (q) => { lay(q, 1, () => poly(q, cutEdge(40, 40, 740, 780, 8, 0.01)), CREAM); drawPaper(q, 'fibre', 40, 40, 740, 780, 1, 6, '#000', 0.9); q.strokeStyle = 'rgba(70,110,160,.2)'; q.lineWidth = 2; for (let y = 190; y < 800; y += 78) { q.beginPath(); q.moveTo(80, y); q.lineTo(750, y); q.stroke(); } q.drawImage(e.w.quoted ? art(e, 'quote', 150, [h.pop, h.page, h.ink]) : art(e, h.art[0], 150, [h.pop, h.page, h.ink]), 60, 40); });
    const ly = mix(ey - 40, 1150, rise); x.save(); if (rise < 1) { x.beginPath(); x.rect(0, 0, W, ey + 250); x.clip(); } put(x, L, 500, ly, S, mix(-2, 1.6, rise)); x.restore(); const s = linePiece(h.n, say, 620, say.length > 30 ? 112 : 128, h.ink, { lines: say.length > 30 ? 4 : 3 }); const wr = cl(pr(t, 1.9, 1.5));
    if (rise > 0) { x.save(); x.translate(500, ly); x.rotate((mix(-2, 1.6, rise) * Math.PI) / 180); x.scale(S, S); const rows = Math.max(1, Math.round(s.height / 140)); const top = -190; for (let r = 0; r < rows; r += 1) { const k = cl(wr * rows - r); if (k <= 0) continue; x.save(); x.beginPath(); x.rect(-310, top + r * (s.height / rows), 640 * k, s.height / rows + 4); x.clip(); x.drawImage(s, -310, top); x.restore(); } if (wr >= 1) put(x, pen('heart', 110, 100, h.pop, 11, 3), 250, 330, back(pr(t, 3.4, 0.35)), 8); x.restore(); }
    put(x, piece(`envf${h.warm}`, 960, 640, (q) => { const face = () => { q.beginPath(); q.moveTo(42, 62); q.lineTo(480, 370); q.lineTo(900, 62); q.lineTo(900, 600); q.lineTo(40, 600); q.closePath(); }; q.save(); q.shadowColor = 'rgba(28,18,10,.35)'; q.shadowBlur = 18; q.shadowOffsetY = -4; q.fillStyle = h.warm; face(); q.fill(); q.restore(); q.save(); face(); q.clip(); drawPaper(q, 'fibre', 40, 60, 860, 540, 1, 9, '#000', 0.9); q.restore(); }), 500, ey, 1, -2);
    if (open < 1) { x.save(); x.translate(500, ey - 260); x.scale(1, 1 - open); x.translate(-500, -(ey - 260)); put(x, piece(`flap${h.strong}`, 960, 640, (q) => lay(q, 1, () => { q.beginPath(); q.moveTo(42, 62); q.lineTo(480, 400); q.lineTo(900, 62); q.closePath(); }, h.strong)), 500, ey, 1, -2); x.restore(); put(x, stampPiece(h, e.w.salon, 86, h.ink, h.page), 500, ey + 40, 1 - open, 8); }
    tag(x, e, 130); if (t > 4.5) ask(x, e, t - 4.5, 1560, false);
  },
  /** prints falling on the table, the last one signed and stamped */
  postcards(x, t, e) {
    const h = e.hand; x.drawImage(ground(e, h.warm, 'crumple'), 0, 0);
    ([[350, 620, 660, 800, -9], [730, 900, 660, 800, 7], [380, 1260, 700, 800, -4], [540, 880, 900, 1080, 2]] as const).forEach(([a, b, w, hh, d], i) => { const s = 0.1 + i * 0.72; if (t < s) return; const k = out3(pr(t, s, 0.34)); print(x, e, i === 3 ? 0 : i + 1, a, b, w, hh, d + (1 - k) * 16, mix(1.9, 1, k), { z: 1.1 + pr(t, s, 3) * 0.08, b: 22, foot: i === 3 ? 170 : 0 }); if (k >= 1 && t - s < 0.55) put(x, pen('spark', 140, 130, h.ink, 13, i), a + w * 0.36, b - hh * 0.55, 1, 20); });
    if (t > 2.7) { put(x, lockPiece({ ...h, a: h.h }, e.w.salon, 600, 130, 110, h.ink, h.ink, {}), 420, 1325, 1, 2, out3(pr(t, 2.7, 0.3))); const k = pr(t, 3.1, 0.22); if (k > 0) put(x, stampPiece(h, e.w.salon, 120, h.pop), 880, 1345, mix(2.1, 1, out3(k)), 14, k); }
    const k = back(pr(t + 0.3, 0, 0.4)); put(x, sheet(960, 300, h.strong, 4, 'cut'), 510, 270, k, -2); put(x, lockC(e, e.w.headline, 860, 240, 200, h.strong, { c: h.onStrong, c2: h.page }), 510, 270, k, -2); if (t > 4) ask(x, dark(e), t - 4, 1490, false);
  },
  /** a coupon cut out along its dashes */
  coupon(x, t, e) {
    const h = e.hand; full(x, e, 0, t, { ay: 0.225, room: 0.35, lift: true }); const k0 = back(pr(t + 0.3, 0, 0.45)); const c = pr(t, 0.8, 1.5); const drop = io(pr(t, 2.35, 0.5)); const cy = 1130 + (1 - k0) * 900;
    put(x, piece(`cps${h.page}`, 1240, 1040, (q) => { const edge = () => poly(q, tornEdge(40, 60, 1160, 940, 4, 13)); lay(q, 1, edge, h.page); q.save(); edge(); q.clip(); drawPaper(q, 'fibre', 40, 60, 1160, 940, 1, 3, '#000', 1); q.restore(); }), 540, cy + 120 + drop * 900, 1, 0);
    x.save(); x.translate(500, cy - drop * 40); x.rotate((-drop * 4 * Math.PI) / 180); x.scale(1 + drop * 0.06, 1 + drop * 0.06); if (drop > 0) { put(x, sheet(820, 520, h.strong, 12, 'cut'), 14, 16, drop, 3); const s = sheet(820, 520, CREAM, 11, 'cut'); x.drawImage(s, -s.width / 2, -s.height / 2); }
    x.strokeStyle = h.ink; x.lineWidth = 7; x.setLineDash([26, 18]); x.strokeRect(-385, -235, 770, 470); x.setLineDash([]); put(x, art(e, h.art[0], 170, [h.strong, h.warm, h.ink]), 300, -160, 1, 12); put(x, lockC(e, e.w.headline, 700, 400, 240, CREAM, { c2: h.pop, mark: 'swipe', markC: h.warm }), -10, 10); x.restore();
    if (c < 1 && t > 0.6) { const per = c * 4; const s = Math.min(3, Math.floor(per)); const f = per - s; const C = [[-385, -235], [385, -235], [385, 235], [-385, 235], [-385, -235]]; put(x, art(e, 'scissors', 230, [h.ink, h.pop, h.page]), 500 + mix(C[s][0], C[s + 1][0], f), cy + mix(C[s][1], C[s + 1][1], f), 1 + Math.sin(t * 34) * 0.05, [90, 180, 270, 0][s]); }
    tag(x, e, 130); if (t > 3.2) ask(x, e, t - 3.2, 1440, false);
  },
  /** a page of the calendar, one square ringed. It names no date: the days carry no numbers */
  date(x, t, e) {
    const h = e.hand; const warm = (g: Ctx) => g.drawImage(ground(e, h.warm, 'crumple'), 0, 0); warm(x); ph(x, e, 0, 0, 0, W, 860, { z: 1.06 + t * 0.02, ay: 0.38, room: 0.6 }); halfAt(x, half(e, 'dt', (g) => { warm(g); put(g, art(e, h.art[0], 480, [h.strong, h.page, h.ink]), 880, 1740, 1, -14); }, 1, 'h', 0.42), 0, 0); const k = back(pr(t + 0.3, 0, 0.45)); x.save(); x.translate(500, 1050 + (1 - k) * 900); x.rotate(-0.03);
    x.drawImage(piece(`cal|${h.page}|${h.strong}`, 940, 900, (q) => {
      lay(q, 1, () => poly(q, cutEdge(50, 50, 840, 790, 6, 0.01)), h.page); drawPaper(q, 'fibre', 50, 50, 840, 790, 1, 3, '#000', 1); q.fillStyle = h.strong; poly(q, cutEdge(50, 50, 840, 210, 3, 0.02)); q.fill(); for (let i = 0; i < 8; i += 1) { q.fillStyle = 'rgba(30,18,10,.55)'; q.beginPath(); q.arc(120 + i * 100, 72, 14, 0, 7); q.fill(); line(q, [[120 + i * 100, 72], [120 + i * 100, 26]], '#8d8a86', 9); }
      q.strokeStyle = h.ink; q.globalAlpha = 0.55; q.lineWidth = 3; for (let r = 0; r <= 4; r += 1) { q.beginPath(); q.moveTo(95, 300 + r * 125); q.lineTo(845, 300 + r * 125); q.stroke(); } for (let r = 0; r <= 7; r += 1) { q.beginPath(); q.moveTo(95 + r * 107, 300); q.lineTo(95 + r * 107, 800); q.stroke(); }
    }), -470, -450);
    put(x, lockC(e, e.w.headline, 780, 170, 160, h.strong, { c: h.onStrong, c2: h.warm }), 0, -283); for (let i = 0; i < 9; i += 1) if (t > 0.5 + i * 0.12) put(x, pen('scratch', 70, 70, h.ink, 6, i), -322 + ((i * 5) % 7) * 107, -88 + Math.floor(i / 2.4) * 125, 1, 0, 0.34);
    if (t > 1.7) { put(x, pen('ring', 190, 170, h.pop, 15, 4), 105, 160, back(pr(t, 1.7, 0.4)), -6); put(x, art(e, h.art[0], 110, [h.strong, h.warm, h.ink]), 105, 160, back(pr(t, 2, 0.35)), 10); put(x, pen('curl', 190, 160, h.pop, 13, 2), 270, 30, back(pr(t, 2.25, 0.35)), 150); } x.restore(); tag(x, e); if (t > 2.9) ask(x, dark(e), t - 2.9, 1480, false);
  },
  /** the headline cut out large, a beat for each piece of it */
  bigtype(x, t, e) {
    const h = e.hand; const P = beatWords(e.w.headline, e.w.salon); const per = 2.6 / P.length; const i = Math.floor(t / per); if (i >= P.length) { finish(x, e, 0, t - 2.6, 3); return; }
    const f = t - i * per; const odd = i % 2 === 1; const g = [h.strong, h.warm, h.page, h.pop][i % 4]; const wy = odd ? 1260 : 900; if (odd) { ph(x, e, i, 0, 0, W, Ht, { z: 1.4 - f * 0.1, ay: 0.32, room: 0.46, lift: true }); x.fillStyle = 'rgba(18,11,8,.28)'; x.fillRect(0, 0, W, Ht); } else x.drawImage(ground(e, g, 'crumple'), 0, 0);
    const c = odd ? on(LIGHT, h.pop, 2.4) : on(g === h.strong ? h.onStrong : h.ink, g, 4.5); const s = linePiece(fat(h), P[i], 900, 460, c, { align: 'center' }); const k = mix(1.5, 1, out3(pr(f, 0, 0.16))); if (!odd) put(x, art(e, h.art[i % 4 ? 1 : 0], 430, [on(h.page, g, 1.6), g, c]), i % 4 ? 250 : 830, 1400, 1, i % 4 ? -14 : 14); if (odd) put(x, sheet(Math.round(s.width + 70), Math.round(s.height * 0.9), h.pop, i + 4, 'cut'), 540, wy, k, -3); put(x, s, 540, wy, k, odd ? -3 : 3);
  },

  /** Christmas: the bow undone, the wrapping torn across */
  noel(x, t, e) {
    const h = e.hand; if (t > 3.3) { finish(x, e, 1, t - 3.3, 0); bits(x, t, 20, ['#FFFFFF'], { shape: 'snow', s: 20, v: 170 }); return; } full(x, e, 0, t - 2); bits(x, t, 34, ['#FFFFFF', '#F7EEDC'], { shape: 'snow', s: 22, v: 170 });
    const wrap = (q: Ctx) => { q.drawImage(ground(e, h.strong, 'crumple'), 0, 0); for (let r = 0; r < 7; r += 1) for (let c = 0; c < 4; c += 1) { const a = (r + c) % 2; put(q, art(e, a ? h.art[0] : h.art[1], 190, [a ? h.ink : h.warm, h.page, h.warm]), 90 + c * 300 + (r % 2) * 130, 110 + r * 290, 1, ((r * 37 + c * 19) % 40) - 20); } };
    const k = io(pr(t, 1.75, 0.85)); if (k >= 1) return; halfAt(x, half(e, 'nw', wrap, -1, 'h', 0.5), 0, -k * 1100); halfAt(x, half(e, 'nw', wrap, 1, 'h', 0.5), 0, k * 1100); const un = io(pr(t, 1, 0.6));
    if (un < 1) { const r = piece(`rib${h.warm}`, 140, 2100, (q) => lay(q, 1, () => { q.beginPath(); q.rect(25, 0, 90, 2100); }, h.warm)); put(x, r, 540, 960 + un * 2300); x.save(); x.translate(540 + un * 1500, 960); x.rotate(Math.PI / 2); x.drawImage(r, -70, -1050); x.restore(); put(x, art(e, 'bow', 470, [h.warm, h.ink, h.page]), 540, 930 - un * 1300, back(pr(t + 0.2, 0, 0.4)), un * 60); }
    const o = 1 - pr(t, 1, 0.3); if (o > 0 && h.greeting) { put(x, sheet(760, 250, h.page, 6, 'torn'), 540, 1360, back(pr(t + 0.1, 0, 0.4)), -3, o); x.save(); x.globalAlpha = o; greetIn(x, e, 540, 1360, 1, -3, on(h.strong, h.page), 680, 110); x.restore(); }
  },
  /** the New Year: fireworks cut from paper, the work bursting out of the middle */
  newyear(x, t, e) {
    const h = e.hand; if (t > 3.7) { finish(x, e, 1, t - 3.7, 2); bits(x, t, 24, [h.warm, h.pop, h.page], { s: 28, v: 420 }); return; } x.drawImage(ground(e, h.ink, 'fibre', (q) => drawRays(q, 540, 860, 1500, 22, h.strong, 3, 0.5), 'ny'), 0, 0);
    for (const [X, Y, s, n, i] of [[210, 420, 420, 0.1, 0], [850, 560, 480, 0.45, 1], [250, 1330, 440, 0.8, 2], [820, 1480, 420, 1.1, 3], [540, 300, 360, 1.5, 4]]) put(x, art(e, h.art[0], s, [h.warm, h.page, h.pop], i), X, Y, back(pr(t, n, 0.45)), t * 6 + i * 30);
    const k = back(pr(t, 1.1, 0.6)); const big = io(pr(t, 3.1, 0.6)); const R = mix(430 * k, 1300, big); if (k > 0) { x.save(); const rim = () => { x.beginPath(); for (let i = 0; i <= 36; i += 1) { const a = (i / 36) * Math.PI * 2; const r = R * (i % 2 ? 1 : 0.93); x.lineTo(540 + Math.cos(a + t * 0.12) * r, 880 + Math.sin(a + t * 0.12) * r); } x.closePath(); }; x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 40; x.fillStyle = h.page; rim(); x.fill(); x.restore(); rim(); x.clip(); { const w = mix(880, W, big); const hh = mix(880, Ht, big); ph(x, e, 0, 540 - w / 2, mix(440, 0, big), w, hh, { z: 1.04 + t * 0.02, ay: mix(0.5, 0.44, big), room: mix(0.72, 0.8, big) }); } x.restore(); }
    bits(x, t, 46, [h.warm, h.pop, h.page, h.strong], { s: 30, v: 420 }); if (big <= 0) { const g = back(pr(t + 0.3, 0, 0.4)); if (h.greeting) put(x, sheet(820, 210, h.page, 6, 'torn'), 540, 1450, g, -4); greetIn(x, e, 540, 1450, g, -4, on(h.strong, h.page), 740, 124); }
  },
  /** Tết: a red envelope opening, the work drawn out of it */
  tet(x, t, e) {
    const h = e.hand; if (t > 4) { finish(x, e, 1, t - 4, 1); bits(x, t, 16, ['#E8879A', '#F7C7CF'], { shape: 'petal', s: 32, v: 190 }); return; } x.drawImage(ground(e, h.page, 'fibre', (q) => drawRays(q, 540, 1000, 1500, 20, h.warm, 4, 0.45), 'tet'), 0, 0); const k = back(pr(t + 0.25, 0, 0.45)); const open = io(pr(t, 0.8, 0.5)); const rise = out3(pr(t, 1.25, 0.9)); const big = io(pr(t, 3.3, 0.7)); const Y = 1180 + (1 - k) * 1000 + big * 1300;
    put(x, piece('lxb', 820, 1120, (q) => lay(q, 1, () => { q.beginPath(); q.roundRect(50, 50, 700, 1000, 26); }, '#9A0F1B')), 540, Y); const cw = mix(600, 1080, big); const ch = mix(900, 1920, big); const cy = mix(mix(Y - 40, 660, rise), 960, big);
    if (rise > 0 || big > 0) { x.save(); x.translate(540, cy); const m = 14 * (1 - big); if (big < 1) { const s = sheet(620, 920, CREAM, 4, 'cut'); x.save(); x.scale(cw / 600, ch / 900); x.drawImage(s, -s.width / 2, -s.height / 2); x.restore(); } ph(x, e, 0, -cw / 2 + m, -ch / 2 + m, cw - 2 * m, ch - 2 * m, { z: 1.05 + t * 0.02 }); x.restore(); }
    put(x, piece(`lxf${h.warm}`, 820, 1120, (q) => { q.save(); q.shadowColor = 'rgba(40,8,6,.5)'; q.shadowBlur = 24; q.shadowOffsetY = -6; q.fillStyle = '#C8202B'; q.beginPath(); q.moveTo(50, 330); q.quadraticCurveTo(400, 470, 750, 330); q.lineTo(750, 1024); q.quadraticCurveTo(750, 1050, 724, 1050); q.lineTo(76, 1050); q.quadraticCurveTo(50, 1050, 50, 1024); q.closePath(); q.fill(); q.restore(); q.strokeStyle = h.warm; q.lineWidth = 7; q.beginPath(); q.moveTo(84, 420); q.quadraticCurveTo(400, 540, 716, 420); q.lineTo(716, 1014); q.lineTo(84, 1014); q.closePath(); q.stroke(); printArt(q, make, h.art[0], 250, 560, 300, 300, [h.warm, h.page, '#E8879A'], { seed: 4, s: 1 }); }), 540, Y);
    if (open < 1) put(x, piece(`lxt${h.warm}`, 820, 520, (q) => { lay(q, 1, () => { q.beginPath(); q.moveTo(50, 40); q.lineTo(750, 40); q.quadraticCurveTo(740, 330, 400, 420); q.quadraticCurveTo(60, 330, 50, 40); q.closePath(); }, '#D8303A'); q.fillStyle = h.warm; q.beginPath(); q.arc(400, 330, 46, 0, 7); q.fill(); }), 540, Y - 510 + (1 - open) * 210);
    if (big < 1) for (const [X, Z, s, f] of [[130, 300, 460, 0], [960, 1560, 520, 180], [950, 300, 360, 90]]) put(x, art(e, h.art[0], s, [h.strong, h.warm, '#E8879A'], f), X, Z, back(pr(t, 0.1, 0.5)) * (1 - big), f + Math.sin(t * 1.5) * 3);
    bits(x, t, 26, ['#E8879A', '#F7C7CF', h.warm], { shape: 'petal', s: 34, v: 190 }); if (big <= 0) { const g = back(pr(t + 0.2, 0, 0.4)) * (1 - pr(t, 1.3, 0.25)); if (h.greeting) put(x, sheet(840, 200, CREAM, 6, 'torn'), 540, 330, g, -3); greetIn(x, e, 540, 330, g, -3, h.strong, 760, 108); }
  },
  /** Valentine's: a heart cut in red paper, growing until the work fills the frame */
  valentine(x, t, e) {
    const h = e.hand; if (t >= 3.8) { finish(x, e, 1, t - 3.8, 4); return; } { const g = pr(t, 2.9, 0.55); const w = mix(900, W, g); ph(x, e, t > 2.6 ? 1 : 0, 540 - w / 2, mix(440, 0, g), w, mix(900, Ht, g), { z: 1.04 + t * 0.02, ay: mix(0.47, 0.44, g), room: mix(0.62, 0.8, g) }); } const beat = 1 + Math.max(0, Math.sin(t * 7)) * 0.035 * (t < 2.6 ? 1 : 0); const z = Math.max(0.02, t < 2.6 ? mix(0.001, 1, back(pr(t + 0.15, 0, 0.55))) * beat : mix(1, 4.4, io(pr(t, 2.9, 0.9))));
    x.save(); x.translate(540, 890); x.scale(z, z); x.translate(-540, -890); x.drawImage(piece(`hw${h.strong}`, 1080, 1920, (q) => drawWindow(q, make, 1080, 1920, { x: 150, y: 500, w: 780, h: 780 }, 'heart', h.strong, 1, 4, 'crumple')), 0, 0); x.restore();
    if (z < 1) { x.fillStyle = h.strong; const a = 540 - 540 * z; const b = 890 - 890 * z; x.fillRect(0, 0, W, b + 4); x.fillRect(0, b + 1920 * z - 4, W, Ht); x.fillRect(0, 0, a + 4, Ht); x.fillRect(a + 1080 * z - 4, 0, W, Ht); }
    if (t < 2.9) { greet(x, e, 540, 360, back(pr(t, 0.2, 0.4)), -4, h.page, 120); put(x, lockC(e, e.w.headline, 800, 230, 150, h.strong, { c: h.page, c2: h.warm, align: 'center' }), 540, 1420, 1, 0, out3(pr(t, 0.4, 0.3))); for (let i = 0; i < 5; i += 1) put(x, pen('heart', 90 + i * 12, 84 + i * 12, i % 2 ? h.warm : h.page, 10, i), [120, 960, 900, 150, 960][i], [640, 520, 1250, 1210, 860][i], back(pr(t, 0.5 + i * 0.15, 0.35)), i * 17 - 30); }
  },
  /** Mother's Day, Women's Day, 20/10, teachers: flowers growing round the work */
  flowers(x, t, e) {
    const h = e.hand; if (t > 4) { finish(x, e, 1, t - 4, 3); return; } x.drawImage(ground(e, h.page), 0, 0); const k = back(pr(t + 0.2, 0, 0.5)); const big = io(pr(t, 3.3, 0.7)); const w = mix(660, 1080, big) * k; const hh = mix(960, 1920, big) * k; const cy = mix(880, 960, big); const r = Math.max(0, w / 2);
    if (k > 0) { if (big < 1) { x.save(); lay(x, 1, () => { x.beginPath(); x.roundRect(540 - w / 2 - 20, cy - hh / 2 - 20, w + 40, hh + 40, [r + 20, r + 20, 10, 10]); }, CREAM); x.restore(); } x.save(); x.beginPath(); x.roundRect(540 - w / 2, cy - hh / 2, w, hh, [r * (1 - big), r * (1 - big), 6, 6]); x.clip(); ph(x, e, 0, 540 - w / 2, cy - hh / 2, w, hh, { z: 1.06 + t * 0.02 }); x.restore(); }
    ([[130, 1330, 520, -16, 0.3], [930, 1380, 560, 14, 0.5], [520, 1520, 520, 2, 0.75], [90, 820, 360, -30, 1.05], [1000, 760, 380, 28, 1.25], [170, 420, 300, -46, 1.5], [930, 370, 300, 44, 1.65]] as const).forEach(([X, Y, s, d, a], i) => { const g = back(pr(t, a, 0.5)); const out = big * 900; put(x, art(e, i % 2 ? 'bouquet' : 'tulips', s, [[h.strong, h.pop, h.warm][i % 3], h.warm, h.ink], i), X + (X < 400 ? -out : X > 700 ? out : 0), Y + (1 - g) * 240 + (X > 400 && X < 700 ? out : 0), g, d + Math.sin(t * 2 + i) * 2.5); });
    bits(x, t, 18, [h.strong, h.warm], { shape: 'petal', s: 30, v: 150 }); if (big <= 0) greet(x, e, 540, 250, back(pr(t, 0.2, 0.4)), -3, on(h.strong, h.page), 118);
  },
  /** Easter: a painted egg cracking in two */
  easter(x, t, e) {
    const h = e.hand; if (t > 3.4) { finish(x, e, 1, t - 3.4, 0); return; } full(x, e, 0, t - 1.5); const k = back(pr(t + 0.2, 0, 0.5)); const sh = t > 1 && t < 1.7 ? Math.sin(t * 50) * 2.4 : 0; const op = io(pr(t, 1.7, 0.8));
    const back_ = ground(e, h.warm, 'fibre', (q) => { for (let i = 0; i < 40; i += 1) { q.fillStyle = 'rgba(255,255,255,.35)'; q.beginPath(); q.arc(rnd(i) * W, rnd(i + 50) * Ht, 16 + rnd(i + 9) * 20, 0, 7); q.fill(); } }, 'eas');
    const egg = (q: Ctx) => { q.drawImage(back_, 0, 0); const shape = () => { q.beginPath(); q.ellipse(540, 900, 410, 560, 0, 0, 7); }; q.save(); q.shadowColor = 'rgba(40,20,10,.4)'; q.shadowBlur = 50; q.shadowOffsetY = 24; q.fillStyle = h.strong; shape(); q.fill(); q.restore(); q.save(); shape(); q.clip(); for (let r = 0; r < 5; r += 1) { q.fillStyle = [h.page, h.pop, h.warm, h.page, h.ink][r]; const y = 520 + r * 190; q.beginPath(); q.moveTo(0, y); for (let i = 0; i <= 24; i += 1) q.lineTo(i * 48, y + (i % 2 ? 46 : 0)); q.lineTo(1152, y + 62); for (let i = 24; i >= 0; i -= 1) q.lineTo(i * 48, y + 62 + (i % 2 ? 46 : 0)); q.closePath(); q.fill(); } drawPaper(q, 'fibre', 0, 300, W, 1200, 1, 4, '#000', 1); q.restore(); };
    x.save(); if (t < 1.1) { x.drawImage(back_, 0, 0); x.translate(540, 900); x.scale(k, k); x.translate(-540, -900); x.drawImage(piece(`egw${h.strong}`, W, Ht, egg), 0, 0); } else if (op < 1) { x.translate(540, 900); x.rotate((sh * Math.PI) / 180); x.translate(-540, -900); x.save(); x.translate(0, -op * 1150); x.rotate(-op * 0.14); halfAt(x, half(e, 'egg', egg, -1, 'h', 0.47), 0, 0); x.restore(); x.save(); x.translate(0, op * 1250); x.rotate(op * 0.08); halfAt(x, half(e, 'egg', egg, 1, 'h', 0.47), 0, 0); x.restore(); } x.restore(); if (op < 0.3) greet(x, e, 540, 260, back(pr(t, 0.1, 0.4)) * (1 - op * 3), -3, on(h.ink, h.warm), 112);
  },
  /** Halloween: a carved pumpkin with a flickering light in it */
  halloween(x, t, e) {
    const h = e.hand; if (t > 3.9) { finish(x, e, 1, t - 3.9, 3); return; } { const g = pr(t, 2.7, 0.3); const w = mix(900, W, g); x.fillStyle = '#F2921F'; x.fillRect(0, 0, W, Ht); ph(x, e, 0, 540 - w / 2, mix(400, 0, g), w, mix(960, Ht, g), { z: 1.06 + t * 0.03, ay: 0.46, room: 0.66 }); } const fl = t < 2.7 ? 0.18 + Math.abs(Math.sin(t * 9) * Math.sin(t * 23)) * 0.34 : 0; if (fl) { x.fillStyle = `rgba(240,120,20,${fl})`; x.fillRect(0, 0, W, Ht); } const fall = io(pr(t, 2.7, 0.7));
    if (fall < 1) { x.save(); x.translate(540, 1900); x.rotate(fall * 0.9); x.translate(-540, -1900 + fall * 700); const k = mix(1.12, 1, out3(pr(t, 0, 0.5))); x.translate(540, 900); x.scale(k, k); x.translate(-540, -900); x.drawImage(piece(`pk${h.ink}`, 1080, 1920, (q) => drawWindow(q, make, 1080, 1920, { x: 130, y: 430, w: 820, h: 900 }, 'pumpkin', h.ink, 1, 4, 'crumple')), 0, 0); x.fillStyle = h.ink; x.fillRect(-300, -300, 1700, 302); x.fillRect(-300, 1918, 1700, 300); x.fillRect(-300, -300, 302, 2500); x.fillRect(1078, -300, 400, 2500); x.restore(); }
    for (let i = 0; i < 6; i += 1) { const X = ((t * (240 + i * 50) + i * 260) % 1500) - 200; put(x, art(e, 'bat', 150 + i * 22, [t > 3.3 ? h.ink : h.strong, h.page, h.warm], i), i % 2 ? 1080 - X : X, (t > 2.7 ? [190, 270, 350, 1500, 1590, 1680] : [200, 290, 380, 1330, 1620, 1740])[i] + Math.sin(t * 5 + i) * 30, 1, Math.sin(t * 9 + i) * 14); }
    if (fall <= 0) { greet(x, e, 540, 300, back(pr(t, 0.15, 0.4)), -4, on(h.warm, h.ink), 128); put(x, lockC(e, e.w.headline, 800, 210, 140, h.ink, { c: h.page, c2: h.strong, align: 'center' }), 540, 1470, 1, 0, out3(pr(t, 0.5, 0.3))); }
  },
  /** Thanksgiving: a table of leaves blown off the work */
  thanks(x, t, e) {
    const h = e.hand; if (t > 3.4) { finish(x, e, 1, t - 3.4, 2); for (let i = 0; i < 7; i += 1) put(x, art(e, h.art[0], 190, [[h.strong, h.warm][i % 2], h.page, h.ink], i), ((i * 190 + t * 60) % 1300) - 100, 1760 + rnd(i) * 90, 1, i * 50 + t * 12); return; } full(x, e, 0, t - 1.5); const go = pr(t, 1.5, 1.5);
    for (let i = 0; i < 64; i += 1) { const k = io(pr(go, rnd(i + 2) * 0.5, 0.5)); if (k >= 1) continue; const X = (i % 8) * 155 + rnd(i) * 70 - 30; const Y = Math.floor(i / 8) * 250 + rnd(i + 7) * 90 - 20; put(x, art(e, h.art[i % 3 === 2 ? 1 : 0], 330, [[h.strong, h.warm, h.ink, '#9A4A1E'][i % 4], h.page, h.ink], i % 4), X + k * 1500, Y - Math.sin(k * 3) * 260, 1, i * 47 + k * 300); }
    if (t < 1.9) { const o = 1 - pr(t, 1.5, 0.35); if (o <= 0) return; x.save(); x.globalAlpha = o; put(x, sheet(840, 440, h.page, 8, 'torn'), 540, 900, back(pr(t + 0.25, 0, 0.45)), -2.5); greetIn(x, e, 540, 795, 1, -3, on(h.strong, h.page), 740, 108); put(x, lockC(e, e.w.headline, 720, 210, 150, h.page, { align: 'center' }), 540, 970, 1, -2.5); x.restore(); }
  },
  /** Mid-Autumn: the work is the moon, the lanterns let down in front of it */
  moon(x, t, e) {
    const h = e.hand; if (t > 4.2) { finish(x, e, 1, t - 4.2, 4); return; } x.drawImage(ground(e, h.ink, 'fibre', (q) => { for (let i = 0; i < 70; i += 1) { q.fillStyle = `rgba(255,240,200,${0.25 + rnd(i) * 0.5})`; q.beginPath(); q.arc(rnd(i + 1) * W, rnd(i + 80) * 1500, 2 + rnd(i + 3) * 5, 0, 7); q.fill(); } }, 'moon'), 0, 0); const k = out3(pr(t, 0.1, 1.3)); const big = io(pr(t, 3.5, 0.7)); const R = mix(400, 1300, big); const cy = mix(mix(1700, 880, k), 960, big); const r = Math.min(R, 960);
    x.save(); x.shadowColor = h.warm; x.shadowBlur = 130; x.fillStyle = h.warm; x.beginPath(); x.arc(540, cy, R + 14, 0, 7); x.fill(); x.restore(); x.save(); x.beginPath(); x.arc(540, cy, R, 0, 7); x.clip(); ph(x, e, 0, 540 - r, cy - r, r * 2, r * 2, { z: 1.08 + t * 0.02 }); x.restore();
    ([[130, 760, 300, 0.5], [960, 620, 300, 0.75], [210, 1330, 270, 1.05], [880, 1400, 300, 1.3]] as const).forEach(([X, Y, s, a], i) => { const yy = mix(-400, Y, out3(pr(t, a, 0.9))) - big * 2200; x.save(); x.translate(X, yy - s / 2); x.rotate((Math.sin(t * 1.8 + i) * 7 * Math.PI) / 180); x.strokeStyle = h.warm; x.lineWidth = 5; x.beginPath(); x.moveTo(0, -2000); x.lineTo(0, 10); x.stroke(); x.shadowColor = '#FFB347'; x.shadowBlur = 60; put(x, art(e, 'lantern', s, [h.strong, h.warm, h.page], i), 0, s / 2); x.restore(); });
    put(x, art(e, 'clouds', 560, [h.strong, h.page, h.warm]), 180, 1640, 1 - big, 0); put(x, art(e, 'clouds', 620, [h.warm, h.page, h.strong], 3), 900, 1700, 1 - big, 0); if (big <= 0) greet(x, e, 540, 290, back(pr(t, 0.3, 0.4)), -3, on(h.warm, h.ink), 104);
  },
  /** Black Friday: its two words slammed down, a strip of the work between them, a tag swinging. No price is ever drawn */
  friday(x, t, e) {
    const h = e.hand; const Y = '#FFD21F'; const K = '#111111'; x.drawImage(ground(e, t < 0.5 ? Y : K, 'crumple'), 0, 0); const mid = io(pr(t, 1.1, 0.5));
    if (mid > 0) { const hh = mix(0, 660, mid); ph(x, e, t > 2.6 ? 1 : 0, 0, 780 - hh / 2, W, hh, { z: 1.12 + t * 0.03 }); for (const s of [-1, 1]) x.drawImage(piece(`fr${s}`, 1180, 90, (q) => lay(q, 1, () => poly(q, tornEdge(-20, 30, 1220, 26, s + 4, 12)), CREAM)), -50, 780 + (s * hh) / 2 - 44); }
    sealWords('blackfriday', e.w.headline, e.w.lang).forEach((w, i) => { const s = i * 0.38; if (t < s) return; const k = mix(2.4, 1, out3(pr(t, s, 0.2))); const c = linePiece('sign', w.toLocaleUpperCase('fr'), 1000, 420, i ? Y : t < 0.5 ? K : LIGHT, { align: 'center' }); put(x, c, 540 + (t - s < 0.35 ? Math.sin(t * 80) * 7 : 0), i ? mix(1010, 1640, mid) : mix(700, 290, mid), k * mix(1, 0.92, mid), i ? 2 : -2); });
    if (t > 1.7) { x.save(); x.translate(toSide(e, t > 2.6 ? 1 : 0, 180, 890), 420); x.rotate((Math.sin(t * 3) * 9 * Math.exp(-(t - 1.7) * 0.5) * Math.PI) / 180); put(x, art(e, 'pricetag', 330, ['#E5311D', Y, K]), 0, 150, back(pr(t, 1.7, 0.4)), 14); x.restore(); }
    if (t > 2.6) { const k = back(pr(t, 2.6, 0.35)); put(x, sheet(940, 250, '#E5311D', 5, 'cut'), 520, 1200, k, -3); put(x, lockC(e, e.w.headline, 840, 200, 170, '#E5311D', { c: LIGHT, c2: Y }), 520, 1200, k, -3); }
    if (t > 3.5) { put(x, stampPiece(h, e.w.salon, 104, K, LIGHT), 900, 1400, back(pr(t, 3.5, 0.35)), 12); ask(x, { ...e, hand: { ...h, strong: Y, onStrong: K } }, t - 3.5, 1440, false); }
  },
  /** Father's Day: a paper shirt opening down the middle, the tie swinging away */
  father(x, t, e) {
    const S = '#DCE6EE'; const N = '#1F3A55'; const K = '#C9762F'; const h = e.hand; if (t > 3.2) { finish(x, { ...e, hand: { ...h, page: S, ink: N, strong: N, onStrong: '#F4F8FB', warm: '#E7B68C', pop: K, greeting: '' } }, 1, t - 3.2, 1, e.w.day); return; } full(x, e, 0, t - 1.6);
    const shirt = (q: Ctx) => { q.fillStyle = S; q.fillRect(0, 0, W, Ht); q.fillStyle = 'rgba(31,58,85,.10)'; for (let i = 0; i < 22; i += 1) q.fillRect(i * 52, 0, 12, Ht); drawPaper(q, 'fibre', 0, 0, W, Ht, 1, 4, '#000', 1); for (let i = 0; i < 6; i += 1) { q.fillStyle = '#fff'; q.beginPath(); q.arc(700, 820 + i * 250, 26, 0, 7); q.fill(); q.strokeStyle = 'rgba(31,58,85,.6)'; q.lineWidth = 4; q.stroke(); } for (const s of [-1, 1]) lay(q, 1, () => { q.beginPath(); q.moveTo(540, 330); q.lineTo(540 + s * 235, 690); q.lineTo(540 + s * 500, 330); q.lineTo(540 + s * 330, 40); q.closePath(); }, '#F4F8FB'); };
    const op = io(pr(t, 1.9, 0.85)); if (op >= 1) return; if (op <= 0) x.drawImage(piece('shirtw', W, Ht, shirt), 0, 0); else { halfAt(x, half(e, 'shirt', shirt, -1), -op * 900, 0); halfAt(x, half(e, 'shirt', shirt, 1), op * 900, 0); }
    x.save(); x.translate(540, 330 - (1 - back(pr(t + 0.2, 0, 0.5))) * 900 + op * 2100); x.rotate(((Math.sin(t * 2.6) * 3 + op * 50) * Math.PI) / 180);
    x.drawImage(piece('tie', 420, 1400, (q) => { const blade = () => { q.beginPath(); q.moveTo(168, 170); q.lineTo(252, 170); q.lineTo(340, 1130); q.lineTo(210, 1290); q.lineTo(80, 1130); q.closePath(); }; lay(q, 1, () => { q.beginPath(); q.moveTo(150, 40); q.lineTo(270, 40); q.lineTo(252, 180); q.lineTo(168, 180); q.closePath(); }, N); lay(q, 1, blade, N); q.save(); blade(); q.clip(); for (let i = 0; i < 12; i += 1) line(q, [[40, 300 + i * 110], [400, 180 + i * 110]], K, 30); drawPaper(q, 'fibre', 0, 0, 420, 1400, 1, 4, '#000', 1); q.restore(); }), -210, -20); x.restore();
    const o = 1 - pr(t, 1.8, 0.25); if (o > 0) { put(x, sheet(800, 330, CREAM, 7, 'torn'), 500, 1290, back(pr(t, 0.2, 0.45)), -3, o); put(x, linePiece('brush', e.w.day, 680, 120, K), 500, 1290, back(pr(t, 0.3, 0.4)), -3, o); }
  },
};
/** the day's greeting held inside a card of this width */
function greetIn(x: Ctx, e: Env, cx: number, cy: number, k: number, deg: number, c: string, w: number, px: number) { if (!e.hand.greeting || k <= 0) return; put(x, linePiece('brush', e.hand.greeting, w, px, c), cx, cy, k, deg); }
/** The headline in two to five pieces, each read in one beat: word by word when there are few, else the words shared out evenly. Pure. */
export function beatWords(text: string, /** rt770: the shop's name, never cut in two */ name?: string): string[] {
  const w = wordsOf(text, name); if (w.length <= 5) return w.length ? w : [' ']; const n = Math.min(5, Math.ceil(w.length / 2)); const out: string[] = []; let at = 0;
  for (let i = 0; i < n; i += 1) { const take = Math.ceil((w.length - at) / (n - i)); out.push(w.slice(at, at + take).join(' ')); at += take; }
  return out;
}

/**
 * One frame of a template at T seconds. False when there is no hand for this trade (the caller then cuts the reel as
 * before). `pics` are the sources as they stand at this moment; `foci` where the work is in each.
 */
export function paintTopic(ctx: Ctx, w: number, tpl: ReelTpl, T0: number, pics: (Pic | undefined)[], words: TopicWords, pal: Record<string, string>, foci?: Env['foci'], /** rt767: where the work is at this moment */ boxes?: Env['boxes'], /** rt770 */ chap?: Chapters | null): boolean {
  const hand = handOf(words, pal); if (!hand) return false; const [a, b] = tpl === 'father' || tpl === 'boxfather' ? sealWords('fathers', words.headline, words.lang) : ['', ''];
  const e: Env = { hand, pics, foci, boxes, trade: words.trade, occasion: words.occasion, w: { ...topicWords(tpl, words), sub: words.sub, salon: words.salon, lang: words.lang, day: a ? greetingLine('fathers', a, b) : '' } };
  ctx.save(); ctx.scale(w / W, w / W); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const film = (T: number) => { if (isCraft(tpl)) paintCraft(ctx, tpl, T / PACE, T, e); else DRAW[tpl](ctx, T / PACE, e); }; const long = chaptersLong(chap); const q = chap ? T0 - chap.at : -1;
  if (!chap || !long || q < 0) film(T0);
  else {
    const kind = words.story?.kind ?? ''; const end = (i: number) => paintChapter(ctx, tpl, chap.list[i], chap.list[i].len, e, kind); let i = 0; let s = 0; while (i < chap.list.length && q >= s + chap.list[i].len) { s += chap.list[i].len; i += 1; }
    if (i < chap.list.length) { const u = q - s; if (u < WIPE) { if (i) end(i - 1); else film(chap.at); } wipe(ctx, u / WIPE, i + e.hand.seed, () => paintChapter(ctx, tpl, chap.list[i], u, e, kind)); }
    else { const u = q - long; if (u < WIPE) end(chap.list.length - 1); wipe(ctx, u / WIPE, i + e.hand.seed, () => film(T0 - long)); }
  }
  ctx.restore(); return true;
}
