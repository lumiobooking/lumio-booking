/**
 * rt770 — A VIDEO AS LONG AS ITS SUBJECT NEEDS.
 *
 * Every template ran 8 to 12 seconds, whatever it was about. The CEO (02/01/2027) agreed to three lengths: an offer, a holiday
 * or an invitation stays short; finished work runs 15–20 s; a process, a question or the shop's own story 20–30 s. A template
 * is not slowed down for that (slow paper looks broken) and no picture comes round again: between its body and its ending it
 * opens CHAPTERS — one source each, a large look at the work, made of the template's own papers, with the post's next line where
 * the template itself does not write them. Too few pictures, or clips too short to give another moment → the film stays as it was.
 */
import { card, ground, isCraft, storyOf, torn, type Stage, type Story } from './reel-craft';
import { Ht, W, boxOf, ph, type Env } from './reel-frame';
import { back, cl, handLine, linePiece, on, pen, pr, put, sheet, stampPiece, tapePiece, artPiece } from './reel-hand';
import { poly } from './design-hand';

type Ctx = CanvasRenderingContext2D;
/** how long a reel is to run: an offer or a day; finished work; something told */
export type ReelLength = 'short' | 'show' | 'tell';
export const isLength = (v: unknown): v is ReelLength => v === 'short' || v === 'show' || v === 'tell';
export const KINDS = ['bleed', 'print', 'round', 'ring', 'arch'] as const;
export type ChapterKind = (typeof KINDS)[number];
export interface Chapter { src: number; kind: ChapterKind; len: number; /** which of the post's lines it carries */ line: number | null }
export interface Chapters { /** the template's moment (in seconds on screen) they stand in */ at: number; list: Chapter[] }

/** What each length aims at, how long a chapter holds, and the most the whole may run. */
export const LENGTHS: Record<'show' | 'tell', { aim: number; each: number; most: number }> = { show: { aim: 17.5, each: 2.7, most: 20 }, tell: { aim: 25, each: 3.3, most: 30 } };
/** With few pictures each is looked at a little longer, one with a line to read longer still; never so long that a still stands. */
const HOLD_MOST = { show: 3.1, tell: 3.6, read: 4.1 };
/** A clip gives another moment for every so many seconds of it, three at most. */
const MOMENT = 3.3;

/**
 * Which sources the chapters show, in order. `uses` = how many stretches of each source the template already plays; `durs` the
 * clips' lengths (none: photos). From three files on each may be looked at once, large; a clip long enough to give other
 * moments more often; with one or two files only those other moments count. Pure.
 */
export function chapterSources(want: ReelLength, base: number, uses: readonly number[], durs: readonly number[] | null, skip: readonly number[] = []): number[] {
  if (want === 'short') return []; const L = LENGTHS[want]; const n = uses.length; const most = Math.min(5, Math.floor((L.most - base) / L.each), Math.ceil((L.aim - base) / L.each - 0.25)); if (most < 1 || n < 1) return [];
  const left = uses.map((u, i) => { if (skip.includes(i)) return 0; if (!durs) return n >= 3 ? 1 : 0; const m = Math.min(3, Math.floor((durs[i] ?? 0) / MOMENT)); return Math.max(n >= 3 || !u ? 1 : 0, m - u); });
  const out: number[] = []; while (out.length < most) {
    // one the template has not shown comes first, then whichever has the most left; not the same one twice running while another is free
    const free = left.map((v, i) => ({ v, i })).filter((o) => o.v > 0); if (!free.length) break; const other = free.filter((o) => o.i !== out[out.length - 1]); const from = other.length ? other : free;
    const seen = (i: number) => (uses[i] ? 1 : 0) + out.filter((x) => x === i).length; const k = from.sort((a, b) => seen(a.i) - seen(b.i) || b.v - a.v || a.i - b.i)[0].i; out.push(k); left[k] -= 1;
  }
  return out;
}
/** The chapters themselves: five ways to look, in an order of the video's own, no way twice. Pure. */
export function chaptersOf(srcs: readonly number[], want: ReelLength, at: number, lines: number, seed: number, /** the template's own length */ base = 9.6): Chapters | null {
  if (!srcs.length || want === 'short') return null; const s = Math.abs(Math.floor(seed)); const step = [1, 2, 3, 4][Math.floor(s / 5) % 4]; const L = LENGTHS[want];
  const len = (read: boolean) => Math.round(Math.max(L.each, Math.min(read ? HOLD_MOST.read : HOLD_MOST[want], (L.aim - base) / srcs.length)) * 10) / 10;
  return { at, list: srcs.map((src, i) => ({ src, kind: KINDS[(s + i * step) % KINDS.length], len: len(want === 'tell' && i < lines), line: i < lines ? i : null })) };
}
export const chaptersLong = (c: Chapters | null | undefined): number => (c ? Math.round(c.list.reduce((a, x) => a + x.len, 0) * 100) / 100 : 0);

