import { buildRollout, cleanMark, type RolloutFacts } from './rollout';
import { GrowthService } from './growth.service';

const f: RolloutFacts = { competitors: 7, gbpConnected: true, reviews: 3, reviewReplies: 3, ownKeywords: 0, keywordsMeasured: 4, bookableServices: 18, bookingLinkSources: 3, googleAds: false, trackingOk: false, calls: 0, booked: 67 };

describe('rt459 rollout steps', () => {
  it('the 8 steps in the agency order, with the roadmap month', () => {
    const r = buildRollout(f, {});
    expect(r.map((x) => `${x.no}.${x.name}`)).toEqual(['1.Nghiên cứu khu vực', '2.Google Maps', '3.Review', '4.Hình ảnh', '5.Từ khoá', '6.Booking', '7.Google Ads', '8.Theo dõi']);
    expect(r.find((x) => x.key === 'gads')!.when).toBe('Tháng 2');
  });
  it('the system fills what it knows; a salon on the generic keywords is not "done"', () => {
    const r = buildRollout(f, {});
    expect(r.find((x) => x.key === 'area')).toMatchObject({ status: 'done', auto: true });
    expect(r.find((x) => x.key === 'keywords')).toMatchObject({ status: 'doing' });
    expect(r.find((x) => x.key === 'photos')).toMatchObject({ status: 'todo', auto: false, evidence: '' });
  });
  it("the specialist's mark wins, the system's evidence stays", () => {
    const m = cleanMark('keywords', { status: 'done', note: '  4 từ khoá theo khu Fremantle  ' }, 'Yến Nhi', new Date('2026-12-16T12:00:00Z'))!;
    const r = buildRollout(f, { keywords: m });
    expect(r.find((x) => x.key === 'keywords')).toMatchObject({ status: 'done', auto: false, note: '4 từ khoá theo khu Fremantle', markedBy: 'Yến Nhi' });
    expect(cleanMark('nope', { status: 'done' }, 'x')).toBeNull();
    expect(cleanMark('maps', { status: 'finished' }, 'x')).toBeNull();
  });
  it("a mark is written to the signed-in salon's own row", async () => {
    const seen: string[] = [];
    const prisma = { setting: {
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return null; }),
      upsert: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return {}; }),
    } };
    const svc = new GrowthService(prisma as never);
    await svc.markStep({ userId: 'u', email: 'a@b.c', role: 'SALON_ADMIN', tenantId: 'A' } as never, 'maps', { status: 'done' });
    expect(new Set(seen)).toEqual(new Set(['A']));
    await expect(svc.markStep({ userId: 'u', email: 'a@b.c', role: 'SALON_ADMIN', tenantId: 'A' } as never, 'maps', { status: 'x' })).rejects.toThrow();
  });
});
