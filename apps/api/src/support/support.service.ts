import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PLAN_SHEET_KEY, daysWaiting } from '../content/plan-sheet';
import { AUTOPILOT_KEY } from '../content/autopilot';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TenantStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { hashSecret } from '../auth/password.util';
import { JwtPayload } from '../auth/strategies/jwt.strategy';
import { capsFor, cleanCaps, levelOf, type SupportLevel } from './support-scope';
import { WORK_NEXT_KEY, isWorkNext, workNextOf } from './work-next';
import { crewJobs, splitCrew, groupByKind, crewCounts, type WeekRowLike, type CrewHold } from '../content/crew-board';
import { SHOP } from '../content/client-view';
import { cleanTeam, groupSalons, teamSummaries, isNewSalon } from './support-teams';
import { OPS_STAGE_KEY, isOpsStage, opsStageOf } from './ops-stage';
import { SERVICE_PACKAGE_KEY, SERVICE_PACKAGES, servicePackageOf, setServicePackage } from './service-package';
import { SERVICE_TERM_KEY, serviceTermOf, setServiceTerm, markRenewal } from './service-term';
import { kindOf, linkFor, titleFor, type NoticeKind } from './team-notices';
import { connectionsByTenant, sharedConnections } from './connections-audit';
import { PAID_CHANNELS, monthWindows, salonPulse, type SalonPulse } from './salon-pulse';
import { bookingReady, type BookingReady } from './booking-ready';
import { PLATFORM_OF, bookingChannel } from '../common/booking-channel';
import { addNote, deleteNote, listNotes, summariesFor, updateNote } from './agency-notes';

/** One row of the team's bell. `link` is relative to the salon session. */
export interface TeamNotice {
  id: string;
  kind: NoticeKind;
  tenantId: string;
  salon: string;
  slug: string;
  title: string;
  when: Date | null;
  held: boolean;
  preview: string;
  who: string | null;
  unread: number;
  at: Date;
  assigneeName: string | null;
  link: string;
}

/**
 * Lumio SUPPORT staff: one login that can set up ANY salon — without being a
 * platform admin and without punching holes in tenant isolation.
 *
 * The trick: a SUPPORT account by itself can read no salon data at all. To
 * work, it "enters" ONE salon and receives a short-lived token whose role and
 * tenantId are exactly those of a normal SALON_ADMIN. Every existing guard,
 * scope check and audit path then behaves as if a salon admin were acting —
 * except the userId stays the employee's (so audit names the real person) and
 * a supportSession flag unlocks the platform-managed setup screens.
 */

// The generated Prisma client in this sandbox may predate the SUPPORT enum
// value; the runtime value is just a string, and the migration adds it to the
// DB type. Keep one cast, here.
export const SUPPORT_ROLE = 'SUPPORT' as UserRole;

