import { GrowthService } from './growth.service';
import { contentCalendar } from './content-calendar';

/**
 * rt573 — "khi chọn số lượng thì hệ thống chưa phân bổ đúng có tuần kín tuần trống và đặc biệt không đúng với số
 * lượng chọn". Route days the team had opened (auto-saved under a person's name) were never laid out again, so a
 * restaurant set to 3 posts + 1 video a week kept 7 days in one week. The package is a count per week.
 */
describe('rt573 the plan follows the package week by week', () => {
  const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: true, website: false };
  const plan = contentCalendar({ trade: 'RESTAURANT', name: 'X Kitchen', region: 'US', services: ['Pho'], monthStart: '2027-01-01', daysInMonth: 31, today: '2026-12-22', postDays: [], perWeek: 3, has, posted: {}, week: { photos: 3, videos: 1 } });
  const brief = (day: string) => `Chủ đề: Món nổi bật · Mục tiêu: Tạo nhu cầu\nCần thể hiện:\n- ${day}`;
  function make(sheet: Record<string, any>, tenantId = 'A', skip: string[] = []) {
    let saved: Record<string, any> | null = null;
    const db = {
      setting: {
        findFirst: jest.fn(async ({ where }: any) => (where.tenantId !== tenantId ? null : where.key?.startsWith?.('plan_skip') ? (skip.length ? { value: { days: skip } } : null) : { id: 'row' })),
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async ({ data }: any) => { saved = data.value; return {}; }),
        create: jest.fn(async ({ data }: any) => { saved = data.value; return {}; }),
      },
      scheduledPost: { findMany: jest.fn(async () => []) },
    };
    const svc = new GrowthService(db as never) as any;
    jest.spyOn(svc, 'routePlan').mockResolvedValue({ t: { tz: 'America/Chicago' }, today: '2026-12-22', plan, region: 'US', lang: 'en', gate: { ok: true } });
    jest.spyOn(svc, 'readSheet').mockResolvedValue(JSON.parse(JSON.stringify(sheet)));
    return { svc, get: () => saved as Record<string, any> };
  }
  const monOf = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
  const perWeek = (s: Record<string, any>) => { const m: Record<string, number> = {}; for (const [d, e] of Object.entries(s)) if (d.startsWith('2027-01') && (e.topic || e.postId)) m[monOf(d)] = (m[monOf(d)] ?? 0) + 1; return m; };

  it('every day opened by the team but still the route’s brief is laid out again: 4 a week, not 7', async () => {
    const sheet: Record<string, any> = {};
    for (let i = 1; i <= 31; i++) { const d = `2027-01-${String(i).padStart(2, '0')}`; sheet[d] = { topic: `Route ${i}`, detail: brief(d), format: 'poster', updatedBy: 'thanhthao@lumiobooking.com', updatedAt: '2026-12-20' }; }
    const { svc, get } = make(sheet);
    await svc.fillPlanFor('A', '2027-01', 'Phong', true);
    const w = perWeek(get());
    for (const mon of ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']) expect(w[mon]).toBe(4);
  });

  it('a post, a client answer and the team’s own idea stay, and use up their week', async () => {
    const sheet: Record<string, any> = {
      '2027-01-12': { topic: 'A little taste of Viet', detail: 'Ý riêng của team', format: 'album', updatedBy: 'thanhthao@lumiobooking.com' },
      '2027-01-13': { topic: 'Đã lên lịch', postId: 'p1', updatedBy: 'Lumio' },
      '2027-01-14': { topic: 'Khách duyệt', detail: brief('x'), client: { state: 'approved' }, updatedBy: 'Lumio (lộ trình tháng)' },
    };
    const { svc, get } = make(sheet);
    await svc.fillPlanFor('A', '2027-01', 'Phong', true);
    const s = get();
    expect(s['2027-01-12'].topic).toBe('A little taste of Viet');
    expect(s['2027-01-13'].postId).toBe('p1');
    expect(s['2027-01-14'].client).toBeTruthy();
    expect(perWeek(s)['2027-01-11']).toBe(4);
  });

  it('without a package change, a day signed by a person is never rewritten', async () => {
    const sheet = { '2027-01-06': { topic: 'Của Thảo', detail: brief('2027-01-06'), format: 'poster', updatedBy: 'thanhthao@lumiobooking.com' } };
    const { svc, get } = make(sheet);
    await svc.fillPlanFor('A', '2027-01', 'Lumio');
    expect(get()['2027-01-06'].topic).toBe('Của Thảo');
  });

  it('rt576: days deleted under the old layout do not leave holes when the package changes', async () => {
    const skip = ['2027-01-25', '2027-01-27', '2027-01-29', '2027-01-31'];
    const { svc, get } = make({}, 'A', skip);
    await svc.fillPlanFor('A', '2027-01', 'Phong', true);
    expect(perWeek(get())['2027-01-25']).toBe(4);
    const night = make({}, 'A', skip);
    await night.svc.fillPlanFor('A', '2027-01', 'Lumio');
    expect(perWeek(night.get())['2027-01-25'] ?? 0).toBeLessThan(4); // the nightly fill still respects the team's deletions
  });

  it('another salon’s sheet is never read or written', async () => {
    const { svc } = make({});
    await svc.fillPlanFor('A', '2027-01', 'Lumio', true);
    expect(svc.readSheet).toHaveBeenCalledWith('A', '2027-01');
    expect(svc.readSheet).not.toHaveBeenCalledWith('B', expect.anything());
  });
});

describe('rt577 the 3-month table shows the plan the team keeps, not a different route', () => {
  it('a planned day shows its topic, a day taken out shows "—"', async () => {
    const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: true, website: false };
    const cal = (m: string) => contentCalendar({ trade: 'NAIL', services: ['Gel-X'], monthStart: `${m}-01`, daysInMonth: 31, today: '2026-12-22', postDays: [], perWeek: 3, has, posted: {}, region: 'US' });
    const svc = new GrowthService({} as never) as any;
    jest.spyOn(svc, 'routePlan').mockImplementation(async (_t: string, m: string) => ({ plan: cal(m) }));
    const jan = cal('2027-01');
    const brand = jan.days.find((d) => d.slot === 'brand')!;
    jest.spyOn(svc, 'readSheet').mockImplementation(async (_t: string, m: string) => (m === '2027-01' ? { [brand.date]: { day: brand.date, topic: 'Ý của team', format: 'poster' } } : {}));
    const t = await svc.threeFor('A', '2027-01');
    const row = t.rows.find((r: any) => r.slot === 'brand');
    expect(row.cells[0].title).toBe('Ý của team');
    expect(t.rows.find((r: any) => r.slot === 'hero').cells[0].title).toBe('—');
    expect(row.cells[1].title).not.toBe('—'); // February has no plan yet: the route shows
  });
});
