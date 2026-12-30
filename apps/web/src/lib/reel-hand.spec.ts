/** rt743 — the videos are made by the same hand as the photo posts: the trade's faces, colours and tools, the day's when there is one. */
import { createCanvas } from '@napi-rs/canvas';
import { BOARD_NAMES, BOARD_SCENES, paintBoard, paintBoardEnd, paintBoardWords } from './reel-board';
import { handClear, handOf, onPaper } from './reel-hand';
import { REEL_FORMATS, paintEnd, paintShot, paintStory, paintWords, reelPalette, reelPlan } from './reel-format';
import { ART } from './design-art';
import { OCCASIONS } from './design-occasion';

const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE'];
const pal = reelPalette('#B4536A', null); const g = globalThis as { document?: unknown }; const before = g.document;
beforeAll(() => { g.document = { createElement: () => createCanvas(8, 8) }; }); afterAll(() => { handClear(); g.document = before; });
const lum = (x: string) => { const [r, gg, b] = [1, 3, 5].map((i) => { const v = parseInt(x.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gg + 0.0722 * b; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const words = (o: object = {}) => ({ headline: 'Soft nude, sharp shape', sub: 'Book your set', salon: 'Lumio Salon', link: '', accent: '#B4536A', dress: 'craft', trade: 'NAIL', lang: 'en', ...o });

describe('rt743 whose hand it is', () => {
  it('eleven trades, each with its own tools; a trade we cannot place keeps the older look', () => {
    const kits = TRADES.map((trade) => handOf(words({ trade }), pal)); expect(kits.every(Boolean)).toBe(true); expect(new Set(kits.map((k) => k!.art.join())).size).toBeGreaterThanOrEqual(10);
    for (const k of kits) { expect(k!.greeting).toBe(''); expect(ART[k!.art[0]]).toBeDefined(); expect(ART[k!.art[1]]).toBeDefined(); }
    expect(handOf(words({ trade: 'SOMETHING' }), pal)).toBeNull(); expect(handOf(null, pal)).toBeNull();
  });
  it('an occasion brings its own pieces and the greeting in the shop\'s language', () => {
    for (const occasion of OCCASIONS) { const k = handOf(words({ occasion }), pal)!; for (const a of k.art) expect(ART[a]).toBeDefined(); }
    expect(handOf(words({ occasion: 'christmas' }), pal)!.greeting).toBe('Merry Christmas'); expect(handOf(words({ occasion: 'tet', lang: 'vi', headline: 'Tuần này đi cùng bạn' }), pal)!.greeting).toBe('Chúc mừng năm mới');
  });
  it('the ink reads on both of the shop\'s papers, for every trade and day', () => {
    for (const trade of TRADES) for (const occasion of [undefined, ...OCCASIONS]) for (const n of [0, 1]) { const k = onPaper(handOf(words({ trade, occasion }), pal), n)!; expect(ratio(k.ink, k.page)).toBeGreaterThan(4.4); }
  });
  it('without a scratch canvas nothing is attempted', () => { const d = g.document; g.document = undefined; expect(handOf(words(), pal)).toBeNull(); g.document = d; });
});

describe('rt743 it paints', () => {
  const pic = () => { const c = createCanvas(90, 160); const x = c.getContext('2d'); x.fillStyle = '#8899aa'; x.fillRect(0, 0, 90, 160); return { el: c as unknown as CanvasImageSource, w: 90, h: 160 }; };
  const said = (run: (c: CanvasRenderingContext2D) => void) => { handClear(); const c = createCanvas(216, 384); const x = c.getContext('2d') as unknown as CanvasRenderingContext2D; const base = x.getTransform(); run(x); expect(x.globalAlpha).toBe(1); const m = x.getTransform(); expect([m.a, m.e, m.f]).toEqual([base.a, base.e, base.f]); return Buffer.from(c.getContext('2d').getImageData(0, 0, 216, 384).data); };
  const story = { kind: 'steps' as const, lines: ['Shape and prep', 'Two thin coats', 'Seal and shine'] };
  it('every way a reel is cut, from its first frame to its last, and leaves the canvas as it found it', () => {
    for (const f of REEL_FORMATS) { const plan = reelPlan(f, 3, 5, true, undefined, 'craft', 0); const p = [pic(), pic(), pic()]; const w = words();
      for (const [i, s] of plan.shots.entries()) { const T = s.at + s.len * 0.6; const px = said((c) => { paintShot(c, 216, 384, plan, i, s.len * 0.6, p, pal, null, 'craft', undefined, w); paintWords(c, 216, 384, plan, T, w, pal); paintStory(c, 216, 384, plan, T, story, w, pal); }); expect(px.some((v) => v > 0)).toBe(true); }
      said((c) => paintEnd(c, 216, 384, plan, 1.6, null, w, pal)); }
  });
  it('every scene of the board, and its ticket', () => {
    for (const scene of BOARD_NAMES) { const shot = { scene, srcs: Array.from({ length: BOARD_SCENES[scene].slots }, () => 0), len: 3, paper: 1, lean: 1 }; const w = words({ occasion: 'christmas' });
      said((c) => { paintBoard(c, 216, 384, shot, 2.4, [pic()], pal, 'craft', undefined, w); paintBoardWords(c, 216, 384, shot, 2.4, w, story.lines, pal, 'craft'); }); }
    said((c) => paintBoardEnd(c, 216, 384, 0, 1, 1.6, null, words(), pal, 'craft'));
  });
  it('two shops of one trade do not get the same frame', () => {
    const plan = reelPlan('beats', 3, 5, true, undefined, 'craft', 0); const one = (salon: string) => said((c) => paintEnd(c, 216, 384, plan, 1.6, null, words({ salon }), pal)); expect(one('Rose Nail Bar').equals(one('Kim Nails'))).toBe(false);
  });
});
