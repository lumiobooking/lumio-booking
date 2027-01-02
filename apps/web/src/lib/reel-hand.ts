/**
 * rt743 — VIDEOS MADE BY THE SAME HAND AS THE PICTURES.
 *
 * The photo posts are laid out like a designer's table (rt741): torn paper, a headline whose key word shouts, linocut
 * tools of the trade, a rubber stamp, pen marks. The reels still wore small pills, a plain hand-lettering and empty
 * paper. This file gives the reels the same materials, in the same trade's faces and colours, so a shop's pictures and
 * videos read as one hand. For the reels cut full-screen it paints the hook, the lines, the invitation and the end card;
 * for the board (reel-board.ts) it lends the paper, the cut edges, the stamp and the pieces.
 *
 * Every piece is drawn once and kept: a frame only puts finished pieces down, so a reel recorded live drops no frames.
 * Only the post's own words are drawn, and on an occasion the day's greeting; no price, promise, number or date.
 */
import { CAPS, FACE, FAT, greetingLine, legible, viFace, type Face } from './design-recipe';
import { KITS, INKS, SMALL, type TradeSlug } from './design-recipes-topic';
import { cutEdge, drawBurst, drawPaper, drawPen, drawRays, drawStamp, drawTape, lay, lockSettings, poly, printArt, seedOf, setLock, tornEdge, type PenShape } from './design-hand';
import { bodyFont, monoFont } from './design-draw';
import { coverRect } from './design-layout';
import { isOccasion, sealWords, type Occasion } from './design-occasion';

type Ctx = CanvasRenderingContext2D;
type Pal = Record<string, string>;
type Tones = [string, string, string];

const SLUG: Record<string, TradeSlug> = { NAIL: 'nail', LASH: 'lash', HAIR: 'hair', SPA: 'spa', MASSAGE: 'massage', DENTAL: 'dental', RESTAURANT: 'rest', FAST_FOOD: 'fast', CAFE: 'cafe', REAL_ESTATE: 'home', SERVICE: 'serv' };
/** Is this a trade whose hand we have? Pure. */
export const handKnows = (trade: unknown): boolean => String(trade ?? '').toUpperCase() in SLUG;
/** an occasion's inks (design-recipes-topic) and its cut pieces, the first the largest */
const DAY: Partial<Record<Occasion, [ink: string, ...pieces: string[]]>> = {
  christmas: ['christmas', 'pine', 'bauble'], newyear: ['newyear', 'firework', 'clock'], tet: ['tet', 'blossom', 'lantern'], valentine: ['valentine', 'heart', 'letter'],
  women: ['flowers', 'bouquet', 'tulips'], vnwomen: ['flowers', 'tulips', 'bouquet'], mothers: ['flowers', 'bouquet', 'heart'], teachers: ['flowers', 'tulips', 'bookmark'],
  easter: ['easter', 'egg', 'tulips'], halloween: ['halloween', 'pumpkin', 'bat'], thanksgiving: ['harvest', 'oak', 'wheat'], midautumn: ['moonfest', 'lantern', 'moon'], blackfriday: ['friday', 'pricetag', 'pricetag'],
};

export interface HandWords { headline: string; sub: string; salon: string; proof?: string; trade?: string; occasion?: string; lang?: string }
export interface Hand {
  h: Face; a: Face; n: Face;
  /** the sheet, the ink on it, the strong colour and the ink on that, the small bright one, and a pen's red */
  page: string; ink: string; strong: string; onStrong: string; warm: string; pop: string;
  art: [string, string]; stamp: string; greeting: string; seed: number; /** the shop's name, kept whole wherever it is written */ name?: string; /** laid on its warmer paper: the bright strips turn cream there */ warmed?: boolean;
}

/** This reel's hand: its trade's faces, colours and tools, or the day's when it is made for one. Null for a trade we cannot place (the reel then keeps its older dress) and where no scratch canvas can be made. Pure. */
export function handOf(w: { headline?: string; salon?: string; trade?: unknown; occasion?: unknown; lang?: string } | null | undefined, pal: Pal): Hand | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const slug = SLUG[String(w?.trade ?? '').toUpperCase()]; if (!slug || !w) return null; const t = KITS[slug]; const seed = seedOf(`${w.headline ?? ''}|${w.salon ?? ''}`) % 9973;
  const day = isOccasion(w.occasion) ? DAY[w.occasion] : undefined; const base = { h: t.h, a: t.a, n: t.n, stamp: t.art[0], seed, name: w.salon };
  if (day && isOccasion(w.occasion)) {
    const e = INKS[day[0]][t.tint]; const [a, b] = sealWords(w.occasion, w.headline ?? '', w.lang);
    return { ...base, page: e.l, ink: e.d, strong: day[0] === 'friday' ? e.d : e.p, onStrong: day[0] === 'friday' ? e.p : e.l, warm: e.g, pop: day[0] === 'friday' ? e.q : e.p, art: [day[1], day[2]], greeting: greetingLine(w.occasion, a, b) };
  }
  return { ...base, page: t.bg, ink: t.deep, strong: pal.accent, onStrong: pal.onAccent, warm: t.warm, pop: t.pop, /* (rolled towels, large and tilted, read as a pair of eyes: a leaf stands in) */ art: [t.art[0], t.art[1] === 'towel' ? 'sprig' : t.art[1]], greeting: '' };
}