/** Long enough for a working day at one salon, short enough to expire by itself. */
const SESSION_HOURS = 8;

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  // ---- For the setup staff -------------------------------------------------

  /**
   * The salon list a SUPPORT user may pick from. Deliberately thin: name, slug
   * and status only — no revenue, no counts, no settings. Everything else
   * requires entering the salon (which is audited).
   */
  async listTenants() {
    // A deleted salon is soft-deleted (kept for its records) and is not a
    // place anyone sets up any more; it stays out of this list.
    // Likewise a cancelled one: it is reactivated from Super Admin, not set
    // up from here, and three hundred live salons do not need it in the way.
    const rows = await this.prisma.tenant.findMany({
      where: { deletedAt: null, status: { not: TenantStatus.CANCELLED } },
      select: { id: true, name: true, slug: true, status: true, createdAt: true, supportTeam: true, market: true, businessType: true } as never,
      orderBy: { name: 'asc' },
      take: 2000,
    }) as unknown as { id: string; name: string; slug: string; status: string; createdAt: Date; supportTeam: string | null; market?: string | null; businessType?: string | null }[];
    // The team's own label for each salon, read in one query for the whole
    // list. A failure here must not empty the list: every salon then simply
    // shows the label its access status implies. See ./ops-stage.
    const stored = await this.prisma.setting.findMany({
      where: { key: { in: [OPS_STAGE_KEY, WORK_NEXT_KEY, SERVICE_PACKAGE_KEY, SERVICE_TERM_KEY] }, tenantId: { in: rows.map((r) => r.id) } },
      select: { tenantId: true, key: true, value: true },
    }).catch(() => [] as { tenantId: string; key: string; value: unknown }[]);
    const byTenant = new Map(stored.filter((x) => x.key === OPS_STAGE_KEY).map((x) => [x.tenantId, x.value]));
    const nextBy = new Map(stored.filter((x) => x.key === WORK_NEXT_KEY).map((x) => [x.tenantId, x.value]));
    const pkgBy = new Map(stored.filter((x) => x.key === SERVICE_PACKAGE_KEY).map((x) => [x.tenantId, x.value]));
    const termBy = new Map(stored.filter((x) => x.key === SERVICE_TERM_KEY).map((x) => [x.tenantId, x.value]));
    // Posts a salon has asked to change and nobody has answered: the one
    // number that says "this shop is waiting on us". Grouped in one query.
    const held = await (this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<{ tenantId: string; _count: { _all: number } }[]> }>).scheduledPost
      ?.groupBy({ by: ['tenantId'], where: { tenantId: { in: rows.map((r) => r.id) }, status: 'scheduled', heldAt: { not: null } }, _count: { _all: true } })
      .catch(() => [] as { tenantId: string; _count: { _all: number } }[]) ?? [];
    const heldBy = new Map(held.map((h) => [h.tenantId, h._count._all]));
    // Posts on the calendar the shop has not said yes to yet — the other
    // waiting number, this time on the shop's side. Same shape, one query.
    const pending = await (this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<{ tenantId: string; _count: { _all: number } }[]> }>).scheduledPost
      ?.groupBy({ by: ['tenantId'], where: { tenantId: { in: rows.map((r) => r.id) }, status: 'scheduled', heldAt: null, approvedAt: null }, _count: { _all: true } })
      .catch(() => [] as { tenantId: string; _count: { _all: number } }[]) ?? [];
    const pendingBy = new Map(pending.map((h) => [h.tenantId, h._count._all]));
    // Posts the shop has SIGNED OFF and that are still to go out — the good
    // news the team can stop chasing. With the newest sign-off time, so the
    // list can say "2 giờ" the way it does for comments.
    const approved = await (this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<{ tenantId: string; _count: { _all: number }; _max?: { approvedAt?: Date | null } }[]> }>).scheduledPost
      ?.groupBy({ by: ['tenantId'], where: { tenantId: { in: rows.map((r) => r.id) }, status: 'scheduled', heldAt: null, approvedAt: { not: null } }, _count: { _all: true }, _max: { approvedAt: true } })
      .catch(() => [] as { tenantId: string; _count: { _all: number }; _max?: { approvedAt?: Date | null } }[]) ?? [];
    const approvedBy = new Map(approved.map((h) => [h.tenantId, { n: h._count._all, at: h._max?.approvedAt ?? null }]));
    // Which Page, Google location, TikTok account and mailbox each salon
    // holds — side by side, so an account under the wrong salon shows. Two
    // queries for the whole list; a failure leaves the column blank.
    const ids = rows.map((r) => r.id);
    const [pages, conn] = await Promise.all([
      this.prisma.messengerPage.findMany({ where: { tenantId: { in: ids } }, select: { tenantId: true, pageName: true, pageId: true, igUsername: true } }).catch(() => []),
      this.prisma.setting.findMany({ where: { tenantId: { in: ids }, key: { in: ['googleReviews', 'tiktok', 'notifications', 'messenger_health'] } }, select: { tenantId: true, key: true, value: true } }).catch(() => []),
    ]);
    const connections = connectionsByTenant({ pages, settings: conn });
    // The Messenger/Instagram auto-reply switch per salon: on | off | none (no
    // Page). The panel's bot switch only shows when this is known — without it
    // a salon whose bot was off looked exactly like one whose bot was answering.
    const botRows = await Promise.resolve()
      .then(() => this.prisma.messengerConnection.findMany({ where: { tenantId: { in: ids } }, select: { tenantId: true, enabled: true } }))
      .catch(() => [] as { tenantId: string; enabled: boolean }[]);
    const botBy = new Map(botRows.map((b) => [b.tenantId, b.enabled ? 'on' as const : 'off' as const]));
    const shared = sharedConnections(connections);
    const sharedBy = new Map<string, string[]>();
    for (const sh of shared) for (const id of sh.tenantIds) sharedBy.set(id, [...(sharedBy.get(id) ?? []), sh.kind]);
    // Bookings this month, the growth verdict and the ads status — for the
    // whole list in a handful of tenant-grouped queries. See ./salon-pulse.
    const pulseBy = await this.pulseByTenant(rows.map((r) => ({ id: r.id, createdAt: r.createdAt })));
    // The team's open notes on each salon — the strip under the name. See ./agency-notes.
    const notesBy = await summariesFor(this.prisma as never, ids);
    // rt358: can a customer book this salon at all? Three grouped queries. See ./booking-ready.
    const readyBy = await this.readyByTenant(rows);
    // rt644: does each shop's library cover its plan? The coming plan days with no post yet, what stands ready in the
    // library, and whether a Drive folder is connected — three grouped reads for the whole list. A shop whose plan is
    // waiting on pictures it never sent is the commonest reason nothing goes out for it.
    const today = new Date().toISOString().slice(0, 10); const nextMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)).toISOString().slice(0, 7);
    const [sheetRows, apRows, readyRows] = await Promise.all([
      this.prisma.setting.findMany({ where: { tenantId: { in: ids }, key: { in: [`${PLAN_SHEET_KEY}:${today.slice(0, 7)}`, `${PLAN_SHEET_KEY}:${nextMonth}`] } }, select: { tenantId: true, value: true } }).catch(() => [] as { tenantId: string; value: unknown }[]),
      this.prisma.setting.findMany({ where: { tenantId: { in: ids }, key: AUTOPILOT_KEY }, select: { tenantId: true, value: true } }).catch(() => [] as { tenantId: string; value: unknown }[]),
      Promise.resolve().then(() => (this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<{ tenantId: string; _count: { _all: number } }[]> }>).autopilotAsset
        .groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, status: 'ready', purgedAt: null }, _count: { _all: true } })).catch(() => [] as { tenantId: string; _count: { _all: number } }[]),
    ]);
    // rt672: when did each shop last send anything, and how much in the last two weeks — two grouped reads for the list
    const since = new Date(Date.now() - 14 * 86_400_000);
    const asset = (this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<{ tenantId: string; _count?: { _all: number }; _max?: { createdAt: Date | null } }[]> }>).autopilotAsset;
    const [lastRows, recentRows] = await Promise.all([
      Promise.resolve().then(() => asset.groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, purgedAt: null }, _max: { createdAt: true } })).catch(() => []),
      Promise.resolve().then(() => asset.groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, purgedAt: null, createdAt: { gte: since } }, _count: { _all: true } })).catch(() => []),
    ]);
    const lastBy = new Map(lastRows.map((x) => [x.tenantId, x._max?.createdAt ? new Date(x._max.createdAt).toISOString() : null]));
    const recentBy = new Map(recentRows.map((x) => [x.tenantId, x._count?._all ?? 0]));
    const sheetsBy = new Map<string, unknown[]>(); for (const x of sheetRows) sheetsBy.set(x.tenantId, [...(sheetsBy.get(x.tenantId) ?? []), x.value]);
    const driveBy = new Map(apRows.map((x) => [x.tenantId, Boolean(String((x.value as { driveFolder?: unknown } | null)?.driveFolder ?? '').trim())]));
    const libReadyBy = new Map(readyRows.map((x) => [x.tenantId, x._count._all]));
    return rows.map(({ businessType: _bt, ...r }) => ({
      ...r,
      library: { waiting: daysWaiting(sheetsBy.get(r.id) ?? [], today), ready: libReadyBy.get(r.id) ?? 0, drive: driveBy.get(r.id) ?? false, lastSent: lastBy.get(r.id) ?? null, sent14: recentBy.get(r.id) ?? 0 },
      bookingReady: readyBy.get(r.id) ?? null,
      notes: notesBy.get(r.id) ?? null,
      bot: botBy.get(r.id) ?? 'none',
      pulse: pulseBy.get(r.id) ?? null,
      opsStage: opsStageOf(byTenant.get(r.id), r.status),
      workNext: workNextOf(nextBy.get(r.id)),
      servicePackage: servicePackageOf(pkgBy.get(r.id)),
      // How long Lumio's service runs, and the renewal mark of this cycle. A label: it locks nothing.
      serviceTerm: serviceTermOf(termBy.get(r.id)),
      heldPosts: heldBy.get(r.id) ?? 0,
      awaitingApproval: pendingBy.get(r.id) ?? 0,
      approvedPosts: approvedBy.get(r.id)?.n ?? 0,
      lastApprovedAt: approvedBy.get(r.id)?.at ?? null,
      // The location id is for the comparison above only; it never leaves the server.
      connections: (() => { const c = connections.get(r.id); if (!c) return null; const { googleLocation: _loc, ...shown } = c; void _loc; return shown; })(),
      // Kinds of account this salon shares with another salon (google | tiktok | mail).
      sharedWith: sharedBy.get(r.id) ?? [],
    }));
  }

  /** rt358: the booking page's own counts for every salon on the list (services online, 0-minute ones, staff taking appointments). */
  private async readyByTenant(rows: { id: string; businessType?: string | null }[]): Promise<Map<string, BookingReady>> {
    const out = new Map<string, BookingReady>();
    if (!rows.length) return out;
    const ids = rows.map((r) => r.id);
    type Grouped = { tenantId: string; _count: { _all: number } }[];
    const db = this.prisma as unknown as Record<string, { groupBy: (a: unknown) => Promise<Grouped> }>;
    const g = (model: string, where: Record<string, unknown>) => Promise.resolve()
      .then(() => db[model].groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, ...where }, _count: { _all: true } }))
      .then((x) => new Map(x.map((y) => [y.tenantId, y._count._all])))
      .catch(() => null);
    const [svc, zero, staff] = await Promise.all([
      g('service', { isActive: true, walkInOnly: false }),
      g('service', { isActive: true, walkInOnly: false, durationMinutes: { lte: 0 } }),
      g('staffMember', { isActive: true, takesAppointments: true }),
    ]);
    // A failed query leaves the chip off rather than calling every salon broken.
    if (!svc || !zero || !staff) return out;
    for (const r of rows) {
      out.set(r.id, bookingReady({ services: svc.get(r.id) ?? 0, zeroMinutes: zero.get(r.id) ?? 0, staff: staff.get(r.id) ?? 0 }, r.businessType === 'RESTAURANT'));
    }
    return out;
  }

  /**
   * The pulse of every salon on the list, read in tenant-grouped queries so
   * three hundred salons cost the same as one. Every query is bounded to the
   * ids passed in; a salon outside that set contributes nothing, and a
   * failing query leaves the pulse null rather than emptying the list.
   */
  private async pulseByTenant(tenants: { id: string; createdAt: Date }[], now = new Date()): Promise<Map<string, SalonPulse>> {
    const out = new Map<string, SalonPulse>();
    if (!tenants.length) return out;
    const ids = tenants.map((t) => t.id);
    const w = monthWindows(now);
    type Grouped = { tenantId: string; _count: { _all: number } }[];
    const appt = (this.prisma as unknown as { appointment: { groupBy: (a: unknown) => Promise<Grouped>; findMany: (a: unknown) => Promise<unknown[]> } }).appointment;
    // The same rule as the salon's own calendar ("8 hẹn trong tháng"): every
    // booking that was made counts, cancelled ones do not. A no-show is still
    // a booking the marketing produced — the shop lost it, the demand was real
    // — and the list must show the number the calendar shows, or nobody
    // trusts either.
    const live = { not: 'CANCELLED' };
    const count = (start: Date, end: Date) => appt
      .groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, status: live, startTime: { gte: start, lt: end } }, _count: { _all: true } })
      .then((g) => new Map(g.map((x) => [x.tenantId, x._count._all])))
      .catch(() => new Map<string, number>());
    const spend = (this.prisma as unknown as { marketingSpend: { findMany: (a: unknown) => Promise<{ tenantId: string; amountCents: number }[]>; groupBy: (a: unknown) => Promise<{ tenantId: string; _max: { periodMonth: string | null } }[]> } }).marketingSpend;
    const [sameSpan, series, thisSpend, lastSpend, adsRows] = await Promise.all([
      count(w.lastStart, w.lastSameEnd),
      Promise.all(w.series.map((m) => count(m.start, m.end))),
      // Paid spend recorded for this month, per salon.
      spend.findMany({ where: { tenantId: { in: ids }, periodMonth: w.key, channel: { in: PAID_CHANNELS }, amountCents: { gt: 0 } }, select: { tenantId: true, amountCents: true } })
        .catch(() => [] as { tenantId: string; amountCents: number }[]),
      // The most recent month that had paid spend at all — "chạy ads đến T8".
      spend.groupBy({ by: ['tenantId'], where: { tenantId: { in: ids }, channel: { in: PAID_CHANNELS }, amountCents: { gt: 0 } }, _max: { periodMonth: true } })
        .catch(() => [] as { tenantId: string; _max: { periodMonth: string | null } }[]),
      // This month's bookings with their attribution, to count the ones that
      // came through a channel an ad can buy. Bounded; a salon with more than
      // this many bookings a month is doing fine without the figure.
      appt.findMany({
        where: { tenantId: { in: ids }, status: live, startTime: { gte: w.thisStart, lt: w.now } },
        select: { tenantId: true, source: true, utmSource: true, attrReferrer: true, attrLandingUrl: true },
        take: 50000,
      }).catch(() => [] as unknown[]) as Promise<{ tenantId: string; source?: string | null; utmSource?: string | null; attrReferrer?: string | null; attrLandingUrl?: string | null }[]>,
    ]);
    const spendBy = new Map<string, number>();
    for (const r of thisSpend) spendBy.set(r.tenantId, (spendBy.get(r.tenantId) ?? 0) + (r.amountCents ?? 0));
    const lastSpendBy = new Map(lastSpend.map((r) => [r.tenantId, r._max?.periodMonth ?? null]));
    const adsBy = new Map<string, number>();
    for (const a of adsRows) {
      const p = PLATFORM_OF[bookingChannel(a)];
      if (p === 'google' || p === 'meta' || p === 'zalo') adsBy.set(a.tenantId, (adsBy.get(a.tenantId) ?? 0) + 1);
    }
    const thisMonth = series[series.length - 1] ?? new Map<string, number>();
    for (const t of tenants) {
      out.set(t.id, salonPulse({
        month: thisMonth.get(t.id) ?? 0,
        lastSameSpan: sameSpan.get(t.id) ?? 0,
        series: series.map((m) => m.get(t.id) ?? 0),
        createdAt: t.createdAt,
        now,
        spendCents: spendBy.get(t.id) ?? 0,
        adsBookings: adsBy.get(t.id) ?? 0,
        lastSpendMonth: lastSpendBy.get(t.id) ?? null,
      }));
    }
    return out;
  }

  /**
   * Set where a salon is in the team's work. Any support account.
   *
   * Deliberately NOT Tenant.status: this label locks nobody out and touches no
   * bill, which is exactly why the whole team may change it. See ./ops-stage.
   * Audited all the same, so "who marked this shop stopped" has an answer.
   */
  /**
   * Hand a salon to the next department — picked by hand on the agency list
   * by whoever just finished their part. Any support account. See ./work-next.
   */
  async setTenantNext(user: AuthenticatedUser, tenantId: string, next: unknown) {
    if (!isWorkNext(next)) throw new BadRequestException('next phải là content | design | review | schedule | done');
    const tenant = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } })
      .catch(() => null);
    if (!tenant) throw new NotFoundException('Salon not found');
    const value = { next, at: new Date().toISOString(), by: user.email ?? null };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: WORK_NEXT_KEY } },
      create: { tenantId, key: WORK_NEXT_KEY, value: value as never },
      update: { value: value as never },
    });
    await this.prisma.auditLog.create({
      data: { tenantId, userId: user.userId ?? null, action: 'support.work_next_set', resourceType: 'tenant', resourceId: tenantId, metadata: { next, by: user.email ?? null } as never } as never,
    }).catch(() => undefined);
    return { ok: true, workNext: next };
  }

  /** The package catalog the agency list labels salons with. */
  servicePackages() {
    return SERVICE_PACKAGES;
  }

  /**
   * Record which Lumio service package a salon is on. Any support account, like
   * the stage: it is a care-priority label, not a bill. Audited, so "who moved
   * this shop to Scale" has an answer. See ./service-package.
   */
  async setTenantPackage(user: AuthenticatedUser, tenantId: string, pkg: unknown) {
    return setServicePackage(this.prisma as never, user, tenantId, pkg);
  }

  /**
   * A salon's service term (start / end / months / alert days), or {clear: true}.
   * Any support account, like the package. Audited. See ./service-term.
   */
  async setTenantTerm(user: AuthenticatedUser, tenantId: string, dto: Record<string, unknown> | null | undefined) {
    return setServiceTerm(this.prisma as never, user, tenantId, dto);
  }

  /** Told the renewals people / undo / renewed by N months. Audited. See ./service-term. */
  async setTenantRenewal(user: AuthenticatedUser, tenantId: string, dto: Record<string, unknown> | null | undefined) {
    return markRenewal(this.prisma as never, user, tenantId, dto);
  }

  // ---- The team's notes on a salon (internal; see ./agency-notes) ----------

  listNotes(user: AuthenticatedUser, tenantId: string) {
    return listNotes(this.prisma as never, user, tenantId);
  }

  addNote(user: AuthenticatedUser, tenantId: string, dto: Record<string, unknown> | null | undefined) {
    return addNote(this.prisma as never, user, tenantId, dto);
  }

  updateNote(user: AuthenticatedUser, tenantId: string, noteId: string, dto: Record<string, unknown> | null | undefined) {
    return updateNote(this.prisma as never, user, tenantId, noteId, dto);
  }

  deleteNote(user: AuthenticatedUser, tenantId: string, noteId: string) {
    return deleteNote(this.prisma as never, user, tenantId, noteId);
  }

  async setTenantStage(user: AuthenticatedUser, tenantId: string, stage: unknown) {
    if (!isOpsStage(stage)) throw new BadRequestException('stage phải là setup | running | paused | stopped');
    const tenant = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } })
      .catch(() => null);
    if (!tenant) throw new NotFoundException('Salon not found');
    const value = { stage, at: new Date().toISOString(), by: user.email ?? null };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: OPS_STAGE_KEY } },
      create: { tenantId, key: OPS_STAGE_KEY, value: value as never },
      update: { value: value as never },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId, userId: user.userId ?? null,
        action: 'support.ops_stage_set',
        resourceType: 'tenant', resourceId: tenantId,
        metadata: { stage, by: user.email ?? null } as never,
      },
    }).catch(() => undefined);
    return { ok: true, opsStage: stage };
  }

  /**
   * The salon list a support employee actually reads: their own team's open,
   * the unowned ones open under them, everyone else's folded to a line.
   * See ./support-teams for why the default matters more than the grouping.
   */
  async board(user: AuthenticatedUser) {
    const [salons, staff, me] = await Promise.all([
      this.listTenants() as Promise<{ id: string; name: string; createdAt?: Date | null; supportTeam?: string | null }[]>,
      this.prisma.user.findMany({
        where: { role: SUPPORT_ROLE, isActive: true },
        select: { email: true, firstName: true, supportTeam: true } as never,
        take: 200,
      }).catch(() => []) as Promise<{ email?: string | null; firstName?: string | null; supportTeam?: string | null }[]>,
      user.userId
        ? this.prisma.user.findUnique({ where: { id: user.userId }, select: { supportTeam: true, supportLevel: true } as never })
          .catch(() => null) as Promise<{ supportTeam?: string | null; supportLevel?: string | null } | null>
        : Promise.resolve(null),
    ]);
    const myTeam = cleanTeam(me?.supportTeam) || null;
    // Whether each salon's Facebook/Instagram is answered by the AI, read once
    // for the whole list: 'on' / 'off' (connected for posting only) / 'none'
    // (no Page at all). The board offers the switch so a salon sold posting
    // without the bot can be set that way in one click, not by entering it.
    const conns = await this.prisma.messengerConnection.findMany({
      select: { tenantId: true, enabled: true, pageId: true } as never,
    }).catch(() => []) as { tenantId: string; enabled: boolean; pageId: string | null }[];
    const botOf = new Map(conns.map((c) => [c.tenantId, botStateOf(c)]));
    // Marked here, not in the grouping, so "how new is new" is decided once
    // and the screen only has to read the flag. See ./support-teams.
    const now = Date.now();
    const marked = salons.map((s) => ({ ...s, isNew: isNewSalon(s.createdAt, now), bot: botOf.get(s.id) ?? 'none' }));
    // Whether THIS viewer may move a salon between teams — the same bar the
    // write enforces, sent down so the screen can leave the control out
    // instead of offering a button that always answers with a refusal.
    const canAssign = user.role === UserRole.SUPER_ADMIN
      || levelOf(user.supportLevel ?? me?.supportLevel) === 'full';
    return { myTeam, canAssign, groups: groupSalons(marked, myTeam), teams: teamSummaries(salons, staff) };
  }

  /**
   * Switch a salon's Messenger/Instagram AI on or off from the board.
   *
   * Off means: the Page stays connected and posts keep publishing; Lumio
   * neither reads nor answers the Page's messages. Exactly what the "Bật bot
   * tự trả lời" box on the salon's Bot page does — offered here so the
   * employee filing a posting-only client does not have to open a session
   * to flip one box. Audited, because a customer feels this one.
   */
  async setTenantBot(user: AuthenticatedUser, tenantId: string, on: unknown) {
    if (typeof on !== 'boolean') throw new BadRequestException('Cần on: true/false');
    const tenant = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } })
      .catch(() => null);
    if (!tenant) throw new NotFoundException('Salon not found');
    const r = await this.prisma.messengerConnection.updateMany({ where: { tenantId }, data: { enabled: on } });
    if (!r.count) throw new BadRequestException('Tiệm này chưa kết nối Facebook Page — kết nối trước rồi mới bật/tắt bot.');
    await this.prisma.auditLog.create({
      data: {
        tenantId, userId: user.userId ?? null,
        action: on ? 'support.bot_enabled' : 'support.bot_disabled',
        resourceType: 'tenant', resourceId: tenantId,
      },
    }).catch(() => undefined);
    return { ok: true, bot: on ? 'on' : 'off' };
  }

  /**
   * Move a salon to a team, or take it off one.
   *
   * The owner and full-level accounts only — the same bar as deleting a
   * handled card. With thirty salons the owner must not be the bottleneck,
   * and an ordinary employee must not be able to quietly reshuffle whose
   * list is whose.
   */
  async setTenantTeam(user: AuthenticatedUser, tenantId: string, raw: unknown) {
    await this.mustBeSenior(user);
    const team = cleanTeam(raw);
    const tenant = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } })
      .catch(() => null);
    if (!tenant) throw new NotFoundException('Salon not found');
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { supportTeam: team || null } as never });
    await this.prisma.auditLog.create({
      data: {
        tenantId, userId: user.userId ?? null,
        action: 'support.tenant_team_set',
        resourceType: 'tenant', resourceId: tenantId,
        metadata: { team: team || null },
      } as never,
    }).catch(() => undefined);
    return { ok: true, tenantId, team: team || null };
  }

  /**
   * Move MANY salons onto a team in one call.
   *
   * WHY THIS EXISTS AND THE SINGLE MOVE IS NOT ENOUGH
   *
   * Filing fifty salons one dropdown at a time is not a slower way of doing
   * this job; it is a job nobody finishes. And an unfiled salon is precisely
   * the one that goes a fortnight without a post, so the cost of not
   * finishing lands on the client rather than on the person who gave up.
   *
   * Same bar as the single move, and one audit row per salon — the trail does
   * not get thinner for the work getting faster.
   */
  async setTeamForMany(user: AuthenticatedUser, rawIds: unknown, rawTeam: unknown) {
    await this.mustBeSenior(user);
    const ids = [...new Set(
      (Array.isArray(rawIds) ? rawIds : []).map((x) => String(x ?? '').trim()).filter(Boolean),
    )].slice(0, 500);
    if (!ids.length) throw new BadRequestException('Chưa chọn tiệm nào.');
    const team = cleanTeam(rawTeam);

    // Filtered through the DB rather than trusted: a deleted salon must not be
    // quietly resurrected onto a team by an id left over in a stale tab.
    const found = await this.prisma.tenant.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    }).catch(() => [] as { id: string }[]);
    const okIds = found.map((t) => t.id);
    if (!okIds.length) throw new NotFoundException('Không tìm thấy tiệm nào trong danh sách này.');

    await this.prisma.tenant.updateMany({
      where: { id: { in: okIds } },
      data: { supportTeam: team || null } as never,
    });
    await this.prisma.auditLog.createMany({
      data: okIds.map((tenantId) => ({
        tenantId, userId: user.userId ?? null,
        action: 'support.tenant_team_set',
        resourceType: 'tenant', resourceId: tenantId,
        metadata: { team: team || null, bulk: okIds.length },
      })) as never,
    }).catch(() => undefined);
    return { ok: true, count: okIds.length, team: team || null };
  }

  /** Put an employee on a team, or take them off one. Same bar as moving a salon. */
  async setAccountTeam(user: AuthenticatedUser, id: string, raw: unknown) {
    await this.mustBeSenior(user);
    const team = cleanTeam(raw);
    const row = await this.prisma.user.findFirst({ where: { id, role: SUPPORT_ROLE }, select: { id: true } })
      .catch(() => null);
    if (!row) throw new NotFoundException('Account not found');
    await this.prisma.user.update({ where: { id }, data: { supportTeam: team || null } as never });
    return { ok: true, id, team: team || null };
  }

  /**
   * Who may reshuffle the lists.
   *
   * WHY THIS READS THE ROW AND NOT THE TOKEN
   *
   * `supportLevel` rides on the SHORT-LIVED token minted when an employee
   * steps into one salon — deliberately frozen there, so the session that did
   * the work carries the answer to what it was allowed to do. The token an
   * employee holds on the salon-picker screen is their ordinary login, and it
   * has no such field. Reading it through `levelOf` turned "absent" into
   * "setup", which locked full-level employees out of a screen that is theirs:
   * the owner would have had to assign every team himself, which is the exact
   * bottleneck the teams were built to remove.
   *
   * So: trust the token when it carries a level (inside a salon, where the
   * freeze is the point), and otherwise ask the employee's own row.
   */
  private async mustBeSenior(user: AuthenticatedUser) {
    if (user.role === UserRole.SUPER_ADMIN) return;
    const level = user.supportLevel
      ? levelOf(user.supportLevel)
      : levelOf(await this.levelOfAccount(user.userId));
    if (level !== 'full') {
      throw new ForbiddenException('Chỉ chủ hệ thống hoặc tài khoản quyền cao mới đổi nhóm được.');
    }
  }

  /**
   * Everything the shops have sent that nobody has turned into a post yet —
   * across EVERY salon, newest first.
   *
   * WHY IT LIVES HERE
   *
   * Each salon's own content page has an inbox, and it is the right place to
   * work from. It is the wrong place to NOTICE from: a staff member covering
   * eight salons would have to open eight pages every morning to learn that
   * one shop sent a clip at 11pm. So the first screen they see — the salon
   * picker — carries one list of what is waiting, with the salon's name on
   * each line and a button that opens that salon on its inbox.
   *
   * Read-only, and it says nothing about method: title, the shop's note,
   * how many files, how long ago. The working detail is inside the salon.
   */
  /**
   * Today's production queue, across every salon at once.
   *
   * ONE QUERY, NOT THIRTY. The naive shape of this screen — walk the salons,
   * read each one's week — is thirty round trips for a page two people open
   * every hour of the working day. Current week rows are fetched in a single
   * read and expanded in memory (see ../content/crew-board), which also means
   * adding the thirty-first salon costs nothing.
   *
   * The plan read is the EDITED one when a person has been through it, and
   * the generated one otherwise — the same precedence the salon's own screen
   * uses, so the queue can never show a job the team already rewrote away.
   */
  async today(user: AuthenticatedUser, lang?: string) {
    const loose = this.prisma as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown> }>;
    // A fortnight back: last week's row still holds jobs that ran late, and a
    // job that slipped is exactly what this screen exists to surface.
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    const rows = await loose.contentWeek?.findMany({
      where: { startDate: { gte: since }, tenant: { deletedAt: null, status: { not: 'CANCELLED' } } },
      orderBy: { startDate: 'desc' },
      take: 400,
      select: {
        tenantId: true, weekKey: true, startDate: true, generated: true, edited: true, crew: true,
        tenant: { select: { name: true, slug: true } },
      },
    }).catch(() => []) as {
      tenantId: string; weekKey: string; startDate: string;
      generated: unknown; edited: unknown; crew: unknown;
      tenant: { name: string; slug: string } | null;
    }[];

    // Newest week per salon that has actually started. A row for next week
    // exists the moment the scheduler runs, and showing it beside today's is
    // how a queue starts lying about what is due.
    const today = new Date().toISOString().slice(0, 10);
    const latest = new Map<string, typeof rows[number]>();
    for (const r of rows) {
      if (r.startDate > today) continue;
      if (!latest.has(r.tenantId)) latest.set(r.tenantId, r);
    }

    const weeks: WeekRowLike[] = [...latest.values()].map((r) => {
      const plan = (r.edited ?? r.generated ?? {}) as { days?: unknown };
      return {
        tenantId: r.tenantId,
        weekKey: r.weekKey,
        startDate: r.startDate,
        salon: r.tenant?.name ?? '—',
        slug: r.tenant?.slug ?? '',
        days: Array.isArray(plan.days) ? (plan.days as never[]) : [],
        crew: (r.crew ?? null) as Record<string, CrewHold> | null,
      };
    });

    /**
     * WHEN EACH SALON LAST SENT US ANYTHING.
     *
     * The shop's own uploads — the cards it opens and closes in one move when
     * it presses "Đã quay xong" (suggestions.service sendFromShop stamps them
     * createdByName: SHOP). One query for the whole board, and it is what turns
     * "Đăng clip — Dip Powder" from a job into a phone call on the mornings
     * when no clip exists.
     *
     * Deliberately NOT the posting queue: that knows what was PUBLISHED, which
     * is the wrong end of the day. The question at 9am is who owes us footage.
     */
    const lastMediaByTenant: Record<string, string | null> = {};
    const ids = weeks.map((w) => w.tenantId);
    if (ids.length) {
      const sent = await (this.prisma as unknown as {
        contentSuggestion?: { findMany?: (a: unknown) => Promise<{ tenantId: string; createdAt: Date }[]> };
      }).contentSuggestion?.findMany?.({
        where: { tenantId: { in: ids }, createdByName: SHOP },
        select: { tenantId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }).catch(() => []) ?? [];
      for (const r of sent) {
        // A row with no createdAt makes `new Date(...).toISOString()` throw a
        // RangeError, and this runs inside the crew board's only query — one
        // bad row would 500 the screen two people open every hour.
        const t = new Date(r.createdAt as never).getTime();
        if (!Number.isFinite(t)) continue;
        const d = new Date(t).toISOString().slice(0, 10);
        const cur = lastMediaByTenant[r.tenantId];
        if (!cur || d > cur) lastMediaByTenant[r.tenantId] = d;
      }
      for (const id of ids) if (!(id in lastMediaByTenant)) lastMediaByTenant[id] = null;
    }

    const tongue = lang === 'en' ? 'en' : 'vi';
    const jobs = crewJobs(weeks, { today, lang: tongue, lastMediaByTenant });
    const me = user.email ?? null;
    // Work and phone calls are two different jobs, in two different lists.
    const split = splitCrew(jobs);
    return {
      me, today,
      counts: crewCounts(jobs, me),
      groups: groupByKind(split.ready, tongue),
      blocked: split.blocked,
      chase: split.chase,
      done: jobs.filter((j) => j.done).length,
    };
  }

  /**
   * Take a job, put it back, or mark it finished.
   *
   * Anybody on the team may do any of the three to any job, including one
   * somebody else holds. That is not an oversight: the failure this screen
   * exists to prevent is a job sitting under the name of a person who is off
   * sick, and a permission check there would turn a two-second fix into a
   * phone call. Every change is stamped with a name, which is the real
   * control — people do not quietly steal work in a team of two.
   */
  async setJobState(user: AuthenticatedUser, dto: { tenantId?: unknown; weekKey?: unknown; jobId?: unknown; state?: unknown }) {
    const tenantId = String(dto?.tenantId ?? '').trim();
    const weekKey = String(dto?.weekKey ?? '').trim();
    const jobId = String(dto?.jobId ?? '').replace(/[^a-z0-9-]/g, '').slice(0, 24);
    const state = String(dto?.state ?? '');
    if (!tenantId || !/^\d{4}-W\d{2}$/.test(weekKey) || !jobId) throw new BadRequestException('Thiếu việc cần cập nhật.');
    if (!['claim', 'release', 'done', 'undone'].includes(state)) throw new BadRequestException('Trạng thái không hợp lệ.');

    const loose = this.prisma as unknown as Record<string, {
      findFirst: (a: unknown) => Promise<unknown>;
      update: (a: unknown) => Promise<unknown>;
    }>;
    const row = await loose.contentWeek?.findFirst({ where: { tenantId, weekKey }, select: { id: true, crew: true } })
      .catch(() => null) as { id: string; crew: Record<string, CrewHold> | null } | null;
    if (!row) throw new NotFoundException('Không tìm thấy tuần này.');

    const crew: Record<string, CrewHold> = { ...(row.crew ?? {}) };
    const who = user.email ?? 'Lumio';
    if (state === 'release') delete crew[jobId];
    else if (state === 'claim') crew[jobId] = { by: who, at: new Date().toISOString() };
    else if (state === 'done') crew[jobId] = { by: crew[jobId]?.by ?? who, at: crew[jobId]?.at ?? new Date().toISOString(), done: true };
    else crew[jobId] = { by: who, at: new Date().toISOString() };

    await loose.contentWeek?.update({ where: { id: row.id }, data: { crew: crew as never } }).catch(() => undefined);
    await this.prisma.auditLog.create({
      data: {
        tenantId, userId: user.userId ?? null,
        action: `content.job_${state}`,
        resourceType: 'content_week', resourceId: `${weekKey}:${jobId}`,
      } as never,
    }).catch(() => undefined);
    return { ok: true, jobId, state };
  }

  async inbox() {
    const loose = this.prisma as unknown as Record<string, {
      findMany: (a: unknown) => Promise<unknown>;
    }>;
    const rows = await loose.contentSuggestion?.findMany({
      where: { status: { in: ['done', 'working'] }, tenant: { deletedAt: null, status: { not: 'CANCELLED' } } },
      orderBy: { doneAt: 'desc' },
      take: 60,
      select: {
        id: true, tenantId: true, title: true, note: true, createdByName: true, doneAt: true, media: true, status: true, workingByName: true,
        tenant: { select: { name: true, slug: true } },
      },
    }).catch(() => []) as {
      id: string; tenantId: string; title: string; note: string | null; createdByName: string | null;
      doneAt: Date | null; media: unknown; status: string; workingByName: string | null; tenant: { name: string; slug: string } | null;
    }[];
    return rows.map((r) => {
      const media = Array.isArray(r.media) ? (r.media as { kind?: string; driveUrl?: string; driveFileId?: string }[]) : [];
      return {
        id: r.id,
        tenantId: r.tenantId,
        salon: r.tenant?.name ?? '—',
        slug: r.tenant?.slug ?? '',
        title: r.title,
        note: r.note,
        fromShop: r.createdByName === 'shop',
        working: r.status === 'working',
        workingByName: r.workingByName ?? null,
        doneAt: r.doneAt,
        files: media.length,
        clips: media.filter((m) => m.kind === 'video').length,
        archived: media.filter((m) => Boolean(m.driveUrl || m.driveFileId)).length,
      };
    });
  }

  /**
   * The team's bell: everything a shop wrote that nobody has answered, across
   * every salon, each row with the link that opens the exact thing.
   *
   * A note under a post, a line in the general thread, a reply on the week
   * plan, a file the shop sent — before this they lived on four different
   * screens, one per salon, and a note typed at 11pm was found on Thursday.
   * The rule for "waiting" is the thread's own: the shop spoke last and the
   * thread is not resolved. Answering or resolving takes the row away.
   */
  async notifications(): Promise<{ count: number; items: TeamNotice[] }> {
    const loose = this.prisma as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown> }>;
    const threads = await loose.contentThread?.findMany({
      where: { resolvedAt: null, lastSide: 'salon', tenant: { deletedAt: null, status: { not: 'CANCELLED' } } },
      orderBy: { lastMessageAt: 'desc' },
      take: 120,
      select: { tenantId: true, subject: true, lastMessageAt: true, assigneeName: true, tenant: { select: { name: true, slug: true } } },
    }).catch(() => []) as { tenantId: string; subject: string; lastMessageAt: Date; assigneeName: string | null; tenant: { name: string; slug: string } | null }[];

    const items: TeamNotice[] = [];
    if (threads.length) {
      // The shop's latest line per thread — the row shows what they said, not
      // just that they said something.
      const msgs = await loose.contentMessage?.findMany({
        where: { side: 'salon', OR: threads.map((t) => ({ tenantId: t.tenantId, subject: t.subject })) },
        orderBy: { createdAt: 'desc' },
        take: 600,
        select: { tenantId: true, subject: true, body: true, authorName: true, createdAt: true },
      }).catch(() => []) as { tenantId: string; subject: string; body: string; authorName: string; createdAt: Date }[];
      const latest = new Map<string, { body: string; who: string; n: number }>();
      for (const m of msgs) {
        const k = `${m.tenantId}|${m.subject}`;
        const cur = latest.get(k);
        if (cur) cur.n += 1;
        else latest.set(k, { body: m.body, who: m.authorName, n: 1 });
      }
      const postIds = threads.filter((t) => t.subject.startsWith('post:')).map((t) => t.subject.slice(5));
      const posts = postIds.length
        ? await loose.scheduledPost?.findMany({
          where: { id: { in: postIds } },
          select: { id: true, message: true, scheduledAt: true, heldAt: true },
        }).catch(() => []) as { id: string; message: string; scheduledAt: Date; heldAt: Date | null }[]
        : [];
      const postBy = new Map(posts.map((p) => [p.id, p]));
      for (const t of threads) {
        const kind = kindOf(t.subject);
        const post = kind === 'post' ? postBy.get(t.subject.slice(5)) : undefined;
        // A note on a post that no longer exists has nowhere to open.
        if (kind === 'post' && !post) continue;
        const m = latest.get(`${t.tenantId}|${t.subject}`);
        items.push({
          id: `${t.tenantId}|${t.subject}`,
          kind,
          tenantId: t.tenantId,
          salon: t.tenant?.name ?? '—',
          slug: t.tenant?.slug ?? '',
          title: post ? (post.message.replace(/\s+/g, ' ').trim().slice(0, 70) || 'Bài đăng') : titleFor(t.subject),
          when: post?.scheduledAt ?? null,
          held: Boolean(post?.heldAt),
          preview: (m?.body ?? '').slice(0, 160),
          who: m?.who ?? null,
          unread: m?.n ?? 0,
          at: t.lastMessageAt,
          assigneeName: t.assigneeName,
          link: linkFor(t.subject),
        });
      }
    }

    // Files and clips the shop sent that nobody has started on.
    const sent = await loose.contentSuggestion?.findMany({
      where: { status: 'done', createdByName: 'shop', tenant: { deletedAt: null, status: { not: 'CANCELLED' } } },
      orderBy: { doneAt: 'desc' },
      take: 40,
      select: { id: true, tenantId: true, title: true, note: true, doneAt: true, media: true, tenant: { select: { name: true, slug: true } } },
    }).catch(() => []) as { id: string; tenantId: string; title: string; note: string | null; doneAt: Date | null; media: unknown; tenant: { name: string; slug: string } | null }[];
    for (const r of sent) {
      const n = Array.isArray(r.media) ? r.media.length : 0;
      items.push({
        id: `files|${r.id}`,
        kind: 'files',
        tenantId: r.tenantId,
        salon: r.tenant?.name ?? '—',
        slug: r.tenant?.slug ?? '',
        title: r.title || (n ? `${n} file` : 'Tiệm gửi'),
        when: null,
        held: false,
        preview: (r.note ?? '').slice(0, 160),
        who: null,
        unread: 1,
        at: r.doneAt ?? new Date(0),
        assigneeName: null,
        link: '/salon/content?tab=queue',
      });
    }

    items.sort((a, b) => b.at.getTime() - a.at.getTime());
    return { count: items.length, items };
  }

  /**
   * Step into one salon: mint an 8-hour token scoped to that tenant with the
   * powers of its salon admin. Tenant isolation is untouched — inside the
   * session, cross-tenant requests fail exactly as they do for a real admin.
   */
  async enterSalon(user: AuthenticatedUser, tenantId: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: { id: true, name: true, slug: true, status: true },
    });
    if (!tenant) throw new NotFoundException('Salon not found');
    if (tenant.status === TenantStatus.SUSPENDED) {
      throw new ForbiddenException('This salon is suspended — reactivate it first.');
    }
    if (tenant.status === TenantStatus.CANCELLED) {
      throw new ForbiddenException('This salon is cancelled — reactivate it in Super Admin first.');
    }

    /**
     * How much of this salon this particular employee may see.
     *
     * Read from their own row at the moment they step in, and then frozen into
     * the token: the session that did the work carries, in itself, the answer
     * to what it was allowed to do. Changing somebody's level therefore takes
     * effect the next time they enter a salon — which is a minute away and is
     * the price of an audit trail that cannot be rewritten after the fact.
     *
     * A SUPER_ADMIN entering a salon is not a setup employee and is not
     * narrowed: `levelOf` is only asked about a stored SUPPORT row.
     */
    const row = user.role === UserRole.SUPER_ADMIN ? null : await this.scopeOfAccount(user.userId);
    const level: SupportLevel = user.role === UserRole.SUPER_ADMIN ? 'full' : levelOf(row?.supportLevel);
    /**
     * The employee's own ticks, when they have any.
     *
     * Three presets fitted the first six employees and stopped fitting soon
     * after — the person who only answers the inbox, the one who also needs
     * the calendar because they reschedule. So a list may be hand-picked per
     * employee, and when it exists it REPLACES the preset rather than adding
     * to it: "what this person sees" has to be readable off one row, not
     * computed by unioning a preset with an exception list.
     *
     * A SUPER_ADMIN is not a setup employee and is never narrowed.
     */
    const custom = user.role === UserRole.SUPER_ADMIN ? [] : cleanCaps(row?.supportCaps);
    const capabilities = capsFor(level, custom);

    const payload: JwtPayload = {
      sub: user.userId, // the EMPLOYEE — audit logs stay honest
      email: user.email,
      role: UserRole.SALON_ADMIN, // borrow the salon admin scope: all guards just work
      tenantId: tenant.id,
      supportSession: true,
      supportLevel: level,
      // Only when it differs from the preset, so an ordinary session's token
      // does not grow twenty-one strings for nothing — and so that a preset
      // that widens in a later release reaches the employees who are on it.
      ...(custom.length ? { supportCaps: custom } : {}),
    };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.get<string>('JWT_SECRET') ?? 'insecure_dev_secret_change_me',
      expiresIn: `${SESSION_HOURS}h`,
    });

    await this.audit.log({
      tenantId: tenant.id,
      userId: user.userId,
      action: 'support.entered_salon',
      resourceType: 'tenant',
      resourceId: tenant.id,
      // The scope is written into the audit row, not just the level: a
      // hand-picked session has to be answerable afterwards for what it could
      // reach, and "level: setup" alone would misdescribe it.
      metadata: {
        by: user.email, sessionHours: SESSION_HOURS, level,
        ...(custom.length ? { caps: custom } : {}),
      },
    });

    return {
      accessToken,
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
      // The screen stores these on the session so the salon menu draws the
      // right shape immediately, without a second round trip and without
      // guessing. The server does not trust them back — every request is
      // checked against the level inside the token (see SupportScopeGuard).
      level,
      // True when this employee's ticks replace the preset. The banner says so,
      // because "Setup" on the badge while half the Setup screens are missing
      // reads as a broken build rather than as an account.
      custom: custom.length > 0,
      capabilities,
    };
  }

  /**
   * The stored scope for one SUPPORT row, or null when there is no such row.
   *
   * Asked for with the ticks, and asked again without them if that fails — the
   * same two-step as `listAccounts`, and here it matters more. `supportCaps`
   * arrives with a migration; if this select threw because the column was not
   * there yet, the single `.catch(() => null)` it replaced would have read as
   * "no such row", and `levelOf(null)` is `setup`. Every full-level employee
   * would have been quietly demoted for as long as that lasted. A demotion is
   * not a safe failure just because it is the narrow direction: it locks the
   * person covering a salon out of screens they were using ten minutes ago.
   */
  private async scopeOfAccount(userId: string): Promise<{ supportLevel?: string | null; supportCaps?: unknown } | null> {
    const where = { id: userId, role: SUPPORT_ROLE };
    return await this.prisma.user.findFirst({
      where, select: { supportLevel: true, supportCaps: true } as never,
    }).catch(() => this.prisma.user.findFirst({
      where, select: { supportLevel: true } as never,
    }).catch(() => null)) as { supportLevel?: string | null; supportCaps?: unknown } | null;
  }

  /**
   * The stored level for one SUPPORT row, or null when there is no such row.
   *
   * Kept as its own question because `mustBeSenior` asks only about the level:
   * seniority — who may reshuffle the teams — is a rank, and the ticks are a
   * list of screens. Widening somebody's screens must not quietly promote them.
   */
  private async levelOfAccount(userId: string): Promise<string | null> {
    return (await this.scopeOfAccount(userId))?.supportLevel ?? null;
  }

  // ---- For the Super Admin (account management) ---------------------------

  async listAccounts() {
    const base = {
      id: true, email: true, firstName: true, lastName: true,
      isActive: true, lastLoginAt: true, createdAt: true, supportLevel: true, supportTeam: true,
    };
    /**
     * Asked for with the ticks, and asked again without them if that fails.
     *
     * `supportCaps` arrives with a migration. Between the code going live and
     * the column existing there is a window — a rolled-back migration reopens
     * it — and in that window a single select decides whether the owner can
     * manage his staff at all. Losing the ticks for a minute is recoverable;
     * a blank Support accounts screen is what gets somebody phoned at night.
     */
    const rows = await this.prisma.user.findMany({
      where: { role: SUPPORT_ROLE },
      select: { ...base, supportCaps: true } as never,
      orderBy: { createdAt: 'desc' },
    }).catch(() => this.prisma.user.findMany({
      where: { role: SUPPORT_ROLE },
      select: base as never,
      orderBy: { createdAt: 'desc' },
    })) as unknown as { supportLevel?: string | null; supportTeam?: string | null; supportCaps?: unknown }[];
    // Normalised on the way out, so the screen never has to decide what a null
    // means — and shows the same word the guard will act on. The team is
    // normalised for the same reason: '' and null both mean "no team", and a
    // screen that has to know the difference will one day get it wrong.
    // `supportCaps` is cleaned on the way out for the same reason the level is
    // normalised: the screen draws the ticks from it, and a name this build no
    // longer knows would draw a box that cannot be unticked.
    return rows.map((r) => ({
      ...r,
      supportLevel: levelOf(r.supportLevel),
      supportTeam: cleanTeam(r.supportTeam) || null,
      supportCaps: cleanCaps(r.supportCaps),
    }));
  }

  async createAccount(dto: { email?: string; password?: string; firstName?: string; lastName?: string; supportLevel?: string }) {
    const email = (dto.email || '').trim().toLowerCase();
    const password = dto.password || '';
    if (!/.+@.+\..+/.test(email)) throw new BadRequestException('Enter a valid email.');
    if (password.length < 8) throw new BadRequestException('Password must be at least 8 characters.');
    const exists = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (exists) throw new BadRequestException('An account with this email already exists.');
    const u = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await hashSecret(password),
        role: SUPPORT_ROLE,
        tenantId: null, // no home salon — access happens only via audited sessions
        firstName: (dto.firstName || 'Support').slice(0, 60),
        lastName: (dto.lastName || '').slice(0, 60) || null,
        isActive: true,
        supportLevel: levelOf(dto.supportLevel),
      } as never,
      select: { id: true, email: true, firstName: true, lastName: true, isActive: true, createdAt: true, supportLevel: true } as never,
    });
    return u;
  }

  /**
   * Change what one employee may see.
   *
   * Scoped to SUPPORT rows for the same reason as `setAccountActive`: this
   * endpoint must never become a way to re-level a salon owner. Takes effect
   * the next time they enter a salon — an open session keeps the level it was
   * minted with, which is stated on the screen rather than left to be
   * discovered.
   */
  async setAccountLevel(id: string, supportLevel: unknown, supportCaps?: unknown) {
    const level = levelOf(supportLevel);
    /**
     * The ticks are only written when the caller sent the field.
     *
     * The level dropdown and the tick list are two controls on one row, and
     * they post to one endpoint. If `undefined` meant "clear the ticks", then
     * changing somebody's preset would silently throw away the list that was
     * overriding it — so absent means "leave them alone" and an empty array
     * means "back to the preset". That distinction is the whole reason this
     * takes `unknown` rather than `Capability[]`.
     */
    const caps = supportCaps === undefined ? undefined : cleanCaps(supportCaps);
    const r = await this.prisma.user.updateMany({
      where: { id, role: SUPPORT_ROLE },
      data: (caps === undefined ? { supportLevel: level } : { supportLevel: level, supportCaps: caps }) as never,
    });
    if (r.count === 0) throw new NotFoundException('Support account not found');
    return { id, supportLevel: level, supportCaps: caps ?? null };
  }

  /**
   * Set an employee's login password.
   *
   * The owner's copy of the "I forgot it" button — same shape as the one that
   * resets a salon admin (TenantsService.resetAdminPassword), and scoped to
   * SUPPORT rows for the same reason as everything else here: this must never
   * become a way to take over a salon owner's login.
   *
   * `passwordChangedAt` is the part that matters. Without it, changing the
   * password of somebody whose laptop walked off changes nothing for the
   * session already open on it — the JWT stays valid until it expires, which
   * for a setup session is eight hours. With it, sessionRefusal() reads the
   * token as older than the change and every open session dies on its next
   * request (see auth/session-check.ts).
   *
   * The new password is never logged: the audit row names WHO was changed and
   * BY WHOM, and nothing else.
   */
  async setAccountPassword(actor: AuthenticatedUser, id: string, password: unknown) {
    const pw = typeof password === 'string' ? password : '';
    // Same floor as createAccount, so an account cannot be weakened after the
    // fact past what it could have been created with.
    if (pw.length < 8) throw new BadRequestException('Password must be at least 8 characters.');
    const row = await this.prisma.user.findFirst({
      where: { id, role: SUPPORT_ROLE },
      select: { id: true, email: true },
    });
    if (!row) throw new NotFoundException('Support account not found');
    await this.prisma.user.update({
      where: { id: row.id },
      data: { passwordHash: await hashSecret(pw), passwordChangedAt: new Date() },
    });
    await this.audit.log({
      tenantId: null,
      userId: actor.userId,
      action: 'support.account_password_set',
      resourceType: 'user',
      resourceId: row.id,
      metadata: { email: row.email, by: actor.email },
    });
    return { ok: true, email: row.email };
  }

  /**
   * Remove an employee's account for good.
   *
   * Restricted to role SUPPORT rows for the same reason as everything else on
   * this controller: it must never become a way to delete a salon owner.
   *
   * WHAT SURVIVES, AND WHY THAT IS ENOUGH
   *
   * The row goes; the history does not. Audit entries keep their text and the
   * employee's email in `metadata.by`, and their messages to salons keep the
   * name they were signed with — every one of those columns is denormalised
   * already, and the foreign keys are SetNull, so nothing is orphaned and
   * nothing silently changes author. What is lost is the LINK from an old
   * audit row to a user id that no longer exists, which is why one last row is
   * written here naming who was removed and by whom.
   *
   * Their open salon sessions die with the row — the JWT strategy re-checks the
   * account on every request (see session-check.ts). Before that check existed,
   * deleting somebody at nine in the morning left them working until dinner.
   */
  async deleteAccount(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.user.findFirst({
      where: { id, role: SUPPORT_ROLE },
      select: { id: true, email: true, firstName: true, lastName: true, supportLevel: true } as never,
    }) as { id: string; email: string; firstName: string | null; lastName: string | null; supportLevel?: string | null } | null;
    if (!row) throw new NotFoundException('Support account not found');

    // Written BEFORE the delete, so a failure leaves a record of the attempt
    // rather than a silent gap.
    await this.audit.log({
      tenantId: null,
      userId: actor.userId,
      action: 'support.account_deleted',
      resourceType: 'user',
      resourceId: row.id,
      metadata: {
        email: row.email,
        name: `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim(),
        level: levelOf(row.supportLevel),
        by: actor.email,
      },
    });

    // Scoped to the role a second time: between the read and the write is the
    // only window in which this could be pointed at somebody else.
    const r = await this.prisma.user.deleteMany({ where: { id, role: SUPPORT_ROLE } });
    if (r.count === 0) throw new NotFoundException('Support account not found');
    return { id, deleted: true, email: row.email };
  }

  /**
   * Turn an account on/off. Restricted to role SUPPORT rows so this endpoint
   * can never be used to disable an owner or another platform admin.
   */
  async setAccountActive(id: string, isActive: boolean) {
    const r = await this.prisma.user.updateMany({
      where: { id, role: SUPPORT_ROLE },
      data: { isActive },
    });
    if (r.count === 0) throw new NotFoundException('Support account not found');
    return { id, isActive };
  }
}


/** What the board says about a salon's AI chat, from its brain row. */
export function botStateOf(c: { enabled?: boolean | null; pageId?: string | null } | null | undefined): 'on' | 'off' | 'none' {
  if (!c || !c.pageId) return 'none';
  return c.enabled ? 'on' : 'off';
}
