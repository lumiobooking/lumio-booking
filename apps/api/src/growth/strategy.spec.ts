import { UserRole } from '@prisma/client';
import { GrowthService } from './growth.service';
import { assess, cleanPlan, scorecard, dayOfPlan, goals, outcomes, priorities, sources, stages, value, wrap } from './strategy';
import type { PlaybookFacts } from './playbook';

const F = (o: Partial<PlaybookFacts> = {}): PlaybookFacts => ({
  booked: 83, byChannel: { gmap: 40, online: 25, facebook: 10, staff: 8 }, calls: 0, callsBooked: 0, noShow: 0, salesCents: null, tickets: 0,
  reviews: 9, reviewReplies: 9, gbpConnected: true, mapTop3: null, googleAds: false, metaAds: false, websites: 1, posts: 14, postViews: 6000,
  messengerThreads: 0, messengerReplies: 0, customers: 900, newProfiles: 40, sms: 0, emails: 0, depositOn: false, loyaltyOn: false, loyaltyClients: 0,
  referralOn: false, referred: 0, giftCards: 0, giftCardCents: 0, staff: 5, bookableServices: 18,
  gbp: { views: 3100, calls: 60, directions: 125, website: 48 }, gbpPrev: { views: 3600 }, visits: 0, returning: 0, newClients: 0, unknownShow: 75,
  salesPrevCents: null, spend: null, afterHours: 0, selfMoves: 0, waitNotified: 0, waitConverted: 0, tiktok: false, ...o,
} as PlaybookFacts);

describe('rt480 assessment and 90-day plan', () => {
  it('names what is strong and what is in the way, from the salon’s own numbers', () => {
    const a = assess(F(), null);
    expect(a.strengths.map((s) => s.title)).toEqual(expect.arrayContaining(['Đánh giá Google được chăm đều', 'Trang mạng xã hội có bài đều']));
    expect(a.problems.map((p) => p.title)).toEqual(['Chưa đếm được khách đến tiệm', 'Khách cũ chưa được mời quay lại']);
    expect(priorities(a.problems).length).toBe(3);
    expect(priorities(a.problems)[1].title).toContain('khách cũ');
  });
  it('rt483 scorecard: five verdicts, each with its number; what cannot be counted is unknown, never guessed', () => {
    const sc = scorecard(F({ mapTop3: { top3: 17, of: 25, keyword: 'nail salon' } }));
    expect(sc.map((x) => [x.key, x.level])).toEqual([['maps', 'good'], ['reviews', 'good'], ['booking', 'good'], ['social', 'good'], ['retain', 'unknown']]);
    expect(sc[0].proof).toBe('Top 3 ở 17/25 điểm quanh tiệm');
    const bad = scorecard(F({ gbpConnected: false, gbp: null, posts: 0, bookableServices: 0, visits: 10, unknownShow: 0, returning: 1, newClients: 9 }));
    expect(bad.map((x) => x.level)).toEqual(['unknown', 'unknown', 'weak', 'weak', 'improve']);
  });
  it('rt483: the plan carries the name of who answers for the salon', () => {
    expect(cleanPlan({ lead: '  Yến   Nhi ', contact: 'Zalo 0900 000 000' })).toMatchObject({ lead: 'Yến Nhi', contact: 'Zalo 0900 000 000' });
  });
  it('a salon with nothing to book hears that first', () => {
    expect(assess(F({ bookableServices: 0 }), null).problems[0].title).toBe('Trang đặt lịch chưa có dịch vụ');
  });
  it('goals are an aim from the month before; the specialist’s numbers win; nothing is promised for what cannot be counted', () => {
    const g = goals({ base: { booked: 60, reviews: 4 }, now: { booked: 83, reviews: 9, returning: null }, set: { booked: 100 } });
    expect(g[0]).toMatchObject({ base: 60, target: 100, now: 83, set: true });
    expect(g[1]).toMatchObject({ target: 7, set: false });
    expect(g[2]).toMatchObject({ target: null, now: null });
    expect(goals({ base: { booked: null, reviews: null }, now: { booked: 5, reviews: 0, returning: 1 }, set: undefined })[0].target).toBeNull();
  });
  it('says where new clients come from and what each source waits for', () => {
    const s = sources(F());
    expect(s.map((x) => [x.key, x.state])).toEqual([['old', 'off'], ['maps', 'on'], ['ads', 'off']]);
    expect(s[0].need).toContain('Đồng ý kế hoạch');
    expect(s[2].need).toContain('ngân sách');
    expect(sources(F({ customers: 3 }))[0]).toMatchObject({ state: 'off' }); // never blocked on a list the owner must prepare
    expect(sources(F({ customers: 3 }))[0].need).toContain('Lumio nhập giúp');
    expect(sources(F({ gbpConnected: false, gbp: null }))[1].need).toContain('chấp nhận lời mời');
    expect(sources(F({ spend: { metaCents: 30000, googleCents: 0 }, metaAds: true }))[2].brought).toContain('$300');
  });
  it('ninety days in four stages; what the salon has not given is marked as waiting on the salon', () => {
    const st = stages({ start: '2026-12-01', today: '2026-12-17', f: F({ gbpConnected: false, gbp: null }), step: () => 'todo', trackingOk: false, hasBase: true });
    expect(st.map((s) => [s.days, s.state])).toEqual([['Ngày 1–14', 'done'], ['Ngày 15–30', 'now'], ['Ngày 31–60', 'next'], ['Ngày 61–90', 'next']]);
    expect(st[0].tasks.find((t) => t.t.startsWith('Google Maps'))!.state).toBe('client');
    expect(st[2].tasks[0].state).toBe('client'); // no ad budget yet
    expect(st[3].to).toBe('2027-02-28');
    // rt482: a stage asks the salon for a tap or two, and says what happens without it
    expect(st.every((x) => x.need.length <= 2 && x.without.length > 10)).toBe(true);
    expect(JSON.stringify(st)).not.toMatch(/Ảnh thật: mặt tiền|Menu và giá mới nhất|Duyệt nội dung/);
    expect(dayOfPlan('2026-12-01', '2026-12-17')).toBe(17);
  });
  it('puts each piece of work next to what it brought, and says so when it brought nothing', () => {
    const o = outcomes(F({ sms: 112 }), { articles: 3 });
    expect(o.find((x) => x.key === 'content')).toMatchObject({ state: 'good', result: '10 lịch hẹn đến từ Facebook, Instagram, tin nhắn' });
    expect(o.find((x) => x.key === 'old')!.state).toBe('unknown');
    expect(o.find((x) => x.key === 'web')).toMatchObject({ state: 'none' });
    expect(outcomes(F({ posts: 0, gbpConnected: false, gbp: null }), { articles: 0 })).toEqual([]);
  });
  it('money only when the salon’s own tickets give an average', () => {
    expect(value({ booked: 83, salesCents: null, tickets: 0, baseBooked: 60, baseLabel: 'Tháng 11/2026' }).estCents).toBeNull();
    expect(value({ booked: 10, salesCents: 500000, tickets: 100, baseBooked: null, baseLabel: null }).estCents).toBe(50000);
  });
  it('wrap: reached, short, or not countable', () => {
    const g = goals({ base: { booked: 60, reviews: 4 }, now: { booked: 83, reviews: 5, returning: null }, set: undefined });
    expect(wrap(g).map((r) => r.verdict)).toEqual(['reached', 'short', 'unknown']);
  });
  it('cleans what the specialist types', () => {
    expect(cleanPlan({ start: '2026-12-01', goals: { booked: '120', reviews: -3, returning: 'x' }, note: '  a   b ', hack: 1 })).toEqual({ start: '2026-12-01', goals: { booked: 120, reviews: undefined, returning: undefined }, note: 'a b' });
    expect(cleanPlan({ start: 'tomorrow' }, { start: '2026-11-01' }).start).toBe('2026-11-01');
  });
});

