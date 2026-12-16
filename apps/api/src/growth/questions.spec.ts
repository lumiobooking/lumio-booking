import { ownerQuestions, type QuestionFacts } from './questions';
import { GrowthService } from './growth.service';

const base: QuestionFacts = {
  state: 'live', dayCount: 16, today: { booked: 4, visits: 3, newClients: 1 }, blind: false, unknownShow: 0,
  now: { booked: 67, visits: 30, newClients: 11, returning: 8, salesCents: null, aiCalls: 0 },
  prev: { booked: 39, visits: 28, newClients: 9, salesCents: null, aiCalls: 0 }, compareLabel: '1–16/11',
  maps: { calls: 21, directions: 40 }, mapsPrev: { calls: 15, directions: 31 }, ads: null, adsRunning: false,
};

describe('rt460 the six questions an owner asks', () => {
  it('answers them in the owner’s order', () => {
    expect(ownerQuestions(base).map((x) => x.q)).toEqual(['Hôm nay có thêm khách không?', 'Có khách mới đặt lịch không?', 'Tiệm có đông hơn không?', 'Tiền quảng cáo có hiệu quả không?', 'Có thêm cuộc gọi không?', 'Doanh thu có tăng không?']);
  });
  it('compares with last month and names the source', () => {
    const q = ownerQuestions(base);
    expect(q[1]).toMatchObject({ answer: 'yes', big: '67 lịch hẹn mới', sub: 'so với 1–16/11: 39 (+72%) · 11 khách lần đầu đến tiệm' });
    expect(q[4]).toMatchObject({ answer: 'yes', big: '21 cuộc gọi' });
  });
  it('says "chưa đo được" with the fix instead of a false zero', () => {
    const q = ownerQuestions({ ...base, blind: true, unknownShow: 70, now: { ...base.now, visits: 0 } });
    expect(q[2]).toMatchObject({ answer: 'unknown', big: 'Chưa đo được' });
    expect(q[2].fix).toContain('Đã đến');
    expect(q[5]).toMatchObject({ answer: 'unknown' });
  });
  it('ad money: cost per booking when the spend is known', () => {
    const q = ownerQuestions({ ...base, ads: { spendCents: 30000, metaCents: 30000, googleCents: 0, metaBookings: 6, googleBookings: 0 }, adsRunning: true });
    expect(q[3]).toMatchObject({ answer: 'yes', big: '$50 mỗi lịch hẹn' });
    expect(ownerQuestions({ ...base, adsRunning: true })[3].answer).toBe('unknown');
    expect(ownerQuestions(base)[3].answer).toBe('none');
  });
});

describe('rt460 ad spend is written to the salon’s own row', () => {
  it('only this salon, valid month', async () => {
    const seen: string[] = [];
    const prisma = { setting: {
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return null; }),
      upsert: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return {}; }),
    } };
    const svc = new GrowthService(prisma as never);
    const u = { userId: 'u', email: 'a@b.c', role: 'SALON_ADMIN', tenantId: 'A' } as never;
    await expect(svc.setAdSpend(u, { month: '2026-12', meta: 30000 })).resolves.toMatchObject({ entry: { meta: 30000, google: 0 } });
    expect(new Set(seen)).toEqual(new Set(['A']));
    await expect(svc.setAdSpend(u, { month: 'dec' })).rejects.toThrow();
  });
});