// ------------------------------------------------------------------ pieces, drawn once

const kept = new Map<string, HTMLCanvasElement>(); const KEEP = 70;
export const make = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
/** Forget the pieces of the last reel. */
export function handClear() { kept.clear(); }
export function piece(key: string, w: number, h: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const had = kept.get(key); if (had) return had;
  const c = make(w, h); draw(c.getContext('2d')!); if (kept.size >= KEEP) kept.delete(kept.keys().next().value as string); kept.set(key, c); return c;
}
export const cl = (x: number) => Math.max(0, Math.min(1, x));
export const pr = (t: number, a: number, d: number) => cl((t - a) / d);
export const back = (x: number) => { const q = cl(x); if (q <= 0) return 0; const u = q - 1; return 1 + 2.1 * u * u * u + 1.1 * u * u; };
export const out3 = (x: number) => 1 - (1 - cl(x)) ** 3;
/** put a finished piece down, its middle at cx, cy: grown by k, turned */
export function put(ctx: Ctx, c: HTMLCanvasElement, cx: number, cy: number, k = 1, deg = 0, a = 1) {
  if (k <= 0 || a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, cy); ctx.rotate((deg * Math.PI) / 180); ctx.scale(k, k); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
}
const hexRgb = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
export const on = (ink: string, ground: string, want = 3) => legible(ink, hexRgb(ground), want);

