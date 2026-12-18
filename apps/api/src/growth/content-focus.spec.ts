import { cleanFocusMarks, contentFocus, FOCUS_RULES } from './content-focus';
import { forClient } from './growth.service';

const base = {
  booked: 40, byChannel: { facebook: 2, instagram: 1 }, calls: 0, callsBooked: 0, noShow: 0, salesCents: 500000, tickets: 40, reviews: 3, reviewReplies: 3,
  gbpConnected: true, mapTop3: null, googleAds: false, metaAds: false, websites: 1, posts: 12, postViews: 5000, messengerThreads: 0, messengerReplies: 0,
  customers: 300, newProfiles: 5, sms: 0, emails: 0, depositOn: false, loyaltyOn: false, loyaltyClients: 0, referralOn: false, referred: 0, giftCards: 0, giftCardCents: 0, staff: 5,
  gbp: { views: 2000, calls: 30, directions: 20, website: 10 }, gbpPrev: { views: 2100 }, visits: 35, returning: 6, newClients: 4, unknownShow: 0,
  salesPrevCents: 700000, spend: null, afterHours: 0, selfMoves: 0, waitNotified: 0, waitConverted: 0, tiktok: false,
} as never;

describe('rt498 — content picked from the salon\'s own problems', () => {
  it('reads each problem from the month, with the number behind it', () => {
    const v = contentFocus({ f: base, leaks: [], byWeekday: [6, 2, 2, 2, 8, 10, 10], marked: [] });
    const st = Object.fromEntries(v.rows.map((r) => [r.key, r.state]));
    expect(st).toMatchObject({ few_new: 'yes', not_back: 'yes', weekday_slow: 'yes', low_revenue: 'yes', views_no_booking: 'yes', price_q: 'unknown' });
    expect(v.rows.find((r) => r.key === 'not_back')!.sign).toContain('17%');
    expect(v.topics).toEqual(expect.arrayContaining(['retain', 'offer', 'service', 'review']));
  });

  it('says it cannot tell when the data is missing, and the team can mark it from the owner', () => {
    const f = { ...(base as object), gbpConnected: false, gbp: null, visits: 0, unknownShow: 9, salesCents: null } as never;
    const v = contentFocus({ f, leaks: [], byWeekday: [0, 0, 0, 0, 0, 0, 0], marked: ['unknown'] });
    expect(v.rows.find((r) => r.key === 'unknown')).toMatchObject({ state: 'unknown', marked: true });
    expect(v.active).toContain('unknown');
    expect(v.rows.find((r) => r.key === 'not_back')!.state).toBe('unknown');
  });

  it('keeps only known keys from storage', () => {
    expect(cleanFocusMarks({ marked: ['few_new', 'x', 'few_new'] })).toEqual(['few_new']);
    expect(FOCUS_RULES).toHaveLength(8);
  });

  it('never reaches the client link', () => {
    const v = forClient({ focus: { rows: [] }, plan: {} }) as Record<string, unknown>;
    expect('focus' in v).toBe(false);
  });
});
