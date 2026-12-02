/**
 * rt267 — Akita: a September video boosted with ads in November. The report
 * counted its views in September (the month it was posted) and November read
 * as a collapse. Now a month's views are what EVERY post gained inside it.
 */
import { accruedViews, viewsAt, type PostHistory } from './accrued-views';
import { alignWithPosts } from './organic-merge';
import { trackMonthsToSync } from './sync-plan';
import { SocialPostsService } from './social-posts.service';

const D = (s: string) => Date.parse(s);
const NOV = [D('2026-11-01T00:00:00Z'), D('2026-12-01T00:00:00Z')] as const;
const OCT = [D('2026-10-01T00:00:00Z'), D('2026-11-01T00:00:00Z')] as const;

// The September video: 1,200 views by October, boosted in November to 72,000.
const sept: PostHistory = { id: 'sept', platform: 'facebook', publishedAt: D('2026-09-20T10:00:00Z'), readings: [
  { at: D('2026-09-30T08:00:00Z'), views: 1000 },
  { at: D('2026-11-01T06:00:00Z'), views: 1200 },
  { at: D('2026-12-01T05:00:00Z'), views: 72000 },
  { at: D('2026-12-02T05:00:00Z'), views: 72400 },
] };
// A November post: 900 by the month end.
const nov: PostHistory = { id: 'nov', platform: 'facebook', publishedAt: D('2026-11-15T10:00:00Z'), readings: [
  { at: D('2026-11-20T10:00:00Z'), views: 500 },
  { at: D('2026-12-01T05:00:00Z'), views: 900 },
] };

describe('rt267 views a month really had', () => {
  it('November counts the boosted September video; September keeps only what it had in September', () => {
    const n = accruedViews([sept, nov], NOV[0], NOV[1], D('2026-12-02T08:00:00Z')).facebook;
    expect(n.views).toBeGreaterThan(70_000);
    expect(n.fromOlder).toBeGreaterThan(69_000);
    expect(n.estimated).toBe(false);
    expect(n.top[0]).toMatchObject({ id: 'sept', older: true });
    const s = accruedViews([sept], D('2026-09-01T00:00:00Z'), OCT[0], D('2026-12-02T08:00:00Z')).facebook;
    expect(s.views).toBeLessThan(1100);
  });
  it('a post published in the month starts at 0; never measured → not counted', () => {
    expect(viewsAt(nov, NOV[0])).toEqual({ v: 0, exact: true });
    const blind: PostHistory = { id: 'x', platform: 'facebook', publishedAt: D('2026-11-02T00:00:00Z'), readings: [] };
    expect(accruedViews([blind], NOV[0], NOV[1], D('2026-12-02T00:00:00Z'))).toEqual({});
  });
  it('no reading near a month edge → interpolated and labelled as an estimate', () => {
    const gap: PostHistory = { id: 'g', platform: 'tiktok', publishedAt: D('2026-09-01T00:00:00Z'), readings: [
      { at: D('2026-10-05T00:00:00Z'), views: 100 }, { at: D('2026-12-05T00:00:00Z'), views: 6100 },
    ] };
    const n = accruedViews([gap], NOV[0], NOV[1], D('2026-12-06T00:00:00Z')).tiktok;
    expect(n.estimated).toBe(true);
    expect(n.views).toBeGreaterThan(2500);
    expect(n.views).toBeLessThan(3500);
  });
  it('a running month counts up to now', () => {
    const n = accruedViews([nov], NOV[0], NOV[1], D('2026-11-20T10:00:00Z')).facebook;
    expect(n.views).toBe(500);
  });
});

describe('rt267 the report table', () => {
  it('uses the accrued views where the network gives no account total, and compares with last month the same way', () => {
    const rows = [{ platform: 'facebook', views: 72894, engagement: 10, viewsSource: 'posts' as string | null, vsPrev: {} }];
    alignWithPosts(rows as never, { posts: { byPlatform: [{ platform: 'facebook', views: 1319, interactions: 76 }] }, accrued: { cur: { facebook: { views: 71000, fromOlder: 70000, estimated: false } }, prev: { facebook: { views: 3000, fromOlder: 500, estimated: false } } } });
    expect(rows[0]).toMatchObject({ views: 71000, viewsFrom: 'accrued', viewsFromOlder: 70000 });
    expect((rows[0].vsPrev as { views: { pct: number } }).views.pct).toBe(2267);
  });
  it('a Page total from the network still wins; a hand-typed row is left alone', () => {
    const rows = [
      { platform: 'instagram', views: 73, engagement: 1, viewsSource: 'page', vsPrev: {} },
      { platform: 'tiktok', views: 5, engagement: 1, manual: true, vsPrev: {} },
    ];
    alignWithPosts(rows as never, { posts: { byPlatform: [] }, accrued: { cur: { instagram: { views: 999, fromOlder: 0, estimated: false }, tiktok: { views: 999, fromOlder: 0, estimated: false } }, prev: {} } });
    expect(rows[0]).toMatchObject({ views: 73, viewsFrom: 'account' });
    expect(rows[1].views).toBe(5);
  });
});

describe('rt267 older months are re-measured at the month edges', () => {
  it('1st, 2nd and every third day: months 2–4 back', () => {
    expect(trackMonthsToSync('2026-12-01')).toEqual(['2026-10', '2026-09', '2026-08']);
    expect(trackMonthsToSync('2026-12-02')).toEqual(['2026-10', '2026-09', '2026-08']);
    expect(trackMonthsToSync('2026-12-04')).toEqual([]);
    expect(trackMonthsToSync('2026-12-06')).toEqual(['2026-10', '2026-09', '2026-08']);
  });
});

describe('rt267 one salon\'s history only', () => {
  it('reads posts and measurements by this tenant id', async () => {
    const wheres: unknown[] = [];
    const prisma = {
      socialPost: { findMany: jest.fn(async (a: { where: unknown }) => { wheres.push(a.where); return [{ id: 'p1', platform: 'facebook', publishedAt: new Date('2026-10-01') }]; }) },
      socialPostMetric: { findMany: jest.fn(async (a: { where: unknown }) => { wheres.push(a.where); return [{ postId: 'p1', capturedAt: new Date('2026-11-01'), views: 5 }]; }) },
    };
    const s = new SocialPostsService(prisma as never);
    const h = await s.viewHistory('akita', new Date('2026-10-01'), new Date('2026-12-01'));
    expect(h[0].readings).toHaveLength(1);
    expect(wheres.every((w) => (w as { tenantId: string }).tenantId === 'akita')).toBe(true);
  });
});
