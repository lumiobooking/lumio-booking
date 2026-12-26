import { PHOTO_SPARE, pickBin, type BinItem } from './plan-draft';

/**
 * rt690 — a photo post is three pictures when the library can spare them. A day that is not an album used to take
 * exactly one photo, so most posts went out as a single picture.
 */
const item = (id: string, o: Partial<BinItem> = {}): BinItem => ({ id, url: `https://m/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: id, quality: 7, flags: [], faceOk: false, createdAt: new Date('2026-12-01'), ...o });
const entry = { pillar: '', topic: 'Nail inspiration', detail: '', format: 'poster', day: '2026-12-29' };
const photos = (n: number) => Array.from({ length: n }, (_, i) => item(`p${i}`, { quality: 9 - (i % 3) }));

describe('rt690 how many photos a photo post takes', () => {
  it('three, of one kind, while the library has photos to spare', () => {
    const got = pickBin(photos(PHOTO_SPARE), entry, new Set());
    expect(got).toHaveLength(3);
    expect(new Set(got.map((a) => a.category))).toEqual(new Set(['result']));
  });
  it('one, when the library is thin — the rest are kept for the days after', () => {
    expect(pickBin(photos(PHOTO_SPARE - 1), entry, new Set())).toHaveLength(1);
    expect(pickBin(photos(2), entry, new Set())).toHaveLength(1);
  });
  it('photos already posted do not count as spare, and never an album of two', () => {
    const lib = photos(PHOTO_SPARE);
    const again = new Set(lib.slice(0, 2).map((a) => a.url));
    expect(pickBin(lib, entry, new Set(), undefined, { again })).toHaveLength(1);   // only four unused
    const mixed = [...photos(5).map((a, i) => ({ ...a, category: i < 2 ? 'result' : 'space' })), item('x', { category: 'team' })];
    expect([1, 3]).toContain(pickBin(mixed, entry, new Set()).length);
  });
  it('a file another post has taken is never picked, however many are asked for', () => {
    const lib = photos(8);
    const taken = new Set([lib[0].url, lib[1].url]);
    const got = pickBin(lib, entry, taken);
    expect(got).toHaveLength(3);
    expect(got.some((a) => taken.has(a.url))).toBe(false);
  });
});
