import { PAPERS, VOICES, freshLooks, freshReel, shopAccent, shopSig, shopWardrobe, wornLately } from './shop-signature';
import { RECIPES_BY_TRADE, recipesFor } from './design-recipes';
import { REELS_BY_TRADE, reelFormatFor } from './reel-formats';
import { designSpecFor } from './autopilot';
import { styleFor } from './design-style';

const shops = Array.from({ length: 40 }, (_, i) => `tenant-${i}-${(i * 7919).toString(16)}`);
const keys = (l: { key: string }[]) => l.map((r) => r.key).join(' ');

describe('rt621 every shop has its own hand', () => {
  it('a shop keeps its signature for good, and shops differ from one another', () => {
    for (const id of shops) expect(shopSig(id)).toEqual(shopSig(id));
    expect(new Set(shops.map((id) => shopSig(id).voice)).size).toBe(VOICES.length);
    expect(new Set(shops.map((id) => shopSig(id).paper)).size).toBe(PAPERS.length);
    expect(new Set(shops.map((id) => shopAccent(id, 'NAIL'))).size).toBeGreaterThanOrEqual(6);
  });
  it('a shop with no brand colour gets one of its own; a brand colour, or one read from its samples, is kept', () => {
    const st = styleFor('NAIL'); const p = { kind: 'photo' as const, assetIds: ['a'] };
    const o = { headline: 'Fresh set', lang: 'en' as const, salon: 'A', link: '', style: st };
    const a = designSpecFor(p, 0, { ...o, accent: '', shop: { id: shops[0] } }); const b = designSpecFor(p, 0, { ...o, accent: '', shop: { id: shops[1] } });
    expect(a.accent).toBe(shopAccent(shops[0], 'NAIL')); expect(a.sig).toEqual(shopSig(shops[0])); expect([a.accent, a.sig]).not.toEqual([b.accent, b.sig]);
    expect(designSpecFor(p, 0, { ...o, accent: '#123456', shop: { id: shops[0] } }).accent).toBe('#123456');
    expect(designSpecFor(p, 0, { ...o, accent: '', style: { ...st, accent: '#654321' }, shop: { id: shops[0] } }).accent).toBe('#654321');
  });
});

describe('rt621 one design is not put on every shop', () => {
  it('two shops of one trade, on the same day, are not offered the same three looks', () => {
    for (const trade of Object.keys(RECIPES_BY_TRADE)) {
      const trios = new Set(shops.map((id) => keys(recipesFor(trade, 3, 5, { id }))));
      expect(trios.size).toBeGreaterThan(shops.length * 0.7);
    }
  });
  it('each shop wears its own cut of the trade — not all of it, never fewer than nine, and not the same cut as its neighbour', () => {
    const nail = RECIPES_BY_TRADE.NAIL; const cuts = shops.map((id) => shopWardrobe(id, nail));
    for (const c of cuts) { expect(c.length).toBe(33); expect(new Set(c).size).toBe(33); } // rt691 + rt692: forty-six looks now, seven in ten of them
    expect(new Set(cuts.map((c) => keys([...c].sort((a, b) => a.key.localeCompare(b.key))))).size).toBeGreaterThan(30);
    expect(shopWardrobe('x', RECIPES_BY_TRADE.DENTAL).length).toBe(25);
  });
  it('the video edit starts at each shop’s own place', () => {
    expect(new Set(shops.map((id) => reelFormatFor('NAIL', 0, { id }))).size).toBe(REELS_BY_TRADE.NAIL.length);
  });
});

describe('rt621 a shop’s feed keeps changing', () => {
  it('what it wore lately is not offered again, and the three are always different', () => {
    const id = shops[3]; const worn: string[] = [];
    for (let day = 0; day < 30; day += 1) {
      const trio = recipesFor('NAIL', 3, day, { id, looks: worn });
      expect(new Set(trio.map((t) => t.key)).size).toBe(3);
      for (const t of trio) expect(worn.slice(0, 6)).not.toContain(t.key);
      worn.unshift(trio[0].key); // the first is chosen
    }
    expect(new Set(worn).size).toBeGreaterThanOrEqual(12); // the whole wardrobe gets worn, not a favourite few
  });
  it('with a small wardrobe it still offers three', () => {
    const w = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }];
    expect(freshLooks(w, 0, ['a', 'b', 'c', 'd']).length).toBe(3);
    expect(freshLooks(w, 0, ['a']).map((x) => x.key)).not.toContain('a');
    expect(freshLooks(w.slice(0, 2), 0)).toEqual([]);
  });
  it('a reel is not edited the way the last one was', () => {
    for (const id of shops) { let last: string | undefined; for (let i = 0; i < 6; i += 1) { const f = freshReel(REELS_BY_TRADE.SPA, id, 0, last); expect(f).not.toBe(last); last = f; } }
    expect(freshReel(['reveal'], 'x', 0, 'reveal')).toBe('reveal'); // a trade with one edit keeps it
  });
  it('reads what was worn from the shop’s own designs: the look chosen, and each reel’s edit', () => {
    expect(wornLately([
      { kind: 'photo', chosen: 1, options: [{ recipe: 'a' }, { recipe: 'b' }] }, { kind: 'reel', reel: 'beats' },
      { kind: 'photo', options: [{ recipe: 'c' }] }, null, 'x', { kind: 'photo', options: [{ template: {} }] },
    ])).toEqual({ looks: ['b', 'c'], reels: ['beats'], boards: [], marks: ['beats'] }); // (rt699: and the turns of its board reels)
  });
  it('without a shop the old choice is unchanged (older callers)', () => {
    // rt692: the list grew by the designer collection, so the third of three falls on another look; the first stays the trade's own
    expect(keys(recipesFor('NAIL', 1, 0))).toBe('taped-polaroid plaid-label pro-twin-crop');
    expect(keys(recipesFor('NAIL', 1, 0))).toBe(keys(recipesFor('NAIL', 1, 0, null)));
  });
});
