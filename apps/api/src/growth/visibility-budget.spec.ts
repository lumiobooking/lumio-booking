import { SCAN_PER_DAY, SCAN_PER_MONTH, VisibilityService } from './visibility.service';

/** rt579 — "bạn phải đảm bảo phần này không được chạy liên tục làm tốn ngân sách". */
describe('rt579 paid Maps measurements have a budget', () => {
  function make() {
    const rows = new Map<string, unknown>();
    const k = (w: any) => `${w.tenantId_key.tenantId}:${w.tenantId_key.key}`;
    const prisma = {
      setting: {
        findUnique: jest.fn(async ({ where }: any) => (rows.has(k(where)) ? { value: rows.get(k(where)) } : null)),
        upsert: jest.fn(async ({ where, create, update }: any) => { rows.set(k(where), rows.has(k(where)) ? update.value : create.value); return {}; }),
      },
    };
    return { svc: new VisibilityService(prisma as never, {} as never, {} as never, {} as never) as any, rows };
  }
  it('at most SCAN_PER_DAY a day per salon, counted before any paid call', async () => {
    const { svc } = make();
    for (let i = 0; i < SCAN_PER_DAY; i++) await svc.spend('A', 'owner');
    await expect(svc.spend('A', 'owner')).rejects.toThrow(/ngày mai/);
    await expect(svc.spend('B', 'owner')).resolves.toBeUndefined(); // another salon has its own budget
  });
  it('the monthly sweep tries a salon once a month, even when the first try failed', async () => {
    const { svc } = make();
    await svc.spend('A', 'sweep');
    await expect(svc.spend('A', 'sweep')).rejects.toThrow(/Tháng này đã đo/);
  });
  it('at most SCAN_PER_MONTH a month', async () => {
    const { svc, rows } = make();
    rows.set('A:visibility_budget', { month: new Date().toISOString().slice(0, 7), monthCount: SCAN_PER_MONTH, day: '2000-01-01', dayCount: 0 });
    await expect(svc.spend('A', 'owner')).rejects.toThrow(/hạn mức/);
  });
});
