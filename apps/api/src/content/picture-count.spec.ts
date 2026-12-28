import { KEEP_SPARE, SLOT_COUNTS, countFor, countOf, photosFor, pickCount, type PicCount } from './picture-count';
import { PlanDraftService } from './plan-draft.service';
import { pickBin, type BinItem } from './plan-draft';

describe('rt720 how many pictures a post shows', () => {
  it('goes by the subject: one for something to read, many where there is much to see', () => {
    expect(pickCount({ slot: 'offer', have: 40 })).toBe(1); expect(pickCount({ slot: 'review', have: 40 })).toBe(1); expect(pickCount({ slot: 'engage', have: 40 })).toBe(2);
    expect(pickCount({ slot: 'hero', have: 40 })).toBe(3); expect(pickCount({ slot: 'result', have: 40 })).toBe(4); expect(pickCount({ slot: 'space', have: 40 })).toBe(5);
    for (const list of Object.values(SLOT_COUNTS)) for (const n of list) { expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(6); }
  });
  it('never the same number as the post next to it, over a month of any subjects', () => {
    const slots = Object.keys(SLOT_COUNTS).filter((s) => s !== 'other') as never[]; let near: number[] = []; const seen = new Set<number>();
    for (let d = 0; d < 30; d += 1) { const n = pickCount({ slot: slots[(d * 7) % slots.length], have: 60, near }); expect(n).not.toBe(near[0]); near = [n, ...near].slice(0, 2); seen.add(n); }
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });
  it('never takes the last of a thin library', () => {
    for (let have = 0; have < 12; have += 1) for (const slot of ['result', 'space', 'hero', 'engage'] as const) { const n = pickCount({ slot, have }); if (n > 1) expect(have - photosFor(n)).toBeGreaterThanOrEqual(KEEP_SPARE); }
  });
  it('an album day shows at least three when it can', () => { for (const slot of ['offer', 'review', 'tips'] as const) expect(pickCount({ slot, have: 30, album: true })).toBeGreaterThanOrEqual(3); });
  it('four pictures take three photos; with fewer found the number comes down', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => photosFor(n as PicCount))).toEqual([1, 2, 3, 3, 4, 5]);
    expect(countFor(6, 5)).toBe(6); expect(countFor(6, 3)).toBe(4); expect(countFor(4, 2)).toBe(2); expect(countFor(3, 3)).toBe(3); expect(countFor(5, 1)).toBe(1);
    expect(countOf({ fb: 3 }, 3)).toBe(3); expect(countOf({}, 3)).toBe(4); expect(countOf({ fb: 6 }, 2)).toBe(2); expect(countOf(null, 9)).toBeNull();
  });
  it('the library picker gives the number asked for, two included', () => {
    const lib: BinItem[] = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, url: `https://m/p${i}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: `s${i}`, quality: 7, flags: [], faceOk: false, createdAt: new Date('2026-12-01') }));
    const e = { pillar: '', topic: 'Nail ideas', detail: '', format: 'poster', day: '2026-12-29' };
    for (const n of [1, 2, 3, 4, 5]) expect(pickBin(lib, e, new Set(), undefined, { photos: n })).toHaveLength(n);
  });
  it('looks only at this salon\'s neighbouring posts, nearest first', async () => {
    const rows = [{ tenantId: 'A', scheduledAt: '2026-12-29T10:00:00Z', designSpec: { fb: 5 }, media: [1, 2, 3, 4].map((i) => ({ url: `u${i}`, kind: 'image' })) }, { tenantId: 'A', scheduledAt: '2026-12-27T10:00:00Z', designSpec: {}, media: [{ url: 'x', kind: 'image' }] }, { tenantId: 'A', scheduledAt: '2026-12-30T10:00:00Z', designSpec: {}, media: [{ url: 'v', kind: 'video' }] }, { tenantId: 'B', scheduledAt: '2026-12-30T10:00:00Z', designSpec: { fb: 2 }, media: [{ url: 'b1', kind: 'image' }, { url: 'b2', kind: 'image' }] }];
    const db = { scheduledPost: { findMany: async ({ where }: { where: { tenantId: string } }) => rows.filter((r) => r.tenantId === where.tenantId) } };
    const s = new PlanDraftService(db as never, {} as never) as unknown as { countsNear: (t: string, d: string) => Promise<number[]> };
    expect(await s.countsNear('A', '2026-12-30')).toEqual([5, 1]); expect(await s.countsNear('B', '2026-12-30')).toEqual([2]);
  });
});