const M = 40;
/** A sheet of paper, cut or torn, with its shade and its grain. Its box is w × h inside a margin of M. */
export function sheet(w: number, h: number, c: string, seed: number, how: 'cut' | 'torn', texture: 'fibre' | 'crumple' = 'fibre', extra?: (x: Ctx) => void): HTMLCanvasElement {
  return piece(`sheet|${w}|${h}|${c}|${seed}|${how}|${texture}|${extra ? extra.toString().length : 0}`, w + 2 * M, h + 2 * M, (x) => {
    if (how === 'torn') { lay(x, 1, () => poly(x, tornEdge(M - 7, M - 7, w + 14, h + 14, seed + 3, 13)), '#FFFDF6'); x.fillStyle = c; poly(x, tornEdge(M, M, w, h, seed, 12)); x.fill(); } else lay(x, 1, () => poly(x, cutEdge(M, M, w, h, seed, 0.02)), c);
    x.save(); poly(x, how === 'torn' ? tornEdge(M, M, w, h, seed, 12) : cutEdge(M, M, w, h, seed, 0.02)); x.clip(); drawPaper(x, texture, M, M, w, h, 1, seed, '#000', 0.9); extra?.(x); x.restore();
  });
}
/** The key words of a line large, the others round them, in the trade's two faces. */
export function lockPiece(hand: Hand, text: string, w: number, h: number, max: number, c: string, c2: string, o: { align?: 'left' | 'center' | 'right'; mark?: 'under' | 'swipe'; markC?: string; off?: string; worn?: boolean } = {}): HTMLCanvasElement {
  const two = viFace(hand.a, text, 'headline'); const thin = hand.h === 'fine' || hand.h === 'fineItalic';
  return piece(`lock|${text}|${hand.name ?? ''}|${w}|${h}|${max}|${c}|${c2}|${o.align}|${o.mark}|${o.off}|${hand.h}|${two}`, w + 2 * M, h + 2 * M, (x) => {
    setLock(x, make, text, M, M, w, h, max, { name: hand.name, big: FACE[hand.h], small: FACE[two], bigCaps: CAPS.has(hand.h), smallCaps: CAPS.has(two), c, c2, off: thin ? undefined : o.off, align: o.align ?? 'left', mark: o.mark, markC: o.markC, worn: thin ? false : o.worn ?? true, smallScale: two === hand.a ? SMALL[two] : 0.44, fatBig: FAT[hand.h], fatSmall: FAT[two] }, 1, hand.seed + seedOf(text) % 97, 'middle');
  });
}
export function artPiece(name: string, size: number, tones: Tones, seed: number, lift = true): HTMLCanvasElement {
  return piece(`art|${name}|${size}|${tones.join()}|${seed}|${lift}`, size + 2 * M, size + 2 * M, (x) => printArt(x, make, name, M, M, size, size, tones, { seed, s: 1, lift }));
}
export function stampPiece(hand: Hand, salon: string, r: number, c: string, ground?: string): HTMLCanvasElement {
  return piece(`stamp|${salon}|${r}|${c}|${ground}|${hand.stamp}`, 2 * r + 2 * M, 2 * r + 2 * M, (x) => drawStamp(x, make, salon, hand.stamp, r + M, r + M, r, c, 1, hand.seed, (px) => bodyFont(px, 700), 0, ground));
}
export function tapePiece(w: number, c: string, seed: number): HTMLCanvasElement { return piece(`tape|${w}|${c}|${seed}`, w + 2 * M, w * 0.4 + 2 * M, (x) => drawTape(x, (w + 2 * M) / 2, (w * 0.4 + 2 * M) / 2, w, c, 1, seed, 0)); }
export function pen(shape: PenShape, w: number, h: number, c: string, t: number, seed: number): HTMLCanvasElement { return piece(`pen|${shape}|${w}|${h}|${c}|${t}|${seed}`, w + 2 * M, h + 2 * M, (x) => drawPen(x, shape, M, M, w, h, c, t, seed)); }
/** One line of type in a face, brought down until it fits; capitals where the face is all capitals. */
export function linePiece(face: Face, text: string, w: number, max: number, c: string, o: { lines?: number; align?: 'left' | 'center' } = {}): HTMLCanvasElement {
  const f = viFace(face, text, 'cta'); const str = CAPS.has(f) ? text.toLocaleUpperCase('vi') : text; const key = `line|${f}|${str}|${w}|${max}|${c}|${o.lines}|${o.align}`; const had = kept.get(key); if (had) return had; const q = make(4, 4).getContext('2d')!; let px = max; let rows = [str];
  for (; px > 26; px -= 2) {
    q.font = FACE[f](px); rows = []; let line = '';
    for (const word of str.split(/\s+/).filter(Boolean)) { const n = line ? `${line} ${word}` : word; if (q.measureText(n).width > w && line) { rows.push(line); line = word; } else line = n; }
    if (line) rows.push(line); if (rows.length <= (o.lines ?? 1) && rows.every((r) => q.measureText(r).width <= w)) break;
  }
  rows = rows.slice(0, o.lines ?? 1);
  // two lines share the words evenly: never one word left alone under a long line
  if (rows.length === 2) { const ws = rows.join(' ').split(' '); let best = Infinity; for (let i = 1; i < ws.length; i += 1) { const a = ws.slice(0, i).join(' '); const b = ws.slice(i).join(' '); const m = Math.max(q.measureText(a).width, q.measureText(b).width); if (m < best) { best = m; rows = [a, b]; } } }
  const lh = px * 1.14; q.font = FACE[f](px); const wide = Math.max(...rows.map((r) => q.measureText(r).width));
  return piece(key, wide + 24, rows.length * lh + px * 0.42, (x) => { x.font = FACE[f](px); x.fillStyle = c; x.textBaseline = 'alphabetic'; x.textAlign = o.align ?? 'left'; rows.forEach((r, i) => { x.fillText(r, o.align === 'center' ? (wide + 24) / 2 : 12, px * 1.04 + i * lh); if (FAT[f]) { x.lineWidth = px * (FAT[f] ?? 0); x.strokeStyle = c; x.strokeText(r, o.align === 'center' ? (wide + 24) / 2 : 12, px * 1.04 + i * lh); } }); });
}
const leftOf = (c: HTMLCanvasElement, x: number) => x + c.width / 2;

// ------------------------------------------------------------------ the sheet a board is laid on

/** The same hand on another of its papers: the trade's pale sheet, or a warmer one — by the board's own paper number. Pure. */
export function onPaper(hand: Hand | null, n: number): Hand | null {
  if (!hand || ((Math.floor(n) % 2) + 2) % 2 === 0) return hand; const a = hexRgb(hand.page); const b = hexRgb(hand.warm); const page = `#${a.map((v, i) => Math.round(v * 0.45 + b[i] * 0.55).toString(16).padStart(2, '0')).join('')}`;
  return { ...hand, page, ink: on(hand.ink, page, 4.5), warmed: true };
}
/** Fold, fibre and grain over the board's own pattern — and at its foot, where the sheet stood empty, the trade's tools (or the day's) printed large. */
export function handSheet(ctx: Ctx, hand: Hand, id: string, paint: (c: Ctx) => void) {
  ctx.drawImage(piece(`board|${id}|${hand.page}|${hand.art[0]}|${hand.seed}`, 1080, 1920, (x) => {
    paint(x); drawPaper(x, 'fold', 0, 0, 1080, 1920, 1, hand.seed, '#000', 0.8); drawPaper(x, 'fibre', 0, 0, 1080, 1920, 1, hand.seed, '#000', 1);
    const tones: Tones = [hand.strong, '#FFFDF7', hand.ink]; const flip = hand.seed % 2 === 1;
    printArt(x, make, hand.art[0], flip ? -90 : 640, 1440, 520, 520, tones, { seed: hand.seed, s: 1, turn: flip ? 12 : -12, flip }); printArt(x, make, hand.art[1], flip ? 720 : -70, 1530, 360, 360, [hand.pop, '#FFFDF7', hand.ink], { seed: hand.seed + 1, s: 1, turn: flip ? -14 : 16 });
    drawPen(x, 'spark', flip ? 560 : 420, 1560, 120, 120, hand.pop, 13, hand.seed, { turn: flip ? 30 : -30 });
  }), 0, 0);
}

