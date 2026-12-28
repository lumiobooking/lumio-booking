import { offerCard, openTries, pageChoices, totalWith, visitOf as pageVisitOf } from '../../../web/src/lib/new-offers';
import { busyToday, offerAtTill, redoFor, standingOf, triedBefore, triesToday } from '../promotions/new-offer-read';
import { choicesOf, cleanOffers, minSpend, offerLines, offerNote, patchOffers, publicOffers, readTag, redoNotes, safeCut, spread, takeOffer, triesOf, visitOf, withoutToday, type OfferCtx } from './new-client-offers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ON = { gain: { enabled: true, each: 1000, times: 3, days: 120, min: 5500, from: '2027-01-01' }, trio: { enabled: true, each: 1000, min: 5500 }, soon: { enabled: true, cents: 1000, hours: 2, min: 5500 }, duo: { enabled: true, cents: 1500, min: 9500 }, off: { enabled: true, min: 7000 }, art: { enabled: true, gift: 'Free art on 2 nails', min: 5000 }, tryNail: { enabled: true, serviceId: 'try', perDay: 3 }, redo: { enabled: true, days: 3 } };
const o = cleanOffers(ON);
const ctx = (x: Partial<OfferCtx> = {}): OfferCtx => ({ isNew: true, gainLeft: 0, sameDay: true, lead: 60, party: 1, ticket: 7500, pedi: false, hands: true, sets: true, busy: false, pctCents: 0, offGift: 'Free removal', eventGift: '', ...x });

describe('rt729 what a salon can give and still keep something', () => {
  it('no offer on its smallest bill leaves the salon with nothing', () => {
    for (const pct of [40, 50, 60, 65, 70]) for (const give of [500, 1000, 1500, 2500]) { const min = minSpend(give, pct, 700, 500); expect(min - give - (min * pct) / 100 - 700).toBeGreaterThanOrEqual(min * 0.08 - 1); }
    expect(minSpend(1000, 60, 700, 500)).toBe(5500); expect(minSpend(500, 95, 700, 500)).toBe(Infinity);
  });
  it('the amount goes down with the price, to nothing when the price cannot carry it', () => {
    expect([7500, 5000, 3500].map((p) => safeCut(1000, p, 60, 700, 500))).toEqual([1000, 500, 0]); expect(safeCut(1000, 7500, 95, 700, 500)).toBe(0);
  });
  it('everything is off until somebody switches it on', () => {
    const off = cleanOffers(null); expect(choicesOf(off, ctx())).toEqual([{ key: 'off', cents: 0, gift: 'Free removal' }]); expect(publicOffers(off, { busy: false, tryUsed: 0, gift: '' })).toBeNull(); expect(offerLines(off, String)).toEqual([]);
    expect(cleanOffers({ soon: { enabled: true, cents: 0 }, tryNail: { enabled: true }, gain: { enabled: true, each: 1000 } })).toMatchObject({ soon: { enabled: false }, tryNail: { enabled: false }, gain: { enabled: false } });
  });
});

