import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { isWashHouse, spaKind } from '../common/wash-house';
import { contentCalendar } from '../growth/content-calendar';
import { shapeForTrade } from '../growth/trade-shape';
import { fitOf, splitKey } from '../settings/trade-kit';
import { budgetPlan, startBudget } from './ads-plan';
import { viOf, enOf } from './i18n';
import { playbookFor } from './industry-playbook';
import { attachBriefs, offerSheet } from './job-brief';
import { noMediaJobs } from './no-media-content';
import { eventAsk } from './program-board';
import { buildRoad } from './program-facts';
import { buildPlays, cleanPlays, guessFor, mainLabel, menuTrades, tradeState } from './program-plays';
import { ProgramPlaysService } from './program-plays.service';
import { regionEvents } from './region-events';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The menu of the shop this was found at (names and prices only). */
const WASH = 'Gội Đầu Dưỡng Sinh'; const BODY = 'Massage Body';
const MENU: [string, number, number, string][] = [
  ['Gội & Massage Mặt', 199_000, 60, WASH], ['Massage Vùng', 179_000, 30, BODY], ['Gội & Massage Cổ Vai Gáy', 219_000, 60, WASH], ['Body Thư Giãn', 299_000, 60, BODY], ['Gội & Massage Tay Chân', 219_000, 60, WASH],
  ['Massage Foot - 60 phút', 299_000, 60, BODY], ['Gội & Chăm Sóc Da', 269_000, 75, WASH], ['Gội & Massage Mặt, Cổ Vai Gáy', 269_000, 75, WASH], ['Body Trị Liệu - 60 phút', 349_000, 60, BODY], ['Gội & Massage, Mặt, Cổ Vai Gáy, Lưng Chuyên Sâu', 349_000, 90, WASH], ['Trị Liệu Tổng Hợp', 399_000, 90, BODY],
];
const lines = MENU.map(([name, , , cat]) => ({ name, cat })); const priced = MENU.map(([name, cents, min, cat]) => ({ name, cents, min, cat }));
const FACIAL = ['Hydrafacial', 'Acne Facial', 'Chemical Peel', 'Back Facial', 'Head Spa', 'Swedish Massage'].map((name) => ({ name }));
const NAILY = /móng|\bnails?\b|pedicure|manicure|gel[- ]?x/i; const FACE = /chăm sóc da|xem da|mặt nạ|làn da|da nhạy cảm|loại da|da khô|da xỉn|facial|trị mụn/i;