/** What the board borrows: a slab of cut or torn paper in a box. */
export function handSlab(ctx: Ctx, hand: Hand, x: number, y: number, w: number, h: number, c: string, how: 'cut' | 'torn' = 'cut', salt = 0) { const p = sheet(Math.round(w), Math.round(h), c, hand.seed + 70 + salt, how); ctx.drawImage(p, x - M, y - M); }
/** A label on the board: a strip of paper with the words in the trade's own face, one tone or another by `n`. */
export function handStrip(ctx: Ctx, hand: Hand, text: string, cx: number, cy: number, o: { k: number; size: number; deg: number; maxW: number }) {
  if (!text || o.k <= 0) return; const warm = o.deg > 0; const ground = warm ? (hand.warmed ? '#FFFDF7' : hand.warm) : hand.strong; const ink = warm ? on(hand.ink, ground, 4) : hand.onStrong; const face: Face = hand.h === 'fine' || hand.h === 'fineItalic' ? 'soft' : hand.h;
  const type = linePiece(face, text, o.maxW - 60, Math.round(o.size * 1.16), ink, { lines: text.length > 18 ? 2 : 1, align: 'center' }); const w = type.width + 60; const h = type.height + 26;
  // clear of the shop's name and stamp at the head of the sheet
  ctx.save(); ctx.translate(cx, Math.max(cy, 338 + h / 2)); ctx.rotate((o.deg * Math.PI) / 180); ctx.scale(o.k, o.k); handSlab(ctx, hand, -w / 2, -h / 2, w, h, ground, 'cut', text.length); ctx.drawImage(type, -type.width / 2, -type.height / 2); ctx.restore();
}
/** A number on a jagged sticker. */
export function handNumber(ctx: Ctx, hand: Hand, text: string, cx: number, cy: number, r: number, k: number) {
  put(ctx, piece(`no|${text}|${r}|${hand.pop}|${hand.h}`, 3 * r, 3 * r, (x) => { drawBurst(x, 1.5 * r, 1.5 * r, 1.12 * r, 16, hand.pop, 1, hand.seed + seedOf(text) % 50); x.font = FACE[hand.h === 'fine' || hand.h === 'fineItalic' ? 'grand' : hand.h](Math.round(1.3 * r)); x.fillStyle = on('#FFF6E6', hand.pop, 2.4); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const m = x.measureText(text); x.fillText(text, 1.5 * r, 1.5 * r + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); }), cx, cy, k, -8);
}
/** The mark at the head of a board: the shop's rubber stamp, or on an occasion the day's own words on a jagged sticker. */
export function handMark(ctx: Ctx, hand: Hand, salon: string, day: { small: string; big: string } | null) {
  if (!day) { put(ctx, stampPiece(hand, salon, 92, on(hand.strong, hand.page), hand.page), 868, 300, 1, 10); return; }
  put(ctx, piece(`day|${day.small}|${day.big}|${hand.pop}`, 320, 320, (x) => { drawBurst(x, 160, 160, 128, 22, hand.pop, 1, hand.seed); const ink = on('#FFF6E6', hand.pop, 3); const a = linePiece('brush', day.small, 190, 52, ink, { align: 'center' }); const b = linePiece(hand.h === 'fine' || hand.h === 'fineItalic' ? 'grand' : hand.h, day.big, 196, 60, ink, { align: 'center', lines: 2 }); const h = a.height + b.height - 18; x.drawImage(a, 160 - a.width / 2, 160 - h / 2); x.drawImage(b, 160 - b.width / 2, 160 - h / 2 + a.height - 18); }), 872, 306, 1, -8);
}
/** A headline set as a lock-up in a box of the board. */
export function handHead(ctx: Ctx, hand: Hand, text: string, x: number, y: number, w: number, h: number, max: number, a = 1, o: { ground?: string; align?: 'left' | 'center'; mark?: 'under' | 'swipe' } = {}) {
  if (!text || a <= 0) return; const g = o.ground ?? hand.page; put(ctx, lockPiece(hand, text, Math.round(w), Math.round(h), max, on(hand.ink, g, 4.5), on(hand.strong, g, 3), { off: hand.warm, align: o.align ?? 'left', mark: o.mark, markC: o.mark === 'swipe' ? hand.warm : hand.pop }), x + w / 2, y + h / 2, 1, 0, cl(a));
}
/** The booking ticket a board ends on: cut paper, the name large, the shop's stamp, the invitation on its strip. */
export function handTicket(ctx: Ctx, hand: Hand, lean: number, t: number, w: HandWords) {
  const k = back(pr(t, 0.1, 0.5)); if (k <= 0) return; const deg = -2.5 * lean; ctx.save(); ctx.translate(500, 1010); ctx.scale(k, k); ctx.rotate((deg * Math.PI) / 180);
  handSlab(ctx, hand, -400, -286, 830, 600, hand.strong, 'cut', 1); handSlab(ctx, hand, -430, -300, 860, 590, '#FFFDF7', 'torn', 2); put(ctx, tapePiece(230, hand.warm, hand.seed + 8), -240, -296, 1, -7);
  const top = hand.greeting ? -190 : -240; if (hand.greeting) { const g = linePiece('brush', hand.greeting, 520, 84, on(hand.pop, hand.page)); put(ctx, g, leftOf(g, -370), -218, 1, -2); }
  handHead(ctx, hand, w.salon, -370, top + 24, 640, hand.greeting ? 190 : 230, 170, 1, { ground: '#FFFDF7' }); ctx.restore();
  put(ctx, stampPiece(hand, w.salon, 118, on(hand.strong, hand.page), hand.page), 838, 816, back(pr(t, 0.4, 0.4)), 12); put(ctx, artPiece(hand.art[0], 220, [hand.strong, hand.warm, hand.page], hand.seed), 830, 1230, back(pr(t, 0.5, 0.4)), 10);
  if (w.sub) { const type = linePiece('bodyBold', `${w.sub} →`, 620, 56, hand.onStrong); const e = back(pr(t, 0.55, 0.4)); const tw = Math.round(type.width + 80); put(ctx, sheet(tw, 112, hand.strong, hand.seed + 61, 'cut'), 130 + tw / 2, 1152, e, deg); put(ctx, type, 130 + tw / 2, 1152, e, deg); }
  if (w.proof) { const p = linePiece('bodyBold', w.proof, 600, 32, hand.ink); put(ctx, p, leftOf(p, 130), 1252, 1, deg, out3(pr(t, 0.9, 0.3))); }
}

