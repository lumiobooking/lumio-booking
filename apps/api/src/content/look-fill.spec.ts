import { ALL_RECIPES } from '../../../web/src/lib/design-recipes';
import { fillsLead, leadLayers, sheetLayers, SQUARE_SHEET } from '../../../web/src/lib/design-recipe';
import { fullEnough, HIDDEN_MOST, lookFill, subjectHidden, thinType, windowsOf } from './look-fill';
import { AIRY, HIDES, QUIET, RECIPES_BY_TRADE, TALL, autoLook, recipesFor, suitsCount } from './design-recipes';
import { ANY, TOPIC_TRADES, isHand, topicRefs } from './design-topics';
import { mayRestyle } from './hand-restyle';

describe('rt721 no picture is lost in the middle of its tile', () => {
  it('the lists are what the drawings measure', () => {
    expect([...HIDES].sort()).toEqual(ALL_RECIPES.filter((r) => subjectHidden(r.layers) > HIDDEN_MOST).map((r) => r.key).sort());
    for (const r of ALL_RECIPES) if (!HIDES.has(r.key)) { expect(subjectHidden(sheetLayers(r.layers, SQUARE_SHEET.h))).toBeLessThanOrEqual(HIDDEN_MOST); if (fillsLead(r)) expect(subjectHidden(leadLayers(r.layers))).toBeLessThanOrEqual(HIDDEN_MOST); }
    expect([...AIRY].sort()).toEqual(ALL_RECIPES.filter((r) => lookFill(r.layers) < fullEnough(r.photos[0])).map((r) => r.key).sort());
    expect([...TALL].sort()).toEqual(ALL_RECIPES.filter(fillsLead).map((r) => r.key).sort());
  });
  it('every trade, every shop, every number: three different looks, all of which hold up', () => {
    for (const trade of [...Object.keys(RECIPES_BY_TRADE), 'UNKNOWN']) for (const pictures of [1, 2, 3, 4, 5, 6]) for (const id of ['A', 'B', 'c9', 'tiem-7']) for (let day = 0; day < 40; day += 1) {
      const photos = pictures <= 3 ? pictures : pictures - 1; const got = recipesFor(trade, photos, day, { id, looks: ['mag-cover', 'ticket'] }, pictures);
      expect(new Set(got.map((r) => r.key)).size).toBe(3); expect(got.every((r) => suitsCount(r.key, pictures))).toBe(true);
    }
  });
  it('a look keeps its words on the square page', () => {
    for (const r of ALL_RECIPES) for (const l of sheetLayers(r.layers, SQUARE_SHEET.h)) if (l.k === 'text' && Math.abs(l.rot ?? 0) !== 90) { expect(l.y).toBeGreaterThanOrEqual(-1); expect(l.y + l.h).toBeLessThanOrEqual(SQUARE_SHEET.h + 1); }
  });
});

describe('rt766 no photo twice in one design, and not the quiet manner the CEO turned down', () => {
  const windows = new Map(ALL_RECIPES.map((r) => [r.key, windowsOf(r.layers)]));
  it('the lists are what the drawings show', () => {
    for (const r of [...Object.values(RECIPES_BY_TRADE).flat(), ...TOPIC_TRADES.flatMap((t) => topicRefs(t))]) expect([r.key, r.min]).toEqual([r.key, Math.max(1, windows.get(r.key)!)]);
    for (const r of ALL_RECIPES) { const seen = r.layers.flatMap((l) => (l.k === 'photo' && !l.blur ? [l.i ?? 0] : [])); expect([r.key, new Set(seen).size]).toEqual([r.key, seen.length]); expect(r.photos[1]).toBeGreaterThanOrEqual(seen.length); expect([r.key, windowsOf(r.wide) <= Math.max(1, seen.length)]).toEqual([r.key, true]); }
    expect([...QUIET].sort()).toEqual(ALL_RECIPES.filter((r) => !isHand(r.key) && (thinType(r.layers) || AIRY.has(r.key))).map((r) => r.key).sort());
  });
  it('whatever the trade, the shop, the day and the number of pictures: three looks, each photo once, none of the quiet ones', () => {
    for (const trade of [...TOPIC_TRADES, 'UNKNOWN']) for (const pictures of [1, 2, 3, 4, 5]) for (const purpose of [ANY, 'dichvu', 'ketqua', 'quytrinh', 'valentine', 'noel']) for (const id of ['A', 'tiem-7']) for (let day = 0; day < 24; day += 1) {
      const photos = pictures <= 3 ? pictures : pictures - 1; const got = recipesFor(trade, photos, day, { id, looks: [] }, pictures, purpose).map((r) => r.key);
      expect(new Set(got).size).toBe(3); for (const k of got) { expect(QUIET.has(k)).toBe(false); expect(windows.get(k)!).toBeLessThanOrEqual(photos); }
    }
  });
  it('the feed still turns: a nail shop of one-photo posts meets many looks in two months', () => {
    const seen = new Set<string>(); let worn: string[] = [];
    for (let d = 0; d < 60; d += 1) { const g = recipesFor('NAIL', 1, d, { id: 'A', looks: worn }, 1, ['dichvu', 'ketqua', 'kienthuc', 'gioithieu', 'hoidap', 'datlich', 'quytrinh'][d % 7]).map((r) => r.key); g.forEach((k) => seen.add(k)); worn = [...g, ...worn].slice(0, 12); }
    expect(seen.size).toBeGreaterThan(24);
  });
  it('a waiting draft in such a look is drawn once more, by the machine only', () => {
    const now = new Date(); const p = (spec: Record<string, unknown>) => ({ status: 'draft', stage: 'review', designState: 'done', scheduledAt: new Date(now.getTime() + 80 * 3_600_000), media: [{ url: 'u1' }], designSpec: { kind: 'photo', assetIds: ['a'], options: [{ recipe: 'noel-nail-a' }, { recipe: 'pro-twin-crop' }, { recipe: 'dichvu-nail-a' }], chosen: 1, rendered: ['u0', 'u1', 'u2'], ...spec } });
    expect(autoLook('pro-twin-crop', 1)).toBe(false); expect(autoLook('dichvu-nail-b', 1)).toBe(false); expect(autoLook('dichvu-nail-b', 2)).toBe(true); expect(autoLook('learned-x', 1)).toBe(true);
    expect(mayRestyle(p({}), now)).toBe(true); expect(mayRestyle(p({ hand: 1, redo: 1 }), now)).toBe(true); // also one drawn again in rt743
    expect(mayRestyle(p({ look: 2 }), now)).toBe(false); expect(mayRestyle(p({ redo: 1 }), now)).toBe(false); expect(mayRestyle(p({ pickedBy: 'team' }), now)).toBe(false); expect(mayRestyle(p({ chosen: 2, rendered: ['u0', 'u2', 'u1'] }), now)).toBe(false);
  });
});
