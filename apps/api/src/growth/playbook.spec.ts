import { adPlan, leaks, situations, tradeChannels, tradeGroup, type PlaybookFacts } from './playbook';

const base = (o: Partial<PlaybookFacts> = {}): PlaybookFacts => ({
  booked: 100, byChannel: { gmap: 30, website: 5, messenger: 4, facebook: 2, staff: 59 }, calls: 20, callsBooked: 8, noShow: 4,
  salesCents: 1_000_000, tickets: 90, reviews: 5, reviewReplies: 5, gbpConnected: true, mapTop3: { top3: 10, of: 25, keyword: 'nails' },
  googleAds: false, metaAds: false, websites: 1, posts: 8, postViews: 3000, messengerThreads: 60, messengerReplies: 200,
  customers: 900, newProfiles: 40, sms: 300, emails: 20, depositOn: false, loyaltyOn: true, loyaltyClients: 50,
  referralOn: false, referred: 0, giftCards: 2, giftCardCents: 10000, staff: 6, googleAdBookings: 0,
  gbp: { views: 4000, calls: 80, directions: 60, website: 200 }, gbpPrev: { views: 4100 },
  visits: 90, returning: 50, newClients: 40, unknownShow: 0, salesPrevCents: 900_000, spend: null,
  afterHours: 12, selfMoves: 3, waitNotified: 2, waitConverted: 1, tiktok: false, ...o,
});

describe('rt470 — where clients are lost', () => {
  it('flags messages that do not turn into bookings, and web visits that do not book', () => {
    const r = leaks(base());
    const by = Object.fromEntries(r.leaks.map((l) => [l.key, l.state]));
    expect(by.chat).toBe('warn'); // 6 bookings / 60 threads
    expect(by.web).toBe('warn'); // 5 / 200
    expect(by.views).toBe('ok');
    expect(by.noshow).toBe('ok');
    expect(r.worst).toBe('web');
    expect(r.steps.map((s) => s.value)).toEqual([4000, 340 + 60 + 20, 100, 90, 50]);
  });

  it('says "cannot measure" instead of guessing', () => {
    const r = leaks(base({ gbp: null, gbpPrev: null, mapTop3: null, visits: 0, unknownShow: 30, messengerThreads: 0 }));
    const by = Object.fromEntries(r.leaks.map((l) => [l.key, l.state]));
    expect(by.views).toBe('unknown');
    expect(by.noshow).toBe('unknown');
    expect(by.return).toBe('unknown');
    expect(r.steps[0].value).toBeNull();
    expect(r.steps[3].value).toBeNull();
  });

  it('profit: ads eating more than 30% of rising sales', () => {
    const r = leaks(base({ spend: { metaCents: 200_000, googleCents: 150_000 } }));
    expect(r.leaks.find((l) => l.key === 'profit')?.state).toBe('warn');
  });

  it('a falling listing or a weak map grid is flagged', () => {
    expect(leaks(base({ gbp: { views: 2000, calls: 80, directions: 60, website: 200 } })).leaks[0].state).toBe('warn');
    expect(leaks(base({ mapTop3: { top3: 2, of: 25, keyword: 'x' } })).leaks[0].state).toBe('warn');
  });
});

describe('rt470 — the moments a client with a need is caught', () => {
  it('nine situations, each with this month\'s result', () => {
    const s = situations(base());
    expect(s).toHaveLength(9);
    expect(s.find((x) => x.key === 'busy')?.result).toBe('20 cuộc AI nghe · 8 thành lịch hẹn');
    expect(s.find((x) => x.key === 'after')?.result).toContain('12 lịch');
    expect(s.find((x) => x.key === 'noshow')?.state).toBe('off');
    expect(s.find((x) => x.key === 'cancel')?.result).toContain('1 khách vào chỗ trống');
  });
});

describe('rt470 — channels for the trade', () => {
  it('maps the trade to its column', () => {
    expect(tradeGroup('NAIL')).toBe('beauty');
    expect(tradeGroup('MASSAGE')).toBe('spa');
    expect(tradeGroup('RESTAURANT')).toBe('fnb');
  });
  it('nail salons do not see online ordering; restaurants do', () => {
    expect(tradeChannels('beauty', base()).rows.some((r) => r.key === 'order')).toBe(false);
    expect(tradeChannels('fnb', base()).rows.some((r) => r.key === 'order')).toBe(true);
  });
  it('a high-priority channel the salon lacks is a gap', () => {
    const rows = tradeChannels('beauty', base()).rows;
    expect(rows.find((r) => r.key === 'gads')?.gap).toBe(true);
    expect(rows.find((r) => r.key === 'tiktok')?.gap).toBe(false); // only "Hỗ trợ"
    expect(rows[0].priority).toBe('Rất cao');
  });
});

describe('rt470 — ad budget', () => {
  it('places the salon on its tier and prices a booking per channel', () => {
    const p = adPlan('beauty', base({ spend: { metaCents: 15_000, googleCents: 35_000 }, googleAdBookings: 7 }));
    expect(p.tiers[p.current!].budget).toBe('$500');
    expect(p.perBooking).toEqual({ meta: 7500, google: 5000 });
  });
  it('no spend, no tier', () => {
    expect(adPlan('fnb', base()).current).toBeNull();
    expect(adPlan('fnb', base()).note).toContain('Meta');
  });
});
