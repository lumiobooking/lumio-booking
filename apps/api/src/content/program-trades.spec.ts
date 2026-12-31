import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { cleanHouse, houseLines, housePublic } from '../settings/house-offers';
import { cleanOffers, publicOffers } from '../settings/new-client-offers';
import { cleanPerks } from '../settings/nearby-perks';
import { SettingsService } from '../settings/settings.service';
import { letterWords, DEFAULT_CAMPAIGN_SETTINGS } from '../campaigns/campaigns.constants';
import { boardStates, eventAsk, needsHand } from './program-board';
import { autoRows, blockers, buildPlays, cleanPlays, clientView, guessFor, menuTrades, tradeState, type PlaysConfig } from './program-plays';
import { ProgramPlaysService } from './program-plays.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
const DAY = '2026-12-28'; const BEAUTY = ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE']; const HOUSE = ['RESTAURANT', 'FAST_FOOD', 'CAFE', 'DENTAL', 'SERVICE', 'REAL_ESTATE']; const ALL = [...BEAUTY, ...HOUSE];
const PRICE: Record<string, [number, number]> = { NAIL: [7500, 400_000], HAIR: [11_000, 800_000], LASH: [13_000, 500_000], SPA: [9500, 500_000], MASSAGE: [8500, 400_000], RESTAURANT: [1600, 90_000], FAST_FOOD: [1400, 60_000], CAFE: [650, 45_000], DENTAL: [9900, 200_000], SERVICE: [0, 0], REAL_ESTATE: [0, 0] };
const cfg = (t: string, cur = 'USD', o: object = {}): PlaysConfig => cleanPlays({ ready: true, sent: true, nums: { main: { name: 'x', cents: PRICE[t][cur === 'VND' ? 1 : 0], min: t === 'HAIR' ? 120 : 60 } }, ...o }, t, cur);
const board = (t: string, cur = 'USD', o: object = {}) => { const c = cfg(t, cur, o); return buildPlays(t, cur, c.nums, c.text, { board: c.board, extra: c.extra, today: DAY }); };
const said = (p: any) => [p.title, p.sub, p.worst, p.rules, p.say, p.board.who?.vi ?? ''].join(' '); const VI = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

