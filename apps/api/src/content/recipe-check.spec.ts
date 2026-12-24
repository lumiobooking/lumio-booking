import { checkRecipe } from './recipe-check';
import { ALL_RECIPES } from '../../../web/src/lib/design-recipes';

const good = () => JSON.parse(JSON.stringify(ALL_RECIPES.find((r) => r.key === 'mag-cover')));

describe('rt613 a recipe that arrives as data is checked before it is drawn', () => {
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('the hand-made "%s" passes, and comes back the same', (_k, r) => {
    const out = checkRecipe(JSON.parse(JSON.stringify(r)));
    expect(out.ok ? [] : out.why).toEqual([]);
    if (out.ok) expect(out.recipe).toEqual(JSON.parse(JSON.stringify(r)));
  });
  it('carries nothing through that it did not rebuild: an extra field and a made-up layer are gone or refused', () => {
    const r = good(); r.layers[0].text = 'CAM KẾT TĂNG DOANH THU'; r.note = 'x';
    const out = checkRecipe(r); expect(out.ok).toBe(true);
    if (out.ok) { expect(JSON.stringify(out.recipe)).not.toContain('CAM KẾT'); expect((out.recipe as unknown as Record<string, unknown>).note).toBeUndefined(); }
    const bad = good(); bad.layers.push({ k: 'words', text: 'free text' });
    expect(checkRecipe(bad).ok).toBe(false);
  });
  it('refuses a word role that is not one of the post\'s four', () => {
    const r = good(); r.layers.find((l: { k: string }) => l.k === 'text').role = 'slogan';
    expect(checkRecipe(r).ok).toBe(false);
  });
  it('refuses a sheet without the headline, or with it twice', () => {
    const a = good(); a.layers = a.layers.filter((l: { role?: string }) => l.role !== 'headline'); expect(checkRecipe(a).ok).toBe(false);
    const b = good(); b.layers.push(b.layers.find((l: { role?: string }) => l.role === 'headline')); expect(checkRecipe(b).ok).toBe(false);
  });
  it('refuses type too small for a phone, off the sheet, or outside the band a phone keeps on the wide sheet', () => {
    const a = good(); a.layers.find((l: { role?: string }) => l.role === 'cta').max = 14; expect(checkRecipe(a).ok).toBe(false);
    const b = good(); b.layers.find((l: { role?: string }) => l.role === 'headline').x = 600; expect(checkRecipe(b).ok).toBe(false);
    const c = good(); c.wide.find((l: { role?: string }) => l.role === 'cta').y = 820; expect(checkRecipe(c).ok).toBe(false);
  });
  it('refuses a colour that is not a named tone or a hex, and a key already in use', () => {
    const a = good(); a.layers.find((l: { k: string }) => l.k === 'text').c = 'url(http://x)'; expect(checkRecipe(a).ok).toBe(false);
    expect(checkRecipe(good(), new Set(['mag-cover'])).ok).toBe(false);
  });
  it('refuses a photo number the recipe does not have, and nonsense', () => {
    const a = good(); a.layers.find((l: { k: string }) => l.k === 'photo').i = 2; expect(checkRecipe(a).ok).toBe(false);
    expect(checkRecipe(null).ok).toBe(false); expect(checkRecipe('recipe').ok).toBe(false); expect(checkRecipe({ key: 'x' }).ok).toBe(false);
  });
});
