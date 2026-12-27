/**
 * rt696 — the board: a reel laid out by hand on a sheet of paper, twenty scenes for each trade's dress.
 */
import { BOARD_NAMES, BOARD_PAPERS, BOARD_SCENES, BOARD_SETS, boardLeave, boardScenes, paintBoard, paintBoardWords } from './reel-board';
import { REEL_DRESSES } from './reel-dress';
import { BOARD_MIN, cutFor, paintEnd, paintShot, paintStory, paintWords, reelPalette, reelPlan, sourcesOf, REEL_FORMATS, REEL_NAMES } from './reel-format';
import { BOARD_MIN as API_MIN } from '../../../api/src/content/reel-formats';
import { REELS_BY_TRADE, REEL_NAMES_VI } from '../../../api/src/content/reel-formats';

function fake() { // a canvas that records every word drawn and where
  const grad = { addColorStop: () => undefined }; const words: { text: string; x: number; y: number }[] = []; let sx = 1; let sy = 1; const stack: [number, number][] = [];
  const base: Record<string, unknown> = { canvas: { width: 1080, height: 1920 }, font: '', measureText: (t: string) => ({ width: String(t).length * 0.5 * (parseFloat(String(base.font).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '20')) }), createLinearGradient: () => grad, createRadialGradient: () => grad,
    save: () => stack.push([sx, sy]), restore: () => { const s = stack.pop(); if (s) [sx, sy] = s; }, scale: (a: number, b: number) => { sx *= a; sy *= b; }, fillText: (t: string, x: number, y: number) => words.push({ text: t, x, y }) };
  const ctx = new Proxy(base, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: (o, k: string, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
  return { ctx, words };
}
const pal = reelPalette('#B4536A', null);
const W = { headline: 'Soft nude, sharp shape', sub: 'Book your set', salon: 'Lumio Salon', link: 'lumiobooking.com/lumio', tag: 'Gel manicure · 45 min', proof: '4.9 ★ on Google · 212 reviews' };

describe('rt696 the board reel', () => {
  it('every dress wears twenty different scenes, all of them known, and four sheets of paper', () => {
    for (const d of REEL_DRESSES) { expect(BOARD_SETS[d]).toHaveLength(20); expect(new Set(BOARD_SETS[d]).size).toBe(20); for (const s of BOARD_SETS[d]) expect(BOARD_NAMES).toContain(s); expect(BOARD_PAPERS[d]).toHaveLength(4); }
    expect(BOARD_NAMES).toHaveLength(25);
    // each dress has scenes the others do not all share, and no two dresses wear the same twenty
    const keys = REEL_DRESSES.map((d) => [...BOARD_SETS[d]].sort().join()); expect(new Set(keys).size).toBeGreaterThanOrEqual(4);
  });
  it('a scene is only chosen when the post can fill it: enough different pictures, and lines for a scene built on lines', () => {
    for (const d of REEL_DRESSES) for (const n of [1, 2, 3, 5]) for (const lines of [false, true]) for (const seed of [0, 1, 7, 42, 311]) {
      const list = boardScenes(d, n, seed, lines);
      expect(list.length).toBeGreaterThanOrEqual(3); expect(new Set(list.map((x) => x.scene)).size).toBe(list.length);
      for (const x of list) { const sc = BOARD_SCENES[x.scene]; expect(sc.need).toBeLessThanOrEqual(n); if (!lines) expect(sc.lines).toBeFalsy(); expect(x.srcs).toHaveLength(sc.slots); for (const s of x.srcs) { expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThan(n); } }
    }
    expect(boardScenes('craft', 1, 0, false).map((x) => x.scene)).not.toContain('grid6');
  });
  it('the same seed gives the same board; another seed, another one — and two shops of a trade do not get the same scenes', () => {
    expect(boardScenes('dish', 4, 9, true)).toEqual(boardScenes('dish', 4, 9, true));
    const seen = new Set<string>(); for (let seed = 1; seed <= 30; seed += 1) seen.add(boardScenes('craft', 4, seed, true).map((x) => x.scene).join());
    expect(seen.size).toBeGreaterThanOrEqual(20);
  });
  it('the plan is a sound reel: scenes follow on, none holds past three seconds, every source it names exists', () => {
    for (const d of REEL_DRESSES) for (const n of [1, 3, 5]) for (const seed of [0, 5, 88]) {
      const p = reelPlan('board', n, seed, true, undefined, d); expect(p.format).toBe('board'); let at = 0;
      for (const s of p.shots) { expect(s.mode).toBe('board'); expect(s.scene).toBeTruthy(); expect(s.at).toBeCloseTo(at, 2); at += s.len; expect(s.len).toBeGreaterThanOrEqual(2.4); expect(s.len).toBeLessThanOrEqual(3); for (const src of sourcesOf(s)) expect(src).toBeLessThan(n); expect(new Set(sourcesOf(s)).size).toBe(sourcesOf(s).length); }
      expect(p.total).toBeLessThanOrEqual(16);
    }
    // a before/after post is still cut as a before/after
    expect(reelPlan('board', 2, 3, true, 'ba', 'craft').format).toBe('reveal');
  });
  it('every scene of every dress paints — with pictures missing, with no lines, with no tag and no rating line', () => {
    for (const d of REEL_DRESSES) for (const scene of BOARD_NAMES) for (const t of [0, 0.4, 1.5, 2.9]) {
      const { ctx } = fake(); const shot = { scene, srcs: Array.from({ length: BOARD_SCENES[scene].slots }, (_, i) => i % 2), len: 3, paper: 1, lean: -1 };
      expect(() => paintBoard(ctx, 1080, 1920, shot, t, [], pal, d, [[0.2, 0.8], null])).not.toThrow();
      expect(() => paintBoardWords(ctx, 1080, 1920, shot, t, W, ['One', 'Two', 'Three'], pal, d)).not.toThrow();
      expect(() => paintBoardWords(ctx, 1080, 1920, shot, t, { headline: 'A', sub: '', salon: 'S', link: '' }, [], pal, d)).not.toThrow();
    }
  });
  it('only the post\u2019s own words are drawn, and all of them where the apps do not cover', () => {
    const own = [W.headline, `${W.sub} →`, W.sub, W.salon, W.salon.toUpperCase(), W.link, W.tag, W.proof, 'One', 'Two', 'Three', 'Four', 'Five', '→', '· · · · · · · · · · · · · · ·'];
    const fits = (text: string) => own.some((o) => o.includes(text) || text.split(' ').every((wd) => o.includes(wd))) || /^[1-9]$/.test(text) || (text.length === 1 && `${W.salon.toUpperCase()} · `.includes(text));
    for (const d of REEL_DRESSES) for (const scene of BOARD_SETS[d]) {
      const { ctx, words } = fake(); const shot = { scene, srcs: [0], len: 3, paper: 0, lean: 1 };
      paintBoard(ctx, 1080, 1920, shot, 2.4, [], pal, d); paintBoardWords(ctx, 1080, 1920, shot, 2.4, W, ['One', 'Two', 'Three', 'Four', 'Five'], pal, d);
      expect(words.length).toBeGreaterThan(2);
      for (const wd of words) { expect(fits(wd.text)).toBe(true); expect(wd.y).toBeLessThanOrEqual(1445); }
    }
  });
  it('the reel ends on its own sheet: a ticket with the shop, the invitation, the link and the rating line — nothing else', () => {
    for (const d of REEL_DRESSES) { const { ctx, words } = fake(); const p = reelPlan('board', 3, 4, false, undefined, d); paintEnd(ctx, 1080, 1920, p, 2, null, { ...W, accent: '#B4536A', dress: d }, pal);
      const got = words.map((x) => x.text); for (const need of [W.salon, `${W.sub} →`, W.link, W.proof]) expect(got).toContain(need); expect(got.length).toBeLessThanOrEqual(5); for (const x of words) expect(x.y).toBeLessThanOrEqual(1445); }
  });
  it('a scene leaves in its last moments and not before', () => { expect(boardLeave(1, 3)).toBe(0); expect(boardLeave(2.78, 3)).toBe(0); expect(boardLeave(2.9, 3)).toBeGreaterThan(0); expect(boardLeave(3, 3)).toBe(1); });
  it('the whole reel paints through the reel\u2019s own painters, and the format\u2019s older words stay off the sheet', () => {
    for (const d of REEL_DRESSES) {
      const p = reelPlan('board', 3, 12, true, undefined, d); const w = { ...W, accent: '#B4536A', dress: d };
      for (const [i, s] of p.shots.entries()) {
        const { ctx, words } = fake(); expect(() => paintShot(ctx, 1080, 1920, p, i, 1.2, [], pal, null, d)).not.toThrow();
        const before = words.length; paintWords(ctx, 1080, 1920, p, s.at + 1.2, w, pal); expect(words).toHaveLength(before);
        paintStory(ctx, 1080, 1920, p, s.at + 1.2, { kind: 'steps', lines: ['One', 'Two', 'Three'] }, w, pal); expect(words.some((x) => x.text === 'LUMIO SALON')).toBe(true);
        const none = fake(); paintStory(none.ctx, 1080, 1920, p, s.at + 1.2, null, w, pal); expect(none.words.some((x) => x.text === 'LUMIO SALON')).toBe(true); // a post without a story still gets its board's words
      }
      const { ctx } = fake(); expect(() => paintEnd(ctx, 1080, 1920, p, 1, null, w, pal)).not.toThrow();
    }
  });
  it('every trade has the board among its edits, and it has a name on both sides', () => {
    for (const list of Object.values(REELS_BY_TRADE)) { expect(list).toContain('board'); expect(new Set(list).size).toBe(list.length); }
    expect(REEL_NAMES.board.vi).toBeTruthy(); expect(REEL_NAMES_VI.board).toBeTruthy();
  });
  it('rt703: a board is made from one clip too — only with scenes that show it once; with two, no scene has more than two windows', () => {
    expect(BOARD_MIN).toBe(API_MIN); expect(BOARD_MIN).toBe(1);
    for (const d of REEL_DRESSES) for (const lines of [false, true]) for (const turn of [undefined, 0, 1, 2, 3]) {
      const one = boardScenes(d, 1, 1 + 40 + (turn ?? 2) * 101, lines, 4, turn); expect(one.length).toBe(4); for (const x of one) { expect(BOARD_SCENES[x.scene].slots).toBe(1); expect(x.srcs).toEqual([0]); }
      const two = boardScenes(d, 2, 1 + 40 + (turn ?? 2) * 101, lines, 4, turn); expect(two.length).toBe(4); for (const x of two) { expect(BOARD_SCENES[x.scene].slots).toBeLessThanOrEqual(2); expect(new Set(x.srcs).size).toBe(x.srcs.length); }
    }
    for (const d of REEL_DRESSES) { for (const n of [1, 2, 3, 5]) expect(cutFor('board', n, d)).toBe('board'); expect(cutFor('board', 0, d)).not.toBe('board'); }
    for (const f of REEL_FORMATS) if (f !== 'board') for (const n of [1, 2, 5]) expect(cutFor(f, n, 'craft')).toBe(f);
    // a one-clip shop's boards still turn: the next board is not the same four scenes
    const a = boardScenes('craft', 1, 1 + 9, false, 4, 0).map((x) => x.scene).join(); const b = boardScenes('craft', 1, 1 + 9 + 101, false, 4, 1).map((x) => x.scene).join(); expect(b).not.toBe(a);
  });
  it('rt699: with the shop\u2019s turn the scenes are walked, not drawn by lot — the same turn gives the same board, the next turn none of the same scenes', () => {
    for (const d of REEL_DRESSES) { const a = boardScenes(d, 4, 1 + 37 + 0 * 101, true, 4, 0).map((x) => x.scene); const again = boardScenes(d, 4, 1 + 37 + 6 * 101, true, 4, 0).map((x) => x.scene); const b = boardScenes(d, 4, 1 + 37 + 3 * 101, true, 4, 1).map((x) => x.scene);
      expect(again).toEqual(a); expect(b.filter((x) => a.includes(x))).toEqual([]); for (const x of [...a, ...b]) expect(BOARD_SETS[d]).toContain(x); }
    const p = reelPlan('board', 4, 1 + 37 + 2 * 101, true, undefined, 'craft', 2); expect(p.shots.map((s) => s.scene)).toEqual(boardScenes('craft', 4, 1 + 37 + 2 * 101, true, 4, 2).map((x) => x.scene));
  });
  it('rt699: a post made for an occasion carries the day\u2019s seal on its sheet, in the shop\u2019s language; any other post keeps the shop\u2019s monogram', () => {
    const shot = { scene: 'hero' as const, srcs: [0], len: 3, paper: 0, lean: 1 };
    const xmas = fake(); paintBoardWords(xmas.ctx, 1080, 1920, shot, 2, { ...W, occasion: 'christmas', lang: 'en' }, [], pal, 'craft'); expect(xmas.words.map((x) => x.text)).toEqual(expect.arrayContaining(['Merry', 'CHRISTMAS'])); expect(xmas.words.some((x) => x.text === 'L')).toBe(false);
    const tet = fake(); paintBoardWords(tet.ctx, 1080, 1920, shot, 2, { ...W, occasion: 'tet', lang: 'vi' }, [], pal, 'dish'); expect(tet.words.map((x) => x.text)).toContain('NĂM MỚI');
    const plain = fake(); paintBoardWords(plain.ctx, 1080, 1920, shot, 2, { ...W, occasion: 'not-a-day' }, [], pal, 'craft'); expect(plain.words.some((x) => x.text === 'L')).toBe(true); expect(plain.words.some((x) => x.text === 'CHRISTMAS')).toBe(false);
  });
});

describe('rt709 — a board reel never opens on bare paper', () => {
  it('both the pictures and the words of the first scene start already landed', () => {
    const { readFileSync } = require('fs'); const { join } = require('path');
    const f = readFileSync(join(__dirname, 'reel-format.ts'), 'utf8'); const b = readFileSync(join(__dirname, 'reel-board.ts'), 'utf8');
    expect((f.match(/opens: i === 0/g) ?? []).length).toBe(2); expect((b.match(/if \(shot\.opens\) t \+= OPENS_AT/g) ?? []).length).toBe(2);
    // the first thing of a scene lands by 0.15 + 0.45 s: the opening starts past that
    expect(Number(/OPENS_AT = ([\d.]+)/.exec(b)![1])).toBeGreaterThanOrEqual(0.6);
  });
});
