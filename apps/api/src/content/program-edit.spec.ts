import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { offerLabel, offerMoney, offerTeaser } from '../campaigns/campaigns.constants';
import { rebookCopy } from '../bookings/recall';
import { reminderVi } from '../bookings/reminder-vi';
import { DEFAULT_GIFT_SALE, cleanSale, giftSaleOf } from '../gift-cards/gift-shop';
import { programsWaiting } from '../growth/today-board.service';
import { SettingsService } from '../settings/settings.service';
import { ProgramDeskService } from './program-desk.service';
import { cleanLevels, startLevels } from './program-board';
import { FIELDS_OF, cleanEdits, cleanSet, fieldSpec, sharedWith } from './program-edit';
import { applyChange, buildPlays, cleanPlays, tryChange, type PlaysConfig } from './program-plays';
import { ProgramPlaysService } from './program-plays.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cfg = (cur = 'USD', o: object = {}): PlaysConfig => cleanPlays({ ready: true, sent: true, nums: { main: { name: 'Gel X full set', cents: cur === 'VND' ? 400_000 : 7000, min: 75 } }, ...o }, 'NAIL', cur);
const build = (cur = 'USD') => (c: PlaysConfig) => buildPlays('NAIL', cur, c.nums, c.text, { board: c.board, today: '2027-01-02' });

describe('rt753 a salon in Vietnam can run every line', () => {
  it('no line waits for another screen because of the country, in any trade', () => {
    for (const t of ['NAIL', 'HAIR', 'LASH', 'SPA', 'WASH', 'MASSAGE', 'RESTAURANT', 'CAFE', 'DENTAL', 'SERVICE']) {
      const c = cleanPlays({ ready: true, nums: { main: { name: 'x', cents: 400_000, min: 60 } } }, t, 'VND');
      const open = buildPlays(t, 'VND', c.nums, {}, { board: true }).filter((p) => p.board!.how === 'open').map((p) => p.key);
      expect([t, open.filter((k) => !['hqr', 'app'].includes(k))]).toEqual([t, []]); // only what has to be printed
    }
  });
  it('the letters say the amount in đồng and in Vietnamese; dollars and English read exactly as before', () => {
    const o = { enabled: true, kind: 'amount' as const, value: 50_000, gift: '', code: 'BACK', expiryDays: 21 }; const vn = { locale: 'vi-VN', currency: 'VND' };
    expect(offerLabel(o as any, vn)).toBe('giảm 50.000đ cho lần tới'); expect(offerTeaser(o as any, vn)).toBe('tặng bạn 50.000đ'); expect(offerMoney(1_250_000, vn)).toBe('1.250.000đ');
    expect(offerLabel({ ...o, value: 1000 } as any)).toBe('$10.00 off your next visit'); expect(offerLabel({ ...o, value: 1000 } as any, { locale: 'en-US', currency: 'USD' })).toBe('$10.00 off your next visit');
    for (const k of ['NAIL', 'HAIR', 'LASH', 'SPA', 'WASH', 'DENTAL', 'CAFE']) { const c = rebookCopy(k, { salon: 'Tiệm Lụa', cust: 'Lan', service: 'Gội dưỡng sinh', months: 6, url: 'https://x' }, 'vi-VN')!; expect([k, /\b(your|visit|book|hi)\b/i.test(JSON.stringify(c))]).toEqual([k, false]); }
    expect(rebookCopy('NAIL', { salon: 'A', cust: 'Lan', service: null, months: null, url: 'x' })).toBeNull();
    const r = reminderVi({ cust: '<Lan>', svc: 'Gội', salon: 'Lụa', when: '10:00, 02/01', address: 'Quận 1', phone: '0901', actionUrl: null }); expect(r.subject).toBe('Nhắc lịch hẹn tại Lụa: 10:00, 02/01'); expect(r.html).toContain('&lt;Lan&gt;'); expect(r.text).not.toMatch(/your|reminder/i);
  });
  it('gift cards in đồng keep their amounts, and dollars theirs', () => {
    expect(cleanSale({ enabled: true, amounts: [300_000, 500_000, 1_000_000, 90_000_000] }, giftSaleOf('VND'), { vnd: true }).amounts).toEqual([300_000, 500_000, 1_000_000]);
    expect(cleanSale({ enabled: true, amounts: [5000, 500_000] }, DEFAULT_GIFT_SALE).amounts).toEqual([5000]); expect(giftSaleOf('USD')).toBe(DEFAULT_GIFT_SALE);
  });
});

