import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { salonDay } from '../promotions/promo-read';
import { ContentChatService } from './content-chat.service';
import { CLIENT_PROGRAMS_KEY, tradeOf } from './client-programs';
import { currencyOf } from './ads-proposal';
import { writeIndustry } from '../common/industry';
import {
  CLIENT_PLAYS_KEY, NUM_HELP, autoConfig, autoRows, blockers, buildPlays, changedSince, chosenKeys, cleanAnswer, cleanPlays, clientView, guessFrom, lockedPlays, playGroup, runDay, tradeShown, tradeState,
  type AutoRow, type Priced, type PlaysConfig, type TradeState,
} from './program-plays';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
interface Shop { trade: string; currency: string; name: string; /** somebody chose the trade; false = it is only the default */ picked: boolean }

/**
 * rt712 — the two kinds of programs for ONE shop: the team prepares and sends,
 * the owner picks on the plan link, the team ticks the setup off and runs it.
 *
 * Team side: the tenant comes from the login, and only Lumio (Super Admin or a
 * support session) reads or writes — the page holds what to say to the owner.
 * Link side: the tenant comes from the verified link token only.
 * Nothing here switches a program on: every switch stays on its own screen.
 */
@Injectable()
export class ProgramPlaysService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly chat?: ContentChatService) {}
  private get db(): Row { return this.prisma as Row; }

  private async shop(tenantId: string): Promise<Shop> {
    const [t, ind] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true, businessType: true, name: true } }).catch(() => null),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'industry' } }, select: { value: true } }).catch(() => null),
    ]);
    const trade = tradeOf(ind?.value, t?.businessType);
    const stored = String((ind?.value as { key?: string } | null)?.key ?? ind?.value ?? '').toUpperCase();
    return { trade, currency: currencyOf(t?.market), name: String(t?.name ?? ''), picked: stored === trade };
  }
  private async read(tenantId: string, s: Shop, db: Row = this.db): Promise<PlaysConfig> {
    const row: Row = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_PLAYS_KEY } }, select: { value: true } });
    return cleanPlays(row?.value ?? null, s.trade, s.currency);
  }
  /** Read, change, write — one at a time per shop, so the owner's yes is never lost under a team member's save. */
  private async change(tenantId: string, s: Shop, fn: (c: PlaysConfig) => PlaysConfig): Promise<PlaysConfig> {
    return this.db.$transaction(async (tx: Row) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:${CLIENT_PLAYS_KEY}`}))`;
      const next = cleanPlays(fn(await this.read(tenantId, s, tx)), s.trade, s.currency);
      await tx.setting.upsert({ where: { tenantId_key: { tenantId, key: CLIENT_PLAYS_KEY } }, create: { tenantId, key: CLIENT_PLAYS_KEY, value: next }, update: { value: next } });
      return next;
    });
  }
  private async audit(tenantId: string, userId: string | null, action: string, metadata: Record<string, unknown>) {
    try { await this.db.auditLog?.create({ data: { tenantId, userId, action, resourceType: 'client_plays', metadata } }); } catch { /* best effort */ }
  }
  private team(user: AuthenticatedUser): string {
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    const t = resolveTenantScope(user);
    if (!t) throw new ForbiddenException('Chọn tiệm trước.');
    return t;
  }

  /** The shop's own menu, for the prices the offers are worked out from. */
  private async menu(tenantId: string, food: boolean): Promise<Priced[]> {
    if (food) {
      const dishes: Row[] = await this.db.menuItem.findMany({ where: { tenantId, isActive: true, priceCents: { gt: 0 } }, select: { name: true, category: true, priceCents: true }, orderBy: { sortOrder: 'asc' }, take: 400 }).catch(() => []);
      if (dishes.length) return dishes.map((r) => ({ name: String(r.name).slice(0, 80), cents: Number(r.priceCents) || 0, min: 60 }));
    }
    const rows: Row[] = await this.db.service.findMany({ where: { tenantId, isActive: true, archivedAt: null, priceCents: { gt: 0 } }, select: { name: true, priceCents: true, durationMinutes: true, category: { select: { name: true } } }, orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }], take: 300 }).catch(() => []);
    return rows.map((r) => ({ name: String(r.name).slice(0, 80), cents: Number(r.priceCents) || 0, min: Number(r.durationMinutes) || 60, ...(r.category?.name ? { cat: String(r.category.name).slice(0, 60) } : {}) }));
  }

  /** What is really switched on at this shop, read from each feature's own setting. */
  async autoOf(tenantId: string, trade: string): Promise<AutoRow[]> {
    const rows: Row[] = await this.db.setting.findMany({ where: { tenantId, key: { in: ['content_autopilot', 'campaign_settings', 'reminder_settings', 'gift_card_sale', 'loyalty_settings', 'feedback_settings', 'rebooking_settings', 'referral_settings', 'googleReviews'] } }, select: { key: true, value: true } }).catch(() => []);
    const v = new Map<string, Row>(rows.map((r) => [r.key, r.value ?? {}]));
    const on = (k: string) => v.get(k)?.enabled === true;
    const camp = (k: string) => v.get('campaign_settings')?.[k]?.enabled === true;
    const mode = String(v.get('content_autopilot')?.mode ?? 'off');
    return autoRows(trade, {
      posts: mode === 'review' || mode === 'auto', bot: null, voice: null, asked: camp('askedNotBooked'), reminder: on('reminder_settings'), giftshop: on('gift_card_sale'),
      points: on('loyalty_settings'), feedback: on('feedback_settings'), rebook: on('rebooking_settings'), winBack: camp('winBack'), reactivation: camp('reactivation'), birthday: camp('birthday'),
      referral: on('referral_settings'), reviews: v.get('googleReviews')?.enabled === true && v.get('googleReviews')?.connected === true,
    });
  }

  /** A picture of the shop's own work for the first card: the service's photo, else the newest checked photo in its stock. */
  private async photoOf(tenantId: string, c: PlaysConfig): Promise<string | null> {
    const web = (u: unknown) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
    if (c.nums.main) {
      const s: Row = await this.db.service.findFirst({ where: { tenantId, name: c.nums.main.name, archivedAt: null, imageUrl: { not: null } }, select: { imageUrl: true } }).catch(() => null);
      if (web(s?.imageUrl)) return web(s.imageUrl);
      const d: Row = await this.db.menuItem.findFirst({ where: { tenantId, name: c.nums.main.name, imageUrl: { not: null } }, select: { imageUrl: true } }).catch(() => null);
      if (web(d?.imageUrl)) return web(d.imageUrl);
    }
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] }, category: { in: ['result', 'product', 'food'] }, quality: { gte: 7 }, flags: { isEmpty: true }, purgedAt: null }, select: { url: true }, orderBy: [{ quality: 'desc' }, { createdAt: 'desc' }] }).catch(() => null);
    return web(a?.url);
  }

  private async tradeFor(tenantId: string, s: Shop, c: PlaysConfig): Promise<TradeState> {
    const beauty = ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE'].includes(s.trade);
    return tradeState(s.trade, s.picked, beauty ? (await this.menu(tenantId, false)).map((m) => m.name) : [], c.tradeOk);
  }

  private async oldTable(tenantId: string): Promise<Row> {
    const r: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_PROGRAMS_KEY } }, select: { value: true } }).catch(() => null);
    return r?.value?.enabled === true ? r.value : null;
  }
  private async closeOld(tenantId: string) {
    const old = await this.oldTable(tenantId);
    if (old) await this.db.setting.updateMany({ where: { tenantId, key: CLIENT_PROGRAMS_KEY }, data: { value: { ...old, enabled: false } } });
  }
  /** What the client's link shows of these programs now: sent by the team, standing in for the old table (rt714), or not at all. */
  private async shown(tenantId: string, s: Shop, saved: PlaysConfig): Promise<{ on: 'sent' | 'auto' | 'old' | 'none'; config: PlaysConfig | null; why: string | null }> {
    if (saved.sent) return { on: 'sent', config: saved, why: null };
    if (!(await this.oldTable(tenantId))) return { on: 'none', config: null, why: null };
    const g = playGroup(s.trade); const menu = g ? await this.menu(tenantId, g === 'FOOD' || g === 'CAFE') : [];
    const names = menu.map((m) => m.name);
    const a = autoConfig(s.trade, s.currency, saved, menu, tradeShown(await this.tradeFor(tenantId, s, saved), names));
    return a.config ? { on: 'auto', config: a.config, why: null } : { on: 'old', config: null, why: a.why };
  }

  // ------------------------------------------------------------ the team

  async getForUser(user: AuthenticatedUser) { const id = this.team(user); return this.page(id, await this.shop(id)); }

  private async page(tenantId: string, s: Shop) {
    const group = playGroup(s.trade);
    if (!group) return { salon: s.name, trade: s.trade, group: null, tradeInfo: await this.tradeFor(tenantId, s, await this.read(tenantId, s)) };
    const [saved, menu, auto, today] = await Promise.all([this.read(tenantId, s), this.menu(tenantId, group === 'FOOD' || group === 'CAFE'), this.autoOf(tenantId, s.trade), salonDay(this.prisma, tenantId, new Date())]);
    // Before the first save the shop's own menu fills the price in; the team confirms it by saving.
    const guess = guessFrom(group, menu, s.currency);
    const c: PlaysConfig = saved.ready ? saved : { ...saved, nums: { ...saved.nums, main: saved.nums.main ?? guess.main, side: saved.nums.side ?? guess.side } };
    const plays = buildPlays(s.trade, s.currency, c.nums, c.text);
    const help = NUM_HELP[group]; const chosen = chosenKeys(c.decision); const changed = changedSince(plays, c.decision);
    const running = chosen.filter((k) => c.run[k] && !c.run[k].to);
    const link = await this.shown(tenantId, s, saved);
    return {
      link: link.on, linkWhy: link.why,
      salon: s.name, trade: s.trade, tradeInfo: await this.tradeFor(tenantId, s, c), group, currency: s.currency, help: { main: help.main, side: help.side, pct: help.pct, gift: help.gift },
      sent: c.sent, sentAt: c.sentAt, ready: c.ready, nums: c.nums, off: c.off, text: c.text, plays, locked: lockedPlays(s.trade), auto, menu, blockers: blockers(s.trade, s.currency, c),
      decision: c.decision ? { ...c.decision, terms: undefined } : null, ask: c.ask, changed, done: c.done, run: Object.fromEntries(Object.entries(c.run).map(([k, r]) => [k, { ...r, day: runDay(r, today) }])),
      stage: !c.sent ? 'draft' : c.ask ? 'ask' : !chosen.length || changed.length ? 'sent' : running.length ? 'running' : 'setup',
      preview: clientView(s.trade, s.currency, { ...c, sent: true }, auto, await this.photoOf(tenantId, c), today),
      updatedAt: c.updatedAt, updatedBy: c.updatedBy,
    };
  }

  async save(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    // Only what the team may write. The owner's answer, the ticks and the run have their own doors.
    const next = await this.change(tenantId, s, (c) => {
      const after = { ...c, nums: { ...c.nums, ...((b.nums ?? {}) as object) }, off: (b.off ?? c.off) as string[], text: (b.text ?? c.text) as PlaysConfig['text'], ready: true, ask: null, updatedAt: new Date().toISOString(), updatedBy: user.email ?? user.userId };
      const stop = c.sent ? blockers(s.trade, s.currency, cleanPlays(after, s.trade, s.currency)) : [];
      if (stop.length) throw new BadRequestException(`Khách đang xem link nên hệ thống chưa thể lưu. ${stop[0]}`);
      return after;
    });
    await this.audit(tenantId, user.userId, 'client_plays.saved', { off: next.off, edited: Object.keys(next.text) });
    return this.page(tenantId, s);
  }

  /** Confirm the trade, or put it right. A change moves the whole shop, exactly as in Settings; the old trade's offers go with it. */
  async setTrade(user: AuthenticatedUser, raw: unknown) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); const key = String(raw ?? '').toUpperCase();
    if (!(await this.tradeFor(tenantId, s, await this.read(tenantId, s))).options.some((o) => o.key === key)) throw new BadRequestException('Ngành này cần đổi trong Cài đặt của tiệm.');
    if (key !== s.trade || !s.picked) {
      await writeIndustry(this.prisma as never, tenantId, key);
      await this.audit(tenantId, user.userId, 'settings.industry_updated', { from: s.trade, industry: key, by: 'programs' });
    }
    const now = await this.shop(tenantId);
    await this.change(tenantId, now, (c) => ({ ...c, tradeOk: key }));
    await this.audit(tenantId, user.userId, 'client_plays.trade_confirmed', { trade: key });
    return this.page(tenantId, now);
  }

  /** Show it on the client's link, or take it off. The old table steps aside the first time. */
  async send(user: AuthenticatedUser, on: boolean) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const sure = !on || (await this.tradeFor(tenantId, s, await this.read(tenantId, s))).sure;
    await this.change(tenantId, s, (c) => {
      if (!on) return { ...c, sent: false };
      if (!sure) throw new BadRequestException('Xác nhận ngành của tiệm trước để khách nhận đúng chương trình.');
      if (!c.ready) throw new BadRequestException('Vui lòng kiểm tra giá của tiệm và bấm Lưu trước.');
      const stop = blockers(s.trade, s.currency, c);
      if (stop.length) throw new BadRequestException(stop[0]);
      return { ...c, sent: true, sentAt: new Date().toISOString() };
    });
    await this.closeOld(tenantId); // sent: this page took its place · hidden: nothing is left standing in
    await this.audit(tenantId, user.userId, on ? 'client_plays.sent' : 'client_plays.hidden', {});
    return this.page(tenantId, s);
  }

  private agreed(s: Shop, c: PlaysConfig, key: string) {
    if (!chosenKeys(c.decision).includes(key)) throw new BadRequestException('Khách chưa chốt chương trình này.');
    const plays = buildPlays(s.trade, s.currency, c.nums, c.text);
    const play = plays.find((p) => p.key === key);
    if (!play || changedSince(plays, c.decision).includes(key)) throw new BadRequestException('Nội dung đã thay đổi sau khi khách chốt. Vui lòng nhờ khách xem và chốt lại.');
    return play;
  }

  async tick(user: AuthenticatedUser, body: { play?: unknown; task?: unknown; done?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const key = String(body?.play ?? ''); const task = String(body?.task ?? ''); const on = body?.done === true;
    await this.change(tenantId, s, (c) => {
      const play = this.agreed(s, c, key);
      if (!play.tasks.some((t) => t.key === task)) throw new NotFoundException('Không tìm thấy việc này.');
      const mine = { ...(c.done[key] ?? {}) };
      if (on) mine[task] = { at: new Date().toISOString(), by: user.email ?? user.userId }; else delete mine[task];
      return { ...c, done: { ...c.done, [key]: mine } };
    });
    await this.audit(tenantId, user.userId, on ? 'client_plays.task_done' : 'client_plays.task_undone', { play: key, task });
    return this.page(tenantId, s);
  }

  /** Start the count of days, or stop. It switches nothing on: the ticks say who did that, and where. */
  async runPlay(user: AuthenticatedUser, body: { play?: unknown; on?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const key = String(body?.play ?? ''); const on = body?.on === true; const today = await salonDay(this.prisma, tenantId, new Date());
    await this.change(tenantId, s, (c) => {
      if (!on) { const r = c.run[key]; if (!r) throw new BadRequestException('Chương trình này chưa chạy.'); return { ...c, run: { ...c.run, [key]: { ...r, to: today } } }; }
      const play = this.agreed(s, c, key);
      if (play.tasks.some((t) => !c.done[key]?.[t.key])) throw new BadRequestException('Còn việc chưa xong. Vui lòng hoàn tất trước khi bắt đầu.');
      return { ...c, run: { ...c.run, [key]: { from: today, to: null } } };
    });
    await this.audit(tenantId, user.userId, on ? 'client_plays.started' : 'client_plays.stopped', { play: key, day: today });
    return this.page(tenantId, s);
  }

  private needGroup(s: Shop) { if (!playGroup(s.trade)) throw new BadRequestException('Ngành này chưa có bộ chương trình.'); }

  // ------------------------------------------------------------ the client's link

  async viewForLink(tenantId: string) {
    const s = await this.shop(tenantId);
    if (!playGroup(s.trade)) return null;
    const saved = await this.read(tenantId, s).catch(() => null);
    const c = saved && (await this.shown(tenantId, s, saved)).config;
    if (!c) return null;
    const [auto, photo, today] = await Promise.all([this.autoOf(tenantId, s.trade), this.photoOf(tenantId, c), salonDay(this.prisma, tenantId, new Date())]);
    return clientView(s.trade, s.currency, c, auto, photo, today);
  }

  async answerFromLink(tenantId: string, body: unknown) {
    const s = await this.shop(tenantId);
    if (!playGroup(s.trade)) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
    // Standing in for the old table: the yes is to the prices on the screen, so those are what is kept.
    const auto = await this.shown(tenantId, s, await this.read(tenantId, s));
    const next = await this.change(tenantId, s, (now) => {
      const c = now.sent ? now : auto.on === 'auto' && auto.config ? { ...now, nums: auto.config.nums, off: auto.config.off, sent: true, sentAt: new Date().toISOString() } : null;
      if (!c) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
      const plays = buildPlays(s.trade, s.currency, c.nums, c.text).filter((p) => !c.off.includes(p.key));
      try { const a = cleanAnswer(plays, body, new Date()); return 'yes' in a ? { ...c, decision: a.yes, ask: null } : { ...c, ask: a.ask }; } catch (e) { throw new BadRequestException(e instanceof Error ? e.message : 'Không hợp lệ'); }
    });
    if (auto.on === 'auto') await this.closeOld(tenantId);
    if (next.ask) {
      await this.audit(tenantId, null, 'client_plays.asked', { by: next.ask.by, note: next.ask.note.slice(0, 200) });
      void this.chat?.alertTeam(tenantId, 'programs', `Muốn điều chỉnh chương trình: ${next.ask.note}`, next.ask.by).catch(() => undefined);
    } else {
      const d = next.decision!; const plays = buildPlays(s.trade, s.currency, next.nums, next.text);
      const names = chosenKeys(d).map((k) => plays.find((p) => p.key === k)?.title).filter(Boolean).join(' · ');
      await this.audit(tenantId, null, 'client_plays.agreed', { by: d.by, rush: d.rush, first: d.first, keep: d.keep, card: d.card, auto: d.auto, note: d.note.slice(0, 200) });
      void this.chat?.alertTeam(tenantId, 'programs', `Đã chốt chương trình: ${names}`, d.by).catch(() => undefined);
    }
    return { plays: await this.viewForLink(tenantId) };
  }
}
