import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { autoConfig, autoRows, blockers, buildPlays, changedSince, cleanAnswer, cleanPlays, clientView, playGroup, termsOf, type PlaysConfig } from './program-plays';
import { boardStates, boardWaiting, eventAsk, mothersDay, startLevels, visitPatch, visitTiers } from './program-board';
import { ProgramPlaysService } from './program-plays.service';
import { programsWaiting } from '../growth/today-board.service';
import { visitRulesOf } from '../settings/settings.constants';
import { SettingsService } from '../settings/settings.service';
import { cleanOffers, publicOffers } from '../settings/new-client-offers';
import { cleanPerks } from '../settings/nearby-perks';
import { promoKnowledge } from '../messenger/promo-knowledge';

/* eslint-disable @typescript-eslint/no-explicit-any */
const DAY = '2026-12-28';
const cfg = (cur = 'USD', o: object = {}): PlaysConfig => cleanPlays({ ready: true, sent: true, nums: { main: { name: 'Gel X full set', cents: cur === 'VND' ? 400_000 : 7000, min: 75 } }, ...o }, 'NAIL', cur);
const board = (cur = 'USD', o: object = {}, south = false, today = DAY) => { const c = cfg(cur, o); return buildPlays('NAIL', cur, c.nums, c.text, { board: true, today, south }); };
const yesAll = (p = board()) => { const a = cleanAnswer(p, { choice: 'yes', name: 'Chị Hoa', picks: p.map((x) => x.key) }, new Date('2026-12-28T03:00:00Z')); if (!('yes' in a)) throw new Error('yes'); return a.yes; };