describe('rt729 one offer a visit', () => {
  it('an amount or a gift, never both, and never on top of a percent', () => {
    const t = takeOffer(o, ctx()); expect([t.take?.key, t.take?.cents, t.dropPct]).toEqual(['soon', 1000, true]); expect(t.others).toEqual(['Free removal', 'Free art on 2 nails']);
    expect(takeOffer(o, ctx({ pctCents: 750 })).take?.key).toBe('soon'); expect(takeOffer(o, ctx({ pctCents: 1500 }))).toMatchObject({ take: null, dropPct: false });
    expect(takeOffer(o, ctx({ pctCents: 750 }), 'off')).toMatchObject({ take: { key: 'off', cents: 0 }, dropPct: true, others: [] }); expect(takeOffer(o, ctx({ pctCents: 750 }), 'pct')).toMatchObject({ take: null, dropPct: false });
  });
  it('a choice the visit has no right to is not given', () => {
    expect(takeOffer(o, ctx({ isNew: false }), 'soon').take).toBeNull(); expect(takeOffer(o, ctx({ lead: 300 }), 'soon').take?.key).toBe('off'); expect(takeOffer(o, ctx({ lead: null }), 'soon').take?.key).not.toBe('soon');
    expect(choicesOf(o, ctx({ ticket: 2500, sets: false }))).toEqual([]); // a polish change
  });
  it('a nearly full day gives nothing that was meant to fill it', () => { expect(choicesOf(o, ctx({ busy: true, party: 3 })).map((x) => x.key)).toEqual(['off']); expect(choicesOf(o, ctx({ sameDay: false, party: 3 })).map((x) => x.key)).toEqual(['off']); });
  it('three together: each of them, a regular too; two are not three', () => { expect(takeOffer(o, ctx({ isNew: false, party: 3 })).take?.key).toBe('trio'); expect(choicesOf(o, ctx({ isNew: false, party: 2 }))).toEqual([]); });
  it('hands and feet, also when one line says both', () => {
    expect(visitOf([{ name: 'Gel X Full Set' }, { name: 'Spa Pedicure' }])).toMatchObject({ pedi: true, hands: true, sets: true }); expect(visitOf([{ name: 'Classic Mani & Pedi' }])).toMatchObject({ pedi: true, hands: true, sets: false }); expect(visitOf([{ name: 'Gel Pedicure' }])).toMatchObject({ pedi: true, hands: false, sets: false });
    expect(visitOf([{ name: 'Đắp bột' }, { name: 'Chăm sóc chân' }])).toMatchObject({ pedi: true, hands: true });
    expect(takeOffer(o, ctx({ pedi: true, ticket: 12000, sameDay: false })).take).toMatchObject({ key: 'duo', cents: 1500 });
  });
  it('the amount comes off the lines, none below nothing', () => { expect(spread(500, [4000, 100], 1500)).toEqual({ primary: 0, extras: [3000, 100] }); expect(readTag('soon:1000')).toEqual({ key: 'soon', cents: 1000 }); expect(readTag('x')).toBeNull(); });
  it('the desk reads one line; it goes when the client moves to another day', () => {
    const n = offerNote(takeOffer(o, ctx()), (c) => `$${c / 100}`)!; expect(n).toBe('🎁 Ưu đãi: bớt $10 (đến trong hai giờ), đã trừ vào giá, hoặc đổi sang: Free removal / Free art on 2 nails. Mỗi lần đến một ưu đãi');
    expect(withoutToday(`Please call · ${n}`, 'soon:1000')).toEqual({ cents: 1000, notes: 'Please call' }); expect(withoutToday(n, 'duo:1500')).toBeNull(); expect(withoutToday(n, null)).toBeNull();
  });
  it('the booking page offers exactly what the booking gives', () => {
    const pub = publicOffers(o, { busy: false, tryUsed: 0, gift: 'Free removal' })!; let n = 0;
    for (const busy of [false, true]) for (const sameDay of [true, false]) for (const lead of [30, 121]) for (const party of [1, 3]) for (const ticket of [2500, 5500, 7500, 12000]) for (const pedi of [false, true]) for (const sets of [false, true]) for (const pctCents of [0, 700]) for (const eventGift of ['', 'Heart nails']) {
      const c = ctx({ busy, sameDay, lead, party, ticket, pedi, sets, pctCents, eventGift }); const page = pageChoices({ ...pub, busy } as any, c as any); n++;
      expect(page.filter((x) => x.key !== 'pct').map((x) => x.key).sort()).toEqual(choicesOf(o, c).map((x) => x.key).sort());
      for (const x of page) { const t = takeOffer(o, c, x.key); expect(totalWith(x, c as any)).toBe(t.dropPct ? ticket - (t.take?.cents ?? 0) : ticket - pctCents); }
    }
    expect(n).toBe(1024); for (const s of ['Gel X', 'Spa Pedicure', 'Mani & Pedi', 'Đắp bột', 'Sơn gel chân']) expect(pageVisitOf([{ name: s }])).toEqual(visitOf([{ name: s }]));
  });
  it('the page gets no id but the free nail\'s, which is a line of its own menu', () => { expect(JSON.stringify(publicOffers(o, { busy: true, tryUsed: 1, gift: '' }))).not.toMatch(/tenant|customer/i); expect(publicOffers(o, { busy: true, tryUsed: 1, gift: '' })!.tryNail).toEqual({ serviceId: 'try', left: 0 }); });
});