// ------------------------------------------------------------------ words over footage

const L = 92; const R = 900; // the working width: the apps' buttons stand to the right of it
/** The shop's name on a scrap of paper, at the head of every full-screen reel. */
export function handTag(ctx: Ctx, W: number, hand: Hand, salon: string) {
  if (!salon) return; ctx.save(); ctx.scale(W / 1080, W / 1080);
  const t = piece(`tagw|${salon}`, 640, 60, (x) => { x.font = monoFont(27, true); x.fillStyle = hand.ink; x.textBaseline = 'alphabetic'; try { (x as Ctx & { letterSpacing?: string }).letterSpacing = '3px'; } catch { /* none */ } x.fillText(salon.toLocaleUpperCase('vi').slice(0, 30), 4, 40); });
  const m = make(2, 2).getContext('2d')!; m.font = monoFont(27, true); const w = Math.min(560, m.measureText(salon.toLocaleUpperCase('vi').slice(0, 30)).width + 3 * Math.min(30, salon.length) + 52);
  put(ctx, sheet(Math.round(w), 66, hand.page, hand.seed + 5, 'cut'), L + w / 2 - 10, 292, 1, -2);
  ctx.save(); ctx.translate(L + 14, 292); ctx.rotate(-0.035); ctx.drawImage(t, 0, -30); ctx.restore(); ctx.restore();
}
function shadeOver(ctx: Ctx, from: number, to: number, a: number) { const g = ctx.createLinearGradient(0, from, 0, to); g.addColorStop(0, 'rgba(12,8,6,0)'); g.addColorStop(1, `rgba(12,8,6,${a})`); ctx.fillStyle = g; ctx.fillRect(0, Math.min(from, to), 1080, Math.abs(to - from)); if (to < 1920 && to > from) { ctx.fillStyle = `rgba(12,8,6,${a})`; ctx.fillRect(0, to, 1080, 1920 - to); } }

