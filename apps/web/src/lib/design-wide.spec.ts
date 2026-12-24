import { safeBand, slideFit, WIDE, FEED } from './design-wide';
import { widePlan } from './design-parts';

describe('rt596 — the wide cover keeps its words where a phone shows them', () => {
  it('a 1200×900 picture cut to 16:9 keeps the middle 675 px', () => {
    expect(safeBand(WIDE.w, WIDE.h)).toEqual({ top: 112.5, bottom: 787.5 });
  });
  it('a picture already 16:9 or wider keeps everything', () => {
    expect(safeBand(1600, 900)).toEqual({ top: 0, bottom: 900 });
    expect(safeBand(2000, 900)).toEqual({ top: 0, bottom: 900 });
  });
});

describe('rt596 — how an album picture goes into the cover’s 4:5', () => {
  it('phone photos (3:4, 4:3, square) are cut to fill', () => {
    expect(slideFit(3000, 4000)).toBe('crop');
    expect(slideFit(4000, 3000)).toBe('crop');
    expect(slideFit(2000, 2000)).toBe('crop');
    expect(slideFit(FEED.w, FEED.h)).toBe('crop');
  });
  it('a wide panorama or a before/after pair is set whole, not cut in half', () => {
    expect(slideFit(4000, 2250)).toBe('whole');   // 16:9
    expect(slideFit(3000, 1000)).toBe('whole');
  });
  it('a picture with no size is not judged', () => { expect(slideFit(0, 0)).toBe('crop'); });
});

describe('rt596 — which wide covers are drawn', () => {
  it('a single design is drawn in its own composition, the house style as a poster', () => {
    expect(widePlan({ kind: 'photo', compose: 'ticket' })).toEqual([{ key: 'ticket' }]);
    expect(widePlan({ kind: 'photo' })).toEqual([{ key: 'poster' }]);
  });
  it('each composition on offer gets its own, numbered as its cover is', () => {
    expect(widePlan({ kind: 'photo', options: [{ compose: 'swatch' }, { compose: 'grid' }, { compose: 'poster' }] }))
      .toEqual([{ key: 'swatch', opt: 0 }, { key: 'grid', opt: 1 }, { key: 'poster', opt: 2 }]);
  });
  it('a designer’s uploaded template has no wide form: none is drawn for it', () => {
    expect(widePlan({ kind: 'photo', options: [{ template: { image: 'https://x/t.png' } }, { template: { image: 'https://x/u.png' } }] })).toEqual([]);
  });
  it('a reel has none', () => { expect(widePlan({ kind: 'reel' })).toEqual([]); });
});

import { markCorner, markText } from './design-wide';

describe('rt615 the shop\u2019s signature on an album picture', () => {
  it('goes in the corner farthest from what the photo is about', () => {
    expect(markCorner([0.3, 0.3])).toBe('br'); expect(markCorner([0.75, 0.8])).toBe('tl'); expect(markCorner([0.2, 0.85])).toBe('tr'); expect(markCorner([0.8, 0.2])).toBe('bl');
  });
  it('sits at the foot of the picture when nothing says otherwise', () => {
    expect(markCorner()).toBe('br'); expect(markCorner([0.5, 0.4])).toBe('br');
  });
  it('is the shop\u2019s own name in capitals, Vietnamese marks kept, a long name cut at a word', () => {
    expect(markText('Lumio Salon')).toBe('LUMIO SALON'); expect(markText('  Tiệm Trà   Vườn Nắng ')).toBe('TIỆM TRÀ VƯỜN NẮNG');
    expect(markText('The Very Long Named Beauty Studio And Day Spa')).toBe('THE VERY LONG NAMED BEAUTY');
  });
  it('a post with no shop name gets no mark', () => { expect(markText('')).toBe(''); expect(markText(undefined)).toBe(''); });
});