describe('rt732 one salon, several trades', () => {
  const HAIR = cleanOffers({ trade: 'HAIR', soon: { enabled: true, cents: 1000, hours: 2, min: 5500 }, off: { enabled: true, min: 6000 }, art: { enabled: true, gift: 'Free styling finish', min: 3000 }, duo: { enabled: true, cents: 1500, min: 9000 }, redo: { enabled: true, days: 7 },
    more: { NAIL: { off: { enabled: true, gift: 'Free removal of your old set', min: 5000 }, art: { enabled: true, gift: 'Free art on 2 nails', min: 4000 }, duo: { enabled: true, cents: 1500, min: 9500 }, tryNail: { enabled: true, serviceId: 'tn', perDay: 2 }, redo: { enabled: true, days: 3 } }, HAIR: { off: { enabled: true, gift: 'x' } }, PIZZA: { off: { enabled: true, gift: 'x' } } } });
  const MENU: { name: string; cat?: string }[] = [{ name: 'Root Touch Up', cat: 'Color' }, { name: 'Haircut' }, { name: 'Gel X Full Set', cat: 'Nails' }, { name: 'Spa Pedicure', cat: 'Nails' }, { name: 'Blowout' }];
  const visit = (...i: number[]) => ctx({ offGift: 'Free conditioning treatment', lead: 300, ...visitOf(i.map((n) => MENU[n]), HAIR) });
  it('keeps the trades it knows, each once', () => { expect(Object.keys(HAIR.more)).toEqual(['NAIL']); expect(triesOf(HAIR)).toEqual([{ trade: 'NAIL', enabled: true, serviceId: 'tn', perDay: 2 }]); });
  it('each visit is offered what goes with what was booked, not the other trade\'s gift', () => {
    expect(choicesOf(HAIR, visit(0)).map((x) => x.key)).toEqual(['off']); expect(choicesOf(HAIR, visit(1)).map((x) => x.key)).toEqual(['art']); expect(choicesOf(HAIR, visit(2)).map((x) => x.key)).toEqual(['offnail', 'artnail']);
    expect(choicesOf(HAIR, { ...visit(2, 3), ticket: 12000 }).map((x) => x.key)).toEqual(['duonail', 'offnail', 'artnail']); expect(choicesOf(HAIR, { ...visit(0, 1), ticket: 12000 }).map((x) => x.key)).toEqual(['duo', 'off', 'art']); expect(choicesOf(HAIR, visit(4))).toEqual([]);
    expect(takeOffer(HAIR, visit(2), 'offnail')).toMatchObject({ take: { key: 'offnail', gift: 'Free removal of your old set' } }); expect(takeOffer(HAIR, visit(0), 'offnail').take?.key).toBe('off');
  });
  it('the booking page says and offers the same, in each trade\'s words', () => {
    const pub = publicOffers(HAIR, { busy: false, tryUsed: { tn: 1 }, gift: 'Free conditioning treatment' })!;
    for (const pick of [[0], [1], [2], [3], [4], [0, 1], [2, 3], [0, 2], [1, 3]]) for (const ticket of [3500, 6500, 12000]) for (const sameDay of [true, false]) {
      const lines = pick.map((i) => MENU[i]); const c = ctx({ offGift: 'Free conditioning treatment', ticket, sameDay, ...visitOf(lines, HAIR) }); const page = { ...c, ...pageVisitOf(lines, pub as any) };
      expect(pageChoices(pub as any, page as any).map((x) => x.key).sort()).toEqual(choicesOf(HAIR, c).map((x) => x.key).sort());
    }
    const say = offerCard(pub as any, (c) => `$${c / 100}`, false).map((x) => `${x.title}|${x.sub}`).join('\n'); expect(say).toContain('Free conditioning treatment|With your color'); expect(say).toContain('Cut and color together: $15 off'); expect(say).toContain('Free removal of your old set|With a new set'); expect(say).toContain('Color not even? We correct it free|Within 7 days');
    expect(openTries(pub as any, false)).toEqual([{ serviceId: 'tn', title: 'Try one nail free today', sub: 'About 10 minutes, 1 left today. Like it? Then the full set.' }]);
  });
  it('the desk and the chat read the right trade', () => {
    expect(redoNotes(HAIR, visitOf([MENU[0]], HAIR))).toEqual(['Màu chưa đều, chỉnh lại miễn phí trong 7 ngày']); expect(redoNotes(HAIR, visitOf([MENU[2]], HAIR))).toEqual(['Không ưng, sửa lại miễn phí trong 3 ngày']);
    expect(offerNote(takeOffer(HAIR, { ...visit(0, 1), ticket: 12000 }), (c) => `$${c / 100}`, 'HAIR')).toContain('bớt $15 (cắt và nhuộm cùng lần)'); expect(offerLines(HAIR, String).join('\n')).toMatch(/cut and color together[^]*new set/);
    expect(withoutToday('🎁 Ưu đãi: x', 'artnail:0')).toEqual({ cents: 0, notes: null }); expect(withoutToday('🎁 Ưu đãi: x', 'offnail:0')).toBeNull();
    const who = { isNew: false, visits: 1, gain: null }; const at = new Date('2027-01-18T18:00:00Z'); const now = new Date('2027-01-20T18:00:00Z');
    expect(redoFor(HAIR, who, at, now, 'UTC', [MENU[2]])).toEqual({ days: 3, until: '2027-01-21', trade: 'NAIL' }); expect(redoFor(HAIR, who, at, now, 'UTC', [MENU[0]])).toEqual({ days: 7, until: '2027-01-25', trade: 'HAIR' }); expect(redoFor(HAIR, who, at, now, 'UTC', [MENU[4]])).toBeNull();
  });
  it('a change on one trade leaves the others as they were', () => {
    const a = patchOffers(HAIR, { more: { NAIL: { art: { enabled: false } } } }); expect([a.more.NAIL!.art.enabled, a.more.NAIL!.off.enabled, a.off.enabled, a.trade]).toEqual([false, true, true, 'HAIR']);
    const b = patchOffers(a, { more: { LASH: { off: { enabled: true, gift: 'g', min: 1 } } } }); expect([Object.keys(b.more).sort(), b.more.LASH!.art.enabled]).toEqual([['LASH', 'NAIL'], false]);
  });
});