describe('rt480 — one salon’s plan never touches another’s', () => {
  function make() {
    const rows = new Map<string, any>();
    const key = (w: any) => `${w.tenantId_key.tenantId}|${w.tenantId_key.key}`;
    const db: any = { setting: {
      findUnique: jest.fn(async ({ where }: any) => (rows.has(key(where)) ? { value: rows.get(key(where)) } : null)),
      upsert: jest.fn(async ({ where, create }: any) => { rows.set(key(where), create.value); return {}; }),
    } };
    const audit = { log: jest.fn(async () => undefined) };
    return { svc: new GrowthService(db as never, audit as never), rows, audit };
  }
  const A = { userId: 'u1', tenantId: 'tA', role: UserRole.SALON_ADMIN } as never;
  const B = { userId: 'u2', tenantId: 'tB', role: UserRole.SALON_ADMIN } as never;

  it('saves to its own row; the owner’s yes is recorded; changing the goals asks again', async () => {
    const { svc, rows, audit } = make();
    await svc.savePlan(A, { start: '2026-12-01', goals: { booked: 100 } });
    await svc.savePlan(B, { start: '2026-11-15' });
    expect(rows.get('tA|marketing_plan')).toMatchObject({ start: '2026-12-01', goals: { booked: 100 } });
    expect(rows.get('tB|marketing_plan').start).toBe('2026-11-15');
    await svc.approvePlan('tA', 'Chị Lan');
    expect(rows.get('tA|marketing_plan').approvedBy).toBe('Chị Lan');
    expect(rows.get('tB|marketing_plan').approvedBy).toBeUndefined();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tA', action: 'growth.plan_approved' }));
    await svc.savePlan(A, { note: 'ghi chú' });
    expect(rows.get('tA|marketing_plan').approvedBy).toBe('Chị Lan'); // a note does not reopen the agreement
    await svc.savePlan(A, { goals: { booked: 150 } });
    expect(rows.get('tA|marketing_plan').approvedBy).toBeUndefined();
    await expect(svc.approvePlan('tA', ' ')).rejects.toThrow('ghi giúp tên');
  });
});

describe('rt556 — Google Maps verdict is read against the rivals on the same grid', () => {
  it('#1 at the door and as good as the best rival is "cần cải thiện", not "yếu"', () => {
    const m = scorecard(F({ mapTop3: { top3: 1, of: 25, keyword: 'quán cà phê gần đây', best: 2, atShop: 1 } as never })).find((x) => x.key === 'maps')!;
    expect(m.level).toBe('improve'); // rt558: 1/25 next to 2/25 is no real gap
    expect(m.proof).toContain('Ngay tại tiệm: #1');
    const w = scorecard(F({ mapTop3: { top3: 1, of: 25, keyword: 'x', best: 9 } as never })).find((x) => x.key === 'maps')!;
    expect(w.level).toBe('weak');
    const n = scorecard(F({ mapTop3: { top3: 2, of: 25, keyword: 'quán cà phê gần đây', best: 2 } as never })).find((x) => x.key === 'maps')!;
    expect(n.level).toBe('improve');
    expect(n.proof).toContain('tiệm mạnh nhất khu vực: 2/25');
  });
  it('without rival data the old rule stands', () => {
    expect(scorecard(F({ mapTop3: { top3: 1, of: 25, keyword: 'x' } })).find((x) => x.key === 'maps')!.level).toBe('weak');
  });
});
