/**
 * rt696 — THE BOARD: a reel laid out by hand on a sheet of paper.
 *
 * The four formats before this one all fill the screen with footage and set words over it. An editor who makes a
 * reel for a shop by hand very often does the opposite: one sheet of paper stays on screen from start to finish, and
 * the clips and photos are CARDS put down on it — white-edged, a little crooked, taped or pinned, each landing in
 * turn — with short labels stuck on them. Nothing covers the work, every word sits where the apps do not, and the
 * reel reads as made by a person. (The CEO approved the look on 27/12/2026 from a demo; this file is that look drawn
 * by the system.)
 *
 * A board reel is a few SCENES on one sheet. There are twenty-five scenes; each trade's dress (reel-dress.ts) wears
 * twenty of them, cut from its own materials: pink grid paper and instant prints for a nail shop, kraft and a red
 * label for a kitchen, linen and still cards for a spa, blue graph paper and numbered steps for a clinic, newsprint
 * and a rubber stamp for a café. The shop's accent colours the labels, and its seed picks the paper, the scenes and
 * which way the cards lean — so two shops of one trade do not post the same board.
 *
 * Only the post's own words are drawn: headline, invitation, shop, link, the service tag, the shop's rating line and
 * the lines of its story. A scene that needs lines is not chosen for a post without them. Pure plan + canvas painters.
 */
import { coverRect } from './design-layout';
import { bodyFont, displayFont, fineFont, handFont, monoFont, softFont } from './design-draw';
import type { Pic } from './design-compose';
import { isReelDress, type ReelDress } from './reel-dress';
import { CAPS, FACE, viFace } from './design-recipe';
import { handHead, handMark, handNumber, handOf, handSheet, handSlab, handStrip, handTag, handTicket, onPaper, stampPiece, tapePiece, type Hand } from './reel-hand';
import { OCCASION_LOOK, isOccasion, sealWords } from './design-occasion';

type Ctx = CanvasRenderingContext2D;
type Pal = Record<string, string>;
type Face = (px: number) => string;

export type BoardScene = 'hero' | 'bigTwo' | 'grid6' | 'proof' | 'stack' | 'steps' | 'strip' | 'loupe' | 'notebook' | 'torn' | 'pinboard' | 'ticket' | 'bubble'
  | 'top3' | 'cross' | 'postcard' | 'pair' | 'columns' | 'callout' | 'swatch' | 'slip' | 'arches' | 'stamp' | 'timeline' | 'garland';
/** What each scene is called, how many pictures it holds, how many different ones it needs, and whether it is built on the story's lines. */
export const BOARD_SCENES: Record<BoardScene, { vi: string; slots: number; need: number; lines?: boolean }> = {
  hero: { vi: 'Một thẻ lớn', slots: 1, need: 1 }, bigTwo: { vi: 'Một lớn hai nhỏ', slots: 3, need: 2 }, grid6: { vi: 'Lưới 6 ô', slots: 6, need: 4 },
  proof: { vi: 'Ảnh ngang + thẻ đánh giá', slots: 1, need: 1 }, stack: { vi: 'Chồng ảnh lấy liền', slots: 3, need: 2 }, steps: { vi: 'Ba thẻ 1-2-3', slots: 3, need: 2 },
  strip: { vi: 'Dải phim chạy ngang', slots: 5, need: 2 }, loupe: { vi: 'Kính lúp cận sản phẩm', slots: 1, need: 1 }, notebook: { vi: 'Trang sổ tay', slots: 1, need: 1, lines: true },
  torn: { vi: 'Xé giấy lộ ảnh', slots: 1, need: 1 }, pinboard: { vi: 'Bảng ghim', slots: 4, need: 3 }, ticket: { vi: 'Phiếu hẹn', slots: 1, need: 1 },
  bubble: { vi: 'Ô lời thoại', slots: 1, need: 1 }, top3: { vi: 'Ba thẻ đánh số', slots: 3, need: 3 }, cross: { vi: 'Hai thẻ chéo', slots: 2, need: 2 },
  postcard: { vi: 'Bưu thiếp', slots: 1, need: 1 }, pair: { vi: 'Hai ảnh ngang', slots: 2, need: 2 }, columns: { vi: 'Ba cột dọc', slots: 3, need: 2 },
  callout: { vi: 'Ảnh có chú thích', slots: 1, need: 1, lines: true }, swatch: { vi: 'Ảnh + ô tròn cận', slots: 5, need: 1 }, slip: { vi: 'Phiếu giấy', slots: 1, need: 1, lines: true },
  arches: { vi: 'Ba ô vòm', slots: 3, need: 2 }, stamp: { vi: 'Dấu mộc đóng tay', slots: 1, need: 1 }, timeline: { vi: 'Trục thời gian dọc', slots: 3, need: 2, lines: true },
  garland: { vi: 'Dây treo ảnh', slots: 5, need: 3 },
};
export const BOARD_NAMES = Object.keys(BOARD_SCENES) as BoardScene[];
/** The twenty scenes each dress wears. */
export const BOARD_SETS: Record<ReelDress, BoardScene[]> = {
  craft: ['hero', 'bigTwo', 'grid6', 'proof', 'stack', 'steps', 'strip', 'loupe', 'notebook', 'torn', 'pinboard', 'ticket', 'bubble', 'top3', 'cross', 'pair', 'columns', 'callout', 'swatch', 'garland'],
  dish: ['hero', 'bigTwo', 'grid6', 'proof', 'stack', 'steps', 'strip', 'loupe', 'torn', 'pinboard', 'ticket', 'bubble', 'top3', 'cross', 'pair', 'columns', 'callout', 'slip', 'garland', 'postcard'],
  calm: ['hero', 'bigTwo', 'arches', 'proof', 'stack', 'steps', 'strip', 'loupe', 'notebook', 'torn', 'ticket', 'bubble', 'top3', 'postcard', 'pair', 'columns', 'callout', 'swatch', 'garland', 'grid6'],
  steps: ['hero', 'bigTwo', 'grid6', 'proof', 'timeline', 'steps', 'strip', 'loupe', 'notebook', 'torn', 'ticket', 'bubble', 'top3', 'cross', 'pair', 'columns', 'callout', 'garland', 'pinboard', 'stack'],
  print: ['hero', 'bigTwo', 'grid6', 'proof', 'stack', 'stamp', 'strip', 'loupe', 'torn', 'pinboard', 'ticket', 'bubble', 'top3', 'cross', 'postcard', 'pair', 'columns', 'slip', 'garland', 'notebook'],
};
export const BOARD_PAPERS: Record<ReelDress, string[]> = {
  craft: ['grid', 'dots', 'plain', 'stripe'], dish: ['kraft', 'gingham', 'lined', 'kraft'], calm: ['linen', 'plain', 'linen', 'dots'], steps: ['graph', 'plain', 'graph', 'dots'], print: ['news', 'kraft', 'lined', 'news'],
};

function seeded(seed: number): () => number { let a = (Math.floor(seed) * 7919 + 17) & 0x7fffffff; return () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; }; }

/**
 * Which scenes a board reel shows, in order, and which source sits in each slot. Only scenes its sources and its
 * words can fill are chosen (a six-picture grid is not made from one clip; a checklist is not made without lines);
 * no scene comes twice; seed 0 is the dress's first scenes in order.
 *
 * rt699 — with a `turn` (the shop's count of board reels, from the API) the scenes are not drawn by lot: the dress's
 * twenty are put in the shop's own order (the part of the seed that is the shop's) and walked four at a time from
 * the turn. So a shop's next board does not show the scenes of its last one, and all twenty come round before any
 * returns. Without a turn (an older reel) the seed picks as before. Pure.
 */
