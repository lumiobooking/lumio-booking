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
    expect((designSpecFor({ kind: 'slideshow', assetIds: ['a', 'b'] }, 1, o) as { reel?: string }).reel).toBe('editorial'); // (rt697: two files are too few for a board, so the trade's other edits turn as before)
    expect((designSpecFor({ kind: 'slideshow', assetIds: ['a', 'b', 'c'] }, 1, o) as { reel?: string }).reel).toBe('board'); // (rt696: with three or more, the board is every trade's second edit)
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
  it('three presses of "design again" give three different edits, in any trade and shop', () => {
    for (const k of Object.keys(T)) for (const id of ['shop-a', 'shop-b', 'cee85e3d']) {
      let last: string | undefined; const seen: string[] = [];
      for (let turn = 10; turn < 13; turn += 1) { const f = fmt(k, turn, { id, reels: last ? [last] : [] }); seen.push(f); last = f; }
      expect(new Set(seen).size).toBe(3);
    }
  });
  it('the seed differs by shop and by turn, and is never zero', () => {
    expect(seed('shop-a', 3)).not.toBe(seed('shop-b', 3)); expect(seed('shop-a', 3)).not.toBe(seed('shop-a', 4)); expect(seed(null, 0)).toBeGreaterThan(0);
  });
});

describe('rt697 a board is only laid out when there is enough to lay on it', () => {
  const { REELS_BY_TRADE: T, reelFormatFor: fmt, BOARD_MIN: MIN } = require('./reel-formats');
  it('with one or two files no trade, no shop and no turn gets a board; with three or more it can', () => {
    expect(MIN).toBe(3);
    for (const t of Object.keys(T)) { let boards = 0;
      for (let i = 0; i < 12; i += 1) for (const shop of [null, { id: 'shop-a' }, { id: 'shop-b', reels: ['reveal'] }]) {
        for (const n of [0, 1, 2]) expect(fmt(t, i, shop, n)).not.toBe('board');
        if (fmt(t, i, shop, 3) === 'board') boards += 1; expect(T[t]).toContain(fmt(t, i, shop, 5));
      }
      expect(boards).toBeGreaterThan(0);
    }
  });
  it('without a count it turns exactly as before', () => { for (const t of Object.keys(T)) for (let i = 0; i < 6; i += 1) expect(fmt(t, i)).toBe(T[t][i % T[t].length]); });
});
