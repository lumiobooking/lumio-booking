import { REELS_BY_TRADE, REEL_FORMATS, reelFormatFor } from './reel-formats';
import { designSpecFor } from './autopilot';
import { styleFor } from './design-style';

describe('rt618 which way a trade\'s reel is edited', () => {
  it('each trade leads with its own manner', () => {
    expect(reelFormatFor('NAIL')).toBe('reveal'); expect(reelFormatFor('restaurant')).toBe('beats'); expect(reelFormatFor('SPA')).toBe('editorial'); expect(reelFormatFor('DENTAL')).toBe('explain');
  });
  it('turns from reel to reel, so a feed is not one edit repeated (and a redo gives another)', () => {
    for (const t of Object.keys(REELS_BY_TRADE)) expect(reelFormatFor(t, 1)).not.toBe(reelFormatFor(t, 0));
    expect(reelFormatFor('NAIL', 5)).toBe(reelFormatFor('NAIL', 0)); expect(reelFormatFor('NAIL', -1)).toBe('explain'); // rt696: five edits now (the board joined)
  });
  it('a trade we do not know edits as a service does; every listed format exists', () => {
    expect(reelFormatFor('GARDEN')).toBe('explain'); expect(reelFormatFor(null)).toBe('explain');
    for (const l of Object.values(REELS_BY_TRADE)) for (const f of l) expect(REEL_FORMATS).toContain(f);
  });
  it('a reel\'s design says how it is edited; a photo post\'s does not', () => {
    const o = { headline: 'Chrome French', lang: 'en' as const, accent: '#112233', salon: 'Lumio Salon', link: 'x', style: styleFor('NAIL') };
    expect((designSpecFor({ kind: 'video', assetIds: ['a'] }, 0, o) as { reel?: string }).reel).toBe('reveal');
    expect((designSpecFor({ kind: 'slideshow', assetIds: ['a', 'b'] }, 1, o) as { reel?: string }).reel).toBe('board'); // (rt696/rt703: the board is every trade's second edit, from one file up)
    expect((designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, o) as { reel?: string }).reel).toBeUndefined();
  });
});

import { reelCutNote } from './reel-formats';
describe('rt619 the screen says how a video was actually cut', () => {
  it('names the format when the new edit ran', () => { expect(reelCutNote('reveal', 'reveal')).toEqual({ name: 'Hook rồi lộ thành phẩm', ok: true }); });
  it('says so, and what to do, when a page without the new edit drew it', () => {
    const n = reelCutNote('beats', 'plain')!; expect(n.ok).toBe(false); expect(n.name).toContain('Ctrl+F5'); expect(n.name).toContain('Cắt nhanh theo nhịp');
  });
  it('a clip with speech keeps its own cut, and that is not an error', () => { expect(reelCutNote('reveal', 'spoken')!.ok).toBe(true); });
  it('claims nothing about a reel made before formats, or before the cut was recorded', () => {
    expect(reelCutNote(undefined, 'plain')).toBeNull(); expect(reelCutNote('reveal', undefined)).toBeNull();
  });
});

describe('rt638 design again does not come straight back', () => {
  const { REELS_BY_TRADE: T, reelFormatFor: fmt, reelSeed: seed } = require('./reel-formats');
  it('every trade has at least three edits', () => { for (const k of Object.keys(T)) expect(new Set(T[k]).size).toBeGreaterThanOrEqual(3); });
  it('rt704: presses of "design again" alternate the board with a full-screen edit, never the same twice running', () => {
    for (const k of Object.keys(T)) for (const id of ['shop-a', 'shop-b', 'cee85e3d']) {
      let last: string | undefined; const seen: string[] = [];
      for (let turn = 10; turn < 18; turn += 1) { const f = fmt(k, turn, { id, reels: last ? [last] : [] }); seen.push(f); last = f; }
      for (let i = 1; i < seen.length; i += 1) expect(seen[i]).not.toBe(seen[i - 1]);
      // every second one is the board (the edit whose structure differs); between them the trade's other edits take turns
      for (let i = 0; i + 1 < seen.length; i += 1) expect([seen[i], seen[i + 1]].filter((f) => f === 'board').length).toBe(1);
      const full = seen.filter((f) => f !== 'board'); for (let i = 1; i < full.length; i += 1) expect(full[i]).not.toBe(full[i - 1]);
      expect(new Set(full).size).toBeGreaterThanOrEqual(Math.min(3, new Set(T[k]).size - 1));
    }
  });
  it('the seed differs by shop and by turn, and is never zero', () => {
    expect(seed('shop-a', 3)).not.toBe(seed('shop-b', 3)); expect(seed('shop-a', 3)).not.toBe(seed('shop-a', 4)); expect(seed(null, 0)).toBeGreaterThan(0);
  });
});

describe('rt697 → rt703 a board is laid out from one file or more', () => {
  const { REELS_BY_TRADE: T, reelFormatFor: fmt, BOARD_MIN: MIN } = require('./reel-formats');
  it('with no file no trade gets a board; with one or more the board takes its turn like any other edit', () => {
    expect(MIN).toBe(1);
    for (const t of Object.keys(T)) { let boards = 0;
      for (let i = 0; i < 12; i += 1) for (const shop of [null, { id: 'shop-a' }, { id: 'shop-b', reels: ['reveal'] }]) {
        expect(fmt(t, i, shop, 0)).not.toBe('board');
        for (const n of [1, 2, 3, 5]) { if (fmt(t, i, shop, n) === 'board') boards += 1; expect(T[t]).toContain(fmt(t, i, shop, n)); }
      }
      expect(boards).toBeGreaterThan(0);
    }
  });
  it('without a count it turns exactly as before', () => { for (const t of Object.keys(T)) for (let i = 0; i < 6; i += 1) expect(fmt(t, i)).toBe(T[t][i % T[t].length]); });
});

describe('rt704 the screen tells a stale page from a real redesign', () => {
  it('a page that drew another edit than the one chosen is called out, with what to do', () => {
    const n = reelCutNote('board', 'reveal', 3)!; expect(n.ok).toBe(false);
    expect(n.name).toContain('Bảng dán ảnh làm tay'); expect(n.name).toContain('Ctrl+F5'); expect(n.name).toContain('3 lần');
  });
  it('says how many times the post has been designed again', () => {
    expect(reelCutNote('board', 'board', 2)).toEqual({ name: 'Bảng dán ảnh làm tay · đã thiết kế lại 2 lần', ok: true });
    expect(reelCutNote('reveal', 'reveal')).toEqual({ name: 'Hook rồi lộ thành phẩm', ok: true });
    expect(reelCutNote('reveal', 'reveal', 0)!.name).toBe('Hook rồi lộ thành phẩm');
  });
});
