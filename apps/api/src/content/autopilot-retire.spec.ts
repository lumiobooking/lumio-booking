/**
 * rt650 — files the plan's posts showed long ago are retired, so the host is cleared and the shop's limit frees up.
 * What must hold: nothing still needed is ever retired; only the shop's own rows are touched.
 */
import { retirePlan, SHOWN_KEEP_DAYS, purgePlan } from './autopilot';
import { AutopilotService } from './autopilot.service';

const NOW = new Date('2027-06-01T12:00:00Z');
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const a = (id: string) => ({ id, url: `https://cdn/${id}.jpg` });
const post = (id: string, status: string, daysAgo: number | null, o: { assetIds?: string[]; urls?: string[] } = {}) => ({ id, status, at: daysAgo === null ? null : ago(daysAgo), assetIds: o.assetIds ?? [], urls: o.urls ?? [] });

describe('rt650 — retirePlan', () => {
  it('retires a file last shown longer ago than the keep time, by asset id or by address', () => {
    expect(retirePlan([a('x'), a('y')], [post('p1', 'posted', SHOWN_KEEP_DAYS + 1, { assetIds: ['x'] }), post('p2', 'posted', SHOWN_KEEP_DAYS + 30, { urls: ['https://cdn/y.jpg'] })], NOW).map((r) => [r.id, r.postId])).toEqual([['x', 'p1'], ['y', 'p2']]);
  });
  it('keeps a file never shown, one shown recently, and one shown both long ago and recently', () => {
    expect(retirePlan([a('never'), a('recent'), a('both')], [post('p1', 'posted', 20, { assetIds: ['recent'] }), post('p2', 'posted', 300, { assetIds: ['both'] }), post('p3', 'posted', 90, { assetIds: ['both'] })], NOW)).toEqual([]);
  });
  it('keeps a file a post still to come carries — draft, scheduled, publishing — however old its other post', () => {
    for (const st of ['draft', 'scheduled', 'publishing']) {
      expect(retirePlan([a('x')], [post('old', 'posted', 400, { assetIds: ['x'] }), post('next', st, null, { assetIds: ['x'] })], NOW)).toEqual([]);
    }
  });
  it('a cancelled post does not count either way; a posted one without a date keeps the file', () => {
    expect(retirePlan([a('x')], [post('c', 'cancelled', 400, { assetIds: ['x'] })], NOW)).toEqual([]);
    expect(retirePlan([a('x')], [post('old', 'posted', 400, { assetIds: ['x'] }), post('c', 'cancelled', null, { assetIds: ['x'] })], NOW).length).toBe(1);
    expect(retirePlan([a('x')], [post('nodate', 'posted', null, { assetIds: ['x'] })], NOW)).toEqual([]);
  });
  it('the retired file is then what the ordinary purge clears, row kept', () => {
    const r = retirePlan([a('x')], [post('p1', 'posted', 200, { assetIds: ['x'] })], NOW)[0];
    expect(purgePlan([{ id: r.id, status: 'used', createdAt: ago(300), usedAt: r.at, purgedAt: null, postId: r.postId, source: 'bin' }], [{ id: 'p1', status: 'posted', postedAt: r.at, updatedAt: r.at }], NOW)).toEqual([{ id: 'x', drop: false }]);
  });
});

describe('rt650 — retireShown touches one shop only', () => {
  it('every read and write carries the tenant it was called for, and it runs once a day', async () => {
    const wheres: Record<string, unknown>[] = [];
    const db = {
      autopilotAsset: {
        findMany: jest.fn(async (q: { where: Record<string, unknown> }) => { wheres.push(q.where); return [{ id: 'x', url: 'https://cdn/x.jpg' }]; }),
        updateMany: jest.fn(async (q: { where: Record<string, unknown> }) => { wheres.push(q.where); return { count: 1 }; }),
      },
      scheduledPost: { findMany: jest.fn(async (q: { where: Record<string, unknown> }) => { wheres.push(q.where); return [{ id: 'p1', status: 'posted', postedAt: ago(200), media: [], assetIds: ['x'] }]; }) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = Object.create(AutopilotService.prototype) as AutopilotService;
    Object.assign(svc as unknown as Record<string, unknown>, { prisma: db, audit, retiredOn: new Map(), log: { warn: jest.fn() } });
    Object.defineProperty(svc, 'db', { get: () => db });
    expect(await svc.retireShown('tenant-A', NOW)).toBe(1);
    expect(wheres.length).toBe(3);
    expect(wheres.every((w) => w.tenantId === 'tenant-A')).toBe(true);
    expect(db.autopilotAsset.updateMany).toHaveBeenCalledWith({ where: { id: 'x', tenantId: 'tenant-A', status: 'ready' }, data: { status: 'used', postId: 'p1', usedAt: ago(200) } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-A', action: 'autopilot.assets_retired' }));
    expect(await svc.retireShown('tenant-A', NOW)).toBe(0);
    expect(wheres.length).toBe(3);
  });
});
