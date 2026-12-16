/**
 * rt430 — the growth book counts each salon day from Lumio's own rows.
 * These pin the rules an owner would check by hand.
 */
import { countDays, cleanDay, delta, inputChecks, sumDays, type ApptRow } from './growth';

const D = (s: string) => new Date(s);
const dayOf = (d: Date) => d.toISOString().slice(0, 10); // tests use UTC days
const base = { days: ['2026-12-14', '2026-12-15'], dayOf, now: D('2026-12-16T12:00:00Z'), walkIns: [], orders: [], calls: [], reviews: [], firstVisitDay: new Map<string, string>(), hadHistory: new Set<string>(), posUsed: true };
const appt = (p: Partial<ApptRow>): ApptRow => ({ id: Math.random().toString(36).slice(2), customerId: 'c1', status: 'COMPLETED', startTime: D('2026-12-15T17:00:00Z'), endTime: D('2026-12-15T18:00:00Z'), createdAt: D('2026-12-14T09:00:00Z'), source: 'gmap', ...p });

describe('growth book — counting a day', () => {
  it('files a booking on the day it was made and the visit on the day it happened', () => {
    const m = countDays({ ...base, appts: [appt({})], firstVisitDay: new Map([['c1', '2026-12-15']]) });
    expect(m.get('2026-12-14')!.booked).toBe(1);
    expect(m.get('2026-12-14')!.byChannel.gmap).toBe(1);
    expect(m.get('2026-12-15')!.visits).toBe(1);
    expect(m.get('2026-12-15')!.newClients).toBe(1);
  });

  it('a client imported with past visits is never "new"', () => {
    const m = countDays({ ...base, appts: [appt({})], firstVisitDay: new Map([['c1', '2026-12-15']]), hadHistory: new Set(['c1']) });
    expect(m.get('2026-12-15')!.newClients).toBe(0);
    expect(m.get('2026-12-15')!.returning).toBe(1);
  });

  it('two visits on the first day: new once, returning once', () => {
    const m = countDays({ ...base, appts: [appt({}), appt({})], firstVisitDay: new Map([['c1', '2026-12-15']]) });
    expect(m.get('2026-12-15')!.newClients).toBe(1);
    expect(m.get('2026-12-15')!.returning).toBe(1);
  });

  it('a walk-in that is the same visit as an appointment counts once; a nameless walk-in is an unknown visit', () => {
    const a = appt({ id: 'a1' });
    const m = countDays({ ...base, appts: [a], walkIns: [
      { id: 'w1', customerId: 'c1', status: 'DONE', createdAt: D('2026-12-15T17:05:00Z'), appointmentId: 'a1' },
      { id: 'w2', customerId: null, phone: null, status: 'DONE', createdAt: D('2026-12-15T19:00:00Z') },
    ], firstVisitDay: new Map([['c1', '2026-12-10']]) });
    const d = m.get('2026-12-15')!;
    expect(d.visits).toBe(2);
    expect(d.unknownVisits).toBe(1);
    expect(d.walkIns).toBe(2);
    expect(d.walkInsNamed).toBe(1);
  });

  it('an appointment past its time and never marked is "unclosed", not a no-show', () => {
    const m = countDays({ ...base, appts: [appt({ status: 'CONFIRMED' }), appt({ status: 'NO_SHOW' })] });
    expect(m.get('2026-12-15')!.unclosed).toBe(1);
    expect(m.get('2026-12-15')!.noShow).toBe(1);
    expect(m.get('2026-12-15')!.visits).toBe(0);
  });

  it('a no-show the midnight sweep wrote is not a real no-show', () => {
    const a = appt({ status: 'NO_SHOW' }), b = appt({ status: 'NO_SHOW' });
    const m = countDays({ ...base, appts: [a, b], autoNoShowIds: new Set([a.id]) });
    expect(m.get('2026-12-15')!.noShow).toBe(1);
    expect(m.get('2026-12-15')!.autoNoShow).toBe(1);
  });

  it('no POS on Lumio: sales stay unknown (null), never $0', () => {
    const m = countDays({ ...base, appts: [], posUsed: false });
    expect(m.get('2026-12-15')!.salesCents).toBeNull();
    expect(sumDays([...m.values()]).salesCents).toBeNull();
  });

  it('sales are paid tickets net of discount, tips apart; void tickets are not money', () => {
    const m = countDays({ ...base, appts: [], orders: [
      { status: 'PAID', paidAt: D('2026-12-15T20:00:00Z'), subtotalCents: 6000, discountCents: 500, tipCents: 1000, customerId: 'c1' },
      { status: 'VOID', paidAt: D('2026-12-15T20:00:00Z'), subtotalCents: 9000, discountCents: 0, tipCents: 0, customerId: null },
    ] });
    expect(m.get('2026-12-15')!.salesCents).toBe(5500);
    expect(m.get('2026-12-15')!.tipsCents).toBe(1000);
    expect(m.get('2026-12-15')!.tickets).toBe(1);
  });
});

describe('growth book — reading and comparing', () => {
  it('reads an older stored day without breaking', () => {
    const d = cleanDay({ visits: '3', salesCents: null, byChannel: { gmap: 2, x: 0 } });
    expect(d.visits).toBe(3);
    expect(d.salesCents).toBeNull();
    expect(d.byChannel).toEqual({ gmap: 2 });
  });
  it('no percentage against an unmeasured or zero base', () => {
    expect(delta(10, null).pct).toBeNull();
    expect(delta(10, 0).pct).toBeNull();
    expect(delta(15, 10).pct).toBe(50);
  });
});

describe('growth book — input checks', () => {
  const facts = { timezone: 'America/Edmonton', activeServices: 12, apptsDue30: 40, unclosed30: 0, autoNoShow30: 0, booked30: 30, unknownSource30: 3, walkIns30: 20, walkInsNamed30: 18, visits30: 60, unknownVisits30: 2, paidTickets30: 55, ticketsWithClient30: 50, googleReviewsKnown: 120, voiceLines: 1 };
  it('a salon doing it right passes', () => {
    expect(inputChecks(facts).every((c) => c.state === 'ok')).toBe(true);
  });
  it('UTC timezone, unmarked appointments, nameless visits are flagged with a fix', () => {
    const c = inputChecks({ ...facts, timezone: 'UTC', unclosed30: 12, unknownVisits30: 30 });
    const by = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(by.timezone.state).toBe('warn');
    expect(by.closing.state).toBe('warn');
    expect(by.closing.detail).toContain('12/40');
    expect(by.identity.state).toBe('warn');
    expect(by.identity.fix).toMatch(/check-in/);
  });
  it('auto no-shows are flagged as unmarked appointments, with the switch to turn it off', () => {
    const c = inputChecks({ ...facts, autoNoShow30: 30 }).find((x) => x.key === 'closing')!;
    expect(c.state).toBe('warn');
    expect(c.detail).toContain('30/40');
    expect(c.fix).toContain('Tự ghi không đến');
  });

  it('no POS is "not measured", not a failure', () => {
    const c = inputChecks({ ...facts, paidTickets30: 0, ticketsWithClient30: 0 });
    expect(c.find((x) => x.key === 'pos')!.state).toBe('off');
  });
});
