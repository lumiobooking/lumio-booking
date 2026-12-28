import { ALL_RECIPES } from '../../../web/src/lib/design-recipes';
import { fillsLead, leadLayers, sheetLayers, SQUARE_SHEET } from '../../../web/src/lib/design-recipe';
import { fullEnough, HIDDEN_MOST, lookFill, subjectHidden } from './look-fill';
import { AIRY, HIDES, RECIPES_BY_TRADE, TALL, recipesFor, suitsCount } from './design-recipes';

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
