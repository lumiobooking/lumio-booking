import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { NotificationChannel, UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { toE164, dialCodeForTimezone } from '../common/phone';
import { publicWebBase } from '../common/public-url.util';
import { addDaysToKey, dayKeyTz, startOfDayTz } from '../common/salon-time';
import { signingSecret } from '../common/secret.util';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { CODE_MAX_TRIES, CODE_TTL_MS, hashCode, maskContact, newCode, parseContact } from '../customer-account/customer-account';
import { PLAN_SHEET_KEY, daysWaiting } from '../content/plan-sheet';
import { tokenFresh } from '../content/post-review';
import { CLIENT_PLAYS_KEY } from '../content/program-plays';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OPS_STAGE_KEY, opsStageOf } from '../support/ops-stage';
import { capsFor, levelOf } from '../support/support-scope';
import { cleanTeam } from '../support/support-teams';
import { picksOf } from './picks';
import {
  CODES_DAY, CODES_HOUR, CODE_GAP_MS, ROLLOUT_TZ, STALE_DAYS, STEPS, TARGET_KEY, TARGET_START,
  cleanCall, cleanNote, codeText, dayOf, esc, isDay, readShop, revOf, spread, tail, type Ev, type Pick, type ShopRead, type Step,
} from './rollout';
import { QUIET_DAYS, STAGES, isWork, readWork, seenOf, stepOf, stepStop, workOf, type Evidence, type Stage, type WorkRead } from './steps';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const PLAN_LINK_KEY = 'post_review_link';
const CODE_FOR = 'rollout-confirm';
/** `lead`: may see the whole team and hand out shops — a Super Admin, or a full-level support account (the bar that moves a salon between teams). `boss`: a Super Admin. */
export interface Me { id: string; name: string; boss: boolean; lead: boolean; team: string | null }
export interface Person { id: string; name: string; team: string; email: string; phone: string; /** manages from a support account: on the day's table only when they hold shops or worked */ lead: boolean }
export interface Lib { photos: number; videos: number; waiting: number }
export interface Shop { id: string; name: string; market: string | null; businessType: string | null; timezone: string; team: string; callPhone: string | null; row: Row; sent: boolean; picks: Pick[]; waiting: string[] | null; lib: Lib; events: Ev[]; read: ShopRead; work: WorkRead }
const DAY = 86_400_000;
const EVENT = { id: true, tenantId: true, kind: true, result: true, media: true, programs: true, note: true, dueOn: true, refId: true, data: true, userId: true, byName: true, createdAt: true } as const;

/**
 * rt755 — "Triển khai cho khách": the agency's board of who was called, what the owner said, and who has really agreed.
 *
 * Staff write calls; only the owner closes a shop, on /confirm/{code}, with a one-time code sent to the owner's own
 * number or email. That contact is read from the account the first time a shop appears here and is then a Super
 * Admin's to change — a staff member can only ask. Every route names its shop and is checked against the viewer's shops.
 */