describe('rt722 the nail program in four parts', () => {
  it('what brings clients back is one card, the client\'s own account another, and our own posting is not on the owner\'s page', () => {
    const p = board();
    expect(p.filter((x) => x.board!.part === 3).map((x) => x.key)).toEqual(['pts', 'visits', 'invite', 'thanks', 'rev', 'pre', 'ans', 'asked', 'refill', 'back', 'long', 'birth', 'remind']);
    expect(p.filter((x) => x.board!.part === 5).map((x) => x.key)).toEqual(['price', 'photo', 'same', 'look', 'hold', 'app']);
    expect(p.some((x) => x.key === 'posts')).toBe(false);
    for (const t of ['NAIL', 'HAIR', 'RESTAURANT']) { const c = cleanPlays({ sent: true, ready: true }, t, 'USD'); const v = clientView(t, 'USD', c, autoRows(t, { posts: true } as never), null, DAY); expect(v ? v.auto.some((x) => /đăng bài/.test(x.short)) : false).toBe(false); }
    expect([1, 2, 3, 4].map((n) => p.filter((x) => x.board!.part === n).length)).toEqual([5, 8, 13, 8]);
    expect(p.filter((x) => x.board!.part === 1).map((x) => x.key)).toEqual(['hood', 'dbl', 'fix', 'wait', 'hqr']);
    expect(p.filter((x) => x.board!.part === 2).map((x) => x.key)).toEqual(['gain', 'trio', 'soon', 'off', 'art', 'duo', 'try1', 'redo']);
    expect(p.filter((x) => x.board!.part === 1).map((x) => x.title)).toEqual(['Đăng ký thành viên khu vực, tặng $5', 'Thành viên khu vực được điểm gấp đôi', 'Thành viên khu vực gãy móng, sửa miễn phí', 'Có giờ trống, thành viên khu vực được báo trước', 'Mã QR thành viên khu vực đặt trước tiệm']);
    expect(p.filter((x) => x.board!.span).map((x) => [x.key, x.board!.span!.from.slice(5), x.board!.span!.to.slice(5)])).toEqual([['evChrome', '01-04', '01-14'], ['evHeart', '02-01', '02-13'], ['evMom', '04-26', '05-08'], ['evToes', '06-01', '06-15'], ['evGlow', '10-18', '10-31']]);
    expect(p.every((x) => x.worst && x.rules && x.say && x.head && x.title.length <= 80 && x.head.length <= 70 && x.rules.length <= 320)).toBe(true);
  });
  it('the cost is this shop\'s own price and split; a line that loses money cannot go out, a lower level can', () => {
    const p = board(); expect(p.find((x) => x.key === 'visits')!.worst).toContain('thu $52.50, trả thợ $42, còn $10.50');
    expect(p.every((x) => !x.loss)).toBe(true);
    const thin = cfg('USD', { nums: { main: { name: 'x', cents: 7000, min: 60 }, pct: 80 } });
    expect(blockers('NAIL', 'USD', thin).join()).toMatch(/lần 10 đang lỗ/);
    const low = cfg('USD', { nums: { ...thin.nums, lv: { quiet: 5, two: 5, visit: 10, tenth: 15, back: 500, card: 5 } } });
    expect(blockers('NAIL', 'USD', low).filter((x) => !/Ngày của Mẹ/.test(x))).toEqual([]);
  });
  it('the holidays follow the year and the country', () => {
    expect([2026, 2027, 2028].map(mothersDay)).toEqual(['2026-05-10', '2027-05-09', '2028-05-14']);
    expect(board('USD', {}, true).find((x) => x.key === 'evToes')!.board!.span).toEqual({ from: '2027-12-01', to: '2027-12-15' });
    const june = board('USD', {}, false, '2027-06-10').filter((x) => x.board!.span).map((x) => [x.key, x.board!.span!.from]);
    expect(june[0]).toEqual(['evToes', '2027-06-01']); expect(june.at(-1)).toEqual(['evMom', `2028-05-01`]);
    expect(board('VND').filter((x) => x.board!.span).map((x) => x.key)).toEqual(['evTet', 'evWomen', 'evMom', 'evToes', 'evVnWomen', 'evXmas']);
  });
  it('an event over does not ask the owner to say yes again', () => {
    const c = cfg(); const y = yesAll(); const later = buildPlays('NAIL', 'USD', c.nums, {}, { board: true, today: '2027-08-01' });
    expect(changedSince(later, y)).toEqual([]);
    expect(changedSince(buildPlays('NAIL', 'USD', { ...c.nums, lv: { ...c.nums.lv, tenth: 20 } }, {}, { board: true, today: DAY }), y)).toEqual(['visits']);
  });
  it('one language at a time: clients read English in the US, and the owner\'s English page has no Vietnamese', () => {
    const vi = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
    for (const x of board()) { expect([x.key, vi.test(x.head)]).toEqual([x.key, false]); expect([x.key, vi.test(Object.values(x.board!.en).join(' '))]).toEqual([x.key, false]); }
    for (const x of board('VND')) { expect([x.key, vi.test(x.head)]).toEqual([x.key, true]); expect([x.key, /\$/.test(JSON.stringify(x))]).toEqual([x.key, false]); }
  });
  it('polite words, no promise of results, no gift for a review', () => {
    for (const cur of ['USD', 'VND']) { expect(blockers('NAIL', cur, cfg(cur))).toEqual([]); expect(JSON.stringify(board(cur))).not.toMatch(/khỏi|giùm|tệ nhất|khách lạ|\bmáy\b(?! ai)/i); }
    expect(blockers('NAIL', 'USD', cfg('USD', { text: { rev: { sub: 'Viết đánh giá được tặng quà' } } })).join()).toMatch(/Google cấm/);
  });
  it('every trade has one; a shop that agreed to the older set keeps that set until it is moved', () => {
    for (const t of ['NAIL', 'HAIR', 'LASH', 'SPA', 'RESTAURANT', 'DENTAL']) {
      expect([t, cleanPlays({}, t, 'USD').board]).toEqual([t, true]); const old = { group: playGroup(t), sent: true, text: { long: { title: 'cũ' } }, off: ['fix'], decision: { at: 'x', by: 'Hoa', first: 'try', keep: 'wait', terms: {} } };
      expect(cleanPlays(old, t, 'USD').board).toBe(false); expect(cleanPlays({ ...old, board: true }, t, 'USD').board).toBe(true);
    }
    // words written for the older set of another trade are not carried onto the board
    expect(cleanPlays({ group: 'SPA', text: { long: { title: 'Trả 60, tận hưởng 90' } }, off: ['long'] }, 'SPA', 'USD')).toMatchObject({ board: true, text: {}, off: [] });
  });
  it('rt735 "hàng xóm" is said "khu vực" now: a yes given to the old words still stands, a moved number does not', () => {
    const p = buildPlays('NAIL', 'USD', cleanPlays({ nums: { main: { name: 'x', cents: 6000, min: 60 } } }, 'NAIL', 'USD').nums, {}, { board: true, today: '2026-12-29' }); expect(JSON.stringify(p)).not.toMatch(/hàng xóm/i);
    const old = (t: string) => t.replace('Mã QR thành viên khu vực đặt trước', 'Mã QR hàng xóm dán trước').replace('Thành viên khu vực gãy móng, sửa miễn phí', 'Hàng xóm gãy móng, ghé sửa miễn phí').replace(/Khách khu vực/g, 'Khách hàng xóm').replace(/Thành viên khu vực/g, 'Hàng xóm').replace(/thành viên khu vực/g, 'hàng xóm');
    const picks = ['hood', 'dbl', 'fix', 'wait', 'hqr']; const terms = Object.fromEntries(picks.map((k) => [k, old(termsOf(p.find((x) => x.key === k)!))])); expect(Object.values(terms).every((t) => /hàng xóm/i.test(t))).toBe(true);
    const d: any = { picks, rush: [], first: null, keep: null, card: false, terms }; expect(changedSince(p, d)).toEqual([]); expect(changedSince(p, { ...d, terms: { ...terms, hood: terms.hood.replace('$5', '$10') } })).toEqual(['hood']);
  });
  it('the owner\'s yes holds the ticked lines and those always there; an old page is asked to reload', () => {
    const p = board(); const say = (o: object) => cleanAnswer(p, { choice: 'yes', name: 'Chị Hoa', ...o }, new Date());
    expect((say({ picks: ['off', 'nope'] }) as any).yes.picks).toEqual(['off', 'price', 'same', 'look', 'hold']);
    expect(() => say({ first: 'try', keep: 'wait' })).toThrow(/tải lại/); expect(() => say({ picks: ['price', 'evHeart'] })).toThrow(/ít nhất một/);
  });
  it('the client never sees what is for the team', () => {
    const v = clientView('NAIL', 'USD', cfg(), autoRows('NAIL', {}), null, DAY)!;
    expect(v.board).toBe(true); expect(JSON.stringify(v)).not.toMatch(/"say"|"tasks"|"loss"|\/salon\//);
  });
  it('in the old table\'s place it needs one price only', () => {
    const a = autoConfig('NAIL', 'USD', cleanPlays(null, 'NAIL', 'USD'), [{ name: 'Gel X full set', cents: 7000, min: 75 }], true);
    expect([a.why, a.config?.board, a.config?.off]).toEqual([null, true, []]);
  });
  it('"Hôm nay" waits only for what a person has to start', () => {
    const y = yesAll(); expect(boardWaiting(y.picks!, {})).toHaveLength(31);
    const run = Object.fromEntries(boardWaiting(y.picks!, {}).map((k) => [k, { from: DAY, to: null }]));
    expect(programsWaiting({ sent: true, decision: y, run: {} })?.kind).toBe('agreed'); expect(programsWaiting({ sent: true, decision: y, run })).toBeNull();
  });
});

describe('rt722 what is really on', () => {
  const st = (o: object) => boardStates(board(), new Map(Object.entries(o)), startLevels(false), DAY);
  it('reads the shop\'s own settings: as agreed, its own version, or off', () => {
    expect(st({})).toMatchObject({ off: 'off', visits: 'off', quiet: 'off', two: 'off', pts: 'off', invite: 'off', gc: 'off', birth: 'off', back: 'off', photo: 'on', price: 'on' });
    expect(st({ group_discount: { enabled: true, tiers: [{ minSize: 2, percent: 10 }, { minSize: 3, percent: 15 }] } }).two).toBe('on');
    expect(st({ group_discount: { enabled: true, tiers: [{ minSize: 4, percent: 20 }] } }).two).toBe('other');
    expect(st({ group_discount: { enabled: true, endDate: '2026-12-01', tiers: [{ minSize: 4, percent: 20 }] } }).two).toBe('off');
    expect(st({ first_visit_discount: { enabled: true, gift: 'Free paraffin', rules: [{ visit: 1, percent: 10 }] } })).toMatchObject({ off: 'other', visits: 'off' });
  });
  it('the gift and the rewards share one setting and never wake an old offer', () => {
    const asleep = { enabled: false, percent: 10, gift: 'Old gift', rules: [{ visit: 1, percent: 30 }], endDate: '2025-01-01' };
    expect(visitPatch(asleep, DAY, { gift: 'Free removal' }, false)).toMatchObject({ enabled: true, gift: 'Free removal', rules: [], endDate: null, oneGift: true });
    const awake = { enabled: true, gift: 'Free removal', rules: [{ visit: 1, percent: 10 }] };
    expect(visitPatch(awake, DAY, { tiers: visitTiers(startLevels(false)) }, false)).toMatchObject({ gift: 'Free removal', rules: [{ visit: 1, percent: 10 }, { visit: 2, percent: 15 }, { visit: 5, percent: 15 }, { visit: 10, percent: 25 }] });
    expect(visitPatch({ enabled: true, gift: 'Free removal', rules: [] }, DAY, { gift: '' }, false).enabled).toBe(false);
  });
  it('a gift only is a gift only: no hidden 10% for a new client, and the chat says what it is', () => {
    expect(visitRulesOf({ percent: 10, rules: [], gift: 'Free removal' })).toEqual([]);
    expect(visitRulesOf({ percent: 10 })).toEqual([{ visit: 1, percent: 10 }]);
    const lines = promoKnowledge({ firstVisit: { enabled: true, percent: 10, rules: [], gift: 'Free removal of your old set', oneGift: true } }, { today: DAY, categoryName: () => null });
    expect(lines).toHaveLength(1); expect(lines[0]).toMatch(/First visit gift: "Free removal of your old set".*One gift per visit/); expect(lines[0]).not.toMatch(/%/);
  });
  it('an event is asked for in its own days, never in the past', () => {
    const p = board('USD', {}, false, '2027-01-06').find((x) => x.key === 'evChrome')!;
    expect(eventAsk(p, '2027-01-06')!.body).toEqual({ kind: 'gift', gift: 'Free chrome finish', percent: 0, startDate: '2027-01-06', endDate: '2027-01-14' });
    expect(eventAsk(board().find((x) => x.key === 'evMom')!, DAY)!.body).toMatchObject({ kind: 'card', percent: 20 });
    expect(eventAsk(board().find((x) => x.key === 'off')!, DAY)).toBeNull();
  });
});

describe('rt722 service', () => {
  const store = new Map<string, any>(); const audits: any[] = []; const alerts: any[] = []; const made: any[] = []; const k = (w: any) => `${w.tenantId_key.tenantId}:${w.tenantId_key.key}`;
  const prisma: any = {
    tenant: { findUnique: async ({ where }: any) => ({ postalCode: '77002', nearbyZips: '77006, 77019', name: where.id, timezone: 'America/Chicago', market: 'US', businessType: 'SALON' }) },
    setting: {
      findUnique: async ({ where }: any) => (store.has(k(where)) ? { value: store.get(k(where)) } : null),
      findMany: async ({ where }: any) => [...store].filter(([key]) => where.key.in.some((x: string) => key === `${where.tenantId}:${x}`)).map(([key, value]) => ({ key: key.split(':')[1], value })),
      upsert: async ({ where, create }: any) => { store.set(k(where), create.value); }, updateMany: async () => undefined,
    },
    service: { findMany: async () => [{ name: 'Gel X full set', priceCents: 7000, durationMinutes: 75 }], findFirst: async () => null }, menuItem: { findMany: async () => [], findFirst: async () => null }, autopilotAsset: { findFirst: async () => null },
    serviceCategory: { findMany: async ({ where }: any) => (where.tenantId === 'a' ? [{ id: 'c1', name: 'Bộ Gel' }] : []) },
    auditLog: { create: async ({ data }: any) => { audits.push(data); } }, $executeRaw: async () => 1, $transaction: async (fn: any) => fn(prisma),
  };
  const settings = new SettingsService(prisma, { log: async (x: any) => { audits.push(x); } } as any); (settings as any).get = async () => ({});
  const sale: any = { paymentReady: false, amounts: [5000] };
  const promos: any = { create: async (u: any, b: any) => { if (b.categoryId) throw new BadRequestException('Tên nhóm không phải tiếng Anh'); made.push([u.tenantId, b]); } };
  const svc = new ProgramPlaysService(prisma, { alertTeam: async (...a: any[]) => { alerts.push(a); } } as any, settings, { updateSettings: async (u: any, d: any) => { store.set(`${u.tenantId}:referral_settings`, d); } } as any,
    { updateSettings: async (u: any, d: any) => { store.set(`${u.tenantId}:campaign_settings`, { ...(store.get(`${u.tenantId}:campaign_settings`) ?? {}), ...d }); } } as any, { getSale: async () => sale, setSale: async (u: any, d: any) => { store.set(`${u.tenantId}:gift_card_sale`, d); } } as any, promos);
  const team = (tenantId: string): any => ({ userId: 'u1', email: 'team@lumio', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
  const ready = async (t: string) => { const p: any = await svc.getForUser(team(t)); await svc.save(team(t), { nums: p.nums }); await svc.send(team(t), true); await svc.answerFromLink(t, { choice: 'yes', name: 'Chị Hoa', picks: p.plays.map((x: any) => x.key).filter((x: string) => x !== 'gc') }); };
  beforeEach(() => { store.clear(); audits.length = alerts.length = made.length = 0; for (const t of ['a', 'b']) store.set(`${t}:industry`, { key: 'NAIL' }); });

  it('rt731: off for every salon until the owner said yes AND the team switched it on; the yes alone opens nothing', async () => {
    const booking = (t: string) => publicOffers(cleanOffers(store.get(`${t}:new_client_offers`)), { busy: false, tryUsed: 0, gift: '' });
    const near = (t: string) => cleanPerks(store.get(`${t}:nearby_perks`));
    expect(booking('a')).toBeNull(); expect([near('a').hood.enabled, near('a').fix.enabled, near('a').prebook.enabled, near('a').wait.enabled]).toEqual([false, false, false, false]);
    await ready('a'); expect(booking('a')).toBeNull(); expect(near('a').hood.enabled).toBe(false); // agreed, not yet switched on
    await svc.switchLine(team('a'), { key: 'soon', on: true });
    const o = booking('a')!; expect([!!o.soon, o.gain, o.trio, o.duo, o.off, o.art, o.tryNail, o.redoDays]).toEqual([true, null, null, null, null, null, null, 0]); // that one and no other
    expect(booking('b')).toBeNull(); expect(near('a').hood.enabled).toBe(false); // and not the salon next door
    await svc.switchLine(team('a'), { key: 'soon', on: false }); expect(booking('a')).toBeNull();
  });
  it('nothing is switched on before the owner said yes, or for a line they left out', async () => {
    await expect(svc.switchLine(team('a'), { key: 'off', on: true })).rejects.toThrow(/chưa chốt/);
    await ready('a'); await expect(svc.switchLine(team('a'), { key: 'gc', on: true })).rejects.toThrow(/chưa chốt/);
    expect(alerts[0][2]).toMatch(/39\/40 phần\. Chưa chọn: Gift card/);
    expect(store.has('a:first_visit_discount')).toBe(false);
  });
  it('one press starts it in this shop\'s settings only, and stopping leaves the rest', async () => {
    await ready('a'); await ready('b');
    let p: any = await svc.switchLine(team('a'), { key: 'off', on: true });
    expect([p.board.on.off, p.board.on.visits, !!p.run.off]).toEqual(['on', 'off', true]);
    expect(store.get('a:first_visit_discount')).toMatchObject({ enabled: true, percent: 0, rules: [], gift: 'Free removal of your old set', oneGift: true });
    p = await svc.switchLine(team('a'), { key: 'visits', on: true }); expect([p.board.on.off, p.board.on.visits]).toEqual(['on', 'on']);
    expect(store.get('a:first_visit_discount').percent).toBe(0);
    p = await svc.switchLine(team('a'), { key: 'off', on: false }); expect([p.board.on.off, p.board.on.visits, p.run.off.to !== null]).toEqual(['off', 'on', true]);
    for (const key of ['quiet', 'two', 'pts', 'invite', 'birth', 'back', 'remind', 'refill', 'asked', 'long', 'thanks', 'hood', 'dbl', 'fix', 'pre', 'wait']) { p = await svc.switchLine(team('a'), { key, on: true }); expect([key, p.board.on[key]]).toEqual([key, 'on']); }
    expect(['birthday', 'winBack', 'askedNotBooked', 'reactivation'].map((k) => store.get('a:campaign_settings')[k].sms)).toEqual([false, false, false, false]); expect(store.get('a:rebooking_settings')).toMatchObject({ enabled: true, daysAfter: 18, sms: false }); expect(store.get('a:referral_settings').referrerPoints).toBe(200);
    expect([...store.keys()].filter((x) => x.startsWith('b:')).sort()).toEqual(['b:client_plays', 'b:industry']);
    expect(audits.filter((x) => x.action === 'client_plays.line_on').every((x) => x.tenantId === 'a')).toBe(true);
  });
  it('rt729 the eight reasons to come in: the price the CEO approved, this shop\'s own numbers, and none that loses money', () => {
    const at = (cents: number, pct: number, side = 0) => { const c = cleanPlays({ nums: { main: { name: 'x', cents, min: 60 }, ...(side ? { side: { name: 'Pedicure', cents: side, min: 45 } } : {}), pct } }, 'NAIL', 'USD'); return buildPlays('NAIL', 'USD', c.nums, {}, { board: true, today: DAY }).filter((p) => p.board!.part === 2); };
    const p = at(7500, 60, 4500); expect(p.map((x) => x.title)).toEqual(['Bộ đầu $75, tặng lại $30', 'Đi ba người, bớt $30', 'Đến trong hai giờ, bớt $10', 'Tháo bộ cũ miễn phí', 'Vẽ hai móng miễn phí', 'Làm cả tay và chân, bớt $15', 'Thử một móng miễn phí', 'Không ưng, sửa lại miễn phí']);
    expect(p.map((x) => /tiệm còn (\$[\d.]+)/.exec(x.worst)![1].replace(/\.$/, ''))).toEqual(['$13', '$13', '$13', '$8', '$15.50', '$21', '$8', '$8']); expect(p.some((x) => x.board!.thin)).toBe(false);
    expect(at(5000, 60).filter((x) => !x.board!.thin).map((x) => x.title)).toEqual(expect.arrayContaining(['Bộ đầu $50, tặng lại $15', 'Đến trong hai giờ, bớt $5'])); expect(at(5000, 60).find((x) => x.key === 'off')!.board!.thin).toMatch(/không còn lợi nhuận/);
    expect(at(3000, 80).filter((x) => ['gain', 'trio', 'soon', 'off', 'art'].includes(x.key)).every((x) => x.board!.thin)).toBe(true);
    const v = clientView('NAIL', 'USD', cfg('USD', { nums: { main: { name: 'x', cents: 3000, min: 60 }, pct: 80 } }), autoRows('NAIL', {}), null, DAY)!; expect(v.plays.some((x) => ['gain', 'soon'].includes(x.key))).toBe(false);
  });
  it('rt729 each switch writes this shop\'s offers only; stopping keeps what was promised', async () => {
    const menu: any[] = []; const was = prisma.service; prisma.service = { ...was, findFirst: async ({ where }: any) => menu.find((x) => x.id === where.id && x.tenantId === where.tenantId) ?? null, create: async ({ data }: any) => { menu.push({ id: `m${menu.length}`, ...data }); return menu.at(-1); }, updateMany: async ({ where, data }: any) => { menu.filter((x) => x.id === where.id && x.tenantId === where.tenantId).forEach((x) => Object.assign(x, data)); } };
    try {
      await ready('a'); await ready('b'); let p: any;
      for (const key of ['gain', 'trio', 'soon', 'off', 'art', 'duo', 'try1', 'redo']) { p = await svc.switchLine(team('a'), { key, on: true }); expect([key, p.board.on[key]]).toEqual([key, 'on']); }
      const set = () => store.get('a:new_client_offers'); expect(set()).toMatchObject({ gain: { enabled: true, each: 1000, times: 3, to: null }, soon: { cents: 1000, hours: 2 }, off: { enabled: true }, tryNail: { serviceId: 'm0', perDay: 3 } }); expect(store.has('b:new_client_offers')).toBe(false);
      expect(menu).toHaveLength(1); expect(menu[0]).toMatchObject({ tenantId: 'a', name: 'Try one nail free', priceCents: 0, isFree: true, isActive: true });
      const from = set().gain.from; p = await svc.switchLine(team('a'), { key: 'gain', on: false }); expect([p.board.on.gain, set().gain.each, set().gain.from, !!set().gain.to]).toEqual(['off', 1000, from, true]);
      await svc.switchLine(team('a'), { key: 'try1', on: false }); expect([menu[0].isActive, set().tryNail.serviceId]).toEqual([false, 'm0']); await svc.switchLine(team('a'), { key: 'try1', on: true }); expect([menu.length, menu[0].isActive]).toEqual([1, true]);
      await expect(svc.switchLine({ userId: 'o', role: UserRole.SALON_ADMIN, tenantId: 'a' } as any, { key: 'soon', on: true })).rejects.toBeInstanceOf(ForbiddenException);
    } finally { prisma.service = was; }
  });
  it('an offer the shop already runs is never written over', async () => {
    store.set('a:weekday_discounts', { enabled: true, rules: [{ day: 2, categoryId: null, percent: 20 }] }); await ready('a');
    await expect(svc.switchLine(team('a'), { key: 'quiet', on: true })).rejects.toThrow(/mức khác/);
    expect(store.get('a:weekday_discounts').rules).toEqual([{ day: 2, categoryId: null, percent: 20 }]);
  });
  it('friends need points first; gift cards need payments; the owner and staff cannot press it', async () => {
    await ready('a'); await expect(svc.switchLine(team('a'), { key: 'invite', on: true })).rejects.toThrow(/tích điểm trước/);
    const all: any = await svc.getForUser(team('a')); await svc.answerFromLink('a', { choice: 'yes', name: 'Chị Hoa', picks: all.plays.map((x: any) => x.key) });
    // rt753: without online payments the card is sold at the desk; it still runs
    expect((await svc.switchLine(team('a'), { key: 'gc', on: true }) as any).board.on.gc).toBe('on'); await svc.switchLine(team('a'), { key: 'gc', on: false });
    await expect(svc.switchLine(team('a'), { key: 'rev', on: true })).rejects.toThrow(/Google/); await expect(svc.switchLine(team('a'), { key: 'ans', on: true })).rejects.toThrow(/Facebook/);
    for (const role of [UserRole.SALON_ADMIN, UserRole.STAFF]) await expect(svc.switchLine({ userId: 'o', role, tenantId: 'a' } as any, { key: 'off', on: true })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.makeEvent({ userId: 'o', role: UserRole.SALON_ADMIN, tenantId: 'a' } as any, { key: 'evHeart' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.runPlay(team('a'), { play: 'off', on: true })).rejects.toThrow(/nút bật riêng/);
    await svc.runPlay(team('a'), { play: 'hqr', on: true }); expect(((await svc.getForUser(team('a'))) as any).run.hqr.to).toBeNull();
  });
  it('what already runs as agreed counts as running at the yes', async () => {
    store.set('a:group_discount', { enabled: true, tiers: [{ minSize: 2, percent: 10 }, { minSize: 3, percent: 15 }] }); await ready('a');
    expect(Object.keys(store.get('a:client_plays').run)).toEqual(['two', 'photo']);
  });
  it('an event becomes a promotion of that shop; a category the clients cannot read is left out', async () => {
    await ready('a'); await svc.makeEvent(team('a'), { key: 'evHeart' });
    expect(made).toEqual([['a', expect.objectContaining({ kind: 'gift', gift: '2 free heart nails', categoryId: null })]]);
    await expect(svc.makeEvent(team('b'), { key: 'evHeart' })).rejects.toThrow(/chưa chốt/);
  });
  it('a shop on the older set: the yes stays, the owner is asked again after the move', async () => {
    store.set('a:client_plays', { group: 'NAIL', board: false, ready: true, sent: true, nums: { main: { name: 'x', cents: 7000, min: 75 }, side: { name: 'y', cents: 2500, min: 30 } } });
    await svc.answerFromLink('a', { choice: 'yes', name: 'Chị Hoa', first: 'try', keep: 'wait' });
    let p: any = await svc.getForUser(team('a')); expect([p.board, p.older, p.stage]).toEqual([null, true, 'setup']);
    p = await svc.moveToBoard(team('a')); expect([!!p.board, p.older, p.stage, p.decision.first]).toEqual([true, false, 'sent', 'try']);
    expect(await svc.viewForLink('a')).toMatchObject({ board: true, changed: true });
  });
});
