import { designKindFor, draftAsk } from './plan-draft';

// rt589: every plan draft is handed to the designer machine with what to draw.
const photo = (id: string) => ({ id, mediaType: 'image' });
const clip = (id: string) => ({ id, mediaType: 'video' });

describe('what the machine designs for a plan day', () => {
  it('nothing picked: nothing to design', () => {
    expect(designKindFor('video', [])).toBeNull();
  });
  it('a clip becomes a reel', () => {
    expect(designKindFor('video', [clip('c1')])).toEqual({ kind: 'video', assetIds: ['c1'] });
  });
  it('photos for a video day become a photo reel', () => {
    expect(designKindFor('reel', [photo('a'), photo('b'), photo('c')])).toEqual({ kind: 'slideshow', assetIds: ['a', 'b', 'c'] });
  });
  it('rt710: one photo for a video day is still a video (one source, cut four ways)', () => {
    expect(designKindFor('video', [photo('a')])).toEqual({ kind: 'slideshow', assetIds: ['a'] });
  });
  it('a poster day gets a designed cover; an album keeps its slides', () => {
    expect(designKindFor('poster', [photo('a')])).toEqual({ kind: 'photo', assetIds: ['a'] });
    expect(designKindFor('album', [photo('a'), photo('b')])).toEqual({ kind: 'carousel', assetIds: ['a', 'b'] });
  });
  it('the caption ask puts the picture headline first, in the caption language', () => {
    const ask = draftAsk({ shop: 'Vy Vy Nails', city: 'Mesa', trade: 'nail salon', lang: 'en', topic: 'Mẫu mùa đông', brief: '', month: 'January', hasMedia: '' });
    expect(ask).toMatch(/First line: a headline for the picture, at most 5 words, in the same language as the caption/);
    expect(ask).not.toMatch(/Reply with the caption only/);
  });
});
