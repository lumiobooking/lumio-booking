import { UserRole } from '@prisma/client';
import { GrowthService } from './growth.service';
import { contactsOf, resolveMode, cleanModeChoice } from './measure-mode';
import { assess, goals, outcomes, scorecard, sources, stages, value } from './strategy';
import { leaks, situations, type PlaybookFacts } from './playbook';
import { buildRollout } from './rollout';
import { headlineWalkin } from './month-work';

const F = (o: Partial<PlaybookFacts> = {}): PlaybookFacts => ({
  booked: 0, byChannel: {}, calls: 0, callsBooked: 0, noShow: 0, salesCents: null, tickets: 0,
  reviews: 6, reviewReplies: 6, gbpConnected: true, mapTop3: null, googleAds: false, metaAds: false, websites: 1, posts: 12, postViews: 4000,
  messengerThreads: 40, messengerReplies: 38, customers: 0, newProfiles: 0, sms: 0, emails: 0, depositOn: false, loyaltyOn: false, loyaltyClients: 0,
  referralOn: false, referred: 0, giftCards: 0, giftCardCents: 0, staff: 4, bookableServices: 0,
  gbp: { views: 5200, calls: 140, directions: 410, website: 95 }, gbpPrev: { views: 5000 }, visits: 0, returning: 0, newClients: 0, unknownShow: 0,
  salesPrevCents: null, spend: null, afterHours: 0, selfMoves: 0, waitNotified: 0, waitConverted: 0, tiktok: false,
  mode: 'walkin', fnb: true, ...o,
} as PlaybookFacts);

/** Nothing about appointments may reach a business that does not book on Lumio. */
const BOOKING_WORDS = /lịch hẹn|đặt lịch|Đặt lịch|bấm "Đã đến"|khách bỏ hẹn/;

describe('rt528 how a business is measured', () => {
  it('F&B and businesses with no Lumio booking in 60 days are read by contacts; the team can pin either', () => {
    expect(resolveMode({ choice: 'auto', fnb: true, booked60: 50 }).mode).toBe('walkin');
    expect(resolveMode({ choice: 'auto', fnb: false, booked60: 0 }).mode).toBe('walkin');
    expect(resolveMode({ choice: 'auto', fnb: false, booked60: 12 }).mode).toBe('booking');
    expect(resolveMode({ choice: 'booking', fnb: true, booked60: 0 }).mode).toBe('booking');
    expect(resolveMode({ choice: 'walkin', fnb: false, booked60: 99 }).mode).toBe('walkin');
    expect(cleanModeChoice({ mode: 'x' })).toBe('auto');
  });

  it('contacts = Google calls, directions, web + messages + AI calls; unknown without any source', () => {
    expect(contactsOf(F()).total).toBe(140 + 410 + 95 + 40);
    expect(contactsOf(F({ gbp: null, messengerThreads: 0, calls: 0 })).total).toBeNull();
  });

  it('the scorecard, assessment, sources, plan and outcomes of a restaurant never speak of appointments', () => {
    const f = F();
    const sc = scorecard(f);
    expect(sc.map((x) => x.name)).toEqual(['Google Maps', 'Đánh giá Google', 'Khách liên hệ', 'Mạng xã hội', 'Khách quen']);
    expect(sc[4].level).toBe('unknown');
    const text = JSON.stringify([sc, assess(f, null), sources(f), outcomes(f, { articles: 2 }), leaks(f), situations(f),
      stages({ start: '2026-12-01', today: '2026-12-19', f, step: () => 'todo', trackingOk: false, hasBase: false })]);
    expect(text).not.toMatch(BOOKING_WORDS);
    expect(text).toContain('quán');
  });

  it('goals count contacts and regulars; targets are the team’s, nothing is invented', () => {
    const g = goals({ base: { booked: null, reviews: 4 }, now: { booked: 0, reviews: 6, returning: null }, set: {}, walkin: { contacts: 685, regulars: null } });
    expect(g.map((x) => x.label)).toEqual(['Khách liên hệ mỗi tháng', 'Đánh giá Google mới mỗi tháng', 'Khách quen tích điểm mỗi tháng']);
    expect(g[0]).toMatchObject({ now: 685, target: null });
    expect(g[2]).toMatchObject({ now: null, target: null });
  });

  it('no money is worked out without the business’s own bills', () => {
    expect(value({ booked: 685, salesCents: null, tickets: 0, baseBooked: null, baseLabel: null, walkin: true })).toMatchObject({ estCents: null, avgTicketCents: null });
  });

  it('the 8 steps speak of buttons and contacts, not the booking page', () => {
    const steps = buildRollout({ competitors: 6, gbpConnected: true, reviews: 6, reviewReplies: 6, ownKeywords: 0, keywordsMeasured: 3, bookableServices: 0, bookingLinkSources: 0, googleAds: false, trackingOk: false, calls: 0, booked: 0, walkin: { fnb: true, gbpConnected: true, contacts: 685 } }, {});
    expect(steps.find((s) => s.key === 'booking')!.name).toBe('Nút gọi, đặt bàn, đặt món');
    expect(steps.find((s) => s.key === 'track')!.evidence).toBe('685 lượt gọi, chỉ đường, vào web, nhắn tin trong tháng');
    expect(JSON.stringify(steps)).not.toMatch(/đặt lịch|Booking/);
  });

  it('the headline names who reached the business', () => {
    expect(headlineWalkin({ ...contactsOf(F()), reviews: 6, live: true, fnb: true })).toBe('Tháng này đến hôm nay: 140 khách bấm gọi, 410 khách tìm đường đến quán, 95 lượt vào web, 40 khách nhắn tin, 6 đánh giá Google mới.');
  });

  it('a salon that books on Lumio keeps its booking report', () => {
    expect(scorecard(F({ mode: 'booking', fnb: false, bookableServices: 10, booked: 30 })).map((x) => x.name)).toContain('Đặt lịch online');
  });
});