describe('rt729 the rows of one salon', () => {
  const at = (s: string) => new Date(s); const NOW = at('2027-01-20T18:00:00Z'); const TZ = 'America/Chicago';
  const world = () => {
    const people = [{ id: 'a1', tenantId: 'A', phone: '+1713', email: null, importedVisits: 0 }, { id: 'a2', tenantId: 'A', phone: '+1999', email: null, importedVisits: 4 }, { id: 'b1', tenantId: 'B', phone: '+1713', email: null, importedVisits: 0 }];
    const appts: any[] = [{ id: 'v1', tenantId: 'B', customerId: 'b1', status: 'COMPLETED', startTime: at('2027-01-05T18:00:00Z'), endTime: at('2027-01-05T19:00:00Z'), priceCents: 7500, serviceId: 's' }];
    const walks: any[] = []; const settings: any = {}; const seen: any[] = [];
    const inn = (v: any, w: any) => w === undefined || (w?.in ? w.in.includes(v) : w?.notIn ? !w.notIn.includes(v) : w && typeof w === 'object' && 'not' in w ? v !== w.not && (w.not !== null || v != null) : v === w);
    const pick = (w: any) => { if (!w.tenantId) throw new Error('no tenant'); seen.push(w.tenantId); return appts.filter((x) => x.tenantId === w.tenantId && inn(x.id, w.id) && inn(x.customerId, w.customerId) && inn(x.status, w.status) && inn(x.serviceId, w.serviceId) && inn(x.newOffer, w.newOffer) && (!w.NOT || !(x.serviceId === w.NOT.serviceId && x.priceCents === 0)) && (!w.startTime || (x.startTime >= w.startTime.gte && x.startTime < w.startTime.lt)) && (!w.customer || w.customer.OR.some((p: any) => people.find((c) => c.id === x.customerId)?.phone === p.phone))); };
    const db: any = {
      setting: { findUnique: async ({ where: { tenantId_key: k } }: any) => (settings[`${k.tenantId}:${k.key}`] ? { value: settings[`${k.tenantId}:${k.key}`] } : null) }, tenant: { findUnique: async () => ({ timezone: TZ }) },
      customer: { findMany: async ({ where }: any) => { if (!where.tenantId) throw new Error('no tenant'); return people.filter((p) => p.tenantId === where.tenantId && (!where.OR || where.OR.some((q: any) => (q.phone && q.phone === p.phone) || q.id?.in?.includes(p.id)))); }, findFirst: async ({ where }: any) => people.find((p) => p.id === where.id && p.tenantId === where.tenantId) ?? null },
      appointment: { findMany: async ({ where }: any) => pick(where), findFirst: async ({ where }: any) => pick(where)[0] ?? null, count: async ({ where }: any) => pick(where).length }, walkIn: { findMany: async ({ where }: any) => walks.filter((x) => x.tenantId === where.tenantId && where.customerId.in.includes(x.customerId)), count: async ({ where }: any) => walks.filter((x) => x.tenantId === where.tenantId).length },
      staffMember: { count: async () => 2 },
    };
    return { db, appts, walks, settings, seen };
  };
  const who = { phones: ['+1713'] };
  it('new at one salon, known at another: each reads its own rows only', async () => {
    const w = world(); expect(await standingOf(w.db, 'A', o, who, NOW, TZ)).toEqual({ isNew: true, visits: 0, gain: null }); expect(new Set(w.seen)).toEqual(new Set(['A']));
    expect((await standingOf(w.db, 'B', o, who, NOW, TZ)).isNew).toBe(false); expect((await standingOf(w.db, 'A', o, { phones: ['+1999'] }, NOW, TZ)).isNew).toBe(false);
    expect((await standingOf(w.db, 'A', o, {}, NOW, TZ)).isNew).toBe(false); // nobody to check: no first-visit offer
  });
  it('three visits after the first one, then it is over; also after the salon stopped it, never for who came before it', async () => {
    const w = world(); const g = async (x = o, now = NOW) => (await standingOf(w.db, 'B', x, who, now, TZ)).gain;
    expect(await g()).toEqual({ left: 3, each: 1000, min: 5500, until: '2027-05-05' });
    expect((await g(cleanOffers({ gain: { ...ON.gain, enabled: false, to: '2027-01-10' } })))?.left).toBe(3); expect(await g(cleanOffers({ gain: { ...ON.gain, from: '2027-01-06' } }))).toBeNull(); expect(await g(cleanOffers({ gain: { ...ON.gain, to: '2027-01-04' } }))).toBeNull();
    w.appts.push({ id: 'v2', tenantId: 'B', customerId: 'b1', status: 'CONFIRMED', newOffer: 'gain:1000', startTime: at('2027-02-01T18:00:00Z'), priceCents: 6500 }); expect((await g())?.left).toBe(2);
    w.walks.push({ tenantId: 'B', customerId: 'b1', createdAt: at('2027-01-12T18:00:00Z') }); expect((await g())?.left).toBe(1); w.walks.push({ tenantId: 'B', customerId: 'b1', createdAt: at('2027-01-15T18:00:00Z') }); expect(await g()).toBeNull();
    const late = world(); expect((await standingOf(late.db, 'B', o, who, at('2027-06-01T00:00:00Z'), TZ)).gain).toBeNull();
  });
  it('one free nail is a try, not a visit; and one first-visit offer at a time', async () => {
    const w = world(); w.appts.push({ id: 't1', tenantId: 'A', customerId: 'a1', status: 'COMPLETED', serviceId: 'try', priceCents: 0, startTime: at('2027-01-20T16:00:00Z') });
    expect((await standingOf(w.db, 'A', o, who, NOW, TZ)).isNew).toBe(true); expect(await triedBefore(w.db, 'A', o, who)).toBe(true); expect(await triedBefore(w.db, 'B', o, who)).toBe(false); expect(await triesToday(w.db, 'A', o, NOW, TZ)).toBe(1); expect(await triesToday(w.db, 'B', o, NOW, TZ)).toBe(0);
    w.appts.push({ id: 'n1', tenantId: 'A', customerId: 'a1', status: 'CONFIRMED', newOffer: 'soon:1000', startTime: at('2027-01-20T20:00:00Z') }); expect((await standingOf(w.db, 'A', o, who, NOW, TZ)).isNew).toBe(false);
  });
  it('how full today is: this salon\'s chairs; unknown hours are not called busy', async () => {
    const w = world(); expect(await busyToday(w.db, 'A', NOW, TZ)).toBe(false);
    w.settings['A:booking_rules'] = { businessHours: Array.from({ length: 7 }, () => ({ closed: false, openMinutes: 600, closeMinutes: 1080 })) }; // 2 technicians, 8 hours
    const fill = (tenantId: string, n: number) => { for (let i = 0; i < n; i++) w.appts.push({ id: `${tenantId}${i}`, tenantId, status: 'CONFIRMED', startTime: at('2027-01-20T17:00:00Z'), endTime: at('2027-01-20T18:00:00Z') }); };
    fill('B', 20); expect(await busyToday(w.db, 'A', NOW, TZ)).toBe(false); fill('A', 11); expect(await busyToday(w.db, 'A', NOW, TZ)).toBe(false); fill('A', 1); expect(await busyToday(w.db, 'A', NOW, TZ)).toBe(true);
  });
  it('the till: only this salon\'s client, and not twice on a visit booked with it', async () => {
    const w = world(); w.settings['B:new_client_offers'] = ON; w.settings['A:new_client_offers'] = ON;
    expect((await offerAtTill(w.db, 'B', 'b1', null, NOW))?.left).toBe(3); expect(await offerAtTill(w.db, 'A', 'b1', null, NOW)).toBeNull();
    w.appts.push({ id: 'v2', tenantId: 'B', customerId: 'b1', status: 'ARRIVED', newOffer: 'gain:1000', startTime: NOW, priceCents: 6500 }); expect(await offerAtTill(w.db, 'B', 'b1', 'v2', NOW)).toBeNull();
  });
  it('a set put right free: for a new client, and three days after the first visit', () => {
    const s = (visits: number, isNew = false) => ({ isNew, visits, gain: null }); expect(redoFor(o, s(0, true), null, NOW, TZ)).toEqual({ days: 3, until: null, trade: 'NAIL' }); expect(redoFor(o, s(1), at('2027-01-18T18:00:00Z'), NOW, TZ)).toEqual({ days: 3, until: '2027-01-21', trade: 'NAIL' });
    expect(redoFor(o, s(1), at('2027-01-10T18:00:00Z'), NOW, TZ)).toBeNull(); expect(redoFor(o, s(2), at('2027-01-19T18:00:00Z'), NOW, TZ)).toBeNull();
  });
});