describe('rt737 a head-wash shop is not a facial spa', () => {
  it('its own menu says it; a facial spa, a hair salon and a short menu stay as they were', () => {
    expect(isWashHouse(lines)).toBe(true); expect(isWashHouse(FACIAL)).toBe(false); expect(isWashHouse(lines.slice(0, 3))).toBe(false);
    expect(isWashHouse(['Cắt tóc nữ', 'Gội sấy', 'Gội sấy tạo kiểu', 'Gội sấy nhanh', 'Nhuộm'].map((name) => ({ name })))).toBe(false);
    expect(['SPA', 'NAIL', 'MASSAGE'].map((t) => spaKind(t, lines))).toEqual(['WASH', 'NAIL', 'MASSAGE']); expect(spaKind('SPA', FACIAL)).toBe('SPA');
  });
  it('the program speaks of washing and shoulders, in đồng, and never of skin or nails', () => {
    const c = cleanPlays({ ready: true, sent: true, nums: { main: { name: 'Gội & Massage Cổ Vai Gáy', cents: 219_000, min: 60 } } }, 'WASH', 'VND'); const p = buildPlays('WASH', 'VND', c.nums, {}, { board: true, today: '2026-12-29' });
    for (const x of p) { const all = [x.title, x.head, x.sub, x.rules, x.say, x.worst, x.board!.who?.vi].join(' '); expect([x.key, FACE.exec(all)?.[0] ?? null, NAILY.exec(all)?.[0] ?? null, /\$|(^|\s)thợ(\s|$)|ghế/i.exec(all)?.[0] ?? null]).toEqual([x.key, null, null, null]); }
    const t = (k: string) => p.find((x) => x.key === k)!.title; expect([t('off'), t('duo'), t('refill')]).toEqual(['Lần đầu gội, thêm 10 phút vai gáy', expect.stringMatching(/^Gội và massage body cùng lần, bớt /), 'Hai tuần rồi, nhắc khách đặt buổi gội tiếp theo']);
    expect(p.filter((x) => x.board!.part === 2 && !x.board!.thin).length).toBeGreaterThanOrEqual(5); expect(fitOf(lines, 'WASH')).toEqual({ sets: true, today: true, pedi: true, hands: true }); expect(fitOf(lines.filter((x) => x.cat === WASH), 'WASH').hands).toBe(false);
    expect([splitKey('offwash'), mainLabel('WASH')]).toEqual([{ base: 'off', trade: 'WASH' }, 'Gói gội hay bán nhất (Gội dưỡng sinh)']); expect(guessFor('WASH', priced, 'VND')!.name).toBe('Gội & Massage Mặt');
    expect(tradeState('WASH', true, lines.map((x) => x.name), null).options.map((o) => o.key)).toContain('WASH'); expect(menuTrades(lines.map((x) => x.name)).map((x) => x.key)).toEqual(expect.arrayContaining(['WASH']));
  });
  it('Tết is on the program in Vietnam: the everyday card at the everyday level, before the holiday, and not abroad', () => {
    const of = (cur: string) => { const c = cleanPlays({ nums: { main: { name: 'x', cents: cur === 'VND' ? 300_000 : 9000, min: 60 }, lv: { card: 10 } } }, 'NAIL', cur); return buildPlays('NAIL', cur, c.nums, {}, { board: true, today: '2026-12-29' }).find((x) => x.key === 'evTet'); };
    expect(of('VND')).toMatchObject({ title: 'Gift card: 500.000đ dùng 550.000đ', board: { span: { from: '2027-01-16', to: '2027-02-05' } } }); expect(of('USD')).toBeUndefined(); expect(eventAsk(of('VND')!, '2026-12-29')!.body).toMatchObject({ kind: 'card', percent: 10, startDate: '2027-01-16' });
  });
  it('Facebook that is connected is not asked to be connected again', () => {
    const f = (page: boolean) => ({ total: 0, perDay: [], silent: [], closed: [], quiet: null, reach: { days: 45, n: 0 }, chat: false, voice: false, google: true, pay: true, bookable: true, booked60: 3, birthdays: 0, reviews: null, returned: null, gap: null, new30: null, page } as any);
    const need = (page: boolean) => { const c = cleanPlays({ nums: { main: { name: 'x', cents: 219_000, min: 60 } } }, 'WASH', 'VND'); return buildRoad(buildPlays('WASH', 'VND', c.nums, {}, { board: true, today: '2026-12-29' }), f(page), {}, '2026-12-29', 'WASH').needs.find((n) => n.key === 'chat')!.vi; };
    expect(need(true)).toMatch(/^Facebook đã kết nối\. Bật/); expect(need(false)).toMatch(/^Kết nối Facebook/);
  });
});