const CREAM = '#FFFDF7'; const rnd = (n: number) => { const v = Math.sin(n * 91.7 + 47.3) * 43758.5453; return v - Math.floor(v); };
const io = (q: number) => { const v = cl(q); return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2; };
/** how long one picture takes to be laid over the one before */
export const WIPE = 0.42;

/** `over` laid on what is there already, behind a torn white edge that runs across the page: from below, from a side. */
export function wipe(x: Ctx, k: number, way: number, over: () => void) {
  if (k >= 1) { over(); return; } if (k <= 0) return; const q = io(k); const up = way % 3 === 0; const side = way % 3 === 1 ? 1 : -1; const P: [number, number][] = []; const long = up ? W : Ht; const run = up ? Ht : W;
  const edge = (d: number) => { const L: [number, number][] = []; let v = 0; for (let i = -40; i <= long + 40; i += 26) { v = v * 0.75 + (rnd(i + way * 7) - 0.5) * 30; const lean = (i / long - 0.5) * (up ? 220 : 160); const at = (1 - q) * (run + 260) - 130 + v + lean + d; L.push(up ? [i, at] : side > 0 ? [at, i] : [run - at, i]); } return L; };
  const close = (L: [number, number][]) => (up ? [...L, [W + 80, Ht + 400], [-80, Ht + 400]] : side > 0 ? [...L, [W + 400, Ht + 80], [W + 400, -80]] : [...L, [-400, Ht + 80], [-400, -80]]) as [number, number][]; void P;
  x.save(); x.shadowColor = 'rgba(25,12,6,.45)'; x.shadowBlur = 26; x.fillStyle = CREAM; poly(x, close(edge(-20))); x.fill(); x.restore(); x.save(); poly(x, close(edge(0))); x.clip(); over(); x.restore();
}

function label(x: Ctx, e: Env, s: Story, k: number) { if (!e.w.salon || k <= 0) return; const t = linePiece('bodyBold', e.w.salon, 520, 42, on(s.k, CREAM, 4.5)); put(x, sheet(Math.round(t.width + 46), 78, CREAM, 5, 'cut'), 66 + (t.width + 46) / 2, 236, k, -2.5); put(x, t, 66 + (t.width + 46) / 2, 237, k, -2.5); }

