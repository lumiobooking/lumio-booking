import { brainKnobs, cleanKnobs, publicImageUrl, readBrain, sampleLinkOk, splitRecipe } from './av.brain';
import { styleFor, withHouseStyle } from '../content/design-style';

describe('rt518 — each salon learns its own style from its own samples', () => {
  it('the KNOBS line is taken off the recipe and kept as numbers', () => {
    const r = splitRecipe('Phụ đề hộp kem ở dưới; nhịp nhanh; cảm giác trẻ trung.\nKNOBS: {"layout":"band","pace":"fast","accent":"#ff3366","fx":["sparkle","laser"],"voice":"Thân mật, câu ngắn, 1 emoji","bogus":1}');
    expect(r.recipe).toBe('Phụ đề hộp kem ở dưới; nhịp nhanh; cảm giác trẻ trung.');
    expect(r.knobs).toEqual({ layout: 'band', pace: 'fast', accent: '#FF3366', fx: ['sparkle'], voice: 'Thân mật, câu ngắn, 1 emoji' });
  });

  it('a recipe without knobs still works', () => {
    expect(splitRecipe('Chỉ có công thức.')).toEqual({ recipe: 'Chỉ có công thức.', knobs: {} });
    expect(cleanKnobs({ layout: 'poster', accent: 'red', pace: 'warp' })).toEqual({});
  });

  it('the newest sample wins key by key', () => {
    const b = readBrain({ samples: [
      { id: 'new', recipe: 'x'.repeat(50), knobs: { pace: 'slow' } },
      { id: 'old', recipe: 'y'.repeat(50), knobs: { pace: 'fast', mood: 'upbeat' } },
    ] });
    expect(brainKnobs(b)).toEqual({ pace: 'slow', mood: 'upbeat' });
  });

  it('two salons with different samples get different designs from the same trade', () => {
    const a = withHouseStyle(styleFor('NAIL'), { layout: 'band', pace: 'fast', mood: 'upbeat', accent: '#FF3366' });
    const b = withHouseStyle(styleFor('NAIL'), { layout: 'editorial', pace: 'slow', mood: 'elegant' });
    expect(a.layouts[0]).toBe('band');
    expect(b.layouts[0]).toBe('editorial');
    expect(a.photoHold).toBeLessThan(b.photoHold);
    expect(a.accent).toBe('#FF3366');
    // the shared trade table is not touched
    expect(styleFor('NAIL').layouts[0]).toBe('card');
    expect(withHouseStyle(styleFor('NAIL'), {})).toBe(styleFor('NAIL'));
  });

  it('only https links of known social and design sites are read', () => {
    expect(sampleLinkOk('https://www.tiktok.com/@shop/video/123')).toBeTruthy();
    expect(sampleLinkOk('https://youtu.be/abc')).toBeTruthy();
    expect(sampleLinkOk('http://www.tiktok.com/x')).toBeNull();
    expect(sampleLinkOk('https://evil.example.com/tiktok.com')).toBeNull();
    expect(sampleLinkOk('https://tiktok.com.evil.io/x')).toBeNull();
  });

  it('the cover picture must be a public https host', () => {
    expect(publicImageUrl('https://p16-sign.tiktokcdn-us.com/a.jpeg?x=1&amp;y=2')).toBe('https://p16-sign.tiktokcdn-us.com/a.jpeg?x=1&y=2');
    expect(publicImageUrl('https://169.254.169.254/latest')).toBeNull();
    expect(publicImageUrl('https://localhost/a.png')).toBeNull();
    expect(publicImageUrl('http://cdn.x.com/a.png')).toBeNull();
  });
});