export function boardScenes(dress: unknown, n: number, seed = 0, lines = false, count = 4, turn?: number): { scene: BoardScene; srcs: number[] }[] {
  const d: ReelDress = isReelDress(dress) ? dress : 'steps'; const srcs = Math.max(1, Math.min(5, Math.floor(n) || 1));
  // rt703: with one or two sources a scene never shows the same picture twice — only scenes with no more windows than
  // there are sources are laid (one clip: the one-card scenes — a big print, a torn window, a ticket, a postcard…)
  const fits = (s: BoardScene) => BOARD_SCENES[s].need <= srcs && (lines || !BOARD_SCENES[s].lines) && (srcs >= 3 || BOARD_SCENES[s].slots <= srcs);
  const out: { scene: BoardScene; srcs: number[] }[] = []; const rnd = seeded(seed);
  let next = Math.floor(seed) > 0 ? Math.floor(rnd() * srcs) : 0;
  const lay = (scene: BoardScene) => { const slots = BOARD_SCENES[scene].slots; const list: number[] = []; for (let j = 0; j < slots; j += 1) list.push((next + j) % srcs); next = (next + Math.min(slots, srcs)) % srcs; out.push({ scene, srcs: list }); };
  if (Number.isInteger(turn) && Number(turn) >= 0) {
    // the shop's own order of the twenty: the seed is 1 + shop + turn × 101 (API reelSeed), so this part of it is the shop's and does not move with the turn
    const order = [...BOARD_SETS[d]]; const mix = seeded(((Math.max(1, Math.floor(seed)) - 1) % 101) + 1);
    for (let i = order.length - 1; i > 0; i -= 1) { const j = Math.floor(mix() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const L = order.length; const start = (Number(turn) * count) % L;
    for (let i = 0; i < count; i += 1) { const scene = order[(start + i) % L]; if (fits(scene)) lay(scene); }
    // a scene this post cannot fill is stood in for from half a round away — never from the neighbouring boards' own four
    for (let i = 0; i < L && out.length < count; i += 1) { const scene = order[(start + Math.floor(L / 2) + i) % L]; if (fits(scene) && !out.some((x) => x.scene === scene)) lay(scene); }
    return out;
  }
  const pool = BOARD_SETS[d].filter(fits);
  while (out.length < count && pool.length) lay(Math.floor(seed) > 0 ? pool.splice(Math.floor(rnd() * pool.length), 1)[0] : pool.shift()!);
  return out;
}

// ───────────────────────────── the materials of each dress ─────────────────────────────
interface Kit { card: 'polaroid' | 'print' | 'soft' | 'clean' | 'press'; tilt: number; paper: [string, string]; dark: string; stick: 'pill' | 'oval' | 'box' | 'stamp'; head: Face; hand: Face; small: Face; label: Face; num: Face; tape: string }
const KITS: Record<ReelDress, Kit> = {
  craft: { card: 'polaroid', tilt: 1, paper: ['#FBF3F1', '#EBCFD2'], dark: '#3A2230', stick: 'pill', head: handFont, hand: handFont, small: (px) => monoFont(px), label: (px) => bodyFont(px, 700), num: displayFont, tape: 'rgba(226,170,184,.82)' },
  dish: { card: 'print', tilt: 1.2, paper: ['#EAD9BC', '#B5361E'], dark: '#2A1A12', stick: 'pill', head: displayFont, hand: handFont, small: (px) => monoFont(px), label: displayFont, num: displayFont, tape: 'rgba(240,226,180,.88)' },
  calm: { card: 'soft', tilt: 0.35, paper: ['#EFE9DD', '#D5CBB8'], dark: '#2F3B33', stick: 'oval', head: (px) => fineFont(px, true), hand: (px) => fineFont(px, true), small: (px) => bodyFont(px), label: (px) => fineFont(px), num: (px) => fineFont(px), tape: 'rgba(200,210,190,.8)' },
  steps: { card: 'clean', tilt: 0.3, paper: ['#F3F8FC', '#BBD6EE'], dark: '#12304F', stick: 'box', head: (px) => bodyFont(px, 700), hand: (px) => bodyFont(px), small: (px) => bodyFont(px), label: (px) => bodyFont(px, 700), num: (px) => bodyFont(px, 700), tape: 'rgba(170,205,235,.85)' },
  print: { card: 'press', tilt: 0.9, paper: ['#EFE6D2', '#5A3A22'], dark: '#2B1D12', stick: 'stamp', head: (px) => softFont(px), hand: (px) => softFont(px, true), small: (px) => monoFont(px), label: (px) => monoFont(px), num: (px) => softFont(px), tape: 'rgba(190,170,130,.8)' },
};
const kitOf = (dress: unknown): Kit => KITS[isReelDress(dress) ? dress : 'steps'];
/** rt743: the hand the sheet being painted is made by (reel-hand.ts), or null for the dress's older look. Set at the head of each painter; painting is synchronous. */
let now: Hand | null = null; let shoutsNow = false;
/** The dress's cards and scenes in the trade's own colours and faces — `said` is every word on the sheet, so a face that lacks Vietnamese is not chosen for it. */
function handKit(K: Kit, hand: Hand, said: string): Kit {
  const h = viFace(hand.h, said, 'headline'); shoutsNow = CAPS.has(h); const n = viFace(hand.a, said, 'headline');
  return { ...K, card: K.card === 'soft' || K.card === 'clean' ? 'print' : K.card, tilt: Math.max(0.8, K.tilt), paper: [hand.page, K.paper[1]], dark: hand.ink, stick: 'box', head: FACE[h], hand: CAPS.has(n) ? K.hand : FACE[n], num: FACE[h], tape: hand.warm };
}
const saidOf = (w: { headline?: string; salon?: string; sub?: string } | null | undefined, lines: readonly string[] = []) => [w?.headline, w?.salon, w?.sub, ...lines].filter(Boolean).join(' ');

const cl = (x: number) => Math.max(0, Math.min(1, x));
const rad = (d: number) => (d * Math.PI) / 180;
const back = (x: number) => { const q = cl(x); if (q <= 0) return 0; const u = q - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; };
const out3 = (x: number) => 1 - (1 - cl(x)) ** 3;
const pr = (t: number, a: number, d: number) => cl((t - a) / d);
/** when the i-th thing of a scene lands */
const land = (t: number, i: number) => back(pr(t, 0.15 + i * 0.2, 0.45));
/** how far into its landing the opening scene starts (s) */
const OPENS_AT = 0.75;
/** a scene leaves in its last moments: 0 while it holds, 1 when gone */
export const boardLeave = (t: number, len: number) => pr(t, len - 0.22, 0.22);

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2)); ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q); ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
}
// a soft shadow when the reel is rendered; a flat one when it is recorded in real time (a blur on every card, sixty times a second, drops frames)
let rich = false;
function shade(ctx: Ctx, blur: number, dy: number, a: number) { if (rich) { ctx.shadowColor = `rgba(30,20,10,${a})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy; } }
function unshade(ctx: Ctx) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
function under(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) { if (!rich) { ctx.save(); ctx.fillStyle = 'rgba(30,20,10,.16)'; rr(ctx, x + 4, y + 10, w, h, r); ctx.fill(); ctx.restore(); } }
function pop(ctx: Ctx, cx: number, cy: number, k: number, deg: number, fn: () => void) {
  if (k <= 0) return; ctx.save(); ctx.translate(cx, cy); ctx.rotate(rad(deg + (1 - Math.min(1, k)) * 9)); ctx.scale(k, k); ctx.translate(-cx, -cy); fn(); ctx.restore();
}
function wrap(ctx: Ctx, str: string, maxW: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of str.split(/\s+/).filter(Boolean)) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}
/** Text that shrinks until it fits `maxW` × `lines`. Returns the height it took and the size it ended at. */
function put(ctx: Ctx, face: Face, text: string, size: number, colour: string, x: number, y: number, o: { align?: CanvasTextAlign; maxW?: number; lines?: number; lh?: number; alpha?: number; track?: number } = {}): { h: number; size: number } {
  let str = String(text ?? '').trim(); if (!str) return { h: 0, size }; if (now && shoutsNow && FACE_SHOUTS.has(face)) str = str.toLocaleUpperCase('vi');
  ctx.save(); let px = size; let rows: string[] = [str];
  for (;;) {
    ctx.font = face(px); (ctx as unknown as { letterSpacing: string }).letterSpacing = o.track ? `${o.track}px` : '0px';
    rows = o.maxW ? wrap(ctx, str, o.maxW) : [str]; const wide = Math.max(...rows.map((l) => ctx.measureText(l).width));
    if (px <= 20 || ((!o.maxW || wide <= o.maxW) && (!o.lines || rows.length <= o.lines))) break; px -= 2;
  }
  if (o.lines && rows.length > o.lines) rows = rows.slice(0, o.lines);
  ctx.fillStyle = colour; ctx.textAlign = o.align ?? 'left'; ctx.textBaseline = 'alphabetic'; if (o.alpha !== undefined) ctx.globalAlpha *= cl(o.alpha);
  const lh = px * (o.lh ?? 1.1); rows.forEach((l, i) => ctx.fillText(l, x, y + i * lh)); ctx.restore();
  return { h: rows.length * lh, size: px };
}

/** the faces that are all capitals (their small letters are missing or plain) */
const FACE_SHOUTS: ReadonlySet<Face> = new Set([...CAPS].map((f) => FACE[f]));
const GRADE = 'contrast(1.06) saturate(1.1)';
interface Shown { p: Pic | undefined; at: [number, number]; again: number }
/** A source inside a window, framed on the work in it (rt695); the second time a source is on one board it is looked at closer. */
function photo(ctx: Ctx, s: Shown, x: number, y: number, w: number, h: number, r: number, zoom: number) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip(); ctx.fillStyle = '#1b1917'; ctx.fillRect(x, y, w, h);
  const p = s.p;
  if (p && p.w && p.h) {
    const z = zoom * (1 + 0.42 * Math.min(2, s.again)); const fx = cl(s.at[0] + (s.again % 2 ? 0.02 : s.again ? -0.02 : 0)); const fy = cl(s.at[1] + (s.again > 1 ? 0.02 : 0));
    const c = coverRect(p.w, p.h, w, h, z, fx, fy);
    if (rich) ctx.filter = GRADE; ctx.drawImage(p.el, x + c.x, y + c.y, c.dw, c.dh); ctx.filter = 'none';
  }
  ctx.restore();
}
function tape(ctx: Ctx, cx: number, cy: number, w: number, deg: number, c: string) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(rad(deg)); if (now) { const p = tapePiece(Math.round(w), c, now.seed + Math.round(cx) % 7); ctx.drawImage(p, -p.width / 2, -p.height / 2); ctx.restore(); return; } ctx.fillStyle = c; ctx.fillRect(-w / 2, -20, w, 40); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(-w / 2, -20, w, 8); ctx.restore(); }
function pin(ctx: Ctx, cx: number, cy: number, c: string) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(cx + 2, cy + 5, 17, 0, 7); ctx.fill(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx - 5, cy - 6, 5, 0, 7); ctx.fill(); ctx.restore(); }
function peg(ctx: Ctx, cx: number, cy: number) { ctx.save(); ctx.fillStyle = '#C9A46A'; rr(ctx, cx - 13, cy - 34, 26, 68, 6); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(cx - 13, cy - 4, 26, 5); ctx.restore(); }

interface CardOpts { style?: Kit['card']; cap?: boolean; tape?: 1 | 2; pin?: boolean; peg?: boolean; zoom?: number }
/** the margins of a card in a style: side, bottom, corner, paper */
function frameOf(st: Kit['card'], w: number, cap: boolean): { m: number; mb: number; r: number; bg: string } {
  if (st === 'polaroid') return { m: w * 0.05, mb: cap ? Math.max(w * 0.2, 96) : w * 0.12, r: 0, bg: '#FFFFFF' };
  if (st === 'soft') return { m: w * 0.03, mb: cap ? Math.max(w * 0.18, 90) : w * 0.03, r: 38, bg: '#FBF7F0' };
  if (st === 'clean') { const m = Math.max(12, w * 0.026); return { m, mb: cap ? Math.max(w * 0.18, 90) : m, r: 30, bg: '#FFFFFF' }; }
  if (st === 'press') return { m: w * 0.045, mb: cap ? Math.max(w * 0.18, 90) : w * 0.045, r: 0, bg: '#F3ECD9' };
  return { m: w * 0.035, mb: cap ? Math.max(w * 0.18, 90) : w * 0.035, r: 0, bg: '#FFFFFF' };
}
function card(ctx: Ctx, K: Kit, pal: Pal, s: Shown, x: number, y: number, w: number, h: number, deg: number, k: number, t: number, o: CardOpts = {}) {
  const st = o.style ?? K.card;
  pop(ctx, x + w / 2, y + h / 2, k, deg * K.tilt, () => {
    const f = frameOf(st, w, !!o.cap);
    if (now) handSlab(ctx, now, x, y, w, h, st === 'press' ? '#F6EEDA' : '#FFFDF7', 'cut', Math.round(x) % 9); else {
    under(ctx, x, y, w, h, f.r); ctx.save(); shade(ctx, st === 'soft' ? 46 : 30, st === 'soft' ? 18 : 12, st === 'soft' ? 0.2 : 0.3); ctx.fillStyle = f.bg; rr(ctx, x, y, w, h, f.r); ctx.fill(); unshade(ctx);
    if (st === 'clean') { ctx.strokeStyle = pal.accent; ctx.lineWidth = 5; rr(ctx, x, y, w, h, f.r); ctx.stroke(); }
    ctx.restore(); }
    photo(ctx, s, x + f.m, y + f.m, w - 2 * f.m, h - f.m - f.mb, now ? 0 : f.r * 0.7, (o.zoom ?? 1) + t * 0.012);
    if (o.tape) tape(ctx, x + w * (o.tape === 2 ? 0.78 : 0.24), y + 4, Math.min(200, w * 0.36), o.tape === 2 ? 7 : -8, K.tape);
    if (o.pin) pin(ctx, x + w / 2, y + 26, pal.accent); if (o.peg) peg(ctx, x + w / 2, y + 6);
  });
}
/** where a card's caption is written (the strip under its picture), in the card's own turn */
function caption(ctx: Ctx, K: Kit, text: string, x: number, y: number, w: number, h: number, deg: number, k: number, style?: Kit['card']) {
  if (!text) return; const f = frameOf(style ?? K.card, w, true);
  pop(ctx, x + w / 2, y + h / 2, k, deg * K.tilt, () => { put(ctx, K.hand, text, Math.min(64, f.mb * 0.56), K.dark, x + w / 2, y + h - f.mb * 0.3, { align: 'center', maxW: w - 2 * f.m - 20, lines: 1 }); });
}
/** A label stuck on the board, centred at cx, cy — in the shop's colour and the dress's shape. */
function sticker(ctx: Ctx, K: Kit, pal: Pal, text: string, cx: number, cy: number, o: { k?: number; size?: number; deg?: number; maxW?: number } = {}) {
  const str = String(text ?? '').trim(); const k = o.k ?? 1; if (!str || k <= 0) return;
  if (now) { handStrip(ctx, now, str, cx, cy, { k, size: o.size ?? 58, deg: (o.deg ?? -3) * K.tilt, maxW: o.maxW ?? 780 }); return; }
  let size = o.size ?? 58; ctx.save(); ctx.font = K.label(size); let tw = ctx.measureText(str).width; const mw = o.maxW ?? 780;
  if (tw > mw) { size = Math.max(22, Math.floor((size * mw) / tw)); ctx.font = K.label(size); tw = ctx.measureText(str).width; } ctx.restore();
  const padX = size * 0.62; const w = tw + 2 * padX; const h = size * 1.62; const x = cx - w / 2; const y = cy - h / 2;
  const solid = K.stick === 'pill'; const bg = solid ? pal.accent : K.stick === 'stamp' ? K.paper[0] : '#FFFDF8'; const fg = solid ? pal.onAccent : pal.accentDeep; const edge = solid ? '#FFFFFF' : pal.accent;
  pop(ctx, cx, cy, k, (o.deg ?? -3) * K.tilt, () => {
    under(ctx, x, y, w, h, K.stick === 'stamp' ? 0 : h); ctx.save(); shade(ctx, 18, 8, 0.3);
    if (K.stick === 'pill') { ctx.fillStyle = edge; rr(ctx, x - 9, y - 9, w + 18, h + 18, h); ctx.fill(); unshade(ctx); ctx.fillStyle = bg; rr(ctx, x, y, w, h, h); ctx.fill(); }
    else if (K.stick === 'oval') { ctx.fillStyle = bg; rr(ctx, x, y, w, h, h); ctx.fill(); unshade(ctx); ctx.strokeStyle = edge; ctx.lineWidth = 3; rr(ctx, x + 7, y + 7, w - 14, h - 14, h); ctx.stroke(); }
    else if (K.stick === 'box') { ctx.fillStyle = bg; rr(ctx, x, y, w, h, 18); ctx.fill(); unshade(ctx); ctx.strokeStyle = edge; ctx.lineWidth = 5; rr(ctx, x, y, w, h, 18); ctx.stroke(); }
    else { unshade(ctx); ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); ctx.strokeStyle = edge; ctx.lineWidth = 5; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 2; ctx.strokeRect(x + 9, y + 9, w - 18, h - 18); }
    ctx.restore(); ctx.save(); ctx.font = K.label(size); ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(str, cx, cy + size * 0.36); ctx.restore();
  });
}
function badge(ctx: Ctx, K: Kit, pal: Pal, text: string, cx: number, cy: number, r: number, k: number) {
  if (now) { handNumber(ctx, now, text, cx, cy, r, k); return; }
  pop(ctx, cx, cy, k, -6 * K.tilt, () => {
    ctx.save(); ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, 7); ctx.stroke();
    ctx.font = K.num(Math.round(r * 1.1)); ctx.fillStyle = pal.onAccent; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, cx, cy + r * 0.4); ctx.restore();
  });
}
function doodle(ctx: Ctx, kind: 'arrow' | 'under' | 'dash' | 'spark' | 'check', x1: number, y1: number, x2: number, y2: number, colour: string, p: number, lw = 8) {
  if (p <= 0) return; ctx.save(); ctx.strokeStyle = colour; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  if (kind === 'under') { const n = 20; const m = Math.round(n * cl(p)); for (let i = 0; i <= m; i += 1) { const u = i / n; ctx.lineTo(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u + Math.sin(u * 9) * 6); } }
  else if (kind === 'dash') { ctx.setLineDash([4, 22]); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x2 - x1) * cl(p), y1 + (y2 - y1) * cl(p)); }
  else if (kind === 'spark') { const s = x2 * cl(p); for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const q = a === 0 || a === Math.PI / 2 ? 1 : 0.55; ctx.moveTo(x1 - Math.cos(a) * s * q, y1 - Math.sin(a) * s * q); ctx.lineTo(x1 + Math.cos(a) * s * q, y1 + Math.sin(a) * s * q); } }
  else if (kind === 'check') { ctx.moveTo(x1, y1); ctx.lineTo(x1 + 14, y1 + 16); if (p > 0.5) ctx.lineTo(x1 + 42, y1 - 18); }
  else { const mx = (x1 + x2) / 2 + (y2 - y1) * 0.25; const my = (y1 + y2) / 2 - (x2 - x1) * 0.25; const n = 24; const m = Math.round(n * cl(p)); let lx = x1; let ly = y1; let px = x1; let py = y1;
    for (let i = 0; i <= m; i += 1) { const u = i / n; px = lx; py = ly; lx = (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * mx + u * u * x2; ly = (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * my + u * u * y2; ctx.lineTo(lx, ly); }
    if (p >= 1) { const a = Math.atan2(ly - py, lx - px); ctx.moveTo(lx - 34 * Math.cos(a - 0.5), ly - 34 * Math.sin(a - 0.5)); ctx.lineTo(lx, ly); ctx.lineTo(lx - 34 * Math.cos(a + 0.5), ly - 34 * Math.sin(a + 0.5)); } }
  ctx.stroke(); ctx.restore();
}
function jag(ctx: Ctx, y: number, dir: number, colour: string, seed: number) {
  const r = seeded(seed); ctx.save(); ctx.fillStyle = 'rgba(30,20,10,.18)'; ctx.beginPath(); ctx.moveTo(0, y - dir * 90); const ys: number[] = []; for (let i = 0; i <= 36; i += 1) ys.push(y + (r() - 0.5) * 26);
  ys.forEach((v, i) => ctx.lineTo((1080 * i) / 36, v + dir * 8)); ctx.lineTo(1080, y - dir * 90); ctx.closePath(); ctx.fill();
  ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(0, y - dir * 90); ys.forEach((v, i) => ctx.lineTo((1080 * i) / 36, v)); ctx.lineTo(1080, y - dir * 90); ctx.closePath(); ctx.fill(); ctx.restore();
}

/** The sheet the whole reel is laid on. */
function paper(ctx: Ctx, K: Kit, kind: string) { if (now) handSheet(ctx, now, kind, (c) => ground(c, K, kind)); else ground(ctx, K, kind); }
/** a slab of paper under words: cut by hand, or the dress's own plain one */
function slab(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, c: string, s: [number, number, number], how: 'cut' | 'torn' = 'cut') {
  if (now) { handSlab(ctx, now, x, y, w, h, c, how); return; }
  under(ctx, x, y, w, h, r); ctx.save(); shade(ctx, s[0], s[1], s[2]); ctx.fillStyle = c; rr(ctx, x, y, w, h, r); ctx.fill(); unshade(ctx); ctx.restore();
}
function ground(ctx: Ctx, K: Kit, kind: string) {
  const [a, b] = K.paper; ctx.fillStyle = a; ctx.fillRect(0, 0, 1080, 1920); ctx.save();
  if (kind === 'grid' || kind === 'graph') {
    const s = kind === 'graph' ? 54 : 108; ctx.strokeStyle = b; ctx.lineWidth = kind === 'graph' ? 1.5 : 3; ctx.globalAlpha = kind === 'graph' ? 0.55 : 0.7; ctx.beginPath();
    for (let x = s / 2; x < 1080; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, 1920); } for (let y = s / 2; y < 1920; y += s) { ctx.moveTo(0, y); ctx.lineTo(1080, y); } ctx.stroke();
    if (kind === 'graph') { ctx.lineWidth = 3; ctx.globalAlpha = 0.6; ctx.beginPath(); for (let x = 27; x < 1080; x += 270) { ctx.moveTo(x, 0); ctx.lineTo(x, 1920); } for (let y = 27; y < 1920; y += 270) { ctx.moveTo(0, y); ctx.lineTo(1080, y); } ctx.stroke(); }
  } else if (kind === 'dots') { ctx.fillStyle = b; ctx.globalAlpha = 0.8; for (let y = 40; y < 1920; y += 64) for (let x = 40 + (Math.floor(y / 64) % 2) * 32; x < 1080; x += 64) ctx.fillRect(x - 4, y - 4, 8, 8); }
  else if (kind === 'lined') { ctx.strokeStyle = b; ctx.lineWidth = 3; ctx.globalAlpha = 0.5; ctx.beginPath(); for (let y = 120; y < 1920; y += 78) { ctx.moveTo(0, y); ctx.lineTo(1080, y); } ctx.stroke(); ctx.strokeStyle = '#D9584A'; ctx.beginPath(); ctx.moveTo(74, 0); ctx.lineTo(74, 1920); ctx.stroke(); }
  else if (kind === 'gingham') { ctx.fillStyle = b; ctx.globalAlpha = 0.16; for (let x = 0; x < 1080; x += 180) ctx.fillRect(x, 0, 90, 1920); for (let y = 0; y < 1920; y += 180) ctx.fillRect(0, y, 1080, 90); }
  else if (kind === 'stripe') { ctx.fillStyle = b; ctx.globalAlpha = 0.22; for (let x = 0; x < 1080; x += 120) ctx.fillRect(x, 0, 60, 1920); }
  else if (kind === 'news') { ctx.fillStyle = b; ctx.globalAlpha = 0.1; for (let c = 0; c < 3; c += 1) for (let y = 250; y < 1920; y += 26) ctx.fillRect(70 + c * 330, y, 280 - ((y * 7 + c * 31) % 90), 8); }
  else if (kind === 'linen') { ctx.fillStyle = b; ctx.globalAlpha = 0.22; for (let y = 9; y < 1920; y += 18) ctx.fillRect(0, y, 1080, 1.5); for (let x = 9; x < 1080; x += 18) ctx.fillRect(x, 0, 1.5, 1920); }
  ctx.restore();
  // the light falls off toward the top and bottom, as on a desk that was filmed
  const g = ctx.createLinearGradient(0, 0, 0, 1920); g.addColorStop(0, 'rgba(0,0,0,.10)'); g.addColorStop(0.12, 'rgba(0,0,0,0)'); g.addColorStop(0.86, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.14)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
}

// ───────────────────────────── where the cards of each scene lie ─────────────────────────────
type Box = [x: number, y: number, w: number, h: number, deg: number];
const NO: Kit['card'] | undefined = undefined;
/** every scene's cards, in slot order: box, the order it lands in, and how it is dressed */
function cardsOf(scene: BoardScene, K: Kit): { b: Box; i: number; o?: CardOpts }[] {
  const flat: Kit['card'] | undefined = K.card === 'polaroid' ? 'print' : NO;
  switch (scene) {
    case 'hero': return [{ b: [140, 340, 800, 930, -3], i: 0, o: { tape: 1 } }];
    case 'bigTwo': return [{ b: [46, 340, 520, 960, -2], i: 0 }, { b: [590, 330, 450, 490, 3], i: 1 }, { b: [580, 850, 460, 500, -2], i: 2, o: { tape: 2 } }];
    case 'grid6': return [0, 1, 2, 3, 4, 5].map((n) => ({ b: [[52, 548][n % 2], 336 + Math.floor(n / 2) * 344, 480, 326, n % 2 ? 1.2 : -1.2] as Box, i: n * 0.6, o: { style: flat } }));
    case 'proof': return [{ b: [60, 340, 960, 620, 2], i: 0, o: { style: flat } }];
    case 'stack': return [{ b: [190, 360, 700, 860, -2], i: 2, o: { style: 'polaroid', cap: true, tape: 1 } }, { b: [232, 350, 700, 860, 6], i: 1, o: { style: 'polaroid', cap: true } }, { b: [150, 372, 700, 860, -9], i: 0, o: { style: 'polaroid', cap: true } }];
    case 'steps': return [{ b: [56, 340, 430, 440, -3], i: 0, o: { style: flat } }, { b: [325, 660, 430, 440, 2], i: 1, o: { style: flat } }, { b: [594, 980, 430, 440, -2], i: 2, o: { style: flat } }];
    case 'loupe': return [{ b: [80, 340, 740, 900, -2], i: 0 }];
    case 'notebook': return [{ b: [570, 372, 380, 440, 5], i: 1.5, o: { style: 'polaroid', tape: 1 } }];
    case 'pinboard': return [{ b: [70, 340, 440, 520, -4], i: 0, o: { pin: true } }, { b: [556, 372, 450, 470, 3], i: 1, o: { pin: true } }, { b: [104, 880, 430, 480, 2], i: 2, o: { pin: true } }, { b: [540, 860, 460, 520, -3], i: 3, o: { pin: true } }];
    case 'ticket': return [{ b: [170, 340, 740, 620, 2], i: 0, o: { tape: 1 } }];
    case 'bubble': return [{ b: [170, 680, 620, 520, -2], i: 2 }];
    case 'top3': return [{ b: [250, 340, 580, 560, -2], i: 0, o: { cap: true } }, { b: [56, 930, 470, 440, 2], i: 1, o: { cap: true } }, { b: [554, 950, 470, 440, -2], i: 2, o: { cap: true } }];
    case 'cross': return [{ b: [46, 340, 600, 620, -3], i: 0 }, { b: [434, 810, 600, 580, 3], i: 1 }];
    case 'pair': return [{ b: [50, 340, 950, 480, 2], i: 0, o: { style: flat } }, { b: [80, 860, 950, 480, -2], i: 1.5, o: { style: flat } }];
    case 'columns': return [56, 392, 728].map((x, n) => ({ b: [x, 430 + (n === 1 ? -40 : 0), 300, 900, n === 1 ? 1 : -1.5] as Box, i: n, o: { cap: true } }));
    case 'callout': return [{ b: [200, 420, 680, 800, -1], i: 0 }];
    case 'swatch': return [{ b: [120, 340, 840, 720, -2], i: 0, o: { tape: 1 } }];
    case 'slip': return [{ b: [596, 560, 440, 560, 4], i: 2, o: { tape: 2 } }];
    case 'stamp': return [{ b: [130, 340, 780, 860, -3], i: 0, o: { tape: 1 } }];
    case 'timeline': return [0, 1, 2].map((n) => ({ b: [240, 390 + n * 310, 330, 270, 0] as Box, i: n * 1.2 + 0.5 }));
    case 'garland': return [{ b: [56, 400, 310, 420, -4], i: 0 }, { b: [386, 424, 310, 420, 2], i: 1 }, { b: [716, 404, 310, 420, -3], i: 2 }, { b: [180, 916, 340, 450, 3], i: 3 }, { b: [560, 920, 340, 450, -3], i: 4 }].map((c) => ({ ...c, b: c.b as Box, o: { style: 'polaroid' as const, cap: true, peg: true } }));
    default: return []; // strip, torn, postcard, arches draw their own windows
  }
}

/** Turn the kit's rich mode on for a render (soft shadows, a grade on every picture). */
export function boardRich(on: boolean) { rich = on; }

export interface BoardShot { scene: BoardScene; srcs: number[]; len: number; paper: number; lean: number; /** the reel's last scene stays on the sheet: the booking ticket of the end card lands on it */ stay?: boolean; /** rt709: the reel opens on this scene: its first things are already on the sheet, so the first frame (the cover every channel shows) is never bare paper */ opens?: boolean }

/**
 * The sheet and the pictures on it at moment `t` of a scene — no words (paintBoardWords sets them, after the grain).
 */
export function paintBoard(ctx: Ctx, W: number, H: number, shot: BoardShot, t: number, pics: (Pic | undefined)[], pal: Pal, dress: unknown, foci?: readonly (readonly [number, number] | null | undefined)[], by?: { headline?: string; salon?: string; trade?: unknown; occasion?: unknown; lang?: string } | null) {
  const d: ReelDress = isReelDress(dress) ? dress : 'steps'; now = onPaper(handOf(by, pal), shot.paper); const K = now ? handKit(kitOf(d), now, saidOf(by)) : kitOf(d); const papers = BOARD_PAPERS[d];
  ctx.save(); ctx.scale(W / 1080, H / 1920);
  paper(ctx, K, papers[((shot.paper % papers.length) + papers.length) % papers.length]);
  const gone = shot.stay ? 0 : boardLeave(t, shot.len); ctx.globalAlpha = 1 - gone; ctx.translate(0, -60 * gone * gone);
  if (shot.opens) t += OPENS_AT; // eslint-disable-line no-param-reassign
  const seen = new Map<number, number>();
  const shown: Shown[] = shot.srcs.map((src) => { const again = seen.get(src) ?? 0; seen.set(src, again + 1); const f = foci?.[src]; const at: [number, number] = f && Number.isFinite(f[0]) && Number.isFinite(f[1]) ? [cl(f[0]), cl(f[1])] : [0.5, 0.5]; return { p: pics[src], at, again }; });
  const S = (j: number): Shown => shown[j % Math.max(1, shown.length)] ?? { p: undefined, at: [0.5, 0.5], again: 0 };
  const e = (i: number) => land(t, i); const lean = shot.lean < 0 ? -1 : 1; const scene = shot.scene;

  if (scene === 'strip') {
    const k = out3(pr(t, 0.3, 0.6)); ctx.save(); ctx.translate(540, 1010); ctx.rotate(rad(-2.5 * K.tilt * lean)); ctx.translate(-540 + (1 - k) * 1200, -1010);
    ctx.fillStyle = K.dark; ctx.fillRect(-200, 800, 1500, 420); ctx.fillStyle = K.paper[0];
    for (let x = -180; x < 1300; x += 58) { ctx.fillRect(x - ((t * 46) % 58), 812, 30, 20); ctx.fillRect(x - ((t * 46) % 58), 1188, 30, 20); }
    for (let i = 0; i < 5; i += 1) photo(ctx, S(i), -140 + i * 352 - t * 46, 846, 336, 328, 6, 1 + t * 0.01);
    ctx.restore();
  } else if (scene === 'torn') {
    const k = out3(pr(t, 0.2, 0.7)); const top = 880 - 340 * k; const bot = 880 + 400 * k;
    if (k > 0) { photo(ctx, S(0), 0, top - 10, 1080, bot - top + 20, 0, 1.05 + t * 0.012); jag(ctx, top, 1, K.paper[0], 4); jag(ctx, bot, -1, K.paper[0], 9); tape(ctx, 820, bot + 6, 220, -6, K.tape); }
  } else if (scene === 'postcard') {
    pop(ctx, 540, 830, e(0), -2 * K.tilt * lean, () => { slab(ctx, 70, 400, 940, 860, 0, '#FBF6EA', [30, 12, 0.28]); photo(ctx, S(0), 110, 440, 860, 500, 0, 1 + t * 0.01);
      ctx.save(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 3; i += 1) { ctx.moveTo(640, 1060 + i * 62); ctx.lineTo(960, 1060 + i * 62); } ctx.moveTo(610, 990); ctx.lineTo(610, 1220); ctx.stroke(); ctx.restore(); });
  } else if (scene === 'arches') {
    ([[70, 560, 280, 700], [380, 430, 320, 830], [730, 560, 280, 700]] as const).forEach(([x, y, w, h], i) => {
      pop(ctx, x + w / 2, y + h / 2, e(i), 0, () => {
        const arch = (m: number) => { ctx.beginPath(); ctx.moveTo(x + m, y + h - m); ctx.lineTo(x + m, y + w / 2); ctx.arc(x + w / 2, y + w / 2, w / 2 - m, Math.PI, 0); ctx.lineTo(x + w - m, y + h - m); ctx.closePath(); };
        ctx.save(); shade(ctx, 40, 16, 0.22); ctx.fillStyle = '#FBF7F0'; arch(0); ctx.fill(); unshade(ctx); arch(12); ctx.clip(); photo(ctx, S(i), x, y, w, h, 0, 1.02 + t * 0.01); ctx.restore();
      });
    });
  } else {
    if (scene === 'steps') doodle(ctx, 'dash', 280, 560, 810, 1200, pal.accent, pr(t, 0.3, 1.2), 7);
    if (scene === 'garland') { ctx.save(); ctx.strokeStyle = K.dark; ctx.lineWidth = 5; for (const [y0, sag] of [[380, 70], [900, 60]]) { ctx.beginPath(); ctx.moveTo(-10, y0); ctx.quadraticCurveTo(540, y0 + sag, 1090, y0 + 10); ctx.stroke(); } ctx.restore(); }
    if (scene === 'timeline') { ctx.save(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(150, 440); ctx.lineTo(150, 440 + 900 * out3(pr(t, 0.1, 1.4))); ctx.stroke(); ctx.restore(); }
    if (scene === 'notebook') pop(ctx, 540, 860, e(0), -1.5 * K.tilt * lean, () => { slab(ctx, 90, 340, 900, 1040, 0, '#FFFEF8', [30, 12, 0.25]); ctx.save(); ctx.strokeStyle = '#C9D8E6'; ctx.lineWidth = 3; ctx.beginPath(); for (let y = 560; y < 1340; y += 120) { ctx.moveTo(90, y + 36); ctx.lineTo(990, y + 36); } ctx.stroke(); ctx.fillStyle = K.paper[0]; for (let y = 420; y < 1340; y += 150) { ctx.beginPath(); ctx.arc(136, y, 17, 0, 7); ctx.fill(); } ctx.restore(); });
    if (scene === 'slip') pop(ctx, 320, 860, e(0), -2 * K.tilt * lean, () => { const x = 70; const y = 340; const w = 500; const h = 1040; under(ctx, x, y, w, h, 0); ctx.save(); shade(ctx, 26, 10, 0.28); ctx.fillStyle = '#FFFEF7'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); for (let i = 18; i >= 0; i -= 1) ctx.lineTo(x + (w * i) / 18, y + h + (i % 2 ? 18 : 0)); ctx.closePath(); ctx.fill(); unshade(ctx); ctx.restore(); });
    const cards = cardsOf(scene, K);
    // (a stack is laid from the bottom up: its last slot lands first and lies underneath)
    const order = scene === 'stack' ? [2, 1, 0] : cards.map((_, n) => n);
    for (const n of order) { const c = cards[n]; if (!c) continue; const [x, y, w, h, deg] = c.b; card(ctx, K, pal, S(n), x, y, w, h, deg * lean, e(c.i), t, c.o); }
    if (scene === 'hero') { doodle(ctx, 'spark', 905, 400, 44, 0, pal.accent, pr(t, 0.9, 0.3), 7); doodle(ctx, 'spark', 150, 1190, 34, 0, pal.accent, pr(t, 1.1, 0.3), 7); }
    if (scene === 'pair') doodle(ctx, 'arrow', 930, 700, 900, 900, pal.accent, pr(t, 1, 0.5), 9);
    if (scene === 'loupe') {
      doodle(ctx, 'dash', 470, 780, 640, 960, pal.accent, pr(t, 0.5, 0.5), 7);
      pop(ctx, 790, 1090, e(2), 0, () => { ctx.save(); shade(ctx, 30, 12, 0.35); ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(790, 1090, 232, 0, 7); ctx.fill(); unshade(ctx); ctx.beginPath(); ctx.arc(790, 1090, 214, 0, 7); ctx.clip(); photo(ctx, S(0), 576, 876, 428, 428, 0, 2.4 + t * 0.01); ctx.restore(); ctx.save(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(790, 1090, 224, 0, 7); ctx.stroke(); ctx.restore(); });
    }
    if (scene === 'swatch') for (let i = 0; i < 4; i += 1) { const x = 190 + i * 234; const y = 1210; pop(ctx, x, y, e(2 + i * 0.5), 0, () => { ctx.save(); shade(ctx, 12, 6, 0.3); ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x, y, 104, 0, 7); ctx.fill(); unshade(ctx); ctx.beginPath(); ctx.arc(x, y, 92, 0, 7); ctx.clip(); photo(ctx, S(i + 1), x - 92, y - 92, 184, 184, 0, 1.6 + t * 0.01); ctx.restore(); }); }
    if (scene === 'steps' || scene === 'top3') cards.forEach((c, n) => badge(ctx, K, pal, String(n + 1), c.b[0] + 34, c.b[1] + 34, scene === 'top3' && n === 0 ? 56 : 46, e(c.i + 0.8)));
    if (scene === 'timeline') [0, 1, 2].forEach((n) => badge(ctx, K, pal, String(n + 1), 150, 520 + n * 310, 50, e(n * 1.2)));
    if (scene === 'stamp' && !now) {
      const a = pr(t, 1, 0.18); if (a > 0) { ctx.save(); ctx.translate(770, 1130); ctx.rotate(rad(12)); const s = 1.7 - 0.7 * out3(a); ctx.scale(s, s); ctx.globalAlpha *= 0.9 * a; ctx.strokeStyle = pal.accent; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, 196, 0, 7); ctx.stroke(); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 176, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 112, 0, 7); ctx.stroke(); ctx.restore(); }
    }
  }
  ctx.restore();
}

export interface BoardWords { headline: string; sub: string; salon: string; link: string; tag?: string; proof?: string; /** rt699: the occasion the post is for (the sheet's seal names the day) and the shop's language */ occasion?: string; lang?: string }

/**
 * The words of a scene at moment `t`: the shop's name and seal, the link, and this scene's own labels. Every word is
 * the post's; a word the post does not have is simply not drawn.
 */
export function paintBoardWords(ctx: Ctx, W: number, H: number, shot: BoardShot, t: number, w: BoardWords, lines: readonly string[], pal: Pal, dress: unknown) {
  const d: ReelDress = isReelDress(dress) ? dress : 'steps';
  const L = lines.map((s) => String(s ?? '').trim()).filter(Boolean); now = onPaper(handOf(w, pal), shot.paper); const hand = now; const K = hand ? handKit(kitOf(d), hand, saidOf(w, L)) : kitOf(d); const cta = w.sub ? `${w.sub} →` : ''; const short = (w.tag ?? '').trim() || w.headline; const lean = shot.lean < 0 ? -1 : 1; const scene = shot.scene;
  ctx.save(); ctx.scale(W / 1080, H / 1920);
  // who it is (kept on every scene) and where to book
  if (hand) { ctx.save(); ctx.translate(0, -26); handTag(ctx, 1080, hand, w.salon); ctx.restore(); } else put(ctx, K.small, w.salon.toUpperCase(), 30, pal.accentDeep, 92, 290, { track: 3, maxW: 620, lines: 1 });
  // rt699: a post made for an occasion carries the day's own seal (the same words and colours its photo posts wear) in place of the monogram
  if (hand && scene === 'stamp') { /* the stamp is the scene: it comes down on the print below */ }
  else if (hand) { const [small, big] = isOccasion(w.occasion) ? sealWords(w.occasion, w.headline, w.lang) : ['', '']; handMark(ctx, hand, w.salon, big ? { small, big } : null); }
  else if (isOccasion(w.occasion)) { const look = OCCASION_LOOK[w.occasion]; const [small, bigWord] = sealWords(w.occasion, w.headline, w.lang);
    ctx.save(); ctx.translate(880, 318); ctx.rotate(rad(-8 * Math.max(0.5, K.tilt))); ctx.fillStyle = look.seal; ctx.beginPath(); ctx.arc(0, 0, 104, 0, 7); ctx.fill(); ctx.strokeStyle = look.sealInk; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 92, 0, 7); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.translate(880, 318); ctx.rotate(rad(-8 * Math.max(0.5, K.tilt))); put(ctx, (px) => softFont(px, true), small, 34, look.sealInk, 0, -12, { align: 'center', maxW: 160, lines: 1 }); put(ctx, displayFont, bigWord, 40, look.sealInk, 0, 34, { align: 'center', maxW: 160, lines: 1 }); ctx.restore();
  } else
  { ctx.save(); ctx.translate(912, 296); ctx.rotate(rad(-8 * K.tilt)); ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(0, 0, 66, 0, 7); ctx.fill(); ctx.strokeStyle = pal.onAccent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 57, 0, 7); ctx.stroke(); ctx.fillStyle = pal.onAccent; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = K.head(64); ctx.fillText(Array.from(w.salon.trim())[0]?.toUpperCase() ?? '', 0, 22); ctx.restore(); }
  put(ctx, K.small, w.link, 26, pal.accentDeep, 92, 1436, { track: 1, alpha: 0.85, maxW: 760, lines: 1 });
  const gone = shot.stay ? 0 : boardLeave(t, shot.len); ctx.globalAlpha = 1 - gone; ctx.translate(0, -60 * gone * gone);
  if (shot.opens) t += OPENS_AT; // eslint-disable-line no-param-reassign
  const e = (i: number) => land(t, i); const st = (text: string, cx: number, cy: number, o: { k?: number; size?: number; deg?: number; maxW?: number }) => sticker(ctx, K, pal, text, cx, cy, { ...o, deg: (o.deg ?? -3) * lean });
  const big = d === 'dish' ? 0.88 : 1; const cards = cardsOf(scene, K);
  const caps = (from = 0) => cards.forEach((c, n) => { if (c.o?.cap && L[n + from]) caption(ctx, K, L[n + from], c.b[0], c.b[1], c.b[2], c.b[3], c.b[4] * lean, e(c.i), c.o.style); });

  switch (scene) {
    case 'hero': if (hand) { st(w.headline, 520, 1236, { k: e(2), size: 74, deg: -2, maxW: 780 }); st(cta, 560, 1394, { k: e(3.4), size: 46, deg: 2, maxW: 640 }); break; } st(w.headline, 540, 1280, { k: e(2), size: 72, deg: 2, maxW: 820 }); put(ctx, K.hand, cta, 52, K.dark, 540, 1396, { align: 'center', maxW: 800, lines: 1, alpha: pr(t, 1.2, 0.4) }); break;
    case 'bigTwo': st(short, 300, 1290, { k: e(3.5), size: 54, deg: -4, maxW: 500 }); break;
    case 'grid6': if (L.length) cards.forEach((c, n) => { if (L[n]) st(L[n], c.b[0] + 190, c.b[1] + 300, { k: e(c.i + 1.2), size: 40, deg: n % 2 ? 2 : -2, maxW: 380 }); }); else st(short, 540, 850, { k: e(4.5), size: 56, deg: -4, maxW: 760 }); break;
    case 'proof': {
      st(short, 300, 372, { k: e(1.5), size: 56, deg: -4, maxW: 480 });
      pop(ctx, 525, 1185, e(3), -2 * K.tilt * lean, () => { slab(ctx, 110, 1010, 830, 350, K.card === 'print' || K.card === 'press' ? 8 : 26, '#FFFFFF', [26, 10, 0.25], 'torn'); ctx.save(); ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(180, 1086, 36, 0, 7); ctx.fill(); ctx.restore();
        put(ctx, (px) => bodyFont(px, 700), w.salon, 32, '#333333', 236, 1098, { maxW: 660, lines: 1 });
        // the shop's own rating line when it has one; otherwise what the post says
        if (hand && !w.proof?.trim()) handHead(ctx, hand, w.headline, 150, 1130, 740, 196, 130, 1, { ground: '#FFFFFF' }); else put(ctx, K.head, w.proof?.trim() || w.headline, w.proof ? 64 : 56, '#222222', 158, 1206, { maxW: 734, lines: 2, lh: 1.16 }); });
      break; }
    case 'stack': caption(ctx, K, short, 190, 360, 700, 860, -2 * lean, e(2), 'polaroid'); st(cta, 540, 1330, { k: e(3.5), size: 58, deg: 2 }); break;
    case 'steps': if (L.length) ([[770, 540], [180, 960], [320, 1290]] as const).forEach(([x, y], n) => { if (L[n]) st(L[n], x, y, { k: e(n + 1.3), size: 50, deg: n % 2 ? 3 : -3, maxW: n === 2 ? 480 : 320 }); }); else st(short, 300, 1290, { k: e(3.5), size: 52, deg: -3, maxW: 500 }); break;
    case 'strip': { if (hand) { handHead(ctx, hand, w.headline, 80, 400, 800, 330, 210, pr(t, 0.1, 0.4), { mark: 'under' }); st(cta, 360, 1340, { k: e(4), size: 56 }); break; } const r = put(ctx, K.head, w.headline, Math.round(104 * big), K.dark, 96, 440, { maxW: 800, lines: 3, lh: 1.06, alpha: pr(t, 0.1, 0.4) }); doodle(ctx, 'under', 96, 440 + r.h - r.size * 0.7, 560, 440 + r.h - r.size * 0.7, pal.accent, pr(t, 0.6, 0.5), 9); st(cta, 360, 1340, { k: e(4), size: 56 }); break; }
    case 'loupe': st(short, 330, 1340, { k: e(3.5), size: 50, maxW: 500 }); break;
    case 'notebook': pop(ctx, 540, 860, e(0), -1.5 * K.tilt * lean, () => { if (hand) handHead(ctx, hand, w.headline, 180, 380, 380, 230, 130, 1, { ground: '#FFFEF8' }); else put(ctx, K.hand, w.headline, 80, pal.accentDeep, 190, 470, { maxW: 360, lines: 3, lh: 1 });
      L.slice(0, 5).forEach((s, i) => { const y = 700 + i * 120; const a = pr(t, 0.8 + i * 0.25, 0.25); if (a > 0) { doodle(ctx, 'check', 196, y - 22, 0, 0, pal.accent, a, 8); put(ctx, K.hand, s, 62, K.dark, 264, y, { alpha: a, maxW: i < 2 ? 280 : 680, lines: 1 }); } }); }); break;
    case 'torn': if (hand) handHead(ctx, hand, w.headline, 80, 336, 760, 160, 150, pr(t, 0.5, 0.4)); else put(ctx, K.head, w.headline, Math.round(92 * big), K.dark, 92, 400, { maxW: 780, lines: 2, lh: 1.04, alpha: pr(t, 0.5, 0.4) }); st(cta, 360, 1352, { k: e(4), size: 56 }); break;
    case 'pinboard': st(short, 540, 862, { k: e(4.5), size: 56, deg: -5, maxW: 700 }); break;
    case 'ticket': pop(ctx, 540, 1180, e(2), -2 * K.tilt * lean, () => { const x = 110; const y = 1010; const wd = 860; const h = 340; slab(ctx, x, y, wd, h, 22, '#FFF9EC', [26, 10, 0.28]); ctx.save(); ctx.fillStyle = K.paper[0]; for (const yy of [y, y + h]) { ctx.beginPath(); ctx.arc(x + 640, yy, 24, 0, 7); ctx.fill(); } ctx.strokeStyle = pal.accent; ctx.lineWidth = 4; ctx.setLineDash([10, 14]); ctx.beginPath(); ctx.moveTo(x + 640, y + 34); ctx.lineTo(x + 640, y + h - 34); ctx.stroke(); ctx.restore();
      put(ctx, K.small, w.salon.toUpperCase(), 26, pal.accentDeep, x + 48, y + 70, { track: 4, maxW: 560, lines: 1 }); put(ctx, K.head, w.sub || w.headline, Math.round(112 * big), K.dark, x + 48, y + 196, { maxW: 560, lines: 1 }); put(ctx, K.small, w.link, 26, K.dark, x + 48, y + 272, { track: 1, maxW: 560, lines: 1 }); put(ctx, K.num, '→', 130, pal.accent, x + 750, y + 214, { align: 'center' }); }); break;
    case 'bubble': pop(ctx, 500, 480, e(0), -2 * K.tilt * lean, () => { if (hand) { handSlab(ctx, hand, 84, 350, 770, 270, '#FFFFFF', 'torn'); handHead(ctx, hand, w.headline, 120, 372, 700, 226, 170, 1, { ground: '#FFFFFF' }); return; } under(ctx, 90, 350, 780, 250, 40); ctx.save(); shade(ctx, 26, 10, 0.28); ctx.fillStyle = '#FFFFFF'; rr(ctx, 90, 350, 780, 250, 40); ctx.fill(); ctx.beginPath(); ctx.moveTo(250, 590); ctx.lineTo(230, 670); ctx.lineTo(340, 596); ctx.closePath(); ctx.fill(); ctx.restore(); put(ctx, K.head, w.headline, Math.round(86 * big), K.dark, 140, 500, { maxW: 680, lines: 2, lh: 1.05 }); });
      (L.length ? L.slice(0, 2) : [cta]).forEach((s, i) => st(s, i ? 480 : 560, 1262 + i * (hand ? 112 : 92), { k: e(3.5 + i), size: 44, deg: i ? 2 : -2, maxW: 720 })); break;
    case 'top3': caps(); if (!L.length) st(short, 540, 912, { k: e(3.5), size: 50, maxW: 620 }); break;
    case 'cross': st(L[0] || short, 250, 356, { k: e(3), size: 56, deg: -4, maxW: 380 }); st(L[1] || cta, 760, 1384, { k: e(3.6), size: 56, deg: 3, maxW: 380 }); break;
    case 'postcard': pop(ctx, 540, 830, e(0), -2 * K.tilt * lean, () => { put(ctx, K.hand, w.headline, 60, K.dark, 120, 1040, { maxW: 470, lines: 3, lh: 1.12 }); put(ctx, K.small, w.salon.toUpperCase(), 24, pal.accentDeep, 642, 1046, { track: 2, maxW: 320, lines: 1 }); put(ctx, K.small, w.link, 20, pal.accentDeep, 642, 1108, { maxW: 320, lines: 1 }); });
      st(cta, 360, 1350, { k: e(3.5), size: 54 }); break;
    case 'pair': st(short, 330, 372, { k: e(1), size: 54, deg: -4, maxW: 520 }); st(cta, 700, 1330, { k: e(2.5), size: 54, deg: 4, maxW: 520 }); break;
    case 'columns': caps(); st(short, 540, 400, { k: e(3.5), size: 64, deg: -2, maxW: 760 }); break;
    case 'callout': ([[270, 500, 470, 640, -4], [790, 860, 620, 820, 3], [300, 1250, 480, 1060, -2]] as const).forEach(([x, y, px, py, dg], i) => { if (!L[i]) return; doodle(ctx, 'dash', x, y, px, py, pal.accent, pr(t, 0.8 + i * 0.3, 0.3), 7); ctx.save(); ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(px, py, pr(t, 1 + i * 0.3, 0.2) * 13, 0, 7); ctx.fill(); ctx.restore(); st(L[i], x, y, { k: e(2.5 + i * 1.2), size: 44, deg: dg, maxW: 400 }); }); break;
    case 'swatch': st(short, 540, 1380, { k: e(5), size: 40, deg: -2, maxW: 700 }); break;
    case 'slip': pop(ctx, 320, 860, e(0), -2 * K.tilt * lean, () => { const x = 70; const y = 340; const wd = 500; const h = 1040; put(ctx, K.small, w.salon.toUpperCase(), 30, K.dark, x + wd / 2, y + 84, { align: 'center', track: 2, maxW: wd - 60, lines: 1 }); put(ctx, K.small, '· · · · · · · · · · · · · · ·', 26, K.dark, x + wd / 2, y + 136, { align: 'center' });
      L.slice(0, 4).forEach((s, i) => { const yy = y + 250 + i * 150; const a = pr(t, 0.6 + i * 0.25, 0.25); put(ctx, K.head, s, 56, K.dark, x + 36, yy, { alpha: a, maxW: wd - 72, lines: 2, lh: 1.04 }); }); put(ctx, K.hand, cta, 44, pal.accentDeep, x + wd / 2, y + h - 110, { align: 'center', maxW: wd - 70, lines: 2 }); });
      st(short, 800, 1250, { k: e(3.5), size: 46, deg: 5, maxW: 420 }); break;
    case 'arches': if (hand) { handHead(ctx, hand, w.headline, 110, 1284, 800, 150, 130, pr(t, 1, 0.5), { align: 'center' }); break; } put(ctx, K.head, w.headline, 72, K.dark, 540, 1356, { align: 'center', maxW: 820, lines: 1, alpha: pr(t, 1, 0.5) }); doodle(ctx, 'under', 360, 1384, 720, 1384, pal.accent, pr(t, 1.3, 0.5), 5); break;
    case 'stamp': { const a = pr(t, 1, 0.18); if (hand && a > 0) { const p = stampPiece(hand, w.salon, 176, hand.strong, hand.page); const s = 1.7 - 0.7 * out3(a); ctx.save(); ctx.globalAlpha *= a; ctx.translate(760, 1120); ctx.rotate(rad(12)); ctx.scale(s, s); ctx.drawImage(p, -p.width / 2, -p.height / 2); ctx.restore(); } else if (a > 0) { ctx.save(); ctx.translate(770, 1130); ctx.rotate(rad(12)); const s = 1.7 - 0.7 * out3(a); ctx.scale(s, s); ctx.globalAlpha *= 0.9 * a; ctx.fillStyle = pal.accent; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; const str = `${w.salon.toUpperCase()} · `.repeat(2); const chars = Array.from(str); ctx.font = monoFont(34); chars.forEach((ch, i) => { const g = -Math.PI / 2 + (i * Math.PI * 2) / chars.length; ctx.save(); ctx.translate(Math.cos(g) * 144, Math.sin(g) * 144); ctx.rotate(g + Math.PI / 2); ctx.fillText(ch, 0, 12); ctx.restore(); }); ctx.font = K.num(120); ctx.fillText(Array.from(w.salon.trim())[0]?.toUpperCase() ?? '', 0, 42); ctx.restore(); }
      st(cta, 330, 1340, { k: e(4), size: 52 }); break; }
    case 'timeline': L.slice(0, 3).forEach((s, i) => put(ctx, K.head, s, 56, K.dark, 610, 500 + i * 310, { alpha: pr(t, 0.5 + i * 0.3, 0.3), maxW: 330, lines: 3, lh: 1.08 })); break;
    case 'garland': caps(); break;
    default: break;
  }
  ctx.restore();
}

/**
 * How a board reel ends: the last scene stays where it lies and a booking ticket is put down on it — who it was, the
 * invitation, the link and the shop's rating line. `last` is the sheet as the reel left it (without its labels).
 */
export function paintBoardEnd(ctx: Ctx, W: number, H: number, paperIdx: number, lean: number, t: number, last: CanvasImageSource | null, w: BoardWords, pal: Pal, dress: unknown) {
  const d: ReelDress = isReelDress(dress) ? dress : 'steps'; now = onPaper(handOf(w, pal), paperIdx); const K = now ? handKit(kitOf(d), now, saidOf(w)) : kitOf(d); const papers = BOARD_PAPERS[d];
  if (last) ctx.drawImage(last, 0, 0, W, H);
  ctx.save(); ctx.scale(W / 1080, H / 1920);
  if (!last) paper(ctx, K, papers[((paperIdx % papers.length) + papers.length) % papers.length]);
  // the sheet steps back a little so the ticket is what is read
  ctx.save(); ctx.globalAlpha = 0.42 * out3(pr(t, 0, 0.4)); ctx.fillStyle = K.paper[0]; ctx.fillRect(0, 0, 1080, 1920); ctx.restore();
  if (now) { handTicket(ctx, now, lean < 0 ? -1 : 1, t, w); ctx.restore(); return; }
  const k = back(pr(t, 0.1, 0.5)); const x = 90; const y = 760; const wd = 900; const h = 600; const cta = w.sub ? `${w.sub} →` : '';
  pop(ctx, 540, y + h / 2, k, -2 * K.tilt * (lean < 0 ? -1 : 1), () => {
    under(ctx, x, y, wd, h, 28); ctx.save(); shade(ctx, 40, 16, 0.3); ctx.fillStyle = '#FFFDF6'; rr(ctx, x, y, wd, h, K.card === 'print' || K.card === 'press' ? 10 : 28); ctx.fill(); unshade(ctx);
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 4; ctx.setLineDash([10, 14]); rr(ctx, x + 22, y + 22, wd - 44, h - 44, 18); ctx.stroke(); ctx.restore();
    tape(ctx, x + 160, y + 2, 220, -6, K.tape);
    ctx.save(); ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(540, y + 120, 62, 0, 7); ctx.fill(); ctx.fillStyle = pal.onAccent; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = K.head(64); ctx.fillText(Array.from(w.salon.trim())[0]?.toUpperCase() ?? '', 540, y + 142); ctx.restore();
    put(ctx, K.head, w.salon, d === 'dish' ? 96 : 104, K.dark, 540, y + 300, { align: 'center', maxW: wd - 140, lines: 1 });
    put(ctx, K.small, w.link, 30, pal.accentDeep, 540, y + 482, { align: 'center', track: 1, maxW: wd - 140, lines: 1, alpha: pr(t, 0.7, 0.3) });
    put(ctx, (px) => bodyFont(px, 700), w.proof ?? '', 28, K.dark, 540, y + 536, { align: 'center', maxW: wd - 140, lines: 1, alpha: pr(t, 0.9, 0.3) });
  });
  sticker(ctx, K, pal, cta, 540, y + 392, { k: back(pr(t, 0.55, 0.45)), size: 60, deg: -2 * (lean < 0 ? -1 : 1), maxW: 700 });
  ctx.restore();
}