/** One chapter at q seconds into it. The work stands in the upper two thirds; a line, when it has one, on its strip below. */
export function paintChapter(x: Ctx, tpl: string, c: Chapter, q: number, e0: Env, story: string) {
  // the papers the template itself is made of: a craft one's own colour story, else the hand's
  const s: Story = isCraft(tpl) ? storyOf(tpl, e0.trade, e0.w.salon, e0.hand) : storyOf(tpl, e0.trade, e0.w.salon, { ...e0.hand, greeting: ' ' }); const e: Env = { ...e0, hand: { ...e0.hand, ...(e0.hand.greeting ? {} : { strong: s.a, onStrong: on(s.p, s.a, 3), ink: s.k, page: s.p }) } }; const g: Stage = { e, s, t: q, b: 99 };
  const line = c.line === null ? '' : e.w.lines[c.line] ?? ''; const i = c.src; const p = cl(q / c.len); const pop = (n: number) => back(pr(q, n, 0.38)); const h = e.hand; const n = e.pics.length; const b = boxOf(e, n ? i % n : 0); const right = !!b && (b[0] + b[2]) / 2 > 0.52; const f = e.foci?.[n ? i % n : 0]; const near = f && Number.isFinite(f[0]) && Number.isFinite(f[1]) ? { fx: f[0], fy: f[1] } : {};
  const room = line ? 0.56 : 0.66; const seed = h.seed % 90;
  if (c.kind === 'bleed') {
    ph(x, e, i, 0, 0, W, Ht, { z: 1.05 + 0.06 * p, ay: 0.42, room, lift: !!line });
    x.drawImage(torn(() => ground(s.a, 'dots', s.b, 4), `ch${s.a}${right}`, right ? 74 : 1006, right ? -1 : 1, 'v', 34), -100 + (1 - pop(0.1)) * (right ? -160 : 160), -100); put(x, artPiece(h.art[0], 300, [s.c, s.p, s.k], seed), right ? 150 : 930, 1716, pop(0.35), right ? -14 : 14); label(x, e, s, pop(0.15));
  } else if (c.kind === 'print') {
    x.drawImage(ground(s.b, 'gingham', CREAM, 6), 0, 0); put(x, artPiece(h.art[1], 440, [s.a, s.p, s.k], seed + 1), 900, 1640, pop(0.3), 14); put(x, artPiece(h.art[0], 330, [s.c, s.p, s.k], seed), 170, 1690, pop(0.4), -16);
    card(x, g, i, 540, line ? 790 : 860, 900, line ? 1120 : 1220, 'print', { k: 0.94 + 0.06 * back(pr(q, 0, 0.5)), deg: -3 + 1.6 * p, id: 41, seed: 5, rim: 30, z: 1.05 + 0.05 * p, a: 0 }); put(x, tapePiece(270, s.a, 7), 250, line ? 262 : 282, pop(0.2), -30); put(x, tapePiece(230, s.c, 9), 850, line ? 250 : 268, pop(0.28), 24);
  } else if (c.kind === 'round') {
    x.drawImage(ground(s.a, 'rays', isCraft(tpl) ? s.c : s.b, 5), 0, 0); const Y = line ? 800 : 880; const r = 468; x.save(); x.shadowColor = 'rgba(25,12,6,.4)'; x.shadowBlur = 34; x.shadowOffsetY = 16; x.fillStyle = CREAM; x.beginPath(); x.arc(540, Y, r + 24, 0, Math.PI * 2); x.fill(); x.restore(); x.save(); x.beginPath(); x.arc(540, Y, r, 0, Math.PI * 2); x.clip(); ph(x, e, i, 540 - r, Y - r, r * 2, r * 2, { z: 1.18 + 0.1 * p, ay: 0.5, room: 0.72 }); x.restore();
    put(x, pen('spark', 170, 170, s.p, 17, seed + 2), 930, Y - 470, pop(0.4), 24); if (e.w.salon) put(x, stampPiece(h, e.w.salon, 112, s.k, s.b), right ? 150 : 930, Y + 430, pop(0.55), 12); put(x, artPiece(h.art[0], 360, [s.b, s.p, s.k], seed), right ? 900 : 180, 1690, pop(0.3), right ? 14 : -14);
  } else if (c.kind === 'ring') {
    ph(x, e, i, 0, 0, W, Ht, { z: 1.3 + 0.07 * p, ay: 0.42, room, lift: !!line, ...(b && (b[2] - b[0] > 0.55 || b[3] - b[1] > 0.4) ? near : {}) }); label(x, e, s, pop(0.15));
    x.drawImage(torn(() => ground(s.c, 'stripes', s.b, 6), `cf${s.c}`, 1786, 1, 'h', -46), -100, -100 + (1 - pop(0.1)) * 200); put(x, artPiece(h.art[1], 300, [s.a, s.p, s.k], seed + 1), 930, 1716, pop(0.35), 12);
  } else {
    x.drawImage(ground(s.c, 'dots', s.b, 7), 0, 0); card(x, g, i, 540, line ? 810 : 880, 860, line ? 1150 : 1240, 'arch', { k: 0.94 + 0.06 * back(pr(q, 0, 0.5)), deg: 1.5 - 1.5 * p, id: 43, seed: 6, rim: 26, z: 1.06 + 0.05 * p, a: 0 });
    put(x, artPiece(h.art[0], 380, [s.a, s.p, s.k], seed), 170, line ? 1735 : 1560, pop(0.3), -16); put(x, artPiece(h.art[1], 340, [s.a, s.b, s.k], seed + 1), 930, line ? 1710 : 1620, pop(0.42), 13); put(x, pen('burst', 200, 180, s.p, 17, seed), 900, 330, pop(0.5), 10);
  }
  if (line) handLine(x, W, h, q - 0.3, q > 0.3 ? 1 : 0, line, c.line ?? 0, story, 1500);
}