/** The hook, three ways (`make`): a page torn across the frame, a card cut from the shop's colour, or big type straight on the footage. */
export function handHook(ctx: Ctx, W: number, hand: Hand, T: number, out: number, way: number, w: HandWords) {
  ctx.save(); ctx.scale(W / 1080, W / 1080); const k = back(pr(T + 0.3, 0, 0.42)); const gone = 1 - out; const greet = hand.greeting; const m = ((way % 3) + 3) % 3;
  if (m === 0) {
    const y = 960; ctx.translate(0, (1 - k) * 700 + gone * gone * 900);
    put(ctx, sheet(1240, 560, hand.page, hand.seed, 'torn'), 540, y + 280, 1, -2);
    if (greet) put(ctx, linePiece('brush', greet, 700, 92, on(hand.pop, hand.page)), leftOf(linePiece('brush', greet, 700, 92, on(hand.pop, hand.page)), L), y + 70, 1, -3);
    put(ctx, lockPiece(hand, w.headline, 780, greet ? 300 : 360, 230, hand.ink, on(hand.pop, hand.page), { off: hand.warm, mark: 'under', markC: hand.pop }), L + 390, y + (greet ? 290 : 250));
    put(ctx, artPiece(hand.art[0], 250, [hand.strong, hand.warm, hand.page], hand.seed), 880, y - 20, back(pr(T, 0.15, 0.4)), 10);
  } else if (m === 1) {
    const y = 790; ctx.translate(-(1 - k) * 900 - gone * gone * 1100, 0);
    put(ctx, sheet(820, 470, hand.warm, hand.seed + 9, 'cut'), 500, y + 250, 1, 4); put(ctx, sheet(850, 470, hand.strong, hand.seed + 2, 'cut'), 505, y + 235, 1, -3); put(ctx, tapePiece(230, '#EBDCAF', hand.seed), 320, y + 8, 1, -9);
    if (greet) put(ctx, linePiece('brush', greet, 660, 86, on(hand.warm, hand.strong)), leftOf(linePiece('brush', greet, 660, 86, on(hand.warm, hand.strong)), 130), y + 80, 1, -4);
    put(ctx, lockPiece(hand, w.headline, 730, greet ? 270 : 350, 210, hand.onStrong, on(hand.warm, hand.strong), { off: hand.ink }), 505, y + (greet ? 280 : 235), 1, -3);
    put(ctx, stampPiece(hand, w.salon, 104, hand.ink, hand.page), 872, y + 512, back(pr(T, 0.2, 0.4)), 12);
  } else {
    ctx.globalAlpha = out; shadeOver(ctx, 700, 1250, 0.82); ctx.globalAlpha = 1; ctx.translate(0, (1 - k) * 300 + gone * gone * 700);
    if (greet) put(ctx, linePiece('brush', greet, 760, 110, on(hand.warm, '#1A1310')), leftOf(linePiece('brush', greet, 760, 110, on(hand.warm, '#1A1310')), L), 908, 1, -4, out);
    put(ctx, lockPiece(hand, w.headline, 800, greet ? 360 : 400, 270, '#FFF6E6', on(hand.warm, '#1A1310'), { off: hand.pop, mark: 'under', markC: hand.warm }), L + 400, greet ? 1210 : 1190, 1, 0, out);
    put(ctx, burst(hand), 836, 470, back(pr(T, 0.25, 0.4)), -8, out); put(ctx, pen('spark', 130, 130, hand.warm, 15, hand.seed), 676, 380, back(pr(T, 0.4, 0.3)), -40, out);
  }
  ctx.restore();
}
/** A jagged sticker with the trade's tool on it. */
export function burst(hand: Hand): HTMLCanvasElement { return piece(`burst|${hand.seed}|${hand.art[0]}`, 380, 380, (x) => { drawBurst(x, 190, 190, 138, 20, hand.pop, 1, hand.seed); printArt(x, make, hand.art[0], 110, 110, 160, 160, ['#FFF6E6', hand.warm, hand.ink], { seed: hand.seed, s: 1 }); }); }

/** The invitation at the pay-off: a strip of the shop's colour, taped down, and a pen arrow to it. */
export function handAsk(ctx: Ctx, W: number, hand: Hand, t: number, cta: string, y = 1330, arrow = true) {
  if (!cta || t <= 0) return; ctx.save(); ctx.scale(W / 1080, W / 1080); const k = back(pr(t, 0, 0.4)); const type = linePiece('bodyBold', `${cta} →`, 700, 62, hand.onStrong); const w = Math.round(type.width + 90);
  ctx.translate(0, (1 - k) * 260); put(ctx, sheet(w, 128, hand.strong, hand.seed + 21, 'cut'), L + w / 2, y, 1, -2.5); put(ctx, type, L + w / 2, y, 1, -2.5); put(ctx, tapePiece(150, '#EBDCAF', hand.seed + 3), L + 40, y - 62, 1, -14);
  if (arrow) put(ctx, pen('curl', 170, 130, '#FFF6E6', 13, hand.seed), Math.min(840, L + w + 20), y - 150, back(pr(t, 0.3, 0.35)), 60); ctx.restore();
}