@Injectable()
export class RolloutService {
  private readonly log = new Logger(RolloutService.name);
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService, private readonly settings: SettingsService, private readonly audit: AuditService) {}
  private get db(): Row { return this.prisma as Row; }

  // ---- who is asking, and which shops are theirs

  private async me(user: AuthenticatedUser): Promise<Me> {
    if (user.role !== UserRole.SUPER_ADMIN && (user.role as string) !== 'SUPPORT') throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    const boss = user.role === UserRole.SUPER_ADMIN;
    const u: Row = user.userId ? await this.db.user.findUnique({ where: { id: user.userId }, select: { firstName: true, email: true, supportTeam: true, supportLevel: true, supportCaps: true } }) : null;
    if (!user.userId || (!boss && !capsFor(levelOf(u?.supportLevel ?? null), u?.supportCaps ?? null).includes('marketing' as never))) throw new ForbiddenException('Tài khoản này chưa có quyền marketing.');
    return { id: user.userId, name: nameOf(u ?? { email: user.email }), boss, lead: boss || levelOf(u?.supportLevel ?? null) === 'full', team: cleanTeam(u?.supportTeam) || null };
  }
  private bossOnly(me: Me): void { if (!me.boss) throw new ForbiddenException('Việc này do quản lý cấp cao nhất làm.'); }
  private leadOnly(me: Me): void { if (!me.lead) throw new ForbiddenException('Việc này do quản lý làm.'); }

  private async people(): Promise<Person[]> {
    const rows: Row[] = await this.db.user.findMany({ where: { role: 'SUPPORT', isActive: true }, select: { id: true, firstName: true, email: true, phone: true, supportTeam: true, supportLevel: true, supportCaps: true }, take: 500 });
    return rows.filter((r) => capsFor(levelOf(r.supportLevel ?? null), r.supportCaps ?? null).includes('marketing' as never))
      .map((r) => ({ id: r.id, name: nameOf(r), team: cleanTeam(r.supportTeam), email: String(r.email ?? '').toLowerCase(), phone: tail(r.phone), lead: levelOf(r.supportLevel ?? null) === 'full' })).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A shop's row here. Made once, with the owner's contact as the account has it at that moment. */
  private async ensureRows(shops: Row[]): Promise<Map<string, Row>> {
    const ids = shops.map((s) => s.id); const have: Row[] = await this.db.rolloutShop.findMany({ where: { tenantId: { in: ids } } }); const by = new Map(have.map((r) => [r.tenantId, r]));
    const miss = shops.filter((s) => !by.has(s.id)); if (!miss.length) return by;
    const owners: Row[] = await this.db.user.findMany({ where: { tenantId: { in: miss.map((s) => s.id) }, role: 'SALON_ADMIN', isActive: true }, select: { tenantId: true, email: true, phone: true }, orderBy: { createdAt: 'asc' } });
    await this.db.rolloutShop.createMany({ skipDuplicates: true, data: miss.map((s) => { const o = owners.find((x) => x.tenantId === s.id); return { tenantId: s.id, code: randomBytes(12).toString('base64url'), phone: phoneOf(o?.phone) ?? phoneOf(s.contactPhone), email: emailOf(o?.email) ?? emailOf(s.contactEmail) }; }) });
    for (const r of (await this.db.rolloutShop.findMany({ where: { tenantId: { in: miss.map((s) => s.id) } } })) as Row[]) by.set(r.tenantId, r);
    return by;
  }

  /** The shops a viewer works with, read in grouped queries. Paused and stopped shops are not rolled out to. */
  private async shopsFor(me: Me, only?: string): Promise<Shop[]> {
    const own = me.lead ? {} : { OR: [{ rolloutShop: { is: { assigneeId: me.id } } }, ...(me.team ? [{ supportTeam: me.team }] : []), { supportTeam: null }, { supportTeam: '' }] };
    const found: Row[] = await this.db.tenant.findMany({ where: { ...(only ? { id: only } : {}), deletedAt: null, status: 'ACTIVE', ...own }, select: { id: true, name: true, market: true, businessType: true, timezone: true, supportTeam: true, contactPhone: true, contactEmail: true }, orderBy: { name: 'asc' }, take: 2000 });
    if (!found.length) return [];
    const ids = found.map((s) => s.id); const today = new Date().toISOString().slice(0, 10); const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)).toISOString().slice(0, 7);
    const sheets = [`${PLAN_SHEET_KEY}:${today.slice(0, 7)}`, `${PLAN_SHEET_KEY}:${next}`];
    const [rows, set, files, events] = await Promise.all([
      this.ensureRows(found),
      this.db.setting.findMany({ where: { tenantId: { in: ids }, key: { in: [CLIENT_PLAYS_KEY, 'industry', OPS_STAGE_KEY, ...sheets] } }, select: { tenantId: true, key: true, value: true } }) as Promise<Row[]>,
      this.db.autopilotAsset.groupBy({ by: ['tenantId', 'mediaType'], where: { tenantId: { in: ids }, status: 'ready', purgedAt: null }, _count: { _all: true } }) as Promise<Row[]>,
      this.db.rolloutEvent.findMany({ where: { tenantId: { in: ids } }, select: EVENT, orderBy: { createdAt: 'desc' }, take: 20000 }) as Promise<Ev[]>,
    ]);
    const of = (id: string, key: string) => set.find((r) => r.tenantId === id && r.key === key)?.value ?? null; const byShop = new Map<string, Ev[]>(); for (const e of events) { const l = byShop.get(e.tenantId); if (l) l.push(e); else byShop.set(e.tenantId, [e]); }
    return found.flatMap((s): Shop[] => {
      const row = rows.get(s.id); if (!row) return []; const stage = opsStageOf(of(s.id, OPS_STAGE_KEY), 'ACTIVE'); if (stage === 'paused' || stage === 'stopped') return [];
      const list = byShop.get(s.id) ?? []; const read = readShop(list); const p = picksOf(of(s.id, CLIENT_PLAYS_KEY), of(s.id, 'industry'), s, today); const n = (k: string) => files.find((f) => f.tenantId === s.id && f.mediaType === k)?._count?._all ?? 0;
      return [{ id: s.id, name: String(s.name ?? ''), market: s.market, businessType: s.businessType, timezone: s.timezone, team: cleanTeam(s.supportTeam), callPhone: row.phone ?? s.contactPhone ?? null, row, sent: p.sent, picks: p.picks, waiting: p.waiting, lib: { photos: n('photo'), videos: n('video'), waiting: daysWaiting(sheets.map((k) => of(s.id, k)).filter(Boolean), today) }, events: list, read, work: readWork(list, read) }];
    });
  }
  /** One shop, of this viewer's. Another team's shop reads as not found. */
  private async shop(me: Me, tenantId: string): Promise<Shop> {
    const s = (await this.shopsFor(me, String(tenantId ?? '').slice(0, 60)))[0]; if (!s) throw new NotFoundException('Không tìm thấy tiệm.'); return s;
  }
  private async add(tenantId: string, e: Partial<Ev> & { kind: string }, me?: Me | null): Promise<Ev> {
    return this.db.rolloutEvent.create({ data: { tenantId, ...e, data: (e.data ?? {}) as never, userId: me?.id ?? null, byName: me?.name ?? null }, select: EVENT });
  }
  private note(tenantId: string, me: Me | null, action: string, metadata: Row = {}, ip?: string) { return this.audit.log({ tenantId, userId: me?.id ?? null, action: `rollout.${action}`, resourceType: 'rollout_shop', resourceId: tenantId, metadata, ipAddress: ip }).catch(() => undefined); }
  private async target(): Promise<number> { const n = Number((await this.db.platformConfig.findUnique({ where: { key: TARGET_KEY } }).catch(() => null))?.value); return n >= 1 && n <= 99 ? Math.round(n) : TARGET_START; }

  // ---- what the screens read

  private line(s: Shop, who: Map<string, string>) {
    const r = s.read; const l = r.last; const w = s.work; const next = w.steps.find((x) => x.state === 'next') ?? null;
    return {
      id: s.id, name: s.name, assigneeId: s.row.assigneeId as string | null, who: (s.row.assigneeId && who.get(s.row.assigneeId)) || null, media: r.media, programs: r.programs, all: r.all, lib: s.lib, sent: s.sent, picks: s.picks.length,
      last: l ? { at: l.createdAt, by: l.byName ?? null, result: l.result, dueOn: l.dueOn ?? null } : null, said: r.change?.note || [...s.events].filter((e) => e.kind === 'contact' && e.note).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]?.note || null,
      change: Boolean(r.change), denied: Boolean(r.denied), opened: r.opened, since: r.since, noContact: !s.row.phone && !s.row.email,
      stage: w.all, mediaStage: w.media, programsStage: w.programs, steps: w.steps.map((x) => ({ key: x.key, part: x.part, state: x.stuck ? 'stuck' : x.state })), did: w.done, of: w.total, next: next ? stepOf(next.key)!.title : null,
      stuck: w.stuck ? { step: stepOf(w.stuck.step)!.title, at: w.stuck.at, by: w.stuck.by, note: w.stuck.note } : null, moved: w.last ? { at: w.last.createdAt, by: w.last.byName ?? null } : null,
    };
  }

  /** What was written down between two moments, newest first: who, which shop, what. */
  private logOf(shops: Shop[], from: Date, to: Date, userId?: string) {
    return shops.flatMap((s) => { const gone = new Set(s.events.filter((e) => e.kind === 'denied').map((e) => e.refId)); return s.events.filter((e) => (isWork(e) || (e.kind === 'step' && e.result === 'undo')) && e.createdAt >= from && e.createdAt < to && (!userId || e.userId === userId)).map((e) => ({ id: e.id, userId: e.userId!, by: e.byName ?? null, shopId: s.id, shop: s.name, at: e.createdAt, kind: e.kind, result: e.result ?? null, step: stepOf((e.data as Row)?.step)?.title ?? null, note: e.note ?? null, void: gone.has(e.id) })); }).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 600);
  }

  /** The boss's page: totals, each employee's day, what needs a decision, every shop. */
  async board(user: AuthenticatedUser, dayRaw?: string) {
    const me = await this.me(user); this.leadOnly(me); const now = new Date(); const today = dayKeyTz(now, ROLLOUT_TZ); const day = isDay(dayRaw) && dayRaw <= today ? dayRaw : today;
    const from = startOfDayTz(day, ROLLOUT_TZ); const to = startOfDayTz(addDaysToKey(day, 1), ROLLOUT_TZ); const month = startOfDayTz(`${today.slice(0, 7)}-01`, ROLLOUT_TZ);
    const [all, people, target] = await Promise.all([this.shopsFor(me), this.people(), this.target()]); const shops = all.filter((s) => !s.row.off); const events = all.flatMap((s) => s.events);
    const who = new Map(people.map((p) => [p.id, p.name])); const count = (k: 'all' | 'media' | 'programs') => Object.fromEntries(STEPS.map((x) => [x, shops.filter((s) => s.read[k] === x).length])) as Record<Step, number>;
    const stages = (k: 'all' | 'media' | 'programs') => Object.fromEntries(STAGES.map((x) => [x, shops.filter((s) => (k === 'all' || !s.work.skip.includes(k)) && s.work[k] === x).length])) as Record<Stage, number>;
    const week = Array.from({ length: 7 }, (_x, i) => addDaysToKey(day, i - 6)); const edge = week.map((d) => [startOfDayTz(d, ROLLOUT_TZ), startOfDayTz(addDaysToKey(d, 1), ROLLOUT_TZ)] as const);
    const mine = (id: string) => shops.filter((s) => s.row.assigneeId === id); const extra = [...new Set(events.filter((e) => isWork(e) && e.userId && !who.has(e.userId) && e.createdAt >= from && e.createdAt < to).map((e) => e.userId!))].map((id) => ({ id, name: events.find((e) => e.userId === id && e.byName)?.byName ?? 'Lumio', team: '', lead: false }));
    const phones = new Map(people.filter((p) => p.phone.length >= 8).map((p) => [p.phone, p.name])); const mails = new Map(people.filter((p) => p.email).map((p) => [p.email, p.name]));
    const isStaff = (phone: unknown, email: unknown) => phones.get(tail(phone)) ?? mails.get(String(email ?? '').toLowerCase()) ?? null;
    return {
      boss: me.boss, day, today, target, totals: { shops: shops.length, all: count('all'), media: count('media'), programs: count('programs') },
      staff: [...people, ...extra].map((p) => ({ id: p.id, name: p.name, team: p.team, lead: p.lead, ...dayOf(events, p.id, from, to), done: mine(p.id).filter((s) => s.read.all === 'done').length, finish: mine(p.id).filter((s) => s.work.all === 'finish').length, total: mine(p.id).length, work: workOf(events, p.id, from, to), week: edge.map(([a, z]) => workOf(events, p.id, a, z).jobs) })).filter((p) => p.total || p.contacted || p.missed || p.work.jobs || p.week.some(Boolean) || (!p.lead && people.length <= 12)),
      week, stages: { all: stages('all'), media: stages('media'), programs: stages('programs') }, log: this.logOf(all, from, to),
      people: people.map((p) => ({ id: p.id, name: p.name, team: p.team })), shops: shops.map((s) => this.line(s, who)), off: all.filter((s) => s.row.off).map((s) => ({ id: s.id, name: s.name })),
      todo: {
        denied: shops.filter((s) => s.read.denied).map((s) => ({ id: s.id, name: s.name, by: s.read.denied!.contact?.byName ?? null, calledAt: s.read.denied!.contact?.createdAt ?? null, at: s.read.denied!.at })),
        asks: all.filter((s) => s.row.askAt).map((s) => ({ id: s.id, name: s.name, by: s.row.askBy, phone: s.row.askPhone, email: s.row.askEmail, nowPhone: s.row.phone, nowEmail: s.row.email, staff: isStaff(s.row.askPhone, s.row.askEmail) })),
        staffContact: shops.flatMap((s) => { const n = isStaff(s.row.phone, s.row.email); return n ? [{ id: s.id, name: s.name, staff: n }] : []; }),
        stale: shops.filter((s) => s.read.since && now.getTime() - s.read.since.getTime() > STALE_DAYS * DAY).map((s) => ({ id: s.id, name: s.name, who: (s.row.assigneeId && who.get(s.row.assigneeId)) || null, days: Math.floor((now.getTime() - s.read.since!.getTime()) / DAY) })),
        stuck: shops.filter((s) => s.work.stuck).map((s) => ({ id: s.id, name: s.name, who: (s.row.assigneeId && who.get(s.row.assigneeId)) || null, step: stepOf(s.work.stuck!.step)!.title, note: s.work.stuck!.note, at: s.work.stuck!.at })),
        quiet: shops.filter((s) => s.work.all === 'doing' && s.work.steps.some((x) => x.state === 'next') && now.getTime() - quietFrom(s).getTime() > QUIET_DAYS * DAY).map((s) => ({ id: s.id, name: s.name, who: (s.row.assigneeId && who.get(s.row.assigneeId)) || null, days: Math.floor((now.getTime() - quietFrom(s).getTime()) / DAY) })),
        unassigned: shops.filter((s) => !s.row.assigneeId || !who.has(s.row.assigneeId)).length, noContact: shops.filter((s) => !s.row.phone && !s.row.email).length,
      },
      texts: events.filter((e) => e.kind === 'code' && (e.data as Row)?.via === 'sms' && e.createdAt >= month).length,
    };
  }

  /** An employee's day: their shops, and how far today's number is. */
  async mine(user: AuthenticatedUser) {
    const me = await this.me(user); const today = dayKeyTz(new Date(), ROLLOUT_TZ); const from = startOfDayTz(today, ROLLOUT_TZ); const to = startOfDayTz(addDaysToKey(today, 1), ROLLOUT_TZ);
    const [all, target] = await Promise.all([this.shopsFor(me), this.target()]); const shops = all.filter((s) => !s.row.off && (s.row.assigneeId === me.id || (!me.lead && !s.row.assigneeId)));
    const who = new Map([[me.id, me.name]]);
    return { lead: me.lead, name: me.name, today, target, day: dayOf(all.flatMap((s) => s.events), me.id, from, to), work: workOf(all.flatMap((s) => s.events), me.id, from, to), log: this.logOf(all, from, to, me.id), shops: shops.map((s) => ({ ...this.line(s, who), phone: s.callPhone, free: !s.row.assigneeId, talkedToday: s.events.some((e) => e.kind === 'contact' && e.userId === me.id && e.createdAt >= from) })) };
  }

  /** One shop: what is missing, the contact codes go to, and every step with who recorded it. */
  async one(user: AuthenticatedUser, tenantId: string) {
    const me = await this.me(user); const s = await this.shop(me, tenantId); const people = await this.people(); const r = s.read; const proof = await this.evidence(s);
    return {
      ...this.line(s, new Map(people.map((p) => [p.id, p.name]))), phone: s.callPhone, link: this.linkOf(s.row), plan: Boolean(await this.planLink(s.id)), off: Boolean(s.row.off), today: dayKeyTz(new Date(), ROLLOUT_TZ),
      owner: { phone: s.row.phone, email: s.row.email, by: s.row.contactBy, at: s.row.contactAt, ask: s.row.askAt ? { phone: s.row.askPhone, email: s.row.askEmail, by: s.row.askBy, at: s.row.askAt } : null },
      skip: s.work.skip, work: s.work.steps.map((x) => { const d = stepOf(x.key)!; const seen = d.proof && x.state !== 'lock' ? seenOf(d.proof, proof) : null; return { key: x.key, part: x.part, state: x.state, title: d.title, hint: d.hint, href: d.href, open: d.open, seen, stuck: x.stuck, done: x.done ? { at: x.done.createdAt, by: x.done.byName ?? null, mine: (me.lead || x.done.userId === me.id) && !stepStop(s.work, x.key, 'undo', '', null) } : null, note: x.note ? { text: x.note.note, at: x.note.createdAt, by: x.note.byName ?? null } : null }; }),
      picked: s.picks.map((p) => p.title), askNow: r.asks, ask: r.ask ? { media: r.ask.media, programs: r.ask.programs, dueOn: r.ask.dueOn, note: r.ask.note } : null,
      events: [...s.events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 80).map((e) => ({ id: e.id, at: e.createdAt, kind: e.kind, by: e.byName ?? null, result: e.result ?? null, media: e.media ?? null, programs: e.programs ?? null, note: e.note ?? null, dueOn: e.dueOn ?? null, items: (e.data as Row)?.items ?? null, step: stepOf((e.data as Row)?.step)?.title ?? null, item: (e.data as Row)?.item ?? null, to: (e.data as Row)?.to ?? null, void: s.events.some((x) => x.kind === 'denied' && x.refId === e.id) })),
    };
  }

  // ---- what an employee writes

  async call(user: AuthenticatedUser, tenantId: string, body: unknown) {
    const me = await this.me(user); const s = await this.shop(me, tenantId); const c = cleanCall(body, dayKeyTz(new Date(), ROLLOUT_TZ));
    if ('error' in c) throw new BadRequestException(c.error); const f = c.form;
    if (s.row.off) throw new BadRequestException('Tiệm này đang ngoài danh sách triển khai.');
    if (f.programs === 'run' && !s.sent) throw new BadRequestException('Tiệm này chưa được gửi chương trình kéo khách. Mở trang Kéo khách của tiệm và gửi trước.');
    const e = await this.add(s.id, { kind: 'contact', ...f, note: f.note || null }, me);
    if (!s.row.assigneeId && !me.boss) await this.db.rolloutShop.updateMany({ where: { tenantId: s.id, assigneeId: null }, data: { assigneeId: me.id } });
    await this.note(s.id, me, 'called', { result: f.result, media: f.media, programs: f.programs });
    const read = readShop([...s.events, e]); const mailed = read.ask?.id === e.id ? await this.mailLink(s, e) : false;
    return { ok: true, asks: read.asks, link: this.linkOf(s.row), message: read.asks.length ? this.messageOf(me.name, s) : null, mailed };
  }

  /** What the shop's own account shows right now. Read for one shop at a time, when its page is open or a step is ticked. */
  private async evidence(s: Shop): Promise<Evidence> {
    const yes = s.read.confirmed.media; const t = { tenantId: s.id, purgedAt: null };
    const [files, fresh, posts] = await Promise.all([
      this.db.autopilotAsset.count({ where: { ...t, status: { in: ['new', 'ready', 'used'] } } }) as Promise<number>, yes ? (this.db.autopilotAsset.count({ where: { ...t, status: { in: ['new', 'ready', 'used'] }, createdAt: { gt: yes } } }) as Promise<number>) : 0,
      this.db.scheduledPost.count({ where: { tenantId: s.id, status: { in: ['draft', 'scheduled'] }, scheduledAt: { gt: new Date() } } }) as Promise<number>,
    ]);
    return { files, fresh, posts, picks: s.picks.length, waiting: s.waiting };
  }

  /** rt759: a step ticked, reported stuck, noted, or un-ticked. The owner's yes opens it; what can be looked up is looked up. */
  async step(user: AuthenticatedUser, tenantId: string, body: Row) {
    const me = await this.me(user); const s = await this.shop(me, tenantId); const d = stepOf(body?.step); const act = String(body?.act ?? ''); const note = cleanNote(body?.note);
    if (!d) throw new BadRequestException('Không tìm thấy bước này.'); if (s.row.off) throw new BadRequestException('Tiệm này đang ngoài danh sách triển khai.');
    const seen = act === 'done' && d.proof ? seenOf(d.proof, await this.evidence(s)) : null; const stop = stepStop(s.work, d.key, act, note, seen); if (stop) throw new BadRequestException(stop);
    const was = s.work.steps.find((x) => x.key === d.key)!; if (act === 'undo' && !me.lead && was.done?.userId !== me.id) throw new ForbiddenException('Chỉ người đã đánh dấu hoặc quản lý mới bỏ đánh dấu được.');
    await this.add(s.id, { kind: 'step', result: act, note: note || null, data: { step: d.key, ...(seen ? { seen: seen.text } : {}) } }, me);
    if (!s.row.assigneeId && !me.lead) await this.db.rolloutShop.updateMany({ where: { tenantId: s.id, assigneeId: null }, data: { assigneeId: me.id } });
    await this.note(s.id, me, `step_${act}`, { step: d.key, seen: seen?.text ?? null }); return { ok: true };
  }
  /** A part this shop does not take (no programs at a clinic, say): its steps leave the list. The lead's to say. */
  async skip(user: AuthenticatedUser, tenantId: string, body: Row) {
    const me = await this.me(user); this.leadOnly(me); const s = await this.shop(me, tenantId); const item = body?.item === 'media' ? 'media' : body?.item === 'programs' ? 'programs' : null; const on = body?.on === true;
    if (!item) throw new BadRequestException('Chọn phần cần bỏ.'); if (s.read.confirmed[item]) throw new BadRequestException('Khách đã xác nhận phần này nên không bỏ được.');
    if (on && s.work.skip.some((x) => x !== item)) throw new BadRequestException('Tiệm không làm cả hai phần thì bấm "Bỏ khỏi danh sách triển khai".');
    await this.add(s.id, { kind: 'skip', result: on ? 'on' : 'off', data: { item } }, me); await this.note(s.id, me, on ? 'part_skipped' : 'part_back', { item }); return { ok: true };
  }

  /** The words to send with the link, by whatever app the owner uses. */
  async remind(user: AuthenticatedUser, tenantId: string) {
    const me = await this.me(user); const s = await this.shop(me, tenantId); if (!s.read.ask) throw new BadRequestException('Tiệm này không có nội dung nào đang chờ xác nhận.');
    const last = s.events.filter((e) => e.kind === 'remind').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!last || Date.now() - last.createdAt.getTime() > 60_000) await this.add(s.id, { kind: 'remind', refId: s.read.ask.id }, me);
    return { ok: true, link: this.linkOf(s.row), message: this.messageOf(me.name, s) };
  }
  private messageOf(name: string, s: Shop): string { return `Chào anh/chị, em là ${name} bên Lumio. Anh/chị vui lòng xem lại và xác nhận nội dung em đã trao đổi cho ${s.name}: ${this.linkOf(s.row)}`; }
  private linkOf(row: Row): string { return `${publicWebBase()}/confirm/${row.code}`; }
  private async planLink(tenantId: string): Promise<string | null> {
    const v: Row = (await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: PLAN_LINK_KEY } }, select: { value: true } }))?.value; return v?.secret && v?.code && tokenFresh(v.createdAt) ? `${publicWebBase()}/plan/${v.code}` : null;
  }

  /** Free, and straight to the owner: whoever "called" on paper only is found out here. Three a day at most. */
  private async mailLink(s: Shop, e: Ev): Promise<boolean> {
    if (!s.row.email || s.events.filter((x) => x.kind === 'contact' && x.result === 'talk' && x.createdAt.getTime() > Date.now() - DAY).length >= 3) return false;
    const at = new Date(e.createdAt).toLocaleString('vi-VN', { timeZone: s.timezone || 'UTC', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); const link = this.linkOf(s.row);
    const lines = [`${e.byName} (Lumio) ghi nhận đã trao đổi với anh/chị lúc ${at} về tiệm ${s.name}.`, 'Anh/chị vui lòng xem lại và xác nhận. Nếu chưa có ai liên hệ, anh/chị bấm "Chưa ai liên hệ với tôi" trên cùng trang đó.'];
    return this.mail(s.id, s.row.email, `Lumio: mời anh/chị xác nhận nội dung cho ${s.name}`, [...lines, link].join('\n\n'), `<p>${esc(lines[0])}</p><p>${esc(lines[1])}</p><p><a href="${esc(link)}">Xem và xác nhận</a></p>`);
  }
  private async mail(tenantId: string, to: string, subject: string, body: string, html: string): Promise<boolean> {
    const r = await this.notifications.sendEmailRaw({ tenantId, channel: NotificationChannel.EMAIL, recipient: to, subject, body, html, senderName: 'Lumio' } as never).catch(() => ({ success: false, provider: 'none', error: '' }));
    const ok = r.success && !(r.provider === 'mock' && process.env.NODE_ENV === 'production'); if (!ok) this.log.warn(`rollout mail ${tenantId}: ${r.error || r.provider}`); return ok;
  }

  // ---- the owner's contact: staff ask, a Super Admin decides

  async setOwner(user: AuthenticatedUser, tenantId: string, body: Row) {
    const me = await this.me(user); const s = await this.shop(me, tenantId); const typed = (v: unknown) => String(v ?? '').trim();
    const phone = typed(body?.phone) ? phoneOf(body.phone) : null; const email = typed(body?.email) ? emailOf(body.email) : null;
    if (typed(body?.phone) && !phone) throw new BadRequestException('Số điện thoại chưa đúng.');
    if (typed(body?.email) && !email) throw new BadRequestException('Email chưa đúng.');
    if (!phone && !email) throw new BadRequestException('Nhập số điện thoại hoặc email của chủ tiệm.');
    if (me.boss) { await this.putOwner(s.id, me, phone, email); return { ok: true, waits: false }; }
    await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: { askPhone: phone, askEmail: email, askBy: me.name, askAt: new Date() } });
    await this.note(s.id, me, 'owner_contact_asked'); return { ok: true, waits: true };
  }
  async decideOwner(user: AuthenticatedUser, tenantId: string, ok: unknown) {
    const me = await this.me(user); this.bossOnly(me); const s = await this.shop(me, tenantId); if (!s.row.askAt) throw new BadRequestException('Không có yêu cầu nào đang chờ.');
    if (ok === true) await this.putOwner(s.id, me, s.row.askPhone, s.row.askEmail);
    else { await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: NO_ASK }); await this.note(s.id, me, 'owner_contact_refused'); }
    return { ok: true };
  }
  private async putOwner(tenantId: string, me: Me, phone: string | null, email: string | null) {
    // a code on its way to the old number is worth nothing from here on
    await this.db.rolloutShop.update({ where: { tenantId }, data: { phone, email, contactBy: me.name, contactAt: new Date(), ...NO_ASK, ...NO_CODE } });
    await this.add(tenantId, { kind: 'owner', data: { to: [phone, email].filter(Boolean).map(mask).join(', ') } }, me); await this.note(tenantId, me, 'owner_contact_set');
  }

  // ---- the boss's own buttons

  async assign(user: AuthenticatedUser, tenantId: string, userId: unknown) {
    const me = await this.me(user); this.leadOnly(me); const s = await this.shop(me, tenantId); const to = userId ? (await this.people()).find((p) => p.id === userId) : null;
    if (userId && !to) throw new BadRequestException('Không tìm thấy nhân viên này.');
    await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: { assigneeId: to?.id ?? null } });
    await this.add(s.id, { kind: 'assigned', data: { to: to?.name ?? null } }, me);
    // handed to somebody else by a Super Admin: the report nobody could back up is dealt with. By anybody else it stays on the list
    if (me.boss && s.read.denied) await this.add(s.id, { kind: 'settled' }, me);
    await this.note(s.id, me, 'assigned', { to: to?.id ?? null }); return { ok: true };
  }
  /** Shops nobody has, shared among the people ticked (all of them when nobody was named). */
  async spreadAll(user: AuthenticatedUser, only?: unknown) {
    const me = await this.me(user); this.leadOnly(me); const [shops, team] = await Promise.all([this.shopsFor(me), this.people()]); const known = new Set(team.map((p) => p.id));
    const people = Array.isArray(only) ? team.filter((p) => only.includes(p.id)) : team; if (!people.length) throw new BadRequestException(team.length ? 'Chọn ít nhất một nhân viên.' : 'Chưa có nhân viên nào có quyền marketing.');
    const open = shops.filter((s) => !s.row.off && !known.has(s.row.assigneeId)); const plan = spread(open.map((s) => ({ id: s.id, team: s.team })), people.map((p) => ({ id: p.id, team: p.team, has: shops.filter((s) => !s.row.off && s.row.assigneeId === p.id).length })));
    for (const p of people) { const ids = [...plan].filter(([, u]) => u === p.id).map(([t]) => t); if (ids.length) await this.db.rolloutShop.updateMany({ where: { tenantId: { in: ids } }, data: { assigneeId: p.id } }); }
    await this.audit.log({ tenantId: null, userId: me.id, action: 'rollout.spread', resourceType: 'rollout_shop', metadata: { shops: plan.size, people: people.map((p) => p.id) } }).catch(() => undefined); return { ok: true, shops: plan.size };
  }
  async settle(user: AuthenticatedUser, tenantId: string) {
    const me = await this.me(user); this.bossOnly(me); const s = await this.shop(me, tenantId); if (!s.read.denied) return { ok: true };
    await this.add(s.id, { kind: 'settled' }, me); await this.note(s.id, me, 'settled'); return { ok: true };
  }
  async setOff(user: AuthenticatedUser, tenantId: string, off: unknown) {
    const me = await this.me(user); this.leadOnly(me); const s = await this.shop(me, tenantId);
    await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: { off: off === true } }); await this.note(s.id, me, off === true ? 'taken_off' : 'put_back'); return { ok: true };
  }
  async setTarget(user: AuthenticatedUser, n: unknown) {
    const me = await this.me(user); this.bossOnly(me); const v = Math.round(Number(n)); if (!(v >= 1 && v <= 99)) throw new BadRequestException('Chỉ tiêu từ 1 đến 99 tiệm một ngày.');
    await this.db.platformConfig.upsert({ where: { key: TARGET_KEY }, create: { key: TARGET_KEY, value: String(v) }, update: { value: String(v) } });
    await this.audit.log({ tenantId: null, userId: me.id, action: 'rollout.target', metadata: { target: v } }).catch(() => undefined); return { ok: true, target: v };
  }

  // ---- the owner, on the link (no login: the link names exactly one shop, the code proves who it is)

  private async byCode(code: string): Promise<Shop> {
    const c = String(code ?? ''); const row: Row = /^[\w-]{16}$/.test(c) ? await this.db.rolloutShop.findUnique({ where: { code: c }, select: { tenantId: true } }) : null;
    const s = row ? (await this.shopsFor({ id: '', name: '', boss: true, lead: true, team: null }, row.tenantId))[0] : null;
    if (!s || s.row.off) throw new NotFoundException('Link không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio để nhận link mới.'); return s;
  }
  /** Where a code can go. Vietnam has no registered template for it: email there. */
  private ways(s: Shop): { sms: string | null; email: string | null } {
    const e164 = s.row.phone ? toE164(s.row.phone, dialCodeForTimezone(s.timezone)) : null; return { sms: e164 && /^\+(1|61)\d+$/.test(e164) ? e164 : null, email: s.row.email ?? null };
  }
  private asked(s: Shop): { items: ('media' | 'programs')[]; choose: boolean } {
    const choose = s.read.asks.includes('programs') && !s.picks.length; return { items: s.read.asks.filter((i) => i !== 'programs' || s.picks.length > 0), choose };
  }

  async view(code: string) {
    const s = await this.byCode(code); const a = s.read.ask; const { items, choose } = this.asked(s);
    const done = Object.values(s.read.confirmed).map((d) => d!.getTime()); if (!a) return { shop: s.name, state: done.length ? 'done' : 'none', at: done.length ? new Date(Math.max(...done)) : null };
    if (!s.read.opened) await this.add(s.id, { kind: 'opened', refId: a.id });
    const w = this.ways(s);
    return {
      shop: s.name, state: 'ask', by: a.byName, at: a.createdAt, timezone: s.timezone, note: a.note ?? '', rev: revOf(a, items, s.picks), items, choose,
      media: s.read.asks.includes('media') ? { dueOn: [...s.events].filter((e) => e.media === 'send').sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0]?.dueOn ?? null, ...s.lib } : null,
      programs: s.read.asks.includes('programs') ? s.picks.map((p) => p.title) : null, plan: await this.planLink(s.id), to: { sms: w.sms && mask(w.sms), email: w.email && mask(w.email) },
    };
  }

  async sendCode(code: string, body: Row, ip?: string) {
    const s = await this.byCode(code); const { items } = this.asked(s); const a = s.read.ask;
    if (!a || !items.length) throw new BadRequestException('Hiện không có nội dung nào cần xác nhận.');
    const rev = revOf(a, items, s.picks); if (body?.rev !== rev) throw new ConflictException('Nội dung vừa được cập nhật. Anh/chị vui lòng tải lại trang và xem lại.');
    const ago = (ms: number) => s.events.filter((e) => e.kind === 'code' && e.createdAt.getTime() > Date.now() - ms).length; const late = (m: string) => new HttpException(m, HttpStatus.TOO_MANY_REQUESTS);
    if (ago(CODE_GAP_MS)) throw late('Mã vừa được gửi. Anh/chị vui lòng đợi một chút rồi thử lại.');
    if (ago(3_600_000) >= CODES_HOUR || ago(DAY) >= CODES_DAY) throw late('Tiệm đã yêu cầu nhiều mã. Anh/chị vui lòng thử lại sau.');
    const w = this.ways(s); let via: 'sms' | 'email' | null = body?.via === 'email' && w.email ? 'email' : w.sms ? 'sms' : w.email ? 'email' : null;
    if (!via) throw new BadRequestException('Lumio chưa có số điện thoại hoặc email của chủ tiệm. Anh/chị vui lòng nhắn đội Lumio.');
    const six = newCode(); const live = { codeHash: hashCode(signingSecret(), s.id, CODE_FOR, six), codeRev: rev, codeExpires: new Date(Date.now() + CODE_TTL_MS), codeTries: 0 };
    await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: { ...live, codeVia: via } });
    // written before it is sent: a code that could not be delivered still counts against the limits
    const e = await this.add(s.id, { kind: 'code', refId: a.id, data: { via, to: mask(via === 'sms' ? w.sms! : w.email!) } });
    let ok = via === 'sms' ? (await this.text(s, w.sms!, codeText(six))) : await this.mailCode(s, w.email!, six);
    if (!ok && via === 'sms' && w.email) { via = 'email'; ok = await this.mailCode(s, w.email, six); await this.db.rolloutEvent.update({ where: { id: e.id }, data: { data: { via, to: mask(w.email) } } }); await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: { codeVia: via } }); }
    await this.note(s.id, null, ok ? 'code_sent' : 'code_failed', { via }, ip);
    if (!ok) { await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: NO_CODE }); throw new BadRequestException('Chưa gửi được mã. Anh/chị vui lòng thử lại hoặc nhắn đội Lumio.'); }
    return { ok: true, via, to: mask(via === 'sms' ? w.sms! : w.email!) };
  }
  private async text(s: Shop, to: string, body: string): Promise<boolean> {
    const n = await this.settings.getNotificationSettings(s.id).catch(() => null); const r = await this.notifications.sendLumioSms({ tenantId: s.id, recipient: to, body, twilio: n?.twilio as never });
    if (!r.success) this.log.warn(`rollout code ${s.id}: ${r.error}`); return r.success;
  }
  private mailCode(s: Shop, to: string, six: string): Promise<boolean> {
    const l = [`Mã xác nhận cho ${s.name}: ${six}`, 'Mã dùng trong 10 phút. Anh/chị chỉ nhập khi nội dung trên trang đã đúng. Không đưa mã này cho ai, kể cả nhân viên Lumio.'];
    return this.mail(s.id, to, `Lumio: mã xác nhận ${six}`, l.join('\n\n'), `<p>${esc(l[0]).replace(six, `<b style="font-size:22px;letter-spacing:4px">${six}</b>`)}</p><p>${esc(l[1])}</p>`);
  }

  async confirm(code: string, body: Row, ip?: string) {
    const s = await this.byCode(code); const { items } = this.asked(s); const a = s.read.ask; if (!a || !items.length) throw new BadRequestException('Hiện không có nội dung nào cần xác nhận.');
    const rev = revOf(a, items, s.picks); if (body?.rev !== rev) throw new ConflictException('Nội dung vừa được cập nhật. Anh/chị vui lòng tải lại trang và xem lại.');
    const six = String(body?.code ?? '').replace(/\D/g, ''); if (six.length !== 6) throw new BadRequestException('Nhập đủ 6 số của mã.');
    // the try is spent first, in one statement: two guesses at once are two guesses
    const spent = await this.db.rolloutShop.updateMany({ where: { tenantId: s.id, codeHash: { not: null }, codeTries: { lt: CODE_MAX_TRIES }, codeExpires: { gt: new Date() } }, data: { codeTries: { increment: 1 } } });
    if (!spent.count) throw new BadRequestException('Mã đã hết hạn hoặc nhập sai quá nhiều lần. Anh/chị vui lòng gửi mã mới.');
    const hit = await this.db.rolloutShop.updateMany({ where: { tenantId: s.id, codeHash: hashCode(signingSecret(), s.id, CODE_FOR, six), codeRev: rev }, data: NO_CODE });
    if (!hit.count) throw new BadRequestException('Mã chưa đúng. Anh/chị vui lòng kiểm tra lại.');
    const via = s.row.codeVia === 'sms' ? 'sms' : 'email'; const w = this.ways(s); const to = mask((via === 'sms' ? w.sms : w.email) ?? '');
    const e = await this.add(s.id, { kind: 'confirm', refId: a.id, note: a.note ?? null, data: { items, via, to, ...(items.includes('programs') ? { picks: s.picks } : {}) } });
    await this.note(s.id, null, 'confirmed', { items, via, to, contact: a.id }, ip); return { ok: true, at: e.createdAt };
  }

  /** "Tôi muốn sửa lại" and "Chưa ai liên hệ với tôi": no code — neither can close a shop. */
  async change(code: string, body: Row, ip?: string) {
    const s = await this.byCode(code); const note = cleanNote(body?.note); if (!s.read.ask) throw new BadRequestException('Hiện không có nội dung nào cần xác nhận.'); if (!note) throw new BadRequestException('Anh/chị ghi giúp phần muốn sửa.');
    await this.add(s.id, { kind: 'change', refId: s.read.ask.id, note }); await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: NO_CODE }); await this.note(s.id, null, 'change_asked', {}, ip); return { ok: true };
  }
  async deny(code: string, ip?: string) {
    const s = await this.byCode(code); if (!s.read.ask) throw new BadRequestException('Hiện không có nội dung nào cần xác nhận.');
    await this.add(s.id, { kind: 'denied', refId: s.read.ask.id }); await this.db.rolloutShop.update({ where: { tenantId: s.id }, data: NO_CODE }); await this.note(s.id, null, 'denied', { contact: s.read.ask.id, staff: s.read.ask.userId }, ip); return { ok: true };
  }
}

/** Quiet since the last thing done for the shop, or since the owner's yes when that came later. */
const quietFrom = (s: Shop): Date => new Date(Math.max(s.work.last?.createdAt.getTime() ?? 0, ...Object.values(s.read.confirmed).map((d) => d!.getTime())));
const NO_ASK = { askPhone: null, askEmail: null, askBy: null, askAt: null };
const NO_CODE = { codeHash: null, codeRev: null, codeVia: null, codeExpires: null, codeTries: 0 };
const nameOf = (u: Row): string => String(u?.firstName ?? '').trim().slice(0, 40) || String(u?.email ?? 'Lumio').split('@')[0].slice(0, 40);
const mask = (v: string): string => maskContact(parseContact(v));
function phoneOf(v: unknown): string | null { const c = parseContact(String(v ?? '').includes('@') ? '' : v); return c?.kind === 'phone' ? String(v).trim().slice(0, 30) : null; }
function emailOf(v: unknown): string | null { const c = parseContact(v); return c?.kind === 'email' ? c.value : null; }