describe('rt732 every trade has its own board', () => {
  it('reasons to come a first time, to come back, near the shop; every line has its cost, its rule and what to say', () => {
    for (const t of ALL) for (const cur of ['USD', 'VND']) {
      const p = board(t, cur); const n = (part: number) => p.filter((x) => x.board!.part === part).length; expect([t, cur, new Set(p.map((x) => x.key)).size]).toEqual([t, cur, p.length]);
      expect([t, n(1) >= 2, n(2) >= 5, n(3) >= 4]).toEqual([t, true, true, true]);
      for (const x of p) { expect([t, x.key, !!(x.title && x.sub && x.head && x.worst && x.rules && x.say), x.title.length <= 80, x.head.length <= 70, x.rules.length <= 320]).toEqual([t, x.key, true, true, true, true]); expect([t, x.key, /undefined|NaN|\{[a-z]/.test(JSON.stringify(x))]).toEqual([t, x.key, false]); if (x.board!.part === 2) expect([t, x.key, !!x.board!.who]).toEqual([t, x.key, true]); }
      expect([t, cur, blockers(t, cur, cfg(t, cur))]).toEqual([t, cur, []]);
    }
  });
  it('one language at a time, and no dollar in Vietnam', () => {
    for (const t of ALL) { for (const x of board(t)) expect([t, x.key, VI.test(x.head + x.big), VI.test(Object.values(x.board!.en).join(' ') + (x.board!.who?.en ?? ''))]).toEqual([t, x.key, false, false]); for (const x of board(t, 'VND')) expect([t, x.key, VI.test(x.head), /\$/.test(JSON.stringify(x))]).toEqual([t, x.key, true, false]); }
  });
  it('the words of nails stay with nails, chairs with those who have them, and each kind of place is called what it is', () => {
    for (const t of ALL.filter((x) => x !== 'NAIL')) for (const x of board(t)) expect([t, x.key, /móng|\bnails?\b|pedicure|manicure/i.exec(`${said(x)} ${x.head} ${JSON.stringify(x.board!.en)}`.replace('tiệm nail', ''))?.[0] ?? null]).toEqual([t, x.key, null]);
    for (const t of ['LASH', 'SPA', 'MASSAGE']) for (const x of board(t)) expect([t, x.key, /ghế|\bchairs?\b/i.test(said(x) + JSON.stringify(x.board!.en))]).toEqual([t, x.key, false]);
    for (const t of ['SPA', 'MASSAGE']) for (const x of board(t)) expect([t, x.key, /(^|\s)thợ(\s|$)|technician/i.test(said(x) + JSON.stringify(x.board!.en))]).toEqual([t, x.key, false]);
    for (const t of HOUSE) for (const x of board(t)) expect([t, x.key, /(^|\s)(tiệm|thợ)(?! nail)(\s|$|,)/i.test(said(x))]).toEqual([t, x.key, false]);
    for (const t of ALL) for (const x of board(t)) expect([t, x.key, /khỏi|giùm|tệ nhất|khách lạ|người lạ|\bmáy\b/i.exec(said(x))?.[0] ?? null]).toEqual([t, x.key, null]);
  });
  it('a clinic gives no gift, no points, no reward; an agent pays for no referral; nobody promises a result', () => {
    for (const t of ['DENTAL', 'SERVICE', 'REAL_ESTATE']) { const p = board(t); expect(p.map((x) => x.key).filter((k) => ['pts', 'gc', 'invite', 'birth', 'back', 'long', 'visits', 'off', 'art'].includes(k) || k.startsWith('ev'))).toEqual([]); expect([t, p.filter((x) => /(?<!không kèm )(?<!không )(tặng|giảm giá \d|điểm thưởng)|% off|free gift/i.test(`${x.title} ${x.head} ${x.big} ${x.sub}`)).map((x) => x.key)]).toEqual([t, []]); }
    expect(board('DENTAL', 'USD', { nums: { main: null } }).some((x) => x.key === 'hfirst')).toBe(false); // no price, nothing clear to say
    for (const x of board('DENTAL')) expect([x.key, /painless|không đau(?!”)|guarantee|cam kết|đảm bảo/i.test(`${x.title} ${x.head} ${x.big}`)]).toEqual([x.key, false]);
  });
  it('the money: each gift is given only from a bill that still leaves something, at this shop\'s own split', () => {
    for (const t of BEAUTY) { const p = board(t); for (const k of ['off', 'art']) { const g = p.find((x) => x.key === k)!; expect([t, k, g.board!.thin ?? null, g.board!.give!.min > 0 && g.board!.give!.min <= PRICE[t][0]]).toEqual([t, k, null, true]); } }
    const thin = board('HAIR', 'USD', { nums: { main: { name: 'x', cents: 5000, min: 120 }, pct: 75 } }); expect(thin.filter((x) => x.board!.thin).map((x) => x.key)).toEqual(expect.arrayContaining(['soon', 'gain']));
    expect(board('HAIR').find((x) => x.key === 'trio')!.worst).toMatch(/^Ví dụ mỗi người cắt \$50: khách trả \$45, trả thợ \$25, vật tư \$1, tiệm còn \$19\.$/);
  });
  it('the rhythm is the trade\'s: roots, a lash fill, a monthly facial', () => { const d = (t: string) => { const l = cfg(t).nums.lv; return [l.refill, l.away]; }; expect(Object.fromEntries(BEAUTY.map((t) => [t, d(t)]))).toEqual({ NAIL: [18, 45], HAIR: [35, 75], LASH: [14, 30], SPA: [28, 45], MASSAGE: [21, 45] }); });
  it('a season\'s gift is of the trade, and goes with a service it has', () => {
    const g = (t: string) => eventAsk(board(t).find((x) => x.key === 'evChrome')!, '2027-01-05', t)!; expect(g('HAIR').body.gift).toBe('Free moisture treatment'); expect(g('HAIR').goes.test('Color & Highlights')).toBe(true); expect(g('LASH').body.gift).toBe('Free lash bath'); expect(g('RESTAURANT').body.gift).toBe('Free cup of soup'); expect(g('RESTAURANT').goes.test('Bún & Gelato')).toBe(false);
  });
});

describe('rt732 a shop with several trades', () => {
  const MIX = ['Women Haircut', 'Root Touch Up', 'Balayage', 'Blowout', 'Gel Manicure', 'Spa Pedicure', 'Acrylic Full Set', 'Hydrating Facial', 'Deep Tissue Massage', 'Swedish Massage', 'Hot Stone Massage'];
  const o = { extra: ['NAIL', 'SPA', 'HAIR', 'PIZZA', 'NAIL'], nums: { main: { name: 'Root', cents: 11_000, min: 120 }, more: { NAIL: { name: 'Full set', cents: 6000, min: 60 }, SPA: { name: 'Facial', cents: 9500, min: 60 } } } };
  it('the menu shows which trades it really does', () => { expect(menuTrades(MIX)).toEqual([{ key: 'HAIR', n: 4 }, { key: 'NAIL', n: 3 }, { key: 'MASSAGE', n: 3 }]); expect(tradeState('NAIL', false, MIX, 'HAIR', ['NAIL']).extra).toEqual(['NAIL']); });
  it('the best seller of each is looked for among its own lines', () => { const m = [{ name: 'Color Change', cents: 5000, min: 30, cat: 'Nail polish' }, { name: 'Acrylic Full Set', cents: 6000, min: 60 }, { name: 'Root Touch Up', cents: 9000, min: 90 }, { name: 'Deluxe Facial', cents: 8000, min: 60 }, { name: 'Deep Tissue 60', cents: 9500, min: 60, cat: 'Massage' }]; expect(['HAIR', 'NAIL', 'SPA', 'MASSAGE'].map((t) => guessFor(t, m)?.name)).toEqual(['Root Touch Up', 'Acrylic Full Set', 'Deluxe Facial', 'Deep Tissue 60']); });
  it('what is shared is there once; each other trade adds five lines at its own price, in its own words', () => {
    const c = cfg('HAIR', 'USD', o); expect(c.extra).toEqual(['NAIL', 'SPA']); const p = board('HAIR', 'USD', o); expect(new Set(p.map((x) => x.key)).size).toBe(p.length); expect(p.filter((x) => x.key === 'hood')).toHaveLength(1);
    expect(p.filter((x) => x.board!.trade === 'NAIL').map((x) => x.key)).toEqual(['offnail', 'artnail', 'duonail', 'try1nail', 'redonail']); expect(p.find((x) => x.key === 'duonail')!.worst).toContain('bộ tay $60'); expect(p.find((x) => x.key === 'offspa')!.worst).toContain('kỹ thuật viên'); expect(p.every((x) => !/undefined|NaN/.test(JSON.stringify(x)))).toBe(true);
    const v = clientView('HAIR', 'USD', c, autoRows('HAIR', {}), null, DAY)!; expect(v.trades.map((x) => x.key)).toEqual(['HAIR', 'NAIL', 'SPA']); expect(v.shopKind.vi).toBe('tiệm làm đẹp');
  });
  it('a price is asked for each trade before anything goes out', () => { expect(blockers('HAIR', 'USD', cfg('HAIR', 'USD', { ...o, nums: { main: o.nums.main, more: { NAIL: o.nums.more.NAIL } } }))).toEqual(['Chọn giá “Suất chăm sóc da (Spa)”.']); });
});

describe('rt732 service: switched on line by line, one tenant at a time', () => {
  const store = new Map<string, any>(); const menus: Record<string, any[]> = {}; const k = (w: any) => `${w.tenantId_key.tenantId}:${w.tenantId_key.key}`; const MARKET: Record<string, string> = {}; const TYPE: Record<string, string> = {};
  const prisma: any = {
    tenant: { findUnique: async ({ where }: any) => ({ postalCode: '77002', nearbyZips: '77006', name: where.id, timezone: 'America/Chicago', market: MARKET[where.id] ?? 'US', businessType: TYPE[where.id] ?? 'SALON' }), update: async ({ where, data }: any) => { TYPE[where.id] = data.businessType; } },
    setting: { findUnique: async ({ where }: any) => (store.has(k(where)) ? { value: store.get(k(where)) } : null), findMany: async ({ where }: any) => [...store].filter(([key]) => where.key.in.some((x: string) => key === `${where.tenantId}:${x}`)).map(([key, value]) => ({ key: key.split(':')[1], value })), upsert: async ({ where, create }: any) => { store.set(k(where), create.value); }, updateMany: async () => undefined },
    service: { findMany: async ({ where }: any) => (menus[where.tenantId] ?? []).filter((x) => x.isActive !== false), findFirst: async ({ where }: any) => (menus[where.tenantId] ?? []).find((x) => x.id === where.id) ?? null, create: async ({ data }: any) => { const row = { id: `s${(menus[data.tenantId] ??= []).length}`, ...data }; menus[data.tenantId].push(row); return row; }, updateMany: async ({ where, data }: any) => { for (const x of menus[where.tenantId] ?? []) if (where.id?.in ? where.id.in.includes(x.id) : x.id === where.id) Object.assign(x, data); } },
    messengerConnection: { findUnique: async ({ where }: any) => store.get(`${where.tenantId}:page`) ?? null, updateMany: async ({ where, data }: any) => { const x = store.get(`${where.tenantId}:page`); if (x) store.set(`${where.tenantId}:page`, { ...x, ...data }); return { count: x ? 1 : 0 }; } }, voiceLine: { count: async () => 0 },
    menuItem: { findMany: async () => [], findFirst: async () => null }, autopilotAsset: { findFirst: async () => null }, serviceCategory: { findMany: async () => [] }, auditLog: { create: async () => undefined }, $executeRaw: async () => 1, $transaction: async (fn: any) => fn(prisma),
  };
  const settings = new SettingsService(prisma, { log: async () => undefined } as any); (settings as any).get = async () => ({});
  const put = (key: string) => async (u: any, d: any) => { store.set(`${u.tenantId}:${key}`, { ...(store.get(`${u.tenantId}:${key}`) ?? {}), ...d }); };
  const sale: any = { paymentReady: true, amounts: [5000] };
  const svc = new ProgramPlaysService(prisma, { alertTeam: async () => undefined } as any, settings, { updateSettings: put('referral_settings') } as any, { updateSettings: put('campaign_settings') } as any, { getSale: async () => sale, setSale: put('gift_card_sale') } as any, undefined, undefined, { updateSettings: put('feedback_settings') } as any, { updateSettings: put('googleReviews') } as any);
  /** Google and a Facebook page connected, as a shop that can run everything. */
  const wired = (id: string) => { store.set(`${id}:googleReviews`, { connected: true, enabled: false }); store.set(`${id}:page`, { enabled: false }); };
  const team = (tenantId: string): any => ({ userId: 'u', email: 'team@lumio', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
  const row = (name: string, priceCents: number, durationMinutes = 60, cat = '') => ({ id: name, name, priceCents, durationMinutes, isActive: true, category: cat ? { name: cat } : null });
  const MENU: Record<string, any[]> = {
    NAIL: [row('Gel X full set', 7500), row('Spa Pedicure', 4500)], HAIR: [row('Root touch up', 11_000, 120), row('Women haircut', 5500)], LASH: [row('Classic lash full set', 13_000, 90), row('Brow lamination', 5000)], SPA: [row('Deluxe facial 60', 9500), row('Body massage', 8500)], MASSAGE: [row('Deep tissue massage 60', 9000), row('Foot reflexology', 5000)],
    RESTAURANT: [row('Pho bowl', 1600)], FAST_FOOD: [row('Banh mi combo', 1400)], CAFE: [row('Matcha latte', 650)], DENTAL: [row('New patient exam', 9900)], SERVICE: [row('Garden care', 20_000)], REAL_ESTATE: [row('Consultation', 0)],
  };
  const BT: Record<string, string> = { RESTAURANT: 'RESTAURANT', FAST_FOOD: 'RESTAURANT', CAFE: 'RESTAURANT', DENTAL: 'SERVICE', SERVICE: 'SERVICE', REAL_ESTATE: 'REAL_ESTATE' };
  const open = async (id: string, trade: string, extra: string[] = []) => { TYPE[id] = BT[trade] ?? 'SALON'; menus[id] = [trade, ...extra].flatMap((t) => MENU[t].map((x) => ({ ...x }))); store.set(`${id}:industry`, { key: trade }); await svc.setTrade(team(id), trade, extra); const p: any = await svc.getForUser(team(id)); await svc.save(team(id), { nums: p.nums }); await svc.send(team(id), true); return p; };
  const yes = (id: string, picks: string[]) => svc.answerFromLink(id, { choice: 'yes', name: 'Chị Hoa', picks });
  beforeEach(() => { store.clear(); for (const x of Object.keys(menus)) delete menus[x]; });

  it('every line with a switch really comes on, in every trade, and goes off again', async () => {
    for (const t of ALL) {
      wired(t); const p = await open(t, t); await yes(t, p.plays.map((x: any) => x.key)); const want = p.plays.filter((x: any) => x.board.how === 'switch' && !x.board.thin).map((x: any) => x.key); expect([t, want.length > 6]).toEqual([t, true]);
      // points first: the neighbours' gift and the invitation are paid in points
      for (const key of [...want].sort((a, b) => Number(b === 'pts') - Number(a === 'pts') || Number(b === 'hood') - Number(a === 'hood'))) { const r: any = await svc.switchLine(team(t), { key, on: true }); expect([t, key, r.board.on[key], !!r.run[key]]).toEqual([t, key, 'on', true]); }
      for (const key of want.filter((x: string) => x !== 'pts' && x !== 'hood')) { const r: any = await svc.switchLine(team(t), { key, on: false }); expect([t, key, r.board.on[key]]).toEqual([t, key, 'off']); }
    }
  });
  it('rt734 one press shows it, one press switches on all the owner chose and nothing else', async () => {
    for (const t of ALL) {
      const id = `all${t}`; wired(id); const p = await open(id, t); await expect(svc.switchAll(team(id))).rejects.toThrow(/chưa chốt/); const all = p.plays.filter((x: any) => x.board.how === 'switch' && !x.board.thin).map((x: any) => x.key); const left = all.filter((k: string) => k !== 'photo').pop()!;
      await yes(id, p.plays.map((x: any) => x.key).filter((k: string) => k !== left)); const r: any = await svc.switchAll(team(id));
      expect([t, r.bulk]).toEqual([t, { on: all.length - 1 - (all.includes('photo') ? 1 : 0), skipped: [] }]); expect([t, all.filter((k: string) => r.board.on[k] !== 'on')]).toEqual([t, [left]]); expect([t, !!r.run[left]]).toEqual([t, false]);
      expect((await svc.switchAll(team(id)) as any).bulk).toEqual({ on: 0, skipped: [] });
    }
    await expect(svc.switchAll({ userId: 'o', role: UserRole.SALON_ADMIN, tenantId: 'allNAIL' } as any)).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('rt734 a line that cannot start says why and the rest go on; the other shop is untouched', async () => {
    wired('m'); const p = await open('m', 'NAIL'); await open('n', 'NAIL'); await yes('m', p.plays.map((x: any) => x.key));
    // the price moved for the lines that hang on it: those wait for a new yes
    const c = store.get('m:client_plays'); store.set('m:client_plays', { ...c, nums: { ...c.nums, main: { ...c.nums.main, cents: 9000 } } }); const r: any = await svc.switchAll(team('m'));
    expect(r.bulk.on).toBeGreaterThan(5); expect(r.bulk.skipped.length).toBeGreaterThan(0); expect(r.bulk.skipped.every((x: any) => /đã thay đổi/.test(x.why) && x.title)).toBe(true); expect([...store.keys()].filter((k) => k.startsWith('n:')).sort()).toEqual(['n:client_plays', 'n:industry']);
  });
  it('what clients then read is of that trade, and only at that shop', async () => {
    const h = await open('h', 'HAIR'); await open('x', 'NAIL'); await yes('h', h.plays.map((x: any) => x.key)); for (const key of ['pts', 'hood', 'off', 'art', 'try1', 'redo', 'fix', 'birth']) await svc.switchLine(team('h'), { key, on: true });
    const o = cleanOffers(store.get('h:new_client_offers')); expect(o.trade).toBe('HAIR'); const pub = publicOffers(o, { busy: false, tryUsed: 0, gift: store.get('h:first_visit_discount').gift })!; expect([pub.gift, pub.art!.gift, pub.kit.main.en, pub.kit.try.title.en]).toEqual(['Free conditioning treatment', 'Free styling finish', 'With your color', 'Try your color on one strand']);
    expect(menus.h.find((x) => x.isFree)).toMatchObject({ name: 'Try your color on one strand', durationMinutes: 20, priceCents: 0, tenantId: 'h' }); expect(cleanPerks(store.get('h:nearby_perks')).fix).toMatchObject({ enabled: true, trade: 'HAIR' }); expect(store.get('h:campaign_settings').birthday.offer.gift).toBe('free conditioning treatment');
    expect(store.has('x:new_client_offers')).toBe(false); expect(menus.x.some((x) => x.isFree)).toBe(false);
  });
  it('a second trade: its own gift, its own free try; taken off the shop, both stop and the first trade goes on', async () => {
    const p = await open('v', 'HAIR', ['NAIL']); expect(p.more).toEqual([{ key: 'NAIL', vi: 'Nail', label: 'Bộ móng hay bán nhất (Nail)' }]); expect(p.nums.more.NAIL.name).toBe('Gel X full set'); await yes('v', p.plays.map((x: any) => x.key));
    for (const key of ['off', 'try1', 'offnail', 'artnail', 'duonail', 'try1nail', 'redonail']) { const r: any = await svc.switchLine(team('v'), { key, on: true }); expect([key, r.board.on[key]]).toEqual([key, 'on']); }
    expect(menus.v.filter((x) => x.isFree).map((x) => x.name)).toEqual(['Try your color on one strand', 'Try one nail free']);
    await svc.setTrade(team('v'), 'HAIR', []); const o = cleanOffers(store.get('v:new_client_offers')); expect([o.off.enabled, o.tryNail.enabled, o.more.NAIL!.off.enabled, o.more.NAIL!.tryNail.enabled, !!o.more.NAIL!.tryNail.serviceId]).toEqual([true, true, false, false, true]); expect(menus.v.filter((x) => x.isFree).map((x) => x.isActive)).toEqual([true, false]);
  });
  it('an offer by hand: the agreed words on the page and in the chat, only here, only in its season, gone when stopped', async () => {
    const p = await open('d', 'DENTAL'); await open('e', 'DENTAL'); await expect(svc.switchLine(team('d'), { key: 'hquote', on: true })).rejects.toThrow(/chưa chốt/); await yes('d', p.plays.map((x: any) => x.key)); await svc.switchLine(team('d'), { key: 'hquote', on: true }); await svc.switchLine(team('d'), { key: 'hbenefit', on: true });
    const h = cleanHouse(store.get('d:house_offers')); expect(housePublic(h, '2027-02-01')).toEqual([{ title: 'The price in writing, before we start', sub: 'You decide after the exam. Nothing starts until you say yes.' }]); expect(housePublic(h, '2027-11-05')).toHaveLength(2); expect(houseLines(h, '2027-02-01').join()).toMatch(/price in writing/); expect(houseLines({}, DAY)).toEqual([]);
    expect(store.has('e:house_offers')).toBe(false); await svc.switchLine(team('d'), { key: 'hquote', on: false }); expect(housePublic(cleanHouse(store.get('d:house_offers')), '2027-02-01')).toEqual([]);
    await svc.setTrade(team('d'), 'SERVICE'); expect(cleanHouse(store.get('d:house_offers'))).toEqual({}); await expect(svc.switchLine({ userId: 'o', role: UserRole.SALON_ADMIN, tenantId: 'd' } as any, { key: 'hquote', on: true })).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('states read a trade\'s own words: a nail offer left behind is not "on" for a hair salon', () => { const p = board('HAIR'); const c = cfg('HAIR'); const st = boardStates(p, new Map<string, any>([['new_client_offers', { art: { enabled: true, gift: 'Free art on 2 nails', min: p.find((x) => x.key === 'art')!.board!.give!.min } }]]), c.nums.lv, DAY, 'HAIR'); expect(st.art).toBe('off'); expect(needsHand('hquote') && needsHand('offhair') && needsHand('recall')).toBe(true); });
});

describe('rt732 letters in the trade\'s words', () => {
  const d = DEFAULT_CAMPAIGN_SETTINGS; const w = (t: string, l = 'en-US') => letterWords('winBack', d.winBack, l, t);
  it('"your nails are due" goes to nail clients only; what a salon wrote stays', () => {
    expect(w('NAIL')).toBe(d.winBack); for (const t of ['HAIR', 'LASH', 'SPA', 'MASSAGE', 'RESTAURANT']) expect([t, /nail|\bset\b(?!.*lash)/i.test(w(t).subject + w(t).smsBody)]).toEqual([t, false]); expect(letterWords('winBack', { ...d.winBack, subject: 'Mine' }, 'en-US', 'HAIR').subject).toBe('Mine');
    for (const key of ['winBack', 'reactivation', 'birthday', 'askedNotBooked', 'thanks'] as const) { const x = letterWords(key, d[key], 'vi-VN', 'NAIL'); expect([key, VI.test(x.subject), VI.test(x.body)]).toEqual([key, true, true]); }
    expect(letterWords('reactivation', d.reactivation, 'en-US', 'DENTAL').body).not.toMatch(/offer_block|saved something/);
  });
});