/** A line of the story on a strip of paper: numbered for steps and tips, the question light and its answer on the shop's colour, plain for a detail. */
export function handLine(ctx: Ctx, W: number, hand: Hand, q: number, a: number, line: string, n: number, kind: string, y = 1300) {
  if (a <= 0 || !line) return; ctx.save(); ctx.scale(W / 1080, W / 1080); const answer = kind === 'ask' && n > 0; const ground = answer ? hand.strong : hand.page; const ink = answer ? hand.onStrong : hand.ink; const num = kind === 'steps' || kind === 'tips';
  const type = linePiece(hand.h === 'fine' || hand.h === 'fineItalic' ? 'soft' : hand.h, line, num ? 590 : 700, 92, ink, { lines: 2 }); const x0 = L + (num ? 110 : 34); const w = Math.round(type.width + (num ? 160 : 84)); const h = Math.round(type.height + 46); const deg = n % 2 ? 2 : -2;
  const top = y - h / 2; ctx.globalAlpha = a; ctx.translate(-(1 - back(pr(q, 0, 0.36))) * 700, 0);
  put(ctx, sheet(w, h, ground, hand.seed + 31 + n, n % 2 ? 'cut' : 'torn'), L + w / 2, top + h / 2, 1, deg); put(ctx, type, leftOf(type, x0), top + h / 2, 1, deg);
  if (num) put(ctx, piece(`num|${n}|${hand.pop}|${hand.h}`, 220, 220, (x) => { drawBurst(x, 110, 110, 84, 16, hand.pop, 1, hand.seed + n); x.font = FACE[hand.h === 'fine' || hand.h === 'fineItalic' ? 'grand' : hand.h](104); x.fillStyle = on('#FFF6E6', hand.pop, 2.4); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const s = String(n + 1); const m = x.measureText(s); x.fillText(s, 110, 110 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); }), L + 28, top + h / 2 - 10, back(pr(q, 0.14, 0.36)), -8);
  ctx.restore();
}

/** The explainer's card: a torn note taped over the foot of the picture that carries the headline, then each line, then the invitation. */
export function handNote(ctx: Ctx, W: number, hand: Hand, T: number, headline: string, line: { text: string; n: number; num: boolean; q: number } | null, ask: { cta: string; t: number } | null) {
  ctx.save(); ctx.scale(W / 1080, W / 1080); const k = back(pr(T + 0.25, 0, 0.42)); ctx.translate(0, (1 - k) * 760); const x = 54; const y = 890; const w = 880; const h = 540;
  put(ctx, sheet(w - 20, h, hand.strong, hand.seed + 41, 'cut'), x + w / 2 + 12, y + h / 2 + 14, 1, 2.6); put(ctx, sheet(w, h, hand.page, hand.seed + 40, 'torn'), x + w / 2, y + h / 2, 1, -1.4); put(ctx, tapePiece(220, hand.warm, hand.seed + 4), x + 220, y + 4, 1, -7);
  const room = ask && ask.t > 0 ? 330 : 420; const cy = y + 40 + room / 2 + (ask && ask.t > 0 ? 6 : 14);
  if (line) {
    const e = back(pr(line.q, 0, 0.32)); const tx = x + (line.num ? 270 : 60);
    if (line.num) put(ctx, lockDigit(hand, line.n + 1), x + 150, y + h / 2, e, -5); put(ctx, lockPiece(hand, line.text, w - (line.num ? 350 : 130), 330, 160, hand.ink, on(hand.pop, hand.page), {}), tx + (w - (line.num ? 350 : 130)) / 2 + (1 - e) * 60, y + h / 2, 1, 0, cl(line.q / 0.2));
  } else put(ctx, lockPiece(hand, headline, w - 130, room - 30, 200, hand.ink, on(hand.pop, hand.page), { off: hand.warm, mark: 'swipe', markC: hand.warm }), x + w / 2, cy);
  if (!line) put(ctx, artPiece(hand.art[0], 210, [hand.strong, hand.warm, hand.page], hand.seed), x + w - 60, y + 10, back(pr(T, 0.2, 0.4)), 12);
  ctx.restore(); if (ask && ask.t > 0) handAsk(ctx, W, hand, ask.t, ask.cta, y + h - 40, false);
}
function lockDigit(hand: Hand, n: number): HTMLCanvasElement { const f: Face = hand.h === 'fine' || hand.h === 'fineItalic' ? 'grand' : hand.h; return piece(`digit|${n}|${f}|${hand.pop}`, 320, 420, (x) => { x.font = FACE[f](330); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const s = String(n); const m = x.measureText(s); const y = 210 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2; x.fillStyle = hand.warm; x.fillText(s, 168, y + 8); x.fillStyle = on(hand.pop, hand.page, 2.4); x.fillText(s, 160, y); }); }

