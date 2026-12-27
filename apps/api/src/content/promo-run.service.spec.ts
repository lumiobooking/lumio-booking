import { UserRole } from '@prisma/client';
import { PlanDraftService, promoOf } from './plan-draft.service';
import { PromoRunService } from './promo-run.service';
import { SocialPublishService } from './social-publish.service';
import { GiftShopService } from '../public/gift-shop.service';
import { salonYmd } from '../settings/promo-window';
import { addDays, promotionLines } from '../promotions/promo-run';
import { loadPromos } from '../promotions/promo-read';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
/** A small database: enough of Prisma's `where` that a query without its tenant really would return the other salon's rows. */
function match(row: Row, w: Row): boolean {
  return Object.entries(w ?? {}).every(([k, v]: [string, any]) => {
    if (k === 'tenantId_key') return row.tenantId === v.tenantId && row.key === v.key;
    if (k === 'OR') return v.some((x: Row) => match(row, x));
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      const x = row[k];
      if ('path' in v) return v.path.reduce((o: Row, p: string) => o?.[p], x) === v.equals;
      if ('in' in v && !v.in.includes(x)) return false; if ('notIn' in v && v.notIn.includes(x)) return false; if ('not' in v && x === v.not) return false;
      if ('gte' in v && !(new Date(x) >= new Date(v.gte))) return false; if ('lte' in v && !(new Date(x) <= new Date(v.lte))) return false;
      if ('contains' in v && !String(x ?? '').includes(v.contains)) return false; if ('startsWith' in v && !String(x ?? '').startsWith(v.startsWith)) return false;
      return true;
    }
    return row[k] === v;
  });
}
function fake() {
  const t: Record<string, Row[]> = {}; let n = 0;
  const table = (name: string) => { const rows = (t[name] ??= []); return {
    findMany: async (a: Row = {}) => rows.filter((r) => match(r, a.where)).slice(0, a.take ?? 9999), findFirst: async (a: Row = {}) => rows.find((r) => match(r, a.where)) ?? null, findUnique: async (a: Row) => rows.find((r) => match(r, a.where)) ?? null,
    count: async (a: Row = {}) => rows.filter((r) => match(r, a.where)).length,
    create: async (a: Row) => { const r = { id: `${name}-${++n}`, createdAt: new Date(), updatedAt: new Date(), ...a.data }; rows.push(r); return r; },
    update: async (a: Row) => { const r = rows.find((x) => match(x, a.where)); Object.assign(r, a.data); return r; },
    updateMany: async (a: Row) => { const hit = rows.filter((r) => match(r, a.where)); hit.forEach((r) => Object.assign(r, structuredClone(a.data))); return { count: hit.length }; },
    deleteMany: async (a: Row) => { const hit = rows.filter((r) => match(r, a.where)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { count: hit.length }; },
    upsert: async (a: Row) => { const r = rows.find((x) => match(x, a.where)); if (r) return Object.assign(r, structuredClone(a.update)); const c = { id: `${name}-${++n}`, ...structuredClone(a.create) }; rows.push(c); return c; },
  }; };
  const db = new Proxy({ $transaction: async (f: Row) => f(db) } as Row, { get: (o, k: string) => (k in o ? o[k] : k === 'then' ? undefined : table(k)) });
  return { db, t: (name: string) => (t[name] ??= []) };
}
const TZ = 'America/Chicago';
function world() {
  const { db, t } = fake(); const keys = { a: process.env.ANTHROPIC_API_KEY, o: process.env.OPENAI_API_KEY }; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; void keys;
  for (const [id, name, market] of [['A', 'Lumio Salon', 'US'], ['B', 'Tiệm Tóc Mây', 'VN']]) {
    t('tenant').push({ id, name, timezone: id === 'A' ? TZ : 'Asia/Ho_Chi_Minh', market, businessType: 'SALON', status: 'ACTIVE' });
    t('user').push({ id: `owner-${id}`, tenantId: id, role: 'SALON_ADMIN', isActive: true, email: `owner@shop-${id.toLowerCase()}.com` });
    t('serviceCategory').push({ id: `gel-${id}`, tenantId: id, name: id === 'A' ? 'Gel Manicure' : 'Nhuộm tóc', services: true }, { id: `pedi-${id}`, tenantId: id, name: id === 'A' ? 'Pedicure' : 'Cắt tóc', services: true });
    t('service').push({ id: `s-gel-${id}`, tenantId: id, categoryId: `gel-${id}` }, { id: `s-pedi-${id}`, tenantId: id, categoryId: `pedi-${id}` });
    for (let i = 0; i < 4; i += 1) t('autopilotAsset').push({ id: `ph-${id}${i}`, tenantId: id, status: 'ready', purgedAt: null, url: `https://cdn/${id}/${i}.jpg`, mediaType: 'photo', category: 'result', subject: 'nails', quality: 90, flags: [], faceOk: true, createdAt: new Date(), framing: null });
  }
  t('setting').push({ tenantId: 'B', key: 'industry', value: 'HAIR' });
  // `services: { some }` is not modelled
  const cats = db.serviceCategory; const dbx = new Proxy(db, { get: (o, k: string) => (k === 'serviceCategory' ? { ...cats, findMany: async (a: Row) => t('serviceCategory').filter((c) => c.tenantId === a.where.tenantId) } : (o as Row)[k]) });
  const reviews: string[] = []; const pushes: Row[] = []; const mails: Row[] = [];
  const publisher: Row = {
    kitForTenant: async () => null, autoChannels: async (_t: string, _d: Row, base: string[]) => ({ channels: base, skipped: [] }), requestReview: async (_u: Row, id: string) => { reviews.push(id); return { ok: true }; },
    save: async (u: Row, b: Row) => {
      const at = b.scheduledAt; const [d, h] = at.split('T'); const off = u.tenantId === 'A' ? '-06:00' : '+07:00';
      const data = { channels: b.channels, message: b.message, media: b.media, scheduledAt: new Date(`${d}T${h}:00${off}`), status: b.status, stage: b.stage, ...(b.teamNote ? { teamNote: b.teamNote } : {}) };
      if (b.id) { await db.scheduledPost.update({ where: { id: b.id, tenantId: u.tenantId }, data }); return { ok: true, id: b.id }; }
      const r = await db.scheduledPost.create({ data: { tenantId: u.tenantId, ...data } }); return { ok: true, id: r.id };
    },
  };
  const audit: Row = { log: async (x: Row) => { t('auditLog').push({ createdAt: new Date(), ...x }); } };
  const drafts = new PlanDraftService(dbx as never, publisher, audit);
  const settings: Row = { getBookingRules: async () => ({ onlinePaymentEnabled: true, currency: 'USD' }) };
  const svc = new PromoRunService(dbx as never, drafts, settings, audit, { send: async (m: Row) => { mails.push(m); return { success: true }; } } as never, { sendToTenant: async (tn: string, m: Row) => { pushes.push({ to: tn, ...m }); }, sendToTeam: async (m: Row) => { pushes.push({ to: 'team', ...m }); } } as never);
  const draw = () => t('scheduledPost').filter((p) => p.designState === 'todo').forEach((p) => { p.designState = 'done'; p.media = [{ url: `https://cdn/drawn/${p.id}.jpg`.replace('scheduledPost-', 'x'), kind: 'image' }]; });
  return { db: dbx, t, svc, drafts, settings, reviews, pushes, mails, draw };
}
const team = (tenantId: string) => ({ userId: 'lumio-1', tenantId, role: UserRole.SUPER_ADMIN, email: 'staff@lumio.com' }) as Row;
const owner = (tenantId: string) => ({ userId: `owner-${tenantId}`, tenantId, role: UserRole.SALON_ADMIN, email: `owner@shop-${tenantId.toLowerCase()}.com` }) as Row;
const tech = (tenantId: string) => ({ userId: 'tech', tenantId, role: UserRole.STAFF, staffRole: 'TECHNICIAN', email: 't@x.com' }) as Row;
const val = (w: Row, tenantId: string, key: string) => w.t('setting').find((s: Row) => s.tenantId === tenantId && s.key === key)?.value;

async function ready(w: ReturnType<typeof world>, tenantId = 'A', body: Row = { kind: 'gift', gift: 'Free nail art on 2 nails', categoryId: 'gel-A' }) {
  const st = await w.svc.create(team(tenantId), body); const id = st.run!.id;
  for (let n = 0; n < st.run!.posts.length; n += 1) await w.svc.makePost(team(tenantId), id, n);
  w.draw(); return id;
}

describe('rt711 — chạy khuyến mãi', () => {
  it('offers three cards the shop can run as they are, in its own trade and language', async () => {
    const w = world();
    const a = await w.svc.state(team('A')); const b = await w.svc.state(team('B'));
    expect(a.ideas!.map((i: Row) => i.text)).toEqual(['Free nail art on 2 nails with Gel Manicure', '10% off every service', 'Buy a $100 gift card, spend $110']);
    expect(b.ideas!.map((i: Row) => i.text)).toEqual(['Tặng hấp dầu dưỡng tóc miễn phí khi làm Nhuộm tóc', 'Giảm 10% tất cả dịch vụ', 'Mua thẻ quà 500.000đ, dùng được 550.000đ']);
    expect(b.categories!.map((c: Row) => c.id)).toEqual(['gel-B', 'pedi-B']);
  });

  it('makes three posts that all state the same offer, as drafts, and changes nothing a customer sees', async () => {
    const w = world(); await ready(w);
    const posts = w.t('scheduledPost'); expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.status).toBe('draft'); expect(p.message).toContain('Free nail art on 2 nails with Gel Manicure.'); expect(p.message).not.toMatch(/Bản nháp|Draft —|\(a small promotion/);
      expect(promoOf(p.designSpec)?.offer).toBe('Free nail art on 2 nails with Gel Manicure.\n' + p.message.split('\n').find((l: string) => /January|December|through/i.test(l)));
      expect(p.designSpec.sub).toMatch(/^Until /);
    }
    expect(posts[0].designSpec.headline).toBe('Free nail art on 2 nails'); expect(posts[2].designSpec.headline).toBe('Last days');
    expect(new Set(posts.map((p: Row) => salonYmd(p.scheduledAt, TZ))).size).toBe(3);
    expect(val(w, 'A', 'date_discounts')).toBeUndefined(); expect(promotionLines(await loadPromos(w.db, 'A'), salonYmd(new Date(), TZ))).toEqual([]);
    // the plan's sheet is not touched
    expect(w.t('setting').some((s: Row) => String(s.key).startsWith('content_plan_sheet'))).toBe(false);
  });

  it('runs only on the owner\'s yes: by link, once; posts are scheduled and not sent for approval again', async () => {
    const w = world(); const id = await ready(w);
    const sent = await w.svc.send(team('A'), id); const code = sent.link!.split('/').pop()!;
    expect(sent.link).toMatch(/\/khuyen-mai\/[A-Za-z0-9]{16}$/); expect(sent.told.mail).toBe(true); expect(w.mails.map((m) => m.recipient)).toEqual(['owner@shop-a.com']);
    expect(w.pushes.every((p) => p.to === 'A')).toBe(true); expect(w.t('scheduledPost').every((p: Row) => p.status === 'draft')).toBe(true);
    const seen = await w.svc.publicView(code);
    expect(seen).toMatchObject({ salon: 'Lumio Salon', agreed: false }); expect(seen.posts).toHaveLength(3);
    expect(JSON.stringify(seen)).not.toMatch(/tenantId|scheduledPost-|"id"|owner@|staff@/);
    expect((await w.svc.publicAgree(code)).agreed).toBe(true); await w.svc.publicAgree(code);
    const posts = w.t('scheduledPost'); expect(posts.map((p: Row) => p.status)).toEqual(['scheduled', 'scheduled', 'scheduled']); expect(posts.every((p: Row) => p.approvedAt && p.approvedByName === 'Chủ tiệm (link)')).toBe(true);
    expect(w.reviews).toEqual([]); expect(w.t('auditLog').filter((a: Row) => a.action === 'promo.run_started')).toHaveLength(1);
    expect(w.pushes.filter((p) => p.to === 'team')).toHaveLength(1);
  });

  it('the team cannot say yes for the shop; a technician has no part in it; the shop cannot create', async () => {
    const w = world(); const id = await ready(w); await w.svc.send(team('A'), id);
    await expect(w.svc.agree(team('A'), id)).rejects.toThrow(/Chủ tiệm bấm đồng ý/);
    await expect(w.svc.agree({ ...owner('A'), supportSession: true }, id)).rejects.toThrow(/Chủ tiệm bấm đồng ý/);
    for (const f of [() => w.svc.state(tech('A')), () => w.svc.agree(tech('A'), id), () => w.svc.stop(tech('A'), id)]) await expect(f()).rejects.toThrow(/Chỉ chủ tiệm/);
    await expect(w.svc.create(owner('A'), { kind: 'percent', percent: 10 })).rejects.toThrow(/đội Lumio/);
    expect((await w.svc.agree(owner('A'), id)).run!.phase).toBe('running');
  });

  it('a % promotion is a dated rule of this salon, marked, and goes when it is stopped; the salon\'s own rules stay', async () => {
    const w = world(); w.t('setting').push({ tenantId: 'A', key: 'date_discounts', value: { enabled: true, rules: [{ startDate: '2026-10-31', endDate: null, categoryId: null, percent: 15 }] } });
    const id = await ready(w, 'A', { kind: 'percent', percent: 10, categoryId: 'pedi-A' }); await w.svc.send(team('A'), id); await w.svc.agree(owner('A'), id);
    const d = val(w, 'A', 'date_discounts'); expect(d.rules).toHaveLength(2); expect(d.rules[1]).toMatchObject({ percent: 10, categoryId: 'pedi-A', promoId: id, appliesTo: 'all' });
    await w.svc.stop(owner('A'), id);
    expect(val(w, 'A', 'date_discounts').rules).toEqual([{ startDate: '2026-10-31', endDate: null, categoryId: null, percent: 15 }]);
    expect(w.t('scheduledPost').every((p: Row) => p.status === 'cancelled')).toBe(true);
    // the mark lost to a save in Settings: still found
    const id2 = await ready(w, 'A', { kind: 'percent', percent: 10, categoryId: 'pedi-A' }); await w.svc.send(team('A'), id2); await w.svc.agree(owner('A'), id2);
    val(w, 'A', 'date_discounts').rules.forEach((r: Row) => { delete r.promoId; }); await w.svc.stop(team('A'), id2); expect(val(w, 'A', 'date_discounts').rules).toHaveLength(1);
  });

  it('never wakes the old discounts of a programme the salon switched off', async () => {
    const w = world(); const today = salonYmd(new Date(), TZ);
    w.t('setting').push({ tenantId: 'A', key: 'date_discounts', value: { enabled: false, rules: [{ startDate: today, endDate: addDays(today, 30), categoryId: null, percent: 50 }] } });
    await expect(w.svc.create(team('A'), { kind: 'percent', percent: 10 })).rejects.toThrow(/không bật lại theo/);
  });

  it('one at a time; a draft is replaced with its posts; what is published stays', async () => {
    const w = world(); await ready(w); const id = await ready(w, 'A', { kind: 'gift', gift: 'Free paraffin dip' });
    expect(w.t('scheduledPost').filter((p: Row) => p.status === 'draft')).toHaveLength(3);
    await w.svc.send(team('A'), id); await expect(w.svc.create(team('A'), { kind: 'percent', percent: 10 })).rejects.toThrow(/chờ chủ tiệm/);
    await w.svc.agree(owner('A'), id); await expect(w.svc.create(team('A'), { kind: 'percent', percent: 10 })).rejects.toThrow(/đang chạy/);
    const live = w.t('scheduledPost').find((p: Row) => p.status === 'scheduled'); live.status = 'posted'; await w.svc.stop(team('A'), id); expect(live.status).toBe('posted');
  });

  it('refuses words in another language, a gift for a review, and another salon\'s menu', async () => {
    const w = world();
    await expect(w.svc.create(team('A'), { kind: 'gift', gift: 'tặng vẽ hai móng miễn phí cho khách' })).rejects.toThrow(/tiếng Anh/);
    await expect(w.svc.create(team('A'), { kind: 'gift', gift: 'vẽ 2 móng miễn phí' })).rejects.toThrow(/tiếng Anh/);
    await expect(w.svc.create(team('B'), { kind: 'gift', gift: 'Free dessert' })).rejects.toThrow(/tiếng Việt/);
    expect((await w.svc.create(team('A'), { kind: 'gift', gift: 'Free phở upgrade' })).run!.gift).toBe('Free phở upgrade');
    await expect(w.svc.create(team('A'), { kind: 'gift', gift: 'Free drink for a review' })).rejects.toThrow(/Google cấm/);
    await expect(w.svc.create(team('A'), { kind: 'gift', gift: 'Free dessert', categoryId: 'gel-B' })).rejects.toThrow(/không có trong menu/);
  });

  it('waits for the pictures, and an owner who asks for a change is heard', async () => {
    const w = world(); const st = await w.svc.create(team('A'), { kind: 'gift', gift: 'Free dessert' }); const id = st.run!.id;
    await expect(w.svc.send(team('A'), id)).rejects.toThrow(/Chưa có bài nào có hình/); await w.svc.makePost(team('A'), id, 0); await expect(w.svc.send(team('A'), id)).rejects.toThrow(/đang thiết kế/);
    w.draw(); const code = (await w.svc.send(team('A'), id)).link!.split('/').pop()!;
    expect((await w.svc.publicChange(code, 'Đổi thành tặng sơn dưỡng')).asked).toBe(true); expect((await w.svc.state(team('A'))).run!.changeNote).toBe('Đổi thành tặng sơn dưỡng');
    await w.svc.reopen(team('A'), id); await expect(w.svc.publicView(code)).rejects.toThrow(/không còn hiệu lực/); await expect(w.svc.publicAgree(code)).rejects.toThrow(/không còn hiệu lực/);
  });

  it('a yes that comes late: the post whose hour has passed goes out soon, never two at once', async () => {
    const w = world(); const id = await ready(w); await w.svc.send(team('A'), id);
    const [p, q] = w.t('scheduledPost'); p.scheduledAt = new Date(Date.now() - 6 * 3_600_000); q.scheduledAt = new Date(Date.now() - 3 * 3_600_000);
    await w.svc.agree(owner('A'), id);
    expect(p.status).toBe('scheduled'); expect(new Date(p.scheduledAt).getTime()).toBeGreaterThan(Date.now()); expect(q.status).toBe('draft');
  });

  it('counts customers who booked it since the yes — not estimates, not cancellations, not another salon\'s', async () => {
    const w = world(); const id = await ready(w); await w.svc.send(team('A'), id); await w.svc.agree(owner('A'), id);
    const at = new Date(Date.now() + 86_400_000); const note = '🎁 Quà khuyến mãi: Free nail art on 2 nails'; const mk = (o: Row) => w.t('appointment').push({ id: Math.random(), tenantId: 'A', customerId: 'c1', createdAt: new Date(Date.now() + 1000), startTime: at, status: 'CONFIRMED', serviceId: 's-gel-A', addons: [], notes: note, ...o });
    mk({}); mk({}); mk({ customerId: 'c2' }); mk({ customerId: 'c3', status: 'CANCELLED' }); mk({ customerId: 'c4', notes: null }); mk({ customerId: 'c5', tenantId: 'B' }); mk({ customerId: 'c6', createdAt: new Date(Date.now() - 86_400_000) });
    expect((await w.svc.state(owner('A'))).used).toBe(2);
  });

  it('raises the gift-card extra only while it runs, only for this salon', async () => {
    const w = world(); for (const tenantId of ['A', 'B']) w.t('setting').push({ tenantId, key: 'gift_card_sale', value: { enabled: true, amounts: [10000], bonusPercent: 0 } });
    const shop = new GiftShopService(w.db as never, { onlineProviderFor: async () => 'x' } as never, w.settings as never);
    const id = await ready(w, 'A', { kind: 'card', percent: 10 }); expect((await shop.sale('A')).bonusPercent).toBe(0);
    await w.svc.send(team('A'), id); await w.svc.agree(owner('A'), id);
    expect((await shop.sale('A')).bonusPercent).toBe(10); expect((await shop.sale('B')).bonusPercent).toBe(0);
    await w.svc.stop(owner('A'), id); expect((await shop.sale('A')).bonusPercent).toBe(0);
  });

  it('CROSS-TENANT: one salon never sees, answers, stops or is charged for another\'s promotion', async () => {
    const w = world(); const id = await ready(w); const code = (await w.svc.send(team('A'), id)).link!.split('/').pop()!;
    expect((await w.svc.state(owner('B'))).run).toBeNull();
    for (const f of [() => w.svc.agree(owner('B'), id), () => w.svc.stop(owner('B'), id), () => w.svc.makePost(team('B'), id, 0), () => w.svc.send(team('B'), id), () => w.svc.reopen(team('B'), id)]) await expect(f()).rejects.toThrow();
    await w.svc.publicAgree(code);
    expect(val(w, 'B', 'promo_runs')).toBeUndefined(); expect(w.t('scheduledPost').every((p: Row) => p.tenantId === 'A')).toBe(true);
    const ids = w.t('scheduledPost').map((p: Row) => p.id); expect(await w.drafts.promoPosts('B', ids)).toEqual([]);
    expect((await w.drafts.promoSchedule('B', id, ids[0], { day: '2027-01-01', time: '10:00' }, 'x')).ok).toBe(false);
    for (const bad of ['', 'x', '0000000000000000', code.toLowerCase()]) await expect(w.svc.publicView(bad)).rejects.toThrow(/không còn hiệu lực/);
  });

  it('no other button puts out a promotion\'s post before the yes, or after it was stopped', async () => {
    const w = world(); const id = await ready(w); const post = w.t('scheduledPost')[0];
    const gate = Object.assign(Object.create(SocialPublishService.prototype), { prisma: w.db }) as Row; Object.defineProperty(gate, 'posts', { value: w.db.scheduledPost });
    await expect(gate.promoGate('A', post.id)).rejects.toThrow(/chờ chủ tiệm đồng ý/);
    await w.svc.send(team('A'), id); await expect(gate.promoGate('A', post.id)).rejects.toThrow(/chờ chủ tiệm đồng ý/);
    await w.svc.agree(owner('A'), id); await expect(gate.promoGate('A', post.id)).resolves.toBeUndefined();
    await w.svc.stop(owner('A'), id); await expect(gate.promoGate('A', post.id)).rejects.toThrow(/đã dừng/);
    w.t('scheduledPost').push({ id: 'plain', tenantId: 'A', designSpec: null }); await expect(gate.promoGate('A', 'plain')).resolves.toBeUndefined();
  });

  it('writing or designing a post again keeps the offer the owner will see', async () => {
    const w = world(); await ready(w); const p = w.t('scheduledPost')[1]; const before = promoOf(p.designSpec);
    p.scheduledAt = new Date(Date.now() + 3 * 86_400_000);
    await w.drafts.rewrite(team('A'), p.id, {}); expect(p.message).toContain(before!.offer);
    await w.drafts.redesignPost(team('A'), p.id); expect(promoOf(p.designSpec)).toEqual(before); expect(p.designSpec.headline).toBe(before!.headline); expect(p.designSpec.sub).toBe(before!.sub);
  });
});

