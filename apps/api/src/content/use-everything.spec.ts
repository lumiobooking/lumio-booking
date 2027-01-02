/**
 * rt699 — EVERYTHING PUT INTO THE SYSTEM IS USED, AND IN TURN.
 * The CEO's rule (27/12/2026): every look, scene and edit added must be used across the shops, by occasion, season
 * and each shop's own style, and rotated so content and design do not repeat. This runs the real choosers over many
 * shops and many posts and holds them to it — a look that no shop could ever be given, or a shop that is shown the
 * same thing twice running, fails here.
 */
import { HIDES, RECIPES_BY_TRADE, recipesFor } from './design-recipes';
import { DRESS_BY_TRADE, REELS_BY_TRADE, reelDressFor, reelFormatFor, reelSeed } from './reel-formats';
import { nextBoardTurn, wornLately } from './shop-signature';
import { designSpecFor } from './autopilot';
import { styleFor } from './design-style';
import { BOARD_SETS, boardScenes } from '../../../web/src/lib/reel-board';
import { OCCASIONS, OCCASION_LOOK } from '../../../web/src/lib/design-occasion';
import { occasionOf } from './design-occasion';

const SHOPS = 40;
describe('rt699 — everything in the library is used, and nothing comes round twice running', () => {
  it('photo posts: every look of every trade is worn by some shop; a shop never gets a look its last post had; each shop wears most of its trade\u2019s looks', () => {
    for (const t of Object.keys(RECIPES_BY_TRADE)) {
      const all = (RECIPES_BY_TRADE as Record<string, { key: string }[]>)[t].map((r) => r.key).filter((k) => !HIDES.has(k) /* rt721: its card hides the photo */); const used = new Set<string>();
      for (let s = 0; s < SHOPS; s += 1) { const worn: string[] = []; const mine = new Set<string>(); let prev: string[] = [];
        for (let i = 0; i < 30; i += 1) {
          const r = recipesFor(t, i % 3 === 0 ? 4 : 1, i, { id: `shop-${t}-${s}`, looks: worn }, i % 6 === 0 ? 1 : i % 3 === 0 ? 4 : 1).map((x) => x.key);
          expect(r).toHaveLength(3); expect(new Set(r).size).toBe(3); expect(r.filter((k) => prev.includes(k))).toEqual([]);
          prev = r; for (const k of r) { used.add(k); mine.add(k); } worn.unshift(...r); worn.length = Math.min(worn.length, 30);
        }
        expect(mine.size).toBeGreaterThanOrEqual(Math.floor(all.length * 0.6));
      }
      expect(all.filter((k) => !used.has(k))).toEqual([]);
    }
  });

  it('reels: every edit of a trade is used in turn and never twice running', () => {
    for (const t of Object.keys(REELS_BY_TRADE)) for (let s = 0; s < SHOPS; s += 1) {
      const reels: string[] = []; const seen = new Set<string>();
      for (let i = 0; i < 24; i += 1) { const f = reelFormatFor(t, i, { id: `shop-${t}-${s}`, reels }, 4); expect(f).not.toBe(reels[0]); reels.unshift(f); seen.add(f); }
      expect([...seen].sort()).toEqual([...REELS_BY_TRADE[t]].sort());
    }
  });

  it('board reels: a shop\u2019s next board shows none of its last board\u2019s scenes, and all twenty come round in five boards', () => {
    for (const t of Object.keys(DRESS_BY_TRADE)) { const d = reelDressFor(t); const everyShop = new Set<string>();
      for (let s = 0; s < SHOPS; s += 1) { const id = `shop-${t}-${s}`; const boards: number[] = []; let prev: string[] = []; const five = new Set<string>();
        for (let b = 0; b < 5; b += 1) {
          const turn = nextBoardTurn(boards); boards.unshift(turn);
          const sc = boardScenes(d, 4, reelSeed(id, b * 4 + s), true, 4, turn).map((x) => x.scene); // (the post's own index moves between boards; the shop's order must not)
          expect(sc).toHaveLength(4); expect(sc.filter((x) => prev.includes(x))).toEqual([]); prev = sc; for (const x of sc) { five.add(x); everyShop.add(x); }
        }
        expect(five.size).toBe(20);
      }
      expect(BOARD_SETS[d].filter((x) => !everyShop.has(x))).toEqual([]);
    }
  });

  it('two shops of one trade do not walk their scenes in the same order', () => {
    const orders = new Set<string>(); for (let s = 0; s < SHOPS; s += 1) orders.add(boardScenes('craft', 4, reelSeed(`shop-${s}`, 0), true, 4, 0).map((x) => x.scene).join());
    expect(orders.size).toBeGreaterThanOrEqual(15);
  });

  it('a post with fewer pictures or no lines still walks on: its board shares at most one scene with the shop\u2019s last', () => {
    let worst = 0;
    for (let s = 0; s < SHOPS; s += 1) { let prev: string[] = [];
      for (let b = 0; b < 8; b += 1) { const sc = boardScenes('dish', b % 2 ? 3 : 4, reelSeed(`mix-${s}`, b * 5), b % 3 === 0, 4, b).map((x) => x.scene); worst = Math.max(worst, sc.filter((x) => prev.includes(x)).length); prev = sc; } }
    expect(worst).toBeLessThanOrEqual(1);
  });

  it('the turn is carried on the reel\u2019s own design and read back from the shop\u2019s own posts', () => {
    expect(nextBoardTurn([])).toBe(0); expect(nextBoardTurn(undefined)).toBe(0); expect(nextBoardTurn([3, 1, 2])).toBe(4); expect(nextBoardTurn([NaN, -1])).toBe(0);
    const w = wornLately([{ kind: 'reel', reel: 'board', boardTurn: 2 }, { kind: 'reel', reel: 'reveal', boardTurn: 9 }, { kind: 'photo', options: [{ recipe: 'a' }] }, { kind: 'reel', reel: 'board' }, null]);
    expect(w.boards).toEqual([2]); expect(w.reels).toEqual(['board', 'reveal', 'board']); expect(w.looks).toEqual(['a']);
    const o = { headline: 'h', lang: 'en' as const, accent: '', salon: 'S', link: 'l', music: true, style: styleFor('NAIL'), shop: { id: 'shop-x', reels: [] as string[], boards: [4] } };
    let found = false;
    for (let i = 0; i < 6; i += 1) { const spec = designSpecFor({ kind: 'video', assetIds: ['a', 'b', 'c'] }, i, o) as { reel?: string; boardTurn?: number };
      if (spec.reel === 'board') { expect(spec.boardTurn).toBe(5); found = true; } else expect('boardTurn' in spec).toBe(false); }
    expect(found).toBe(true);
  });

  it('occasions: every occasion the API can name has its own colours and seal for the designs, in the shop\u2019s language', () => {
    const named = [['2026-12-20', 'Christmas nails'], ['2026-12-30', 'Happy New Year'], ['2027-01-20', 'Tết'], ['2027-02-10', 'Valentine'], ['2027-05-05', "Mother's Day"], ['2026-10-20', 'Halloween'], ['2026-11-20', 'Thanksgiving'], ['2026-11-27', 'Black Friday'], ['2027-03-07', "Women's Day"], ['2027-03-27', 'Easter'], ['2027-06-18', "Father's Day"], ['2027-09-14', 'Trung Thu'], ['2027-10-19', 'Phụ nữ Việt Nam 20/10'], ['2027-11-19', 'Nhà giáo 20/11']].map(([d, t]) => occasionOf(d, t));
    expect(named.every(Boolean)).toBe(true); expect([...new Set(named)].sort()).toEqual([...OCCASIONS].sort());
    for (const k of OCCASIONS) { expect(OCCASION_LOOK[k].accent).toMatch(/^#[0-9A-F]{6}$/i); for (const l of ['en', 'vi', 'fr'] as const) expect(OCCASION_LOOK[k][l].every((x) => x.length > 1)).toBe(true); }
    expect(occasionOf('2026-12-20', 'Gel care tips')).toBeNull(); // a post that is not about the day is not dressed for it
  });
});