describe('rt737 what the shop is told to film and post', () => {
  const book = playbookFor('WASH'); const ctx = { salonName: 'Tiệm A', city: 'Hồ Chí Minh', trade: book.trade, vn: true };
  const JOBS: any[] = [{ kind: 'film', text: 'Quay 3 clip' }, { kind: 'photo', text: 'Chụp 6 ảnh' }, { kind: 'post', text: 'Đăng bộ ảnh — Massage Vùng' }, { kind: 'post', text: 'Đăng clip 1 — Gội' }, { kind: 'story', text: 'Story' }, { kind: 'gbp', text: 'Đăng 1 bài lên hồ sơ Google' }, { kind: 'gbp', text: 'Kiểm tra giờ mở cửa' }];
  it('no nail, no skin result, Vietnamese tags; a nail salon still reads its own sheets', () => {
    const say = (c: object) => JSON.stringify(attachBriefs([{ jobs: JOBS }], c)); const mine = say(ctx) + JSON.stringify(offerSheet({ headline: '10%', rules: 'x' }, ctx)); expect(NAILY.exec(mine)?.[0] ?? null).toBeNull(); expect(mine).toContain('goidauduongsinh');
    const nail = say({ ...ctx, trade: playbookFor('NAIL').trade }); expect(nail).toContain('cận bộ móng HOÀN THIỆN'); expect(say({ salonName: 'x' })).toBe(say({ salonName: 'x', trade: playbookFor('SALON').trade }));
    for (const t of ['HAIR', 'LASH', 'SPA', 'MASSAGE', 'RESTAURANT', 'REAL_ESTATE', 'SERVICE']) expect([t, NAILY.exec(say({ ...ctx, trade: playbookFor(t).trade }))?.[0] ?? null]).toEqual([t, null]);
    expect(FACE.exec(JSON.stringify(book))?.[0] ?? null).toBeNull();
  });
  it('prices in the shop\'s own money, and an ad test starts at a real amount', () => {
    const j = noMediaJobs({ bankItems: 0, reviews: [], menu: priced.map((x) => ({ name: x.name, priceCents: x.cents })), week: 0, money: (n) => `${n.toLocaleString('de-DE')}đ`, trade: book.trade })[0]; expect(viOf(j.text)).toContain('179.000đ'); expect(viOf(j.text)).not.toContain('$'); expect(JSON.stringify(j)).not.toMatch(/tháo bộ/);
    const none = { strictCents: null, withRepeatCents: null, visitsPerYear: null, plain: 'x' } as any; expect([budgetPlan({ ceiling: none, fallbackCents: startBudget('VND') }).dailyCents, budgetPlan({ ceiling: none }).dailyCents]).toEqual([100_000, 1500]);
  });
  it('the holidays say what they mean for this trade; a nail salon\'s notes stay', () => {
    const at = new Date('2026-12-29T05:00:00Z'); for (const market of ['VN', 'US', 'CA', 'AU']) for (const trade of ['MASSAGE', 'HAIR', 'RESTAURANT', 'DENTAL']) for (const e of regionEvents(at, { market }, { horizonDays: 365, trade }).events) expect([market, trade, viOf(e.name), NAILY.exec(`${viOf(e.note)} ${enOf(e.note)}`)?.[0] ?? null]).toEqual([market, trade, viOf(e.name), null]);
    expect(JSON.stringify(regionEvents(at, { market: 'VN' }, { horizonDays: 90 }).events)).toContain('Làm móng đón năm mới');
  });
  it('the month plan has its own subjects, and the report its own words', () => {
    for (const m of ['2027-02', '2027-03', '2027-04']) { const c = contentCalendar({ trade: 'WASH', services: ['Gội đầu dưỡng sinh', 'Massage body'], monthStart: `${m}-01`, daysInMonth: 28, today: `${m}-01`, postDays: [], perWeek: 5, region: 'VN', perMonth: 20, has: { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: true, website: false }, posted: {} }); const all = JSON.stringify(c); expect([m, FACE.exec(all)?.[0] ?? null, NAILY.exec(all)?.[0] ?? null, /(^|[^\p{L}])thợ(?=[^\p{L}])/iu.exec(all)?.[0] ?? null]).toEqual([m, null, null, null]); }
    expect(shapeForTrade({ fam: 'wash', walk: false, vn: true, keep: ['Tiệm Thợ Giỏi'] }, { a: 'Ảnh thợ gửi, mẫu thật của Tiệm Thợ Giỏi. Nút "Book" ở cuối' })).toMatchObject({ a: 'Ảnh kỹ thuật viên gửi, buổi làm thật của Tiệm Thợ Giỏi. Nút "Đặt lịch" ở cuối' });
  });
});

describe('rt737 one shop at a time', () => {
  /** Two shops filed as spas. Every read must name its tenant. */
  const T: Record<string, { menu: typeof lines; settings: Record<string, any> }> = { a: { menu: lines, settings: { industry: { key: 'SPA' } } }, b: { menu: FACIAL as any, settings: { industry: { key: 'SPA' } } } };
  const db = () => ({
    tenant: { findUnique: async ({ where }: any) => ({ market: 'VN', businessType: 'SALON', name: where.id, slug: where.id, timezone: 'Asia/Ho_Chi_Minh' }) },
    setting: { findUnique: async ({ where }: any) => { const k = where.tenantId_key; const v = T[k.tenantId].settings[k.key]; return v ? { value: v } : null; }, findMany: async ({ where }: any) => Object.entries(T[where.tenantId].settings).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value })) },
    service: { findMany: async ({ where }: any) => T[where.tenantId].menu.map((x: any) => ({ name: x.name, category: { name: x.cat ?? null } })) },
  });
  const kind = (id: string) => (new ProgramPlaysService(db() as any) as any).shop(id).then((s: any) => [s.trade, s.filed]);
  it('each is read from its own menu; what an owner agreed to, or a person chose, is not changed by itself', async () => {
    expect([await kind('a'), await kind('b')]).toEqual([['WASH', 'SPA'], ['SPA', 'SPA']]);
    T.a.settings.client_plays = { decision: { at: '2026-12-01' } }; expect(await kind('a')).toEqual(['SPA', 'SPA']); T.a.settings.client_plays = { asSpa: true }; expect(await kind('a')).toEqual(['SPA', 'SPA']);
    T.a.settings.client_plays = { tradeOk: 'WASH', decision: { at: '2026-12-01' } }; expect(await kind('a')).toEqual(['WASH', 'SPA']); delete T.a.settings.client_plays;
    T.a.settings.new_client_offers = { trade: 'SPA', redo: { enabled: true, days: 1 } }; expect(await kind('a')).toEqual(['SPA', 'SPA']); delete T.a.settings.new_client_offers;
  });
  it('a salon account cannot open or change it', async () => {
    const s = new ProgramPlaysService(db() as any); await expect(s.setTrade({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: 'a' } as any, 'WASH')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