describe('rt753 what an owner may change', () => {
  it('the ends of every number are ones the program really keeps', () => {
    for (const vn of [false, true]) for (const f of [...new Set(Object.values(FIELDS_OF).flat())]) { if (f === 'days') continue; const s = fieldSpec(f, vn); for (const x of [s.min, s.max]) expect([f, vn, (cleanLevels({ [f]: x }, vn) as any)[f]]).toEqual([f, vn, x]); expect([f, vn, startLevels(vn)[f] >= s.min && startLevels(vn)[f] <= s.max]).toEqual([f, vn, true]); }
  });
  it('only the line\'s own numbers go in, inside their ends', () => {
    expect(cleanSet('back', { back: 999_999, away: 2, quiet: 5, pct: 1 }, false, 'NAIL')).toEqual({ back: 10_000, away: 30 }); expect(cleanSet('off', { back: 1000 }, false, 'NAIL')).toEqual({});
    expect(cleanSet('quiet', { quiet: 'x', days: [1, 1, 9, 2] }, false, 'NAIL')).toEqual({ days: [1, 2] }); expect(cleanSet('quiet', { days: [0, 1, 2, 3, 4, 5, 6] }, false, 'NAIL')).toEqual({});
    expect(cleanEdits({ nope: { at: 'x' }, back: { at: '2027-01-01', state: 'hacked', kind: 'zzz', set: { back: 1500 }, want: 'a'.repeat(999) } }, ['back'], false, 'NAIL').back).toMatchObject({ state: 'new', kind: 'change', set: { back: 1500 }, offer: null });
  });
  it('the preview says the new words, the cost, what moves with it, and stops a loss', () => {
    const c = cfg(); const t = tryChange(c, 'back', { back: 1500 }, {}, 'NAIL', 'USD', build())!; expect(t.words.title.vi).toContain('$15'); expect(t.words.head).toContain('$15'); expect(t.loss).toBeNull(); expect(t.shared.length).toBe(2); expect(sharedWith('back', { away: 60 })).toEqual([]);
    expect(tryChange(c, 'quiet', { quiet: 40 }, {}, 'NAIL', 'USD', build())!.loss).toMatch(/lỗ/); expect(tryChange(c, 'gain', { gain: 5000 }, {}, 'NAIL', 'USD', build())!.most).toBeGreaterThan(0);
  });
  it('agreeing renews the yes for that line and those that share the number, never for one already waiting', () => {
    const b = build(); const c0 = cfg(); const terms = Object.fromEntries(b(c0).map((p) => [p.key, [p.title, p.head, p.big, p.sub, p.worst, p.rules].join(' | ').replace(/\s+/g, ' ').slice(0, 1500)]));
    const c = cfg('USD', { decision: { at: 'x', by: 'Hoa', picks: ['back', 'invite', 'long', 'two'], terms: { ...terms, long: 'old words' } }, run: { back: { from: '2027-01-01', to: null } } });
    const n = applyChange(c, 'back', { back: 1500 }, {}, 'NAIL', 'USD', b); expect(n.decision!.terms.back).toContain('$15'); expect(n.decision!.terms.invite).toContain('$15'); expect(n.decision!.terms.long).toBe('old words'); expect(n.decision!.terms.two).toBe(terms.two); expect(n.due).toEqual(['back']);
    const typed = applyChange(cfg('USD', { text: { back: { title: 'Mời về $10', rules: 'Khách quen' } } }), 'back', { back: 1500 }, {}, 'NAIL', 'USD', b); expect(typed.text.back).toEqual({ rules: 'Khách quen' }); // a typed "$10" would lie
  });
});

