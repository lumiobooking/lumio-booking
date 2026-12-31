import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { salonYmd } from '../settings/promo-window';
import { DATE_DISCOUNTS_KEY } from '../settings/settings.constants';
import { GIFT_SALE_KEY, cleanSale, giftSaleOf } from '../gift-cards/gift-shop';
import { loadPromos } from '../promotions/promo-read';
import {
  FOOD_TRADES, POSTS_PER_DAY_LIMIT, PROMO_RUNS_KEY, addDays, briefFor, cleanAsk, currentRun, fallbackCopy, giftIdea, goesWith, headlineOf, lateSlot, offerLine, offerShort, offerVi,
  phaseOf, postDays, subOf, type PromoKind, type PromoLang, type PromoRun, type PromoStore,
} from '../promotions/promo-run';
import { AUTOPILOT_KEY, captionLanguage, cleanSettings } from './autopilot';
import { LANG_NAME, phraseWrong, wrongLanguageLines } from './lang-guard';
import { stripFlags } from './no-flags';
import { isShortCode, makeShortCode } from './post-review';
import { ownerEmails } from './review-notify';
import { PlanDraftService } from './plan-draft.service';
import { currencyOf } from './ads-proposal';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
type DateRule = { startDate: string; endDate: string | null; categoryId: string | null; percent: number; label?: string; appliesTo?: string; promoId?: string };

/**
 * rt711 — "Chạy khuyến mãi" (promotions/promo-run.ts holds the rules). Three doors, each fenced to one salon:
 *   the Lumio team     makes it, looks it over, sends it to the owner, stops it (a support session or Super Admin);
 *   the salon's owner  says yes, asks for a change, or stops it — signed in, or by the link sent to them;
 *   nobody else        a technician has no part in it.
 * Until the owner says yes nothing a customer can see changes: no post, no price, no gift.
 *
 * No timer and no scheduled job. AI is used only when a person presses "Chọn" or "Cập nhật" (one short caption a post,
 * at most POSTS_PER_DAY_LIMIT a day per salon).
 */
@Injectable()
export class PromoRunService {
  private readonly log = new Logger(PromoRunService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly drafts: PlanDraftService,
    private readonly settings: SettingsService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly push?: PushService,
  ) {}
  private get db(): Row { return this.prisma as Row; }

  // ------------------------------------------------------------------ who

  private isTeam(u: AuthenticatedUser): boolean { return u.role === UserRole.SUPER_ADMIN || !!u.supportSession; }
  /** Always from the login (a Super Admin inside a salon carries that salon's id), never from the request. */
  private tenantOf(u: AuthenticatedUser): string { if (!u.tenantId) throw new ForbiddenException('Mở một tiệm trước.'); return u.tenantId; }
  private team(u: AuthenticatedUser): string { if (!this.isTeam(u)) throw new ForbiddenException('Chỉ đội Lumio tạo khuyến mãi.'); return this.tenantOf(u); }
  /** The owner or a manager of this salon, or the team. */
  private owner(u: AuthenticatedUser): string {
    if (!this.isTeam(u) && u.role === UserRole.STAFF && u.staffRole !== StaffRole.MANAGER) throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý xem được mục này.');
    return this.tenantOf(u);
  }

  // ------------------------------------------------------------------ this salon

