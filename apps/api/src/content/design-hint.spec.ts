import { HINT_TITLE, brainKnobs, cleanKnobs, readBrain, splitRecipe } from '../ai-video/av.brain';
import { composesFor, composesWith, withHouseStyle, styleFor } from './design-style';

/**
 * rt688 — a hint given at "Thiết kế lại" (words, sample pictures, a clip) is learned into ONE shop's style memory and
 * steers its designs: which composition a photo post wears first, and the knobs the designers already read.
 */
describe('rt688 a hint steers the design', () => {
  it('the composition a hint names leads the options, when the post can wear it', () => {
    const trade = composesFor('NAIL', 3, 0);
    expect(trade[0]).toBe('swatch');
    expect(composesWith(trade, 'poster', 3)).toEqual(['poster', 'swatch', 'grid']);
    expect(composesWith(trade, 'tag', 3)[0]).toBe('tag');            // a composition from outside the trade's own list is allowed: the shop asked for it
    expect(composesWith(composesFor('NAIL', 1, 0), 'grid', 1)).toEqual(composesFor('NAIL', 1, 0));   // one photo cannot be a grid
    expect(composesWith(trade, 'not-a-layout', 3)).toEqual(trade);
    expect(composesWith(trade, null, 3)).toEqual(trade);
  });
  it('only compositions the designer can draw are kept from what the AI answers', () => {
    expect(cleanKnobs({ compose: 'ritual', pace: 'fast' })).toMatchObject({ compose: 'ritual', pace: 'fast' });
    expect(cleanKnobs({ compose: 'hologram' }).compose).toBeUndefined();
    const { recipe, knobs } = splitRecipe('Chữ to ở trên; nền sáng\nKNOBS: {"compose":"poster","type":"editorial","accent":"#c98b7a"}');
    expect(recipe).toBe('Chữ to ở trên; nền sáng');
    expect(knobs).toEqual({ compose: 'poster', type: 'editorial', accent: '#C98B7A' });
  });
  it('a hint in words is kept as a sample of its own kind, and the newest hint wins key by key', () => {
    const brain = readBrain({ samples: [
      { id: 'new', title: `${HINT_TITLE} · 2026-12-26 · chữ to`, recipe: 'chữ to', createdAt: '', kind: 'text', knobs: { compose: 'poster' } },
      { id: 'old', title: 'Mẫu tiệm gửi', recipe: 'thẻ giấy', createdAt: '', kind: 'photo', knobs: { compose: 'tag', type: 'friendly' } },
    ] });
    expect(brain.samples.map((s) => s.kind)).toEqual(['text', 'photo']);
    expect(brainKnobs(brain)).toMatchObject({ compose: 'poster', type: 'friendly' });
  });
  it('one shop\'s hint never reaches another shop: two memories, two designs, the trade table untouched', () => {
    const a = brainKnobs(readBrain({ samples: [{ id: '1', title: 't', recipe: 'r', createdAt: '', kind: 'text', knobs: { compose: 'poster', accent: '#AA3355', pace: 'fast' } }] }));
    const b = brainKnobs(readBrain({ samples: [] }));
    const trade = styleFor('NAIL');
    const before = JSON.stringify(trade);
    expect(withHouseStyle(trade, a).accent).toBe('#AA3355');
    expect(withHouseStyle(trade, b)).toEqual(trade);
    expect(composesWith(composesFor('NAIL', 3, 0), b.compose, 3)).toEqual(composesFor('NAIL', 3, 0));
    expect(JSON.stringify(styleFor('NAIL'))).toBe(before);
  });
});