describe('rt528 the choice is per business', () => {
  function fake() {
    const rows = new Map<string, unknown>();
    const k = (w: any) => `${w.tenantId_key.tenantId}|${w.tenantId_key.key}`;
    return {
      setting: {
        findUnique: jest.fn(async ({ where }: any) => (rows.has(k(where)) ? { value: rows.get(k(where)) } : null)),
        upsert: jest.fn(async ({ where, create, update }: any) => { rows.set(k(where), rows.has(k(where)) ? update.value : create.value); return {}; }),
      },
      appointment: { count: jest.fn(async ({ where }: any) => (where.tenantId === 'B' ? 20 : 0)) },
    };
  }
  const user = (tenantId: string) => ({ userId: 'u', email: 'x@lumio.test', role: UserRole.SALON_ADMIN, tenantId }) as any;

  it('pinning salon A to walk-in leaves salon B as it is', async () => {
    const svc = new GrowthService(fake() as never);
    await svc.setMode(user('B'), 'booking');
    await svc.setMode(user('A'), 'walkin');
    expect((await svc.modeOf('A', false)).mode).toBe('walkin');
    expect((await svc.modeOf('B', false)).mode).toBe('booking');
    await svc.setMode(user('B'), 'auto');
    expect((await svc.modeOf('B', false))).toMatchObject({ mode: 'booking', choice: 'auto' });
  });
});

describe('rt528 ads for a business not booking on Lumio', () => {
  it('spend is set against the month’s calls and directions, never “per appointment”', () => {
    const { adPlan } = jest.requireActual('./playbook');
    const a = adPlan('fnb', F({ spend: { metaCents: 30000, googleCents: 0 } }));
    expect(a.walkin).toMatchObject({ contacts: 550, perContact: Math.round(30000 / 550) });
    expect(a.walkin.note).not.toMatch(/lịch hẹn/);
    expect(adPlan('beauty', F({ mode: 'booking' })).walkin).toBeUndefined();
  });
});