  private async shop(tenantId: string) {
    const [t, ind, ap] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, region: true, businessType: true } }).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null),
    ]) as Row[];
    const tz = String(t?.timezone || 'UTC'); const now = new Date();
    const hm = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    const trade = String(resolveIndustry(ind?.value ?? null, t?.businessType ?? null) ?? 'SERVICE').toUpperCase();
    return {
      name: String(t?.name ?? ''), tz, today: salonYmd(now, tz), nowMin: Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)),
      lang: captionLanguage(cleanSettings(ap?.value ?? {}).language, { market: t?.market, region: t?.region, name: t?.name }) as PromoLang,
      trade, food: FOOD_TRADES.includes(trade),
      currency: currencyOf(String(t?.market ?? '').toUpperCase()),
    };
  }
  private async categories(tenantId: string): Promise<{ id: string; name: string }[]> {
    const rows: Row[] = await this.db.serviceCategory.findMany({ where: { tenantId, services: { some: { isActive: true } } }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 100 }).catch(() => []);
    return rows.map((c) => ({ id: String(c.id), name: String(c.name).trim().slice(0, 60) })).filter((c) => c.name);
  }
  private async cardSale(tenantId: string) {
    const [row, online] = await Promise.all([
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: GIFT_SALE_KEY } }, select: { value: true } }).catch(() => null),
      this.settings.getBookingRules(tenantId).then((b) => !!(b as { onlinePaymentEnabled?: boolean }).onlinePaymentEnabled).catch(() => false),
    ]) as [Row, boolean];
    const cur = String((await Promise.resolve(this.settings.getBookingRules?.(tenantId)).catch(() => null))?.currency ?? 'USD').toUpperCase();
    const sale = cleanSale(row?.value ?? {}, giftSaleOf(cur), { vnd: cur === 'VND' });
    return { online: sale.enabled && online, amounts: sale.amounts };
  }
  private async write(tenantId: string, s: PromoStore) {
    const value = { code: s.code, runs: s.runs } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: PROMO_RUNS_KEY } }, create: { tenantId, key: PROMO_RUNS_KEY, value }, update: { value } });
  }
  /** Change one promotion as it is NOW (read again right before), only from a state it may leave. */
  private async patch(tenantId: string, id: string, from: PromoRun['status'][], fn: (r: PromoRun, s: PromoStore) => Partial<PromoRun>): Promise<PromoRun> {
    const s = await loadPromos(this.prisma, tenantId); const i = s.runs.findIndex((r) => r.id === id);
    if (i < 0) throw new NotFoundException('Không tìm thấy khuyến mãi này.');
    if (!from.includes(s.runs[i].status)) throw new BadRequestException('Khuyến mãi vừa đổi trạng thái. Mở lại để xem.');
    s.runs[i] = { ...s.runs[i], ...fn(s.runs[i], s) }; await this.write(tenantId, s); return s.runs[i];
  }
  private async note(tenantId: string, user: AuthenticatedUser | null, action: string, id: string, metadata: Record<string, unknown> = {}) {
    await this.audit?.log({ tenantId, userId: user?.userId ?? null, action, resourceType: 'promo_run', resourceId: id, metadata: metadata as never }).catch(() => undefined);
  }

  // ------------------------------------------------------------------ what the window and the strip show

  private async view(tenantId: string, r: PromoRun, sh: Awaited<ReturnType<PromoRunService['shop']>>) {
    const posts = await this.drafts.promoPosts(tenantId, r.posts.map((p) => p.postId).filter((x): x is string => !!x));
    return {
      id: r.id, kind: r.kind, phase: phaseOf(r, sh.today), gift: r.gift, percent: r.percent, categoryId: r.categoryId, categoryName: r.categoryName, startDate: r.startDate, endDate: r.endDate,
      offer: offerShort(r, sh.lang), offerVi: offerVi(r, sh.trade, sh.lang), changeNote: r.changeNote, sentAt: r.sentAt,
      posts: r.posts.map((p) => ({ day: p.day, time: p.time, post: posts.find((x) => x.id === p.postId) ?? null, made: !!p.postId })),
    };
  }
  async state(user: AuthenticatedUser) {
    const tenantId = this.owner(user); const team = this.isTeam(user);
    const [sh, store] = await Promise.all([this.shop(tenantId), loadPromos(this.prisma, tenantId)]);
    const cur = currentRun(store, sh.today); const run = cur && (team || cur.status !== 'draft') ? cur : null;
    return {
      team, today: sh.today, tz: sh.tz, lang: sh.lang, food: sh.food,
      run: run ? await this.view(tenantId, run, sh) : null,
      used: run?.status === 'running' ? await this.used(tenantId, run) : null,
      link: team && run?.status === 'waiting' && store.code ? this.url(store.code) : null,
      ...(team && !run ? { ideas: await this.ideas(tenantId, sh), photos: await this.photos(tenantId) } : {}),
      ...(team ? { categories: await this.categories(tenantId) } : {}),
    };
  }
  /** The shop's own best pictures for the three cards (none in the library → the cards have no picture). */
  private async photos(tenantId: string): Promise<string[]> {
    const rows: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'ready', purgedAt: null, mediaType: { not: 'video' }, category: { in: ['result', 'food', 'promo', 'product'] } }, orderBy: [{ quality: 'desc' }, { createdAt: 'desc' }], take: 12, select: { url: true, flags: true } }).catch(() => []);
    return rows.filter((r) => /^https:\/\//i.test(String(r.url)) && !(Array.isArray(r.flags) && r.flags.includes('before'))).slice(0, 3).map((r) => String(r.url));
  }
  /** The three cards of the first screen, each ready to run as it is. */
  private async ideas(tenantId: string, sh: Awaited<ReturnType<PromoRunService['shop']>>) {
    const [cats, sale] = await Promise.all([this.categories(tenantId), this.cardSale(tenantId)]);
    const gift = giftIdea(sh.trade, sh.lang); const fits = goesWith(sh.trade, cats);
    // (a category whose name is in another language than the shop's posts is not put in a sentence customers read)
    const cat = fits && !wrongLanguageLines(offerShort({ kind: 'gift', gift, percent: 0, amountCents: 0, currency: sh.currency, categoryName: fits.name, startDate: sh.today, endDate: sh.today }, sh.lang), sh.lang, sh.name).length ? fits : null;
    const amount = this.cardAmount(sale.amounts, sh.currency);
    const base = { percent: 10, amountCents: amount, currency: sh.currency, food: sh.food, startDate: sh.today, endDate: addDays(sh.today, 14) };
    const mk = (kind: PromoKind, o: { gift?: string; categoryId?: string | null; categoryName?: string | null; note?: string }) => {
      const r = { ...base, kind, gift: o.gift ?? '', categoryName: o.categoryName ?? null };
      return { kind, gift: r.gift, percent: kind === 'gift' ? 0 : 10, categoryId: o.categoryId ?? null, endDate: base.endDate, text: offerShort(r, sh.lang), textVi: offerShort({ ...r, gift: kind === 'gift' ? giftIdea(sh.trade, 'vi') : '' }, 'vi'), note: o.note ?? '' };
    };
    return [mk('gift', { gift, categoryId: cat?.id ?? null, categoryName: cat?.name ?? null }), mk('percent', {}), mk('card', { note: sale.online ? '' : 'Tiệm chưa bán thẻ quà online: phần tặng thêm tính tại quầy.' })];
  }
  private cardAmount(amounts: number[], currency: string): number {
    // a promotion writes đồng times a hundred (promotions/promo-run money); the shop keeps whole đồng
    if (currency === 'VND') { const ok = amounts.filter((a) => a >= 100_000 && a < 10_000_000).map((a) => a * 100).concat(amounts.filter((a) => a >= 10_000_000)); return ok.includes(50_000_000) ? 50_000_000 : ok[Math.floor(ok.length / 2)] ?? 50_000_000; }
    return amounts.reduce((b, a) => (Math.abs(a - 10_000) < Math.abs(b - 10_000) ? a : b), amounts[0] ?? 10_000);
  }

  // ------------------------------------------------------------------ the team

  /** "Chọn" on a card, or "Cập nhật" after a field was changed: a new draft in place of the one being made. No AI yet. */
  async create(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.team(user); const sh = await this.shop(tenantId);
    const ask = cleanAsk(body, sh.today); if (typeof ask === 'string') throw new BadRequestException(ask);
    const store = await loadPromos(this.prisma, tenantId); const cur = currentRun(store, sh.today);
    if (cur && cur.status !== 'draft') throw new BadRequestException(cur.status === 'running' ? 'Tiệm đang chạy một khuyến mãi. Bấm "Dừng" trước khi tạo cái mới.' : 'Đang có khuyến mãi chờ chủ tiệm đồng ý. Bấm "Dừng" trước khi tạo cái mới.');
    const cat = ask.categoryId ? (await this.categories(tenantId)).find((c) => c.id === ask.categoryId) ?? null : null;
    if (ask.categoryId && !cat) throw new BadRequestException('Nhóm dịch vụ này không có trong menu của tiệm.');
    const sale = ask.kind === 'card' ? await this.cardSale(tenantId) : null;
    const run: PromoRun = {
      id: randomUUID(), kind: ask.kind, status: 'draft', gift: stripFlags(ask.gift).trim().replace(/^tặng\s+/i, sh.lang === 'vi' ? '' : '$&'), percent: ask.percent, amountCents: sale ? this.cardAmount(sale.amounts, sh.currency) : 0, currency: sh.currency,
      categoryId: cat?.id ?? null, categoryName: cat?.name ?? null, food: sh.food, startDate: ask.startDate, endDate: ask.endDate, posts: [],
      createdAt: new Date().toISOString(), createdBy: user.email ?? null, sentAt: null, agreedAt: null, agreedBy: null, stoppedAt: null, changeNote: null,
    };
    if (ask.kind === 'gift' && phraseWrong(run.gift, sh.lang)) throw new BadRequestException(`Khách của tiệm đọc ${LANG_NAME[sh.lang].vi}. Ghi quà tặng bằng ${LANG_NAME[sh.lang].vi}.`);
    const stray = wrongLanguageLines(offerLine(run, sh.lang, sh.today), sh.lang, sh.name);
    if (stray.length) throw new BadRequestException(ask.kind === 'gift' && wrongLanguageLines(`${run.gift}.`, sh.lang, sh.name).length ? `Khách của tiệm đọc ${LANG_NAME[sh.lang].vi}. Ghi quà tặng bằng ${LANG_NAME[sh.lang].vi}.` : `Tên nhóm "${cat?.name ?? ''}" không phải ${LANG_NAME[sh.lang].vi}. Chọn "Tất cả dịch vụ" hoặc đổi tên nhóm trong menu.`);
    const clash = ask.kind === 'percent' ? await this.sleepingRules(tenantId, sh.today) : 0;
    if (clash) throw new BadRequestException(`Tiệm đang tắt mục "Giảm giá theo ngày" nhưng trong đó còn ${clash} đợt giảm chưa hết hạn. Xoá các đợt đó ở Dịch vụ › Khuyến mãi trước, để chúng không bật lại theo.`);
    // days the salon already has a post on: the later posts go round them
    const busy = await this.db.scheduledPost.findMany({ where: { tenantId, status: { in: ['draft', 'scheduled'] }, scheduledAt: { gte: new Date(Date.now() - 86_400_000), lte: new Date(Date.parse(`${run.endDate}T00:00:00Z`) + 2 * 86_400_000) } }, select: { id: true, scheduledAt: true }, take: 300 }).catch(() => []) as Row[];
    const old = new Set((cur?.posts ?? []).map((p) => p.postId));
    run.posts = postDays({ startDate: run.startDate, endDate: run.endDate, today: sh.today, nowMin: sh.nowMin, busy: new Set(busy.filter((b) => !old.has(b.id)).map((b) => salonYmd(new Date(b.scheduledAt), sh.tz))) }).map((d) => ({ ...d, postId: null }));
    if (cur) await this.dropPosts(tenantId, cur);
    await this.write(tenantId, { code: null, runs: [run, ...store.runs.filter((r) => r.id !== cur?.id)].slice(0, 12) });
    await this.note(tenantId, user, 'promo.run_created', run.id, { kind: run.kind, percent: run.percent, from: run.startDate, to: run.endDate, replaced: cur?.id ?? null });
    return this.state(user);
  }

  /** One of its posts, made now. The window asks for them one after another, so each shows as soon as it is there. */
  async makePost(user: AuthenticatedUser, id: string, n: number) {
    const tenantId = this.team(user); const sh = await this.shop(tenantId);
    const run = (await loadPromos(this.prisma, tenantId)).runs.find((r) => r.id === id);
    if (!run || run.status !== 'draft') throw new BadRequestException('Khuyến mãi này không còn là bản nháp.');
    const slot = Number.isInteger(n) ? run.posts[n] : undefined; if (!slot) throw new NotFoundException('Không có bài này.');
    if (!slot.postId) {
      const used: number = await this.db.auditLog.count({ where: { tenantId, action: 'content.promo_post', createdAt: { gte: new Date(Date.now() - 86_400_000) } } }).catch(() => 0);
      if (used >= POSTS_PER_DAY_LIMIT) throw new BadRequestException(`Hôm nay máy đã làm ${used} bài khuyến mãi cho tiệm này (tối đa ${POSTS_PER_DAY_LIMIT} bài một ngày). Thử lại ngày mai.`);
      const of = run.posts.length; const b = briefFor(run, sh.lang, n, of);
      const made = await this.drafts.promoPost(user, { day: slot.day, time: slot.time }, { id: run.id, n, ...b, offer: offerLine(run, sh.lang, slot.day), headline: headlineOf(run, sh.lang, n, of), sub: subOf(run, sh.lang), fallback: fallbackCopy(sh.lang, n, of, sh.food) });
      let kept = false;
      try { await this.patch(tenantId, id, ['draft'], (r) => ({ posts: r.posts.map((p, i) => (i === n && !p.postId ? (kept = true, { ...p, postId: made.id }) : p)) })); } catch { kept = false; }
      // replaced or made twice meanwhile: this one is not left behind on the calendar
      if (!kept) await this.db.scheduledPost.deleteMany({ where: { id: made.id, tenantId, status: 'draft' } }).catch(() => undefined);
    }
    return this.state(user);
  }

  /** "Gửi chủ tiệm đồng ý". The owner's phone and email are told; the link comes back to be pasted in their chat. */
  async send(user: AuthenticatedUser, id: string) {
    const tenantId = this.team(user); const sh = await this.shop(tenantId);
    const run = (await loadPromos(this.prisma, tenantId)).runs.find((r) => r.id === id);
    if (!run || run.status !== 'draft') throw new BadRequestException('Khuyến mãi này đã gửi rồi.');
    const posts = await this.drafts.promoPosts(tenantId, run.posts.map((p) => p.postId).filter((x): x is string => !!x));
    if (posts.some((p) => p.drawing)) throw new BadRequestException('Máy đang thiết kế. Đợi hình hiện ra rồi gửi.');
    if (!posts.some((p) => p.image || p.video)) throw new BadRequestException('Chưa có bài nào có hình. Bấm vào bài để thêm hình rồi gửi.');
    const code = makeShortCode(randomBytes(16));
    await this.patch(tenantId, id, ['draft'], (_r, s) => { s.code = code; return { status: 'waiting', sentAt: new Date().toISOString(), changeNote: null }; });
    const link = this.url(code);
    let app = false; let mail = false;
    await this.push?.sendToTenant(tenantId, { title: 'Khuyến mãi mới, mời anh/chị xem', body: offerVi(run, sh.trade, sh.lang), url: `/khuyen-mai/${code}`, tag: `promo-${id}` }, { exceptUserId: user.userId ?? null }).then(() => { app = true; }).catch(() => undefined);
    try { mail = await this.emailOwner(tenantId, id, sh.name, offerVi(run, sh.trade, sh.lang), run, link); } catch (e) { this.log.warn(`promo mail ${id}: ${(e as Error).message}`); }
    await this.note(tenantId, user, 'promo.run_sent', id, { mail, app });
    return { ...(await this.state(user)), told: { mail } };
  }
  private url(code: string): string { return `${(process.env.PUBLIC_WEB_URL || 'https://lumiobooking.com').replace(/\/$/, '')}/khuyen-mai/${code}`; }
  private async emailOwner(tenantId: string, id: string, salon: string, offer: string, run: PromoRun, link: string): Promise<boolean> {
    const users: Row[] = await this.db.user.findMany({ where: { tenantId, role: 'SALON_ADMIN', isActive: true }, select: { email: true, role: true, isActive: true }, take: 10 }).catch(() => []);
    const to = ownerEmails(users); if (!to.length || !this.notifications) return false;
    const d = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`; const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
    const lines = ['Chào anh/chị,', `Lumio đã làm sẵn một khuyến mãi cho ${salon}: ${offer}.`, `Chạy từ ${d(run.startDate)} đến hết ${d(run.endDate)}.`, 'Anh/chị mở link để xem bài và bấm Đồng ý. Chưa đồng ý thì chưa có gì chạy.'];
    let ok = false;
    for (const recipient of to) {
      const r = await this.notifications.send({ tenantId, channel: 'EMAIL' as never, recipient, subject: `${salon}: khuyến mãi mới, mời anh/chị xem`, body: [...lines, link, 'Lumio'].join('\n\n'), html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.55;color:#0f172a;max-width:560px">${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')}<p><a href="${esc(link)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 22px;border-radius:9px;text-decoration:none;font-weight:700">Xem và đồng ý</a></p><p>Lumio</p></div>`, relatedType: 'promo_run', relatedId: id, senderName: 'Lumio' } as never).catch(() => null) as { success?: boolean; status?: string } | null;
      if (r && (r.success || r.status === 'SENT')) ok = true;
    }
    return ok;
  }

  /** Back to the drawing board after the owner asked for a change: the link stops working, the posts stay drafts. */
  async reopen(user: AuthenticatedUser, id: string) {
    const tenantId = this.team(user);
    await this.patch(tenantId, id, ['waiting'], (_r, s) => { s.code = null; return { status: 'draft', sentAt: null }; });
    await this.note(tenantId, user, 'promo.run_reopened', id); return this.state(user);
  }

  // ------------------------------------------------------------------ yes, change, stop

  async agree(user: AuthenticatedUser, id: string) {
    // the team makes promotions; only the salon says yes to its own prices
    if (this.isTeam(user)) throw new ForbiddenException('Chủ tiệm bấm đồng ý, trên link hoặc khi đăng nhập tài khoản của tiệm.');
    const tenantId = this.owner(user);
    await this.start(tenantId, id, user.email ?? 'Chủ tiệm', user); return this.state(user);
  }
  private async start(tenantId: string, id: string, by: string, user: AuthenticatedUser | null) {
    const sh = await this.shop(tenantId);
    const run = await this.patch(tenantId, id, ['waiting'], (r) => {
      if (r.endDate < sh.today) throw new BadRequestException('Khuyến mãi này đã qua ngày kết thúc.');
      return { status: 'running', agreedAt: new Date().toISOString(), agreedBy: by };
    });
    if (run.kind === 'percent') {
      try { await this.putRule(tenantId, run, sh); }
      catch (e) { await this.patch(tenantId, id, ['running'], () => ({ status: 'waiting', agreedAt: null, agreedBy: null })).catch(() => undefined); this.log.error(`promo price ${id}: ${(e as Error).message}`); throw new BadRequestException('Chưa bật được giá khuyến mãi. Thử lại sau ít phút, hoặc nhắn Lumio.'); }
    }
    // the posts: each at the day and hour it has (staff may have moved it); one whose hour has passed goes out soon
    const left: string[] = [];
    const posts = await this.drafts.promoPosts(tenantId, run.posts.map((p) => p.postId).filter((x): x is string => !!x));
    const taken = new Set<string>();
    for (const p of posts.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))) {
      const at = new Date(p.scheduledAt); let slot: { day: string; time: string } | null = { day: salonYmd(at, sh.tz), time: new Intl.DateTimeFormat('en-GB', { timeZone: sh.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at) };
      if (at.getTime() < Date.now() + 5 * 60_000) slot = lateSlot({ today: sh.today, nowMin: sh.nowMin, endDate: run.endDate });
      // two posts that both missed their hour are not sent together: the second gives way
      if (!slot || slot.day > run.endDate || taken.has(slot.day)) { left.push('Bài đã qua ngày đăng.'); continue; }
      const r = await this.drafts.promoSchedule(tenantId, run.id, p.id, slot, by === 'link' ? 'Chủ tiệm (link)' : by);
      if (r.ok) taken.add(slot.day); else left.push(r.why ?? 'Chưa lên lịch được.');
    }
    await this.note(tenantId, user, 'promo.run_started', id, { by, kind: run.kind, percent: run.percent, scheduled: taken.size, left });
    await this.push?.sendToTeam({ title: `${sh.name}: chủ tiệm đã đồng ý khuyến mãi`, body: left.length ? `${taken.size} bài đã lên lịch, ${left.length} bài chưa: ${left[0]}` : `${taken.size} bài đã lên lịch. ${offerShort(run, sh.lang)}`, url: '/agency', tag: `promo-${id}` }).catch(() => undefined);
  }
  async stop(user: AuthenticatedUser, id: string) {
    const tenantId = this.owner(user);
    const run = await this.patch(tenantId, id, ['draft', 'waiting', 'running'], (_r, s) => { s.code = null; return { status: 'stopped', stoppedAt: new Date().toISOString() }; });
    if (run.kind === 'percent') await this.dropRule(tenantId, run);
    const posts = await this.dropPosts(tenantId, run);
    await this.note(tenantId, user, 'promo.run_stopped', id, { posts }); return this.state(user);
  }
  /** Its posts that have not gone out yet leave the calendar. What is already published stays. */
  private async dropPosts(tenantId: string, r: PromoRun): Promise<number> {
    const ids = r.posts.map((p) => p.postId).filter((x): x is string => !!x); if (!ids.length) return 0;
    const done = await this.db.scheduledPost.updateMany({ where: { tenantId, id: { in: ids }, status: { in: ['draft', 'scheduled', 'failed', 'expired'] } }, data: { status: 'cancelled' } }).catch(() => ({ count: 0 }));
    return done.count;
  }

  // ------------------------------------------------------------------ the price

  /** The salon's own "Giảm giá theo ngày" carries the price, so the booking page, the desk, the kiosk, walk-ins and the chat all apply it as they already do. */
  private async dates(tenantId: string): Promise<{ enabled: boolean; rules: DateRule[] }> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: DATE_DISCOUNTS_KEY } }, select: { value: true } });
    const v = (row?.value ?? {}) as { enabled?: unknown; rules?: unknown }; return { enabled: v.enabled === true, rules: Array.isArray(v.rules) ? (v.rules as DateRule[]) : [] };
  }
  /** Rules of a switched-off programme that are not over: switching it on for the promotion would bring them back. */
  private async sleepingRules(tenantId: string, today: string): Promise<number> {
    const d = await this.dates(tenantId).catch(() => ({ enabled: true, rules: [] as DateRule[] }));
    return d.enabled ? 0 : d.rules.filter((r) => r?.startDate && (r.endDate || r.startDate) >= today).length;
  }
  private async putRule(tenantId: string, r: PromoRun, sh: { lang: PromoLang; today: string }) {
    if (await this.sleepingRules(tenantId, sh.today)) throw new Error('switched-off date rules would come back');
    const d = await this.dates(tenantId);
    const rule: DateRule = { startDate: r.startDate, endDate: r.endDate, categoryId: r.categoryId, percent: r.percent, label: sh.lang === 'vi' ? 'Khuyến mãi' : sh.lang === 'fr' ? 'Promotion' : 'Special offer', appliesTo: 'all', promoId: r.id };
    const value = { enabled: true, rules: [...d.rules.filter((x) => x.promoId !== r.id), rule].slice(-100) } as never;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: DATE_DISCOUNTS_KEY } }, create: { tenantId, key: DATE_DISCOUNTS_KEY, value }, update: { value } });
  }
  private async dropRule(tenantId: string, r: PromoRun) {
    const d = await this.dates(tenantId);
    // (the settings screen saves rules without the mark: then the one with exactly these dates, services and % is it)
    let gone = false;
    const rules = d.rules.filter((x) => { const mine = x.promoId === r.id || (!x.promoId && !gone && x.startDate === r.startDate && x.endDate === r.endDate && (x.categoryId ?? null) === r.categoryId && x.percent === r.percent); if (mine) gone = true; return !mine; });
    if (gone) await this.db.setting.updateMany({ where: { tenantId, key: DATE_DISCOUNTS_KEY }, data: { value: { ...d, rules } as never } });
  }

  // ------------------------------------------------------------------ how many used it — counted, never estimated

  /** Different customers whose booking gets the offer (made since the yes, for a day of the promotion, not cancelled); for gift cards, cards bought online. */
  private async used(tenantId: string, r: PromoRun): Promise<number> {
    const since = new Date(r.agreedAt ?? r.createdAt);
    if (r.kind === 'card') return this.db.giftCard.count({ where: { tenantId, status: 'ACTIVE', createdAt: { gte: since }, note: { startsWith: 'Bán online' } } }).catch(() => 0);
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    const rows: Row[] = await this.db.appointment.findMany({ where: { tenantId, createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, startTime: { gte: new Date(Date.parse(`${r.startDate}T00:00:00Z`) - 86_400_000), lte: new Date(Date.parse(`${r.endDate}T00:00:00Z`) + 2 * 86_400_000) }, ...(r.kind === 'gift' ? { notes: { contains: r.gift } } : {}) }, select: { id: true, customerId: true, startTime: true, serviceId: true, addons: true }, take: 3000 }).catch(() => []);
    let mine: Set<string> | null = null;
    if (r.kind === 'percent' && r.categoryId) mine = new Set((await this.db.service.findMany({ where: { tenantId, categoryId: r.categoryId }, select: { id: true } }).catch(() => []) as Row[]).map((s) => String(s.id)));
    const who = new Set<string>();
    for (const a of rows) {
      const day = salonYmd(new Date(a.startTime), t?.timezone); if (day < r.startDate || day > r.endDate) continue;
      if (mine && ![a.serviceId, ...(Array.isArray(a.addons) ? a.addons.map((i: Row) => i?.id) : [])].some((x) => mine!.has(String(x)))) continue;
      who.add(String(a.customerId ?? a.id));
    }
    return who.size;
  }

  // ------------------------------------------------------------------ the owner's link

  /** The code opens ONE promotion of ONE salon, or nothing. Every failure reads the same. */
  private async byCode(code: string): Promise<{ tenantId: string; run: PromoRun }> {
    const gone = new NotFoundException('Link không còn hiệu lực. Nhắn Lumio để nhận link mới nhé.');
    if (!isShortCode(code)) throw gone;
    const hit: Row = await this.db.setting.findFirst({ where: { key: PROMO_RUNS_KEY, value: { path: ['code'], equals: code } }, select: { tenantId: true } }).catch(() => null);
    if (!hit?.tenantId) throw gone;
    const s = await loadPromos(this.prisma, hit.tenantId); const sh = await this.shop(hit.tenantId);
    const run = s.code === code ? s.runs.find((r) => (r.status === 'waiting' || r.status === 'running') && phaseOf(r, sh.today) !== 'ended') : undefined;
    if (!run) throw gone;
    return { tenantId: hit.tenantId, run };
  }
  async publicView(code: string) {
    const { tenantId, run } = await this.byCode(code); const sh = await this.shop(tenantId);
    const posts = await this.drafts.promoPosts(tenantId, run.posts.map((p) => p.postId).filter((x): x is string => !!x));
    // names and pictures only: no id of the salon, of a post or of the promotion leaves here
    return {
      salon: sh.name, agreed: run.status === 'running', offer: offerShort(run, sh.lang), offerVi: offerVi(run, sh.trade, sh.lang), kind: run.kind, percent: run.percent, startDate: run.startDate, endDate: run.endDate, today: sh.today, asked: !!run.changeNote,
      used: run.status === 'running' ? await this.used(tenantId, run) : null,
      posts: posts.filter((p) => p.image || p.video).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).map((p) => ({ image: p.image, video: p.video, message: p.message, day: salonYmd(new Date(p.scheduledAt), sh.tz) })),
    };
  }
  async publicAgree(code: string) {
    const { tenantId, run } = await this.byCode(code);
    if (run.status === 'waiting') await this.start(tenantId, run.id, 'link', null);
    return this.publicView(code);
  }
  async publicChange(code: string, note: unknown) {
    const { tenantId, run } = await this.byCode(code); const text = String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (text.length < 2) throw new BadRequestException('Anh/chị ghi muốn đổi gì nhé.');
    if (run.status !== 'waiting') throw new BadRequestException('Khuyến mãi đang chạy. Muốn đổi, anh/chị nhắn Lumio nhé.');
    await this.patch(tenantId, run.id, ['waiting'], () => ({ changeNote: text }));
    await this.note(tenantId, null, 'promo.run_change_asked', run.id, { note: text });
    const sh = await this.shop(tenantId);
    await this.push?.sendToTeam({ title: `${sh.name}: chủ tiệm muốn đổi khuyến mãi`, body: text.slice(0, 160), url: '/agency', tag: `promo-${run.id}` }).catch(() => undefined);
    return this.publicView(code);
  }
}
