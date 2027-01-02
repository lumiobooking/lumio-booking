import { SHEET, colourOf, inkOn, paletteOf, photoIndex, photoTones, recipeFits, wordsFor } from './design-recipe';
import { RECIPES_BY_TRADE } from '../../../api/src/content/design-recipes';
import { TOPIC_TRADES, topicRefs } from '../../../api/src/content/design-topics';
import { ALL_RECIPES, recipeOf } from './design-recipes';
import { WIDE_SHEET } from './design-recipe';
import { widePlan } from './design-parts';
import { NAIL_RECIPES } from './design-recipes-nail';

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 255000; };

describe('rt607 a sheet takes its colours from the photo', () => {
  it('lends a pale tint and a deep shade of the same colour', () => {
    const t = photoTones([200, 120, 110]);
    expect(lum(t.tone)).toBeGreaterThan(0.8);
    expect(lum(t.toneDeep)).toBeLessThan(0.25);
  });
  it('leans a grey photo warm instead of giving plain grey', () => {
    const t = photoTones([128, 128, 128]);
    const n = parseInt(t.tone.slice(1), 16);
    expect((n >> 16) & 255).toBeGreaterThan(n & 255);
  });
  it('still has a palette when the photo cannot be read', () => {
    const p = paletteOf('#B4533C', null);
    expect(p.tone).toMatch(/^#[0-9A-F]{6}$/i);
    expect(p.accent).toBe('#B4533C');
  });
  it('picks ink that reads on the shop colour: cream on dark, dark on light', () => {
    expect(inkOn('#1F3A5F')).toBe('#FFF6E6');
    expect(inkOn('#F4D9C8')).toBe('#1B1917');
    expect(paletteOf('#F4D9C8', null).onAccent).toBe('#1B1917');
  });
  it('passes a plain hex through and resolves a named colour', () => {
    const p = paletteOf('#2F5D50', [10, 20, 30]);
    expect(colourOf('#123456', p)).toBe('#123456');
    expect(colourOf('accent', p)).toBe('#2F5D50');
  });
});

describe('rt607 a recipe draws only the post\u2019s own words', () => {
  const w = { headline: ' Short nails, big shine ', sub: 'Book your set', salon: 'Lumio Salon', link: 'lumiobooking.com/x', accent: '#000000' };
  it('maps each role to its words, trimmed', () => {
    expect(wordsFor('headline', w)).toBe('Short nails, big shine');
    expect(wordsFor('cta', w)).toBe('Book your set');
    expect(wordsFor('salon', w)).toBe('Lumio Salon');
    expect(wordsFor('link', w)).toBe('lumiobooking.com/x');
  });
  it('gives nothing for a role the post left empty', () => {
    expect(wordsFor('cta', { ...w, sub: '' })).toBe('');
  });
});

describe('rt607 photos go round again when a post has fewer than the layout shows', () => {
  it('reuses photos in order', () => {
    expect(photoIndex(2, 2)).toBe(0);
    expect(photoIndex(1, 2)).toBe(1);
    expect(photoIndex(undefined, 3)).toBe(0);
    expect(photoIndex(2, 0)).toBe(0);
  });
  it('refuses a layout that needs more photos than the post has', () => {
    const film = NAIL_RECIPES.find((r) => r.key === 'film-strip')!;
    expect(recipeFits(film, 1)).toBe(false);
    expect(recipeFits(film, 2)).toBe(true);
  });
});

describe('rt607 the nail library', () => {
  it('holds twenty looks, each with its own key and a name in both languages', () => {
    expect(NAIL_RECIPES).toHaveLength(20);
    expect(new Set(NAIL_RECIPES.map((r) => r.key)).size).toBe(20);
    for (const r of NAIL_RECIPES) { expect(r.name.vi).toBeTruthy(); expect(r.name.en).toBeTruthy(); }
  });
  it('has enough looks for a post with a single photo', () => {
    expect(NAIL_RECIPES.filter((r) => recipeFits(r, 1)).length).toBeGreaterThanOrEqual(15);
  });
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s shows a photo, the headline and the shop, once each', (_k, r) => {
    const texts = r.layers.filter((l) => l.k === 'text') as Extract<(typeof r.layers)[number], { k: 'text' }>[];
    expect(r.layers.some((l) => l.k === 'photo')).toBe(true);
    for (const role of ['headline', 'salon'] as const) expect(texts.filter((t) => t.role === role)).toHaveLength(1);
    expect(texts.filter((t) => t.role === 'cta').length).toBe(1);
    expect(texts.filter((t) => t.role === 'link').length).toBeLessThanOrEqual(1);
  });
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s keeps its type on the sheet and big enough to read on a phone', (_k, r) => {
    for (const l of r.layers) {
      if (l.k !== 'text') continue;
      expect(l.max).toBeGreaterThanOrEqual(20);
      if (l.rot && Math.abs(l.rot) > 45) continue; // set sideways: its box is measured before the turn
      expect(l.x).toBeGreaterThanOrEqual(40); expect(l.x + l.w).toBeLessThanOrEqual(SHEET.w - 40);
      expect(l.y).toBeGreaterThanOrEqual(40); expect(l.y + l.h).toBeLessThanOrEqual(SHEET.h - 36);
    }
  });
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s never asks for more photos than it says', (_k, r) => {
    const most = Math.max(...r.layers.map((l) => (l.k === 'photo' ? (l.i ?? 0) + 1 : 0)));
    expect(most).toBeLessThanOrEqual(r.photos[1]);
    expect(r.photos[0]).toBeLessThanOrEqual(r.photos[1]);
  });
});

