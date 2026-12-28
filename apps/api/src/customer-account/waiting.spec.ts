import { CampaignsService } from '../campaigns/campaigns.service';
import { DEFAULT_CAMPAIGN_SETTINGS, thanksWords } from '../campaigns/campaigns.constants';
import { loadWaiting, waitingHtml, waitingLines, type Waiting } from './waiting';

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW = new Date('2027-01-06T18:00:00Z');
const DAY = 86_400_000;
const FV = { enabled: true, rules: [{ visit: 2, percent: 15 }, { visit: 5, percent: 15 }, { visit: 10, percent: 25 }] };
/** Two salons that both know c1's email; nothing of B may reach a letter of A. */
function world(over: Record<string, any> = {}) {
  const asked: any[] = []; const T: Record<string, any> = {
    A: { points: 120, visits: 1, imported: 0, cards: [{ balanceCents: 4000, expiresAt: null, recipientContact: 'LAN@x.test' }, { balanceCents: 900, expiresAt: new Date('2026-01-01'), recipientContact: 'lan@x.test' }, { balanceCents: 7000, expiresAt: null, recipientContact: 'someone@else.test' }],
      set: { first_visit_discount: FV, loyalty_settings: { enabled: true }, booking_rules: { currency: 'USD' } }, ...over },
    B: { points: 9999, visits: 9, imported: 0, cards: [{ balanceCents: 88800, expiresAt: null, recipientContact: 'lan@x.test' }], set: { loyalty_settings: { enabled: true } } },
  };
  const at = (w: any) => { asked.push(w); if (!T[w.tenantId]) throw new Error('no tenant'); return T[w.tenantId]; };
  const cust = (w: any) => ({ id: 'c1', firstName: 'Lan', email: 'lan@x.test', phone: null, smsConsent: false, importedVisits: at(w).imported, loyaltyPoints: at(w).points });
  const db: any = {
    setting: { findMany: async ({ where }: any) => (where.tenantId ? Object.entries(at(where).set).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value })) : []), findFirst: async () => null, findUnique: async ({ where }: any) => ({ value: at(where.tenantId_key).set[where.tenantId_key.key] }) },
    tenant: { findUnique: async ({ where }: any) => ({ id: where.id, name: `Salon ${where.id}`, slug: where.id.toLowerCase(), timezone: 'America/Chicago', branding: null, contactPhone: '555', contactEmail: null }) },
    customer: { findFirst: async ({ where }: any) => cust(where), findMany: async ({ where }: any) => (where.lastVisitAt ? [] : [cust(where)]) },
    appointment: { count: async ({ where }: any) => at(where).visits, groupBy: async ({ where }: any) => { at(where); return [{ customerId: 'c1', _max: { startTime: new Date(Date.now() - 1.5 * DAY) } }]; }, findMany: async ({ where }: any) => { at(where); return over.booked ? [{ customerId: 'c1' }] : []; } },
    giftCard: { findMany: async ({ where }: any) => at(where).cards },
    notification: { findFirst: async ({ where }: any) => { at(where); return over.heard && where.createdAt.gte <= new Date(Date.now() - over.heard * DAY) ? { id: 'n' } : null; } },
  };
  return { db, asked };
}

describe('rt726 what waits for a client', () => {
  it('their next reward, points and gift card, at this salon only', async () => {
    const { db, asked } = world(); const w = await loadWaiting(db, 'A', 'c1', NOW);
    expect(w).toMatchObject({ fixUntil: null, ahead: null, next: { percent: 15, left: 0, online: false }, points: { points: 120, worthCents: 600, toNext: 0 }, cardCents: 4000, currency: 'USD' });
    expect(asked.every((x) => x.tenantId === 'A')).toBe(true);
    expect(waitingLines(w, 'en-US', true)).toEqual(['Your next visit: 15% off', '120 points, worth $6', '$40 left on your gift card']);
    expect(waitingLines(w, 'vi-VN', true)[0]).toBe('Lần tới bạn được giảm 15%');
    expect(waitingLines(w, 'en-US', false)).toHaveLength(2);
  });
  it('nothing the salon has switched off, and nothing that may be over when they return', async () => {
    const off = world({ points: 40, cards: [], set: { first_visit_discount: { ...FV, endDate: '2027-01-20' }, loyalty_settings: { enabled: false } } });
    const w = await loadWaiting(off.db, 'A', 'c1', NOW); expect(waitingLines(w, 'en-US', true)).toEqual([]); expect(waitingHtml([], 'en-US')).toBe('');
    const few: Waiting = { next: { percent: 25, left: 3, online: true }, points: { points: 40, worthCents: 0, toNext: 60 }, cardCents: 0, currency: 'USD' };
    expect(waitingLines(few, 'en-US', true)).toEqual(['3 more visits, then 25% off when you book online', '40 points so far, 60 more before you can use them']);
  });
});

describe('rt726 thank you, the day after', () => {
  const run = async (over: Record<string, any> = {}, thanks: any = { enabled: true }) => {
    const { db } = world({ ...over, set: { first_visit_discount: FV, loyalty_settings: { enabled: true }, campaign_settings: { thanks } } }); const send = jest.fn(async (_m: any) => ({ status: 'SENT' }));
    const settings = { getNotificationSettings: async () => ({ smtp: {}, brevo: {}, gmail: {} }), brandingFrom: () => ({ accentColor: '#8f2a56' }) };
    const svc: any = new CampaignsService(db, { send } as any, settings as any, { getForTenant: async () => ({ enabled: false }) } as any);
    const n = await svc.runForTenant('A', true); return { n, send };
  };
  it('one email, with the second-visit reward in it', async () => {
    const { n, send } = await run(); expect(n.thanks).toBe(1); expect(send).toHaveBeenCalledTimes(1);
    const m = send.mock.calls[0][0]; expect(m).toMatchObject({ tenantId: 'A', channel: 'EMAIL', recipient: 'lan@x.test', subject: 'Thank you for coming in, Lan', relatedType: 'campaign:thanks' });
    expect(m.html).toContain('Your next visit: 15% off'); expect(m.body).toContain('120 points, worth $6'); expect(m.html).not.toMatch(/9999|888/);
  });
  it('not when it is off, when they have booked again, or when they heard it less than 14 days ago', async () => {
    expect((await run({}, { enabled: false })).send).not.toHaveBeenCalled();
    expect((await run({ booked: true })).send).not.toHaveBeenCalled();
    expect((await run({ heard: 6 })).send).not.toHaveBeenCalled();
    expect((await run({ heard: 20 })).send).toHaveBeenCalledTimes(1);
  });
  it('in Vietnamese for a salon in Vietnam, unless the salon wrote its own', () => {
    const d = DEFAULT_CAMPAIGN_SETTINGS.thanks;
    expect(thanksWords(d, 'vi-VN').subject).toMatch(/^Cảm ơn/); expect(thanksWords(d, 'en-US')).toBe(d);
    expect(thanksWords({ ...d, subject: 'Của tiệm' }, 'vi-VN').subject).toBe('Của tiệm');
  });
});