/** The end card: the last frame as a print taped to the shop's sheet, its name set large, the stamp, the invitation, its own rating line. */
export function handEnd(ctx: Ctx, W: number, hand: Hand, alt: number, t: number, last: CanvasImageSource | null, w: HandWords) {
  ctx.save(); ctx.scale(W / 1080, W / 1080); const way = ((alt % 3) + 3) % 3; const ground = way === 1 ? hand.strong : way === 2 ? hand.warm : hand.page; const ink = on(way === 1 ? hand.onStrong : hand.ink, ground, 3.4); const second = on(way === 0 ? hand.pop : way === 1 ? hand.warm : hand.strong, ground, 2.8);
  ctx.drawImage(piece(`end|${way}|${ground}|${hand.seed}|${hand.art.join()}`, 1080, 1920, (x) => {
    x.fillStyle = ground; x.fillRect(0, 0, 1080, 1920); if (way) drawRays(x, 540, 700, 1500, 18, way === 1 ? hand.ink : hand.page, hand.seed, way === 1 ? 0.16 : 0.42); drawPaper(x, 'fold', 0, 0, 1080, 1920, 1, hand.seed, '#000', 0.7); drawPaper(x, 'fibre', 0, 0, 1080, 1920, 1, hand.seed, '#000', 1);
    const tones: Tones = way === 1 ? [hand.warm, hand.page, hand.ink] : way === 2 ? [hand.ink, hand.page, hand.strong] : [hand.strong, hand.warm, hand.page];
    printArt(x, make, hand.art[0], 650, 1500, 480, 480, tones, { seed: hand.seed, s: 1, turn: -14 }); printArt(x, make, hand.art[1], -80, 1560, 380, 380, [tones[1], tones[0], tones[2]], { seed: hand.seed + 1, s: 1, turn: 15 });
  }), 0, 0);
  const k = back(pr(t, 0, 0.45)); const deg = way === 1 ? 3 : -3;
  if (last) { ctx.save(); ctx.translate(500, 620); ctx.scale(k, k); ctx.rotate((deg * Math.PI) / 180);
    const print = piece(`print|${hand.seed}`, 760 + 2 * M, 720 + 2 * M, (x) => lay(x, 1, () => poly(x, cutEdge(M, M, 760, 720, hand.seed + 50, 0.012)), '#FCFAF4')); ctx.drawImage(print, -print.width / 2, -print.height / 2);
    ctx.beginPath(); ctx.rect(-352, -332, 704, 664); ctx.clip(); const r = coverRect(1080, 1920, 704, 664, 1, 0.5, 0.42); ctx.drawImage(last, -352 + r.x, -332 + r.y, r.dw, r.dh); ctx.restore();
    put(ctx, tapePiece(240, way === 0 ? hand.warm : '#EBDCAF', hand.seed + 6), 300, 268, k, deg - 8); }
  put(ctx, stampPiece(hand, w.salon, 142, way === 1 ? hand.ink : on(hand.strong, hand.page), hand.page), 838, 836, back(pr(t, 0.3, 0.4)), 12);
  const g = hand.greeting ? linePiece('brush', hand.greeting, 640, 84, second) : null; if (g) put(ctx, g, leftOf(g, L), 1052, back(pr(t, 0.35, 0.35)), -3);
  put(ctx, lockPiece({ ...hand, a: hand.h }, w.salon, 790, g ? 150 : 176, 170, ink, ink, {}), L + 395, g ? 1172 : 1120, 1, 0, out3(pr(t, 0.25, 0.35)));
  if (w.sub) { const type = linePiece('bodyBold', `${w.sub} →`, 700, 58, way === 1 ? hand.ink : hand.onStrong); const tw = Math.round(type.width + 90); const e = back(pr(t, 0.55, 0.4)); const strip = way === 1 ? hand.page : hand.strong; const seenOn = strip === ground ? hand.ink : strip;
    put(ctx, sheet(tw, 118, seenOn, hand.seed + 60, 'cut'), L + tw / 2, 1332, e, -2); put(ctx, seenOn === strip ? type : linePiece('bodyBold', `${w.sub} →`, 700, 58, on(hand.page, seenOn)), L + tw / 2, 1332, e, -2); }
  if (w.proof) { const p = linePiece('bodyBold', w.proof, 760, 34, ink); put(ctx, p, leftOf(p, L), 1428, 1, 0, out3(pr(t, 0.9, 0.3))); }
  ctx.restore();
}

/** Does this headline set as a lock-up at all? (an empty one draws nothing). Pure. */
export const handReads = (text: string): boolean => lockSettings(text).length > 0;