// the API says which looks a trade has; the browser holds the drawings — the two lists must match

describe('rt607 the API and the browser agree on the library', () => {
  it('every look the API offers can be drawn, under the same name and photo count', () => {
    for (const r of [...Object.values(RECIPES_BY_TRADE).flat(), ...TOPIC_TRADES.flatMap(topicRefs)]) {
      const d = recipeOf(r.key);
      expect(d).not.toBeNull();
      expect(d!.name.vi).toBe(r.name);
      expect(d!.photos[0]).toBeLessThanOrEqual(r.min); expect(d!.photos[1]).toBeGreaterThanOrEqual(r.min); // rt766: offered only with a photo for every window; an older post of fewer can still be drawn
    }
  });
  it('every nail look drawn is on offer to nail salons, and every look drawn is on offer to some trade', () => {
    // rt691: a nail salon wears its own twenty and the twenty made by hand
    expect(RECIPES_BY_TRADE.NAIL.map((r) => r.key).filter((k) => !k.startsWith('craft-') && !k.startsWith('pro-')).sort()).toEqual(NAIL_RECIPES.map((r) => r.key).sort());
    expect(RECIPES_BY_TRADE.NAIL.filter((r) => r.key.startsWith('craft-'))).toHaveLength(20);
    const offered = new Set([...Object.values(RECIPES_BY_TRADE).flat(), ...TOPIC_TRADES.flatMap(topicRefs)].map((r) => r.key)); // rt740: the topic sheets are offered by a post's day or subject
    for (const r of ALL_RECIPES) expect(offered.has(r.key)).toBe(true);
    expect(new Set(ALL_RECIPES.map((r) => r.key)).size).toBe(ALL_RECIPES.length);
  });
  it('an unknown key is no recipe, so the post falls back to its composition', () => {
    expect(recipeOf('nope')).toBeNull(); expect(recipeOf(undefined)).toBeNull();
  });
});


describe('rt608 every look has a wide form for Google and a place for the occasion seal', () => {
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s wide: photo, headline, shop and invitation once each', (_k, r) => {
    const texts = r.wide.filter((l) => l.k === 'text') as Extract<(typeof r.wide)[number], { k: 'text' }>[];
    expect(r.wide.some((l) => l.k === 'photo')).toBe(true);
    for (const role of ['headline', 'salon', 'cta'] as const) expect(texts.filter((t) => t.role === role)).toHaveLength(1);
    const most = Math.max(...r.wide.map((l) => (l.k === 'photo' ? (l.i ?? 0) + 1 : 0)));
    expect(most).toBeLessThanOrEqual(r.photos[1]);
  });
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s wide: type stays inside the band a phone keeps (16:9)', (_k, r) => {
    const top = (WIDE_SHEET.h - (WIDE_SHEET.w * 9) / 16) / 2; const bottom = WIDE_SHEET.h - top;
    for (const l of r.wide) {
      if (l.k !== 'text' || (l.rot && Math.abs(l.rot) > 45)) continue;
      expect(l.y).toBeGreaterThanOrEqual(top); expect(l.y + l.h).toBeLessThanOrEqual(bottom);
      expect(l.x).toBeGreaterThanOrEqual(40); expect(l.x + l.w).toBeLessThanOrEqual(WIDE_SHEET.w - 40);
      expect(l.max).toBeGreaterThanOrEqual(18);
    }
  });
  it.each(ALL_RECIPES.map((r) => [r.key, r] as const))('%s keeps its seal on the sheet, and on the wide one inside the kept band', (_k, r) => {
    for (const v of [...r.seal, ...r.sealWide]) { expect(v).toBeGreaterThan(0.08); expect(v).toBeLessThan(0.93); }
    expect(r.sealWide[1] * WIDE_SHEET.h - 84).toBeGreaterThanOrEqual(112);
    expect(r.sealWide[1] * WIDE_SHEET.h + 84).toBeLessThanOrEqual(788);
  });
  it('the wide cover of an option keeps that option\u2019s recipe', () => {
    const plan = widePlan({ kind: 'photo', compose: 'swatch', options: [{ compose: 'swatch', recipe: 'mag-cover' }, { compose: 'swatch', recipe: 'ticket' }, { compose: 'grid' }] });
    expect(plan).toEqual([{ key: 'swatch', opt: 0, recipe: 'mag-cover' }, { key: 'swatch', opt: 1, recipe: 'ticket' }, { key: 'grid', opt: 2 }]);
  });
});