describe('rt753 the owner asks, Lumio answers, and only then it runs', () => {
  const store = new Map<string, any>(); const audits: any[] = []; const alerts: any[] = []; const k = (w: any) => `${w.tenantId_key.tenantId}:${w.tenantId_key.key}`; const MARKET: Record<string, string> = { v: 'VN' }; let TENANTS: any[] = [];
  const prisma: any = {
    tenant: { findUnique: async ({ where }: any) => ({ postalCode: '77002', nearbyZips: '77006', name: where.id, timezone: 'America/Chicago', market: MARKET[where.id] ?? 'US', businessType: 'SALON' }), findMany: async ({ where }: any) => TENANTS.filter((t) => !where.OR || where.OR.some((o: any) => (o.supportTeam ?? null) === (t.supportTeam ?? null))) },
    setting: { findUnique: async ({ where }: any) => (store.has(k(where)) ? { value: store.get(k(where)) } : null), findMany: async ({ where }: any) => [...store].map(([key, value]) => ({ tenantId: key.split(':')[0], key: key.split(':')[1], value })).filter((r) => (where.tenantId?.in ? where.tenantId.in.includes(r.tenantId) : r.tenantId === where.tenantId) && where.key.in.includes(r.key)), upsert: async ({ where, create }: any) => { store.set(k(where), create.value); }, updateMany: async () => undefined },
    service: { findMany: async ({ where }: any) => [{ id: 's1', name: 'Gel X full set', priceCents: MARKET[where.tenantId] === 'VN' ? 400_000 : 7000, durationMinutes: 75 }], findFirst: async () => null, create: async () => ({ id: 'try' }), updateMany: async () => undefined }, menuItem: { findMany: async () => [], findFirst: async () => null }, autopilotAsset: { findFirst: async () => null }, serviceCategory: { findMany: async () => [] },
    customer: { count: async ({ where }: any) => (where.AND ? 12 : 40) }, user: { findUnique: async ({ where }: any) => (where.id === 'nail-team' ? { supportTeam: 'nail', supportLevel: 'full' } : { supportLevel: 'full' }) },
    auditLog: { create: async ({ data }: any) => { audits.push(data); } }, $executeRaw: async () => 1, $transaction: async (fn: any) => fn(prisma),
  };
  const settings = new SettingsService(prisma, { log: async () => undefined } as any); (settings as any).get = async () => ({});
  const put = (key: string) => async (u: any, d: any) => { store.set(`${u.tenantId}:${key}`, { ...(store.get(`${u.tenantId}:${key}`) ?? {}), ...d }); };
  const svc = new ProgramPlaysService(prisma, { alertTeam: async (...a: any[]) => { alerts.push(a); } } as any, settings, { updateSettings: put('referral_settings') } as any, { updateSettings: put('campaign_settings') } as any, { getSale: async () => ({ paymentReady: false, amounts: [] }), setSale: put('gift_card_sale') } as any);
  const team = (tenantId: string): any => ({ userId: 'u1', email: 'team@lumio', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
  const ready = async (t: string, pick?: string[]) => { const p: any = await svc.getForUser(team(t)); await svc.save(team(t), { nums: p.nums }); await svc.send(team(t), true); await svc.answerFromLink(t, { choice: 'yes', name: 'Chị Hoa', picks: pick ?? p.plays.map((x: any) => x.key) }); };
  const line = async (t: string, key: string) => ((await svc.viewForLink(t)) as any).plays.find((p: any) => p.key === key); const edits = async (t: string) => ((await svc.getForUser(team(t))) as any);
  beforeEach(() => { store.clear(); audits.length = alerts.length = 0; TENANTS = []; for (const t of ['a', 'b', 'v']) store.set(`${t}:industry`, { key: 'NAIL' }); });

  it('a preview writes nothing; a request changes no setting and is told to the team', async () => {
    await ready('a'); await svc.switchLine(team('a'), { key: 'back', on: true }); const before = JSON.stringify([...store]);
    const r: any = await svc.editFromLink('a', { action: 'preview', key: 'back', set: { back: 1500 } }); expect(r.preview.words.title.vi).toContain('$15'); expect(JSON.stringify([...store])).toBe(before);
    const camp = JSON.stringify(store.get('a:campaign_settings')); const v: any = await svc.editFromLink('a', { action: 'send', key: 'back', set: { back: 1500 }, name: 'Chị Hoa' });
    expect(JSON.stringify(store.get('a:campaign_settings'))).toBe(camp); expect(v.plays.plays.find((p: any) => p.key === 'back')).toMatchObject({ state: 'running', edit: { state: 'new', kind: 'change' } }); expect(v.plays.plays.find((p: any) => p.key === 'back').title).toContain('$10'); expect(v.plays.changed).toBe(false);
    expect(alerts.at(-1)[2]).toContain('$15'); expect(audits.at(-1)).toMatchObject({ tenantId: 'a', userId: null, action: 'client_plays.edit_asked' }); expect(programsWaiting(store.get('a:client_plays'))?.kind).toBe('ask');
  });
  it('Lumio agrees: the words, the yes and the running setting all move together, at that shop only', async () => {
    await ready('a'); await ready('b'); for (const t of ['a', 'b']) await svc.switchLine(team(t), { key: 'back', on: true }); const other = JSON.stringify([...store].filter(([x]) => x.startsWith('b:')));
    await svc.editFromLink('a', { action: 'send', key: 'back', set: { back: 1500, away: 60 }, name: 'Chị Hoa' }); const r: any = await svc.decideEdit(team('a'), { key: 'back', action: 'agree' });
    expect(r.late).toBeNull(); expect(r.changed).toEqual([]); expect(r.due).toEqual([]); expect(store.get('a:campaign_settings').winBack).toMatchObject({ enabled: true, daysSince: 60, offer: { value: 1500 } }); expect(r.board.on.back).toBe('on'); expect((await line('a', 'back')).edit.state).toBe('done');
    expect(JSON.stringify([...store].filter(([x]) => x.startsWith('b:')))).toBe(other); await expect(svc.decideEdit(team('b'), { key: 'back', action: 'agree' })).rejects.toThrow(/đã được trả lời/);
  });
  it('another level goes back to the owner: nothing moves before their yes, and only the offer they saw counts', async () => {
    await ready('a'); await svc.switchLine(team('a'), { key: 'two', on: true }); await svc.editFromLink('a', { action: 'send', key: 'two', set: { two: 25 }, name: 'Hoa' });
    await expect(svc.decideEdit(team('a'), { key: 'two', action: 'offer', set: { two: 10 } })).rejects.toThrow(/giống mức hiện tại/); await svc.decideEdit(team('a'), { key: 'two', action: 'offer', set: { two: 15 }, reply: 'Để tiệm vẫn còn lời' });
    expect(store.get('a:group_discount').tiers[0].percent).toBe(10); const p = await line('a', 'two'); expect(p.edit).toMatchObject({ state: 'offer', reply: 'Để tiệm vẫn còn lời' }); expect(p.edit.offer.title.vi).toContain('15%');
    await expect(svc.editFromLink('a', { action: 'accept', key: 'two', seen: 'older', name: 'Hoa' })).rejects.toThrow(/tải lại trang/);
    const v: any = await svc.editFromLink('a', { action: 'accept', key: 'two', seen: p.edit.seen, name: 'Hoa' }); expect(v.plays.plays.find((x: any) => x.key === 'two')).toMatchObject({ due: true, state: 'running', edit: { state: 'done' } }); expect(store.get('a:group_discount').tiers[0].percent).toBe(10); // a link never writes a setting
    expect(programsWaiting(store.get('a:client_plays'))?.kind).toBe('agreed'); const r: any = await svc.switchLine(team('a'), { key: 'two', on: true }); expect(store.get('a:group_discount').tiers[0].percent).toBe(15); expect(r.due).toEqual([]);
  });
  it('a wish in words is worded by Lumio and read by the owner first; the clients\' language is kept', async () => {
    await ready('a'); await svc.editFromLink('a', { action: 'send', key: 'off', want: 'Tặng dưỡng tay thay vì tháo móng', name: 'Hoa' }); await expect(svc.decideEdit(team('a'), { key: 'off', action: 'agree' })).rejects.toThrow(/soạn lại/);
    await expect(svc.decideEdit(team('a'), { key: 'off', action: 'offer', words: { head: 'Tặng dưỡng tay cho khách mới' } })).rejects.toThrow(/tiếng Anh/i); await expect(svc.decideEdit(team('a'), { key: 'off', action: 'offer', words: { title: 'Đảm bảo tăng gấp đôi khách' } })).rejects.toThrow(/hứa hẹn/);
    await svc.decideEdit(team('a'), { key: 'off', action: 'offer', words: { title: 'Khách mới, tặng dưỡng tay', head: 'New here? A free hand treatment' } }); const p = await line('a', 'off'); await svc.editFromLink('a', { action: 'accept', key: 'off', seen: p.edit.seen, name: 'Hoa' });
    await svc.switchLine(team('a'), { key: 'off', on: true }); expect(store.get('a:first_visit_discount').gift).toBe('New here? A free hand treatment');
  });
  it('a loss cannot be agreed, a refusal says why, a pause is asked and then done', async () => {
    await ready('a'); await svc.editFromLink('a', { action: 'send', key: 'quiet', set: { quiet: 40 }, name: 'Hoa' }); await expect(svc.decideEdit(team('a'), { key: 'quiet', action: 'agree' })).rejects.toThrow(/lỗ/); await expect(svc.decideEdit(team('a'), { key: 'quiet', action: 'keep' })).rejects.toThrow(/lý do/); await svc.decideEdit(team('a'), { key: 'quiet', action: 'keep', reply: 'Mức này tiệm lỗ' }); expect((await line('a', 'quiet')).edit).toMatchObject({ state: 'kept', reply: 'Mức này tiệm lỗ' });
    await expect(svc.editFromLink('a', { action: 'send', key: 'pts', kind: 'stop', name: 'Hoa' })).rejects.toThrow(/chưa chạy/); await svc.switchLine(team('a'), { key: 'pts', on: true }); await svc.editFromLink('a', { action: 'send', key: 'pts', kind: 'stop', name: 'Hoa' }); expect(store.get('a:loyalty_settings').enabled).toBe(true);
    await svc.decideEdit(team('a'), { key: 'pts', action: 'agree' }); expect(store.get('a:loyalty_settings').enabled).toBe(false); expect((await line('a', 'pts')).state).toBe('ended'); await svc.editFromLink('a', { action: 'send', key: 'pts', kind: 'start', name: 'Hoa' }); await svc.decideEdit(team('a'), { key: 'pts', action: 'agree' }); expect((await line('a', 'pts')).state).toBe('running');
  });
  it('nobody else gets in: the owner cannot answer for Lumio, a hidden line cannot be asked about, a name is needed', async () => {
    await ready('a', ['back']); for (const role of [UserRole.SALON_ADMIN, UserRole.STAFF]) await expect(svc.decideEdit({ userId: 'o', role, tenantId: 'a' } as any, { key: 'back', action: 'agree' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.editFromLink('a', { action: 'send', key: 'price', want: 'x y', name: 'Hoa' })).rejects.toThrow(/không còn hiệu lực/); await expect(svc.editFromLink('a', { action: 'send', key: 'back', set: { back: 1500 } })).rejects.toThrow(/xin tên/); await expect(svc.editFromLink('a', { action: 'send', key: 'back', name: 'Hoa' })).rejects.toThrow(/chưa đổi gì/); await expect(svc.editFromLink('a', { action: 'agree', key: 'back', name: 'Hoa' })).rejects.toThrow();
    await svc.editFromLink('a', { action: 'send', key: 'back', set: { back: 1500 }, name: 'Hoa', tenantId: 'b' }); expect(store.get('b:client_plays')).toBeUndefined(); await svc.editFromLink('a', { action: 'cancel', key: 'back', name: 'Hoa' }); expect(store.get('a:client_plays').edits).toEqual({});
  });
  it('before the yes: the number they asked for is the one they then agree to', async () => {
    const p: any = await svc.getForUser(team('a')); await svc.save(team('a'), { nums: p.nums }); await svc.send(team('a'), true); await svc.editFromLink('a', { action: 'send', key: 'back', set: { back: 1500 }, name: 'Hoa' }); await svc.decideEdit(team('a'), { key: 'back', action: 'agree' }); expect((await line('a', 'back')).title).toContain('$15'); expect(store.get('a:campaign_settings')).toBeUndefined();
    await svc.answerFromLink('a', { choice: 'yes', name: 'Hoa', picks: ['back'] }); await svc.switchLine(team('a'), { key: 'back', on: true }); expect(store.get('a:campaign_settings').winBack.offer.value).toBe(1500);
  });
  it('a salon in Vietnam: every line it chose comes on with one press, in đồng', async () => {
    store.set('v:googleReviews', { connected: false }); await ready('v'); const r: any = await svc.switchAll(team('v')); expect(r.bulk.skipped.map((x: any) => x.why).every((w: string) => /Google|Facebook/.test(w))).toBe(true); expect(['pts', 'invite', 'gc', 'birth', 'back', 'remind', 'asked', 'refill', 'long', 'hood', 'dbl', 'pre'].filter((x) => r.board.on[x] !== 'on')).toEqual([]);
    expect(store.get('v:campaign_settings').winBack.offer.value).toBe(50_000); expect(store.get('v:gift_card_sale').amounts).toContain(500_000); expect((await line('v', 'thanks')).did.vi).toBe('Đã gửi 0 thư trong 30 ngày');
  });
  it('the agency list: names and counts of my team\'s shops, who waits first', async () => {
    TENANTS = [{ id: 'a', name: 'A', market: 'US', businessType: 'SALON', supportTeam: 'nail' }, { id: 'b', name: 'B', market: 'US', businessType: 'SALON', supportTeam: 'food' }, { id: 'v', name: 'V', market: 'VN', businessType: 'SALON', supportTeam: null }]; await ready('a', ['back', 'two']); await ready('b'); await ready('v', ['back']); await svc.editFromLink('v', { action: 'send', key: 'back', set: { back: 80_000 }, name: 'Lan' });
    const desk = new ProgramDeskService(prisma); const mine = (await desk.list({ userId: 'nail-team', role: 'SUPPORT' as any, tenantId: null } as any)).items; expect(mine.map((x) => [x.name, x.asks])).toEqual([['V', 1], ['A', 0]]); expect(mine[1].start).toBe(2); expect(JSON.stringify(mine)).not.toMatch(/Lan|80/);
    await expect(desk.list(team('a'))).rejects.toBeInstanceOf(ForbiddenException); expect((await desk.list({ userId: 'x', role: UserRole.SUPER_ADMIN, tenantId: null } as any)).items).toHaveLength(3);
  });
});