describe('rt711 — the gift reaches the booking and the chat', () => {
  it('is written on a booking in the promotion\'s days with its service, for this salon only', async () => {
    const { BookingsService } = await import('../bookings/bookings.service');
    const w = world(); const id = await ready(w); const b = Object.assign(Object.create(BookingsService.prototype), { prisma: w.db }) as Row;
    const soon = new Date(Date.now() + 86_400_000); const later = new Date(Date.now() + 40 * 86_400_000);
    expect(await b.promotionGift('A', soon, ['gel-A'])).toBe('');
    await w.svc.send(team('A'), id); await w.svc.agree(owner('A'), id);
    expect(await b.promotionGift('A', soon, ['pedi-A', 'gel-A'])).toBe('Free nail art on 2 nails');
    for (const x of [b.promotionGift('A', soon, ['pedi-A']), b.promotionGift('A', later, ['gel-A']), b.promotionGift('B', soon, ['gel-A'])]) expect(await x).toBe('');
    expect(promotionLines(await loadPromos(w.db, 'A'), salonYmd(new Date(), TZ))[0]).toMatch(/Free nail art on 2 nails" free with any Gel Manicure service.*running today/);
    await w.svc.stop(owner('A'), id); expect(await b.promotionGift('A', soon, ['gel-A'])).toBe('');
  });
});
