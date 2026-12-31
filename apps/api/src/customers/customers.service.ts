import { mergedContacts, nameKey } from './contact-keys';
import { neighborOf, setNeighbor } from './neighbors';
import { profileFrom } from '../common/customer-profile';
import { cleanIndustryFields, fieldsFor } from '../common/industry-fields';
import { dueFollowUps, todayIn, type LeadRow } from './follow-ups';
import { alertsFor, idList, samePhone, type AlertRow } from './record-alerts';
import { normalizeImportRow, phoneTail, type ImportIn } from './import-rows';
import { CONTACTED_KEY, pruneContacted, recallList, type RecallRow } from './recall-list';
import { recallMonthsOf } from '../bookings/recall';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TrashService } from '../maintenance/trash.service';
import { dialCodeFor, toE164 } from '../common/phone';
import { appointmentServices, historiesOf, walkInServices, type CustomerHistory, type VisitRow } from './customer-history';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { samePersonOf } from '../common/same-person';

/** Clients the list returns at once (a salon's whole book; the page pages it). */
export const CUSTOMER_LIST_MAX = 20_000;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly trash: TrashService,
  ) {}

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  /** The salon's industry (common/industry), for its customer record fields. */
  private async industryOf(tenantId: string): Promise<string> {
    const [t, row] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null),
    ]);
    return resolveIndustry(row?.value ?? null, (t as { businessType?: string } | null)?.businessType ?? null);
  }

  /** Leads whose "call back" date has come (customers/follow-ups.ts) — THIS office only. */
  async followUps(user: AuthenticatedUser) {
    return this.followUpsForTenant(this.tenantId(user));
  }

  async followUpsForTenant(tenantId: string, now = new Date()) {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    const today = todayIn(t?.timezone, now);
    const rows = (await this.prisma.customer.findMany({
      where: { tenantId },
      select: { id: true, firstName: true, lastName: true, phone: true, industryFields: true } as never,
      take: 5000,
    }).catch(() => [])) as unknown as LeadRow[];
    return { today, items: dueFollowUps(rows, today) };
  }

  /**
   * Warning fields (allergies, dietary needs, sensitivities) for the desk:
   * by a phone being typed into the booking form, or for a list of customer
   * ids on the arrivals board. One salon's customers only.
   */
  async recordAlerts(user: AuthenticatedUser, q: { phone?: string; ids?: string }) {
    const tenantId = this.tenantId(user);
    const select = { id: true, phone: true, industryFields: true } as never;
    let rows: (AlertRow & { phone?: string | null })[] = [];
    const ids = idList(q.ids);
    if (ids.length) {
      rows = (await this.prisma.customer.findMany({ where: { tenantId, id: { in: ids } }, select })) as unknown as AlertRow[];
    } else if (q.phone && q.phone.replace(/\D/g, '').length >= 7) {
      const digits = q.phone.replace(/\D/g, '');
      const found = (await this.prisma.customer.findMany({ where: { tenantId, phone: { contains: digits.slice(-7) } }, select, take: 20 })) as unknown as (AlertRow & { phone: string | null })[];
      rows = found.filter((r) => samePhone(q.phone as string, r.phone));
    }
    if (!rows.length) return { items: [] };
    const industry = await this.industryOf(tenantId);
    return { items: alertsFor(industry, rows) };
  }

  /**
   * A dental clinic's recall list (customers/recall-list.ts): patients due
   * for their check-up with nothing booked. Other trades: empty. One clinic only.
   */
  async recalls(user: AuthenticatedUser, now = new Date()) {
    const tenantId = this.tenantId(user);
    if ((await this.industryOf(tenantId)) !== 'DENTAL') return { items: [] };
    const custs = (await this.prisma.customer.findMany({
      where: { tenantId },
      select: { id: true, firstName: true, lastName: true, phone: true, rebookRemindedAt: true, industryFields: true } as never,
      take: 5000,
    })) as unknown as { id: string; firstName: string; lastName: string | null; phone: string | null; rebookRemindedAt: Date | null; industryFields: unknown }[];
    const withRecall = custs.map((c) => ({ c, months: recallMonthsOf(c.industryFields) })).filter((x) => x.months !== null).slice(0, 2000);
    if (!withRecall.length) return { items: [] };
    const ids = withRecall.map((x) => x.c.id);
    const [done, upcoming, row] = await Promise.all([
      this.prisma.appointment.findMany({ where: { tenantId, customerId: { in: ids }, status: 'COMPLETED' }, select: { customerId: true, endTime: true }, orderBy: { endTime: 'desc' } }),
      this.prisma.appointment.findMany({ where: { tenantId, customerId: { in: ids }, startTime: { gt: now }, status: { in: ['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED'] } }, select: { customerId: true } }),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: CONTACTED_KEY } } }),
    ]);
    const last = new Map<string, Date>();
    for (const a of done) if (a.customerId && !last.has(a.customerId)) last.set(a.customerId, a.endTime);
    const booked = new Set(upcoming.map((a) => a.customerId));
    const rows: RecallRow[] = withRecall.map(({ c, months }) => ({
      id: c.id, name: `${c.firstName}${c.lastName ? ' ' + c.lastName : ''}`.trim(), phone: c.phone, months: months as number,
      lastVisitEnd: last.get(c.id) ?? null, hasUpcoming: booked.has(c.id), remindedAt: c.rebookRemindedAt ?? null,
    }));
    return { items: recallList(rows, now, pruneContacted(row?.value, now)) };
  }

  /** "Đã liên hệ": hide this patient from the recall list for 14 days. */
  async markRecallContacted(user: AuthenticatedUser, customerId: string, now = new Date()) {
    const tenantId = this.tenantId(user);
    const c = await this.prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } });
    if (!c) throw new NotFoundException('Customer not found');
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: CONTACTED_KEY } } });
    const next = { ...pruneContacted(row?.value, now), [c.id]: now.toISOString() };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: CONTACTED_KEY } },
      update: { value: next as never }, create: { tenantId, key: CONTACTED_KEY, value: next as never },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'customer.recall_contacted', resourceType: 'customer', resourceId: c.id });
    return { ok: true };
  }

  /**
   * NHẬP KHÁCH CŨ — a chunk (≤1000) of the salon's old client list
   * (customers/import-rows.ts). A row matching an existing client by phone
   * (last 9 digits) or email fills what is missing and records the old
   * system's history; otherwise a client is created. Points from the old
   * system are credited ONCE per client (a re-import updates history but never
   * adds points again). SMS marketing consent is taken only when the row says
   * so AND the owner attested it. One salon only. Owner only (controller).
   */
  async importCustomers(user: AuthenticatedUser, dto: { rows?: unknown[]; source?: string; consentAttested?: boolean }, now = new Date()) {
    const tenantId = this.tenantId(user);
    const rows = Array.isArray(dto.rows) ? dto.rows.slice(0, 1000) : [];
    const source = String(dto.source ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'CSV';
    type Ex = { id: string; lastName: string | null; phone: string | null; email: string | null; birthDate: Date | null; notes: string | null; smsConsent: boolean; importedAt: Date | null };
    const existing = (await this.prisma.customer.findMany({
      where: { tenantId },
      select: { id: true, lastName: true, phone: true, email: true, birthDate: true, notes: true, smsConsent: true, importedAt: true } as never,
      take: 50_000,
    })) as unknown as Ex[];
    const byPhone = new Map<string, Ex>(); const byEmail = new Map<string, Ex>();
    const index = (c: Ex) => { const t = phoneTail(c.phone); if (t && !byPhone.has(t)) byPhone.set(t, c); if (c.email) byEmail.set(c.email.toLowerCase(), c); };
    existing.forEach(index);

    const out = { created: 0, updated: 0, skipped: 0, pointsAdded: 0, pointsSkipped: 0, errors: [] as { row: number; reason: string }[] };
    for (let i = 0; i < rows.length; i++) {
      const r = normalizeImportRow((rows[i] ?? {}) as ImportIn);
      if (!r) { out.skipped++; if (out.errors.length < 50) out.errors.push({ row: i + 1, reason: 'no name, phone or email' }); continue; }
      const match = (r.phone ? byPhone.get(phoneTail(r.phone)) : undefined) ?? (r.email ? byEmail.get(r.email) : undefined) ?? null;
      const consent = r.smsOptIn && dto.consentAttested === true;
      const history = {
        ...(r.spentCents ? { importedSpentCents: r.spentCents } : {}),
        ...(r.visits ? { importedVisits: r.visits } : {}),
        ...(r.lastVisitAt ? { lastVisitAt: r.lastVisitAt } : {}),
        importSource: source, importedAt: now,
      };
      try {
        if (match) {
          const wasImported = Boolean(match.importedAt);
          const data: Record<string, unknown> = { ...history };
          if (!match.lastName && r.lastName) data.lastName = r.lastName;
          if (!match.phone && r.phone) data.phone = r.phone;
          if (!match.email && r.email && !byEmail.has(r.email)) data.email = r.email;
          if (!match.birthDate && r.birthDate) data.birthDate = r.birthDate;
          if (r.notes && !(match.notes ?? '').includes(r.notes)) data.notes = [match.notes, r.notes].filter(Boolean).join('\n').slice(0, 2000);
          if (consent && !match.smsConsent) { data.smsConsent = true; data.smsConsentAt = now; }
          await this.prisma.customer.updateMany({ where: { id: match.id, tenantId }, data: data as never });
          if (r.points) {
            if (wasImported) out.pointsSkipped++;
            else out.pointsAdded += await this.creditPoints(tenantId, match.id, r.points, `Imported from ${source}`, 'import');
          }
          match.importedAt = now; if (data.email) { match.email = r.email; index(match); } if (data.phone) { match.phone = r.phone; index(match); }
          out.updated++;
        } else {
          const email = r.email && !byEmail.has(r.email) ? r.email : null;
          const c = (await this.prisma.customer.create({
            data: {
              tenantId, firstName: r.firstName, lastName: r.lastName, phone: r.phone, email, birthDate: r.birthDate, notes: r.notes,
              ...history, ...(consent ? { smsConsent: true, smsConsentAt: now } : {}),
            } as never,
            select: { id: true },
          })) as { id: string };
          if (r.points) out.pointsAdded += await this.creditPoints(tenantId, c.id, r.points, `Imported from ${source}`, 'import');
          index({ id: c.id, lastName: r.lastName, phone: r.phone, email, birthDate: r.birthDate, notes: r.notes, smsConsent: consent, importedAt: now });
          out.created++;
        }
      } catch (e) {
        out.skipped++;
        if (out.errors.length < 50) out.errors.push({ row: i + 1, reason: String((e as Error)?.message ?? e).slice(0, 120) });
      }
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'customers.imported', resourceType: 'tenant', resourceId: tenantId, metadata: { source, rows: rows.length, created: out.created, updated: out.updated, skipped: out.skipped, consentAttested: dto.consentAttested === true } });
    return out;
  }

  /** Add (or, negative, take away) points with a ledger line; the balance never goes below 0. */
  private async creditPoints(tenantId: string, customerId: string, points: number, reason: string, refType: string): Promise<number> {
    const c = await this.prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { loyaltyPoints: true } });
    if (!c) return 0;
    const balanceAfter = Math.max(0, c.loyaltyPoints + points);
    const delta = balanceAfter - c.loyaltyPoints;
    if (!delta) return 0;
    await this.prisma.customer.updateMany({ where: { id: customerId, tenantId }, data: { loyaltyPoints: balanceAfter } });
    await this.prisma.loyaltyTransaction.create({ data: { tenantId, customerId, points: delta, balanceAfter, reason: reason.slice(0, 200), refType, refId: customerId } });
    return delta;
  }

  /** "Cộng / trừ điểm" by hand, with a reason. Owner only (controller). */
  async adjustPoints(user: AuthenticatedUser, id: string, dto: { points: number; reason?: string }) {
    const tenantId = this.tenantId(user);
    const c = await this.prisma.customer.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!c) throw new NotFoundException('Customer not found');
    const pts = Math.round(Number(dto.points));
    if (!Number.isFinite(pts) || pts === 0) throw new BadRequestException('Enter the points to add or remove.');
    const delta = await this.creditPoints(tenantId, id, pts, (dto.reason ?? '').trim() || (pts > 0 ? 'Added by the salon' : 'Removed by the salon'), 'manual');
    await this.audit.log({ tenantId, userId: user.userId, action: 'customer.points_adjusted', resourceType: 'customer', resourceId: id, metadata: { points: delta } });
    return this.getById(user, id);
  }

  /** The record fields this salon's industry keeps on a customer, for the form. */
  async industryFieldDefs(user: AuthenticatedUser) {
    const industry = await this.industryOf(this.tenantId(user));
    return { industry, ...fieldsFor(industry) };
  }

  /** List the salon's customers, newest first, with booking + no-show counts. */
  async list(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const customers = await this.prisma.customer.findMany({
      where: { tenantId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        createdAt: true,
        birthDate: true,
        loyaltyPoints: true,
        _count: { select: { appointments: true } },
      },
      orderBy: { createdAt: 'desc' },
      // The whole list: the page searches, sorts and pages it itself. It was
      // cut at 500, so a salon that imported 2,700 clients saw only the newest
      // 500 and could not find the rest.
      take: CUSTOMER_LIST_MAX,
    });
    // No-show count per customer (drives the "repeat no-show" risk flag).
    const grouped = await this.prisma.appointment.groupBy({
      by: ['customerId'],
      where: { tenantId, status: 'NO_SHOW' },
      _count: { _all: true },
    });
    const noShowById = new Map(grouped.map((g) => [g.customerId, g._count._all]));
    // The line-of-business record (a real-estate lead's stage shows in the list).
    // Read on its own, typed loosely: a dev machine's client may predate the column.
    const recs = (await this.prisma.customer.findMany({
      where: { tenantId },
      select: { id: true, industryFields: true } as never,
      take: CUSTOMER_LIST_MAX,
    }).catch(() => [])) as unknown as { id: string; industryFields?: unknown }[];
    const recById = new Map(recs.map((r) => [r.id, r.industryFields]));
    return customers.map((c) => ({ ...c, noShowCount: noShowById.get(c.id) ?? 0, industryFields: (recById.get(c.id) ?? {}) as Record<string, string | number> }));
  }

  /** Typeahead for the POS/front desk: match by name or phone. Tenant-scoped. */
  async search(user: AuthenticatedUser, q: string) {
    const tenantId = this.tenantId(user);
    const term = (q ?? '').trim();
    if (term.length < 2) return [];
    const digits = term.replace(/[^\d]/g, '');
    const select = { id: true, firstName: true, lastName: true, phone: true, email: true, loyaltyPoints: true } as const;
    const or: Prisma.CustomerWhereInput[] = [
      { firstName: { contains: term, mode: 'insensitive' } },
      { lastName: { contains: term, mode: 'insensitive' } },
    ];
    if (term.includes('@')) or.push({ email: { contains: term, mode: 'insensitive' } });
    if (digits.length >= 3) or.push({ phone: { contains: digits } });
    // A full number finds the person however it was typed back then:
    // "+1 512-523-5123", "15125235123" and "5125235123" are the same customer.
    if (digits.length >= 7) or.push({ phone: { contains: digits.slice(-7) } });
    const rows = await this.prisma.customer.findMany({ where: { tenantId, OR: or }, select, orderBy: { createdAt: 'desc' }, take: 30 });
    let keep = rows;
    if (digits.length >= 7) {
      const dial = await this.dialFor(tenantId);
      const want = toE164(term, dial);
      const low = term.toLowerCase();
      keep = rows.filter((r) =>
        `${r.firstName} ${r.lastName ?? ''}`.toLowerCase().includes(low)
        || (r.phone ?? '').replace(/\D/g, '').includes(digits)
        || (!!want && toE164(r.phone, dial) === want));
    }
    return keep.slice(0, 8);
  }

  /**
   * rt258 — every visit of ONE client of this salon, newest first: date, what was
   * done, who did it, how it ended. Bookings (not cancelled) and finished walk-ins,
   * plus the count carried over from the salon's old system. Tenant-scoped: a
   * client of another salon reads as not found.
   */
  async visits(user: AuthenticatedUser, id: string) {
    type WalkRow = { id: string; doneAt: Date | null; createdAt: Date; items: unknown; service: { id: string; name: string } | null; assignedStaff: { firstName: string; lastName: string | null } | null };
    const tenantId = this.tenantId(user);
    const c = await this.prisma.customer.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!c) throw new NotFoundException('Customer not found');
    const [appts, walkIns, rec] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { tenantId, customerId: id, status: { not: 'CANCELLED' } },
        select: { id: true, startTime: true, status: true, addons: true, service: { select: { id: true, name: true } }, assignedStaff: { select: { firstName: true, lastName: true } } },
        orderBy: { startTime: 'desc' },
        take: 300,
      }).catch(() => []),
      (this.prisma as unknown as { walkIn: { findMany: (a: unknown) => Promise<WalkRow[]> } }).walkIn.findMany({
        where: { tenantId, customerId: id, status: 'DONE' },
        select: { id: true, doneAt: true, createdAt: true, items: true, service: { select: { id: true, name: true } }, assignedStaff: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }).catch((): WalkRow[] => []),
      this.prisma.customer.findFirst({ where: { id, tenantId }, select: { importedVisits: true, lastVisitAt: true } as never }).catch(() => null) as Promise<{ importedVisits?: number; lastVisitAt?: Date | null } | null>,
    ]);
    const nameOf = (s: { firstName: string; lastName: string | null } | null) => (s ? `${s.firstName}${s.lastName ? ` ${s.lastName}` : ''}` : null);
    const now = Date.now();
    const rows = [
      ...appts.map((a) => ({
        kind: 'booking' as const, at: a.startTime, status: String(a.status),
        upcoming: a.startTime.getTime() > now && String(a.status) !== 'NO_SHOW',
        services: appointmentServices(a).map((x) => x.name), staff: nameOf(a.assignedStaff),
      })),
      ...walkIns.map((w) => ({
        kind: 'walkin' as const, at: w.doneAt ?? w.createdAt, status: 'DONE', upcoming: false,
        services: walkInServices(w).map((x) => x.name), staff: nameOf(w.assignedStaff),
      })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    const came = rows.filter((r) => !r.upcoming && r.status !== 'NO_SHOW');
    return {
      visits: came.length,
      noShows: rows.filter((r) => r.status === 'NO_SHOW').length,
      upcoming: rows.filter((r) => r.upcoming).length,
      pastSystem: { visits: rec?.importedVisits ?? 0, lastVisitAt: rec?.lastVisitAt ?? null },
      rows: rows.map((r) => ({ ...r, at: r.at.toISOString() })),
    };
  }

  /**
   * The booking form's customer search: the same matches as `search`, each
   * with the facts that make a returning customer one tap — visits, last
   * visit (services + technician), favourite technician, top services,
   * no-shows, notes. Bounded: at most 8 customers, 60 rows each, and every
   * query carries this salon's tenantId. See ./customer-history.
   */
  async lookup(user: AuthenticatedUser, q: string) {
    type WalkRow = { customerId: string | null; doneAt: Date | null; createdAt: Date; items: unknown; service: { id: string; name: string } | null; assignedStaff: { id: string; firstName: string; lastName: string | null } | null };
    const tenantId = this.tenantId(user);
    const base = await this.search(user, q);
    if (!base.length) return [];
    const ids = base.map((c) => c.id);
    const now = new Date();
    const [appts, walkIns, notes] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { tenantId, customerId: { in: ids }, status: { not: 'CANCELLED' } },
        select: { customerId: true, startTime: true, status: true, assignedStaffId: true, addons: true, service: { select: { id: true, name: true } }, assignedStaff: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: { startTime: 'desc' },
        take: 60 * ids.length,
      }).catch(() => []),
      (this.prisma as unknown as { walkIn: { findMany: (a: unknown) => Promise<WalkRow[]> } }).walkIn.findMany({
        where: { tenantId, customerId: { in: ids }, status: 'DONE' },
        select: { customerId: true, doneAt: true, createdAt: true, items: true, service: { select: { id: true, name: true } }, assignedStaff: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 60 * ids.length,
      }).catch((): WalkRow[] => []),
      this.prisma.customer.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, notes: true, birthDate: true, createdAt: true } }).catch((): { id: string; notes: string | null; birthDate: Date | null; createdAt: Date }[] => []),
    ]);
    const nameOf = (s: { firstName: string; lastName: string | null } | null) => (s ? `${s.firstName}${s.lastName ? ` ${s.lastName}` : ''}` : null);
    const rows: VisitRow[] = [
      ...appts.map((a) => ({
        customerId: a.customerId, at: a.startTime, status: String(a.status), staffId: a.assignedStaffId ?? null,
        staffName: nameOf(a.assignedStaff), services: appointmentServices(a),
      })),
      ...walkIns.filter((w) => w.customerId).map((w) => ({
        customerId: w.customerId as string, at: w.doneAt ?? w.createdAt, status: 'DONE', staffId: w.assignedStaff?.id ?? null,
        staffName: nameOf(w.assignedStaff), services: walkInServices(w),
      })),
    ];
    const hist = historiesOf(ids, rows, now);
    const noteBy = new Map(notes.map((n) => [n.id, n]));
    return base.map((c) => {
      const h = hist.get(c.id) as CustomerHistory;
      const n = noteBy.get(c.id);
      return {
        ...c,
        notes: n?.notes ?? null,
        birthDate: n?.birthDate ?? null,
        since: n?.createdAt ?? null,
        history: {
          visits: h.visits, noShows: h.noShows, upcomingAt: h.upcomingAt,
          last: h.last ? { at: h.last.at, services: h.last.services, staff: h.last.staffId ? { id: h.last.staffId, name: h.last.staffName ?? '' } : null } : null,
          favoriteStaff: h.favoriteStaff, topServices: h.topServices,
        },
      };
    });
  }

  /** The salon's calling code: its country, else its timezone. */
  private async dialFor(tenantId: string): Promise<string> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true, timezone: true } }).catch(() => null);
    return dialCodeFor(t?.market ?? null, t?.timezone ?? null);
  }

  /**
   * This salon's customer with this phone number, however either side was
   * written (with or without +1 / 0, spaces, dashes). Only ever inside one salon.
   */
  /** This salon's customer with this phone (as typed or in E.164), or null. Tenant-scoped. */
  async findByPhone(tenantId: string, raw: string) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7) return null;
    const dial = await this.dialFor(tenantId);
    const want = toE164(raw, dial);
    const rows = await this.prisma.customer.findMany({
      where: { tenantId, phone: { contains: digits.slice(-7) } },
      select: { id: true, firstName: true, email: true, phone: true, birthDate: true, emailAskedAt: true },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    return rows.find((r) => r.phone === raw)
      ?? rows.find((r) => !!want && toE164(r.phone, dial) === want)
      ?? null;
  }

  /**
   * The desk corrects who a booked / checked-in visit is for ("my name is
   * spelled Ngoc", "use my new number"). Returns the customer the visit
   * should point to — always one of THIS salon's records:
   *
   *   - the phone now belongs to ANOTHER of the salon's clients → that client
   *     (the visit was filed under the wrong person; nobody is renamed);
   *   - otherwise the visit's own client → corrected in place (an email that
   *     another client already uses is left alone, and said so);
   *   - no client yet (a guest of a party) → found or created from the new
   *     phone / email, or none when there is neither.
   */
  async correctVisitContact(
    tenantId: string,
    currentId: string | null,
    input: { firstName: string; lastName?: string | null; phone?: string | null; email?: string | null; birthDate?: string | null },
  ): Promise<{ customerId: string | null; switched: boolean; emailSkipped: boolean }> {
    const firstName = (input.firstName ?? '').trim().slice(0, 80);
    if (!firstName) throw new BadRequestException('A name is required.');
    const lastName = input.lastName === undefined ? undefined : ((input.lastName ?? '').trim().slice(0, 80) || null);
    const phone = this.normPhone(input.phone);
    const email = (input.email ?? '').trim().toLowerCase() || null;
    const birth = (() => {
      if (!input.birthDate) return null;
      const d = new Date(input.birthDate);
      return isNaN(d.getTime()) ? null : d;
    })();
    const current = currentId ? await this.prisma.customer.findFirst({ where: { id: currentId, tenantId }, select: { id: true } }) : null;

    const other = phone ? await this.findByPhone(tenantId, phone) : null;
    if (other && other.id !== current?.id) {
      // Filed under the wrong person: point the visit at the right one and
      // fill in only what that record is missing.
      const patch: Record<string, unknown> = {};
      if (!other.firstName || other.firstName === 'Walk-in') patch.firstName = firstName;
      if (birth && !other.birthDate) patch.birthDate = birth;
      if (Object.keys(patch).length) await this.prisma.customer.updateMany({ where: { id: other.id, tenantId }, data: patch });
      return { customerId: other.id, switched: true, emailSkipped: false };
    }

    if (current) {
      const data: Record<string, unknown> = { firstName };
      if (lastName !== undefined) data.lastName = lastName;
      if (phone) data.phone = phone;
      if (birth) data.birthDate = birth;
      let emailSkipped = false;
      if (email) {
        const taken = await this.prisma.customer.findFirst({ where: { tenantId, email: { equals: email, mode: 'insensitive' }, NOT: { id: current.id } }, select: { id: true } });
        if (taken) emailSkipped = true; else data.email = email;
      }
      await this.prisma.customer.updateMany({ where: { id: current.id, tenantId }, data: data as never });
      return { customerId: current.id, switched: false, emailSkipped };
    }

    const made = await this.findOrCreateByContact(tenantId, { firstName, lastName: lastName ?? null, phone, email, birthDate: input.birthDate ?? null });
    return { customerId: made?.id ?? null, switched: !!made, emailSkipped: false };
  }

  /** Front-desk quick-add (POS): find-or-create by phone/email, return a brief. */
  async quickCreate(
    user: AuthenticatedUser,
    dto: { firstName?: string; lastName?: string; phone?: string; email?: string; birthDate?: string },
  ) {
    const tenantId = this.tenantId(user);
    const c = await this.findOrCreateByContact(tenantId, dto);
    if (!c) throw new BadRequestException('A phone number or email is required to add a customer.');
    await this.audit.log({ tenantId, userId: user.userId, action: 'customer.created', resourceType: 'customer', resourceId: c.id });
    return c;
  }

  private normPhone(p?: string | null): string | null {
    const v = (p ?? '').replace(/[^\d+]/g, '');
    return v.replace(/\D/g, '').length >= 7 ? v : null;
  }

  /**
   * Find an existing customer by phone (the salon's natural key), else by email,
   * else create one. Returns a brief, or null when there's nothing to key on
   * (no phone and no email — we don't create anonymous duplicates). Backfills
   * missing name/phone/email on an existing row without overwriting good data.
   */
  async findOrCreateByContact(
    tenantId: string,
    input: { firstName?: string | null; lastName?: string | null; phone?: string | null; email?: string | null; birthDate?: string | null },
  ) {
    const phone = this.normPhone(input.phone);
    const email = (input.email ?? '').trim().toLowerCase() || null;
    const firstName = (input.firstName ?? '').trim().slice(0, 80) || 'Walk-in';
    const lastName = (input.lastName ?? '').trim().slice(0, 80) || null;
    // Optional birthday — only used if valid. Saved on create; backfilled onto an
    // existing customer only when they don't already have one (never overwrite).
    const birth = (() => {
      if (!input.birthDate) return null;
      const d = new Date(input.birthDate);
      return isNaN(d.getTime()) ? null : d;
    })();

    let existing = phone ? await this.findByPhone(tenantId, phone) : null;
    // Emails were not always stored lower-case — match them the way people read them.
    const byEmail = (e: string) => this.prisma.customer.findFirst({ where: { tenantId, email: { equals: e, mode: 'insensitive' } }, select: { id: true, firstName: true, email: true, phone: true, birthDate: true, emailAskedAt: true } });
    if (!existing && email) existing = await byEmail(email);
    if (existing) {
      const patch: Record<string, unknown> = {};
      if (phone && !existing.phone) patch.phone = phone;
      // Backfill the email only when no OTHER customer of this salon already has
      // it. The phone matched one person and the email another: writing it here
      // broke the (tenantId, email) unique key and the till showed
      // "Internal server error" on "Lưu khách".
      if (email && !existing.email) {
        const other = await byEmail(email);
        if (!other || other.id === existing.id) patch.email = email;
      }
      if ((!existing.firstName || existing.firstName === 'Walk-in') && firstName !== 'Walk-in') patch.firstName = firstName;
      if (birth && !existing.birthDate) patch.birthDate = birth;
      if (Object.keys(patch).length) await this.prisma.customer.updateMany({ where: { id: existing.id, tenantId }, data: patch });
      return this.brief(tenantId, existing.id);
    }
    if (!phone && !email) return null; // nothing to dedupe on → skip
    try {
      const created = await this.prisma.customer.create({ data: { tenantId, firstName, lastName, phone, email, birthDate: birth }, select: { id: true } });
      return this.brief(tenantId, created.id);
    } catch (e) {
      // Two tills saving the same new customer at once: the second one gets the first one's row.
      if ((e as { code?: string })?.code === 'P2002' && email) {
        const again = await byEmail(email);
        if (again) return this.brief(tenantId, again.id);
      }
      throw e;
    }
  }

  private brief(tenantId: string, id: string) {
    return this.prisma.customer.findFirst({
      where: { id, tenantId },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true, loyaltyPoints: true },
    });
  }

  /** A single customer with their full history: bookings + payments + totals. */
  async getById(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        notes: true,
        birthDate: true,
        createdAt: true,
        ...({ neighborAt: true, neighborZip: true } as object),
        loyaltyPoints: true,
        loyaltyTransactions: {
          select: { id: true, points: true, balanceAfter: true, reason: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
        appointments: {
          select: {
            id: true,
            status: true,
            startTime: true,
            // The ids "Đặt lại" (book again) needs: same service, same technician.
            serviceId: true,
            assignedStaffId: true,
            service: { select: { name: true } },
            assignedStaff: { select: { firstName: true, lastName: true } },
            payments: { select: { id: true, amountCents: true, currency: true, status: true, type: true, createdAt: true } },
          },
          orderBy: { startTime: 'desc' },
          take: 100,
        },
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    // Till sales for this customer. A walk-in (and any retail sale) never has an
    // appointment, so counting only appointment payments showed a regular
    // customer as "$0.00 spent, no visits" — the money was in the salon's
    // reports but nowhere on their profile.
    const orders = await this.prisma.order.findMany({
      where: { tenantId, customerId: id, status: OrderStatus.PAID },
      select: {
        id: true, orderNumber: true, createdAt: true, currency: true,
        totalCents: true, tipCents: true, appointmentId: true,
        items: { select: { id: true, name: true, quantity: true, lineTotalCents: true, staffMemberId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Lifetime spend = money actually collected, counted once. An order raised
    // FROM a booking already produced that booking's payment rows, so those
    // orders are excluded here instead of being added twice.
    const payments = customer.appointments.flatMap((a) => a.payments);
    const apptSpent = payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amountCents, 0);
    const orderSpent = orders.filter((o) => !o.appointmentId).reduce((s, o) => s + o.totalCents, 0);
    const totalSpentCents = apptSpent + orderSpent;

    const completed = customer.appointments.filter((a) => a.status === 'COMPLETED').length;
    const noShows = customer.appointments.filter((a) => a.status === 'NO_SHOW').length;
    // A visit is a completed booking OR a walk-in sale at the till.
    const walkInSales = orders.filter((o) => !o.appointmentId);
    const lastApptVisit = customer.appointments[0]?.startTime ?? null;
    const lastSale = walkInSales[0]?.createdAt ?? null;
    const lastVisit = lastApptVisit && lastSale
      ? (lastApptVisit > lastSale ? lastApptVisit : lastSale)
      : (lastApptVisit ?? lastSale);

    // Her habits — favourite services, usual technician, usual day/time (common/customer-profile).
    const tz = (await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null))?.timezone ?? null;
    const profile = profileFrom([
      ...customer.appointments.filter((a) => a.status === 'COMPLETED').map((a) => ({
        at: a.startTime, services: [a.service?.name ?? ''].filter(Boolean),
        staff: a.assignedStaff ? a.assignedStaff.firstName : null,
        priceCents: a.payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amountCents, 0) || null,
      })),
      ...walkInSales.map((o) => ({ at: o.createdAt, services: o.items.map((i) => i.name), staff: null, priceCents: o.totalCents })),
    ], tz);

    // Read on its own (typed loosely): the generated client on a dev machine may predate the column.
    const rec = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      select: { industryFields: true, importedSpentCents: true, importedVisits: true, lastVisitAt: true, importSource: true, importedAt: true, smsConsent: true } as never,
    }).catch(() => null) as { industryFields?: unknown; importedSpentCents?: number; importedVisits?: number; lastVisitAt?: Date | null; importSource?: string | null; importedAt?: Date | null; smsConsent?: boolean } | null;
    // What the client spent and how often they came in the salon's previous system.
    const past = { spentCents: rec?.importedSpentCents ?? 0, visits: rec?.importedVisits ?? 0, lastVisitAt: rec?.lastVisitAt ?? null, source: rec?.importSource ?? null, importedAt: rec?.importedAt ?? null };

    // rt465: the points of the whole person (every profile with the same phone
    // or email) — what the client sees on their phone and what the till can spend.
    const person = await samePersonOf(this.prisma as never, tenantId, customer.id).catch(() => null);
    return {
      ...customer,
      loyaltyPointsTotal: person?.points ?? customer.loyaltyPoints,
      industryFields: (rec?.industryFields && typeof rec.industryFields === 'object' ? rec.industryFields : {}) as Record<string, string | number>,
      orders,
      profile,
      stats: {
        bookings: customer.appointments.length,
        completed,
        noShows,
        // Every paid visit, whether it started as a booking or a walk-in.
        // The old system's history counts too (shown apart as `past`).
        visits: completed + walkInSales.length + past.visits,
        walkInSales: walkInSales.length,
        totalSpentCents: totalSpentCents + past.spentCents,
        lastVisit: lastVisit && past.lastVisitAt ? (lastVisit > past.lastVisitAt ? lastVisit : past.lastVisitAt) : (lastVisit ?? past.lastVisitAt),
      },
      past,
      smsConsent: rec?.smsConsent ?? false,
    };
  }

  /** Edit a customer's profile (birthday + basic contact fields). Tenant-scoped. */
  async update(
    user: AuthenticatedUser,
    id: string,
    dto: { birthDate?: string | null; firstName?: string; lastName?: string | null; email?: string | null; phone?: string | null; notes?: string | null; industryFields?: Record<string, unknown>; pastSpentCents?: number; pastVisits?: number; lastVisitAt?: string | null; neighbor?: boolean },
  ) {
    const tenantId = this.tenantId(user);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId }, select: { id: true, industryFields: true } as never }) as { id: string; industryFields?: unknown } | null;
    if (!existing) throw new NotFoundException('Customer not found');
    const data: Record<string, unknown> = {};
    if ('birthDate' in dto) {
      const v = dto.birthDate ? new Date(dto.birthDate) : null;
      data.birthDate = v && !isNaN(v.getTime()) ? v : null;
    }
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName || null;
    if (dto.email !== undefined) data.email = dto.email || null;
    if (dto.phone !== undefined) data.phone = dto.phone || null;
    if (dto.notes !== undefined) data.notes = dto.notes || null;
    // History from the old system, entered by hand (same fields the import fills).
    if (dto.pastSpentCents !== undefined) data.importedSpentCents = Math.max(0, Math.round(Number(dto.pastSpentCents) || 0));
    if (dto.pastVisits !== undefined) data.importedVisits = Math.max(0, Math.round(Number(dto.pastVisits) || 0));
    if ('lastVisitAt' in dto) { const v = dto.lastVisitAt ? new Date(dto.lastVisitAt) : null; data.lastVisitAt = v && !isNaN(v.getTime()) ? v : null; }
    // rt754: every profile of this person, as when they join themselves
    if (dto.neighbor !== undefined) await setNeighbor(this.prisma, tenantId, id, dto.neighbor === true);
    // The line-of-business record: only THIS salon's industry's own fields.
    if (dto.industryFields !== undefined) {
      data.industryFields = cleanIndustryFields(await this.industryOf(tenantId), dto.industryFields, existing.industryFields);
    }
    // Scope the write by tenantId too (a forged id can't touch another tenant).
    try {
      await this.prisma.customer.updateMany({ where: { id, tenantId }, data: data as never });
    } catch (e) {
      // E-mail is unique per salon: say so instead of a 500.
      if ((e as { code?: string })?.code === 'P2002') throw new BadRequestException('Email này đã thuộc một khách khác của tiệm.');
      throw e;
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'customer.updated', resourceType: 'customer', resourceId: id, metadata: { fields: [...Object.keys(data), ...(dto.neighbor !== undefined ? ['neighbor'] : [])] } });
    return this.getById(user, id);
  }

  /** rt754: is this client a neighbour, asked from the booking or the till. */
  async neighbor(user: AuthenticatedUser, id: string) {
    return { neighbor: await neighborOf(this.prisma, this.tenantId(user), id) };
  }
  async setNeighbor(user: AuthenticatedUser, id: string, on: unknown) {
    const tenantId = this.tenantId(user); if (typeof on !== 'boolean') throw new BadRequestException('Cần member: true/false');
    if (!(await neighborOf(this.prisma, tenantId, id))) throw new BadRequestException('Tiệm chưa bật thành viên khu vực, hoặc không tìm thấy khách.');
    await setNeighbor(this.prisma, tenantId, id, on);
    await this.audit.log({ tenantId, userId: user.userId, action: on ? 'customer.neighbor_added' : 'customer.neighbor_removed', resourceType: 'customer', resourceId: id });
    return this.neighbor(user, id);
  }

  /**
   * Two profiles of one client (the desk made a new one instead of finding
   * hers) become one: everything that points at `fromId` — bookings, walk-ins,
   * bills, held bills, points, feedback, forms, chats, AI memory — moves to
   * `intoId`; the kept profile fills its blanks from the other, adds up the
   * points and imported history, and the other profile is removed. Both must
   * be this salon's; every write names the salon.
   */
  async merge(user: AuthenticatedUser, intoId: string, fromId: string) {
    const tenantId = this.tenantId(user);
    if (!fromId || fromId === intoId) throw new BadRequestException('Chọn hai hồ sơ khác nhau.');
    type C = { id: string; firstName: string; lastName: string | null; email: string | null; phone: string | null; otherContacts?: string[] | null; notes: string | null; birthDate: Date | null; loyaltyPoints: number; importedSpentCents: number; importedVisits: number; lastVisitAt: Date | null; referredById: string | null; smsConsent: boolean; smsConsentAt: Date | null; neighborAt?: Date | null; neighborZip?: string | null };
    const sel = { neighborAt: true, neighborZip: true, id: true, firstName: true, lastName: true, email: true, phone: true, otherContacts: true, notes: true, birthDate: true, loyaltyPoints: true, importedSpentCents: true, importedVisits: true, lastVisitAt: true, referredById: true, smsConsent: true, smsConsentAt: true } as never;
    const [into, from] = await Promise.all([
      this.prisma.customer.findFirst({ where: { id: intoId, tenantId }, select: sel }) as unknown as Promise<C | null>,
      this.prisma.customer.findFirst({ where: { id: fromId, tenantId }, select: sel }) as unknown as Promise<C | null>,
    ]);
    if (!into || !from) throw new NotFoundException('Customer not found');

    // Tables that point at a client, moved with one updateMany each.
    const MOVE = ['appointment', 'walkIn', 'order', 'heldBill', 'feedback', 'feedbackRequest', 'feedbackCase', 'clientFormEntry', 'clientFormLink', 'messengerThread', 'loyaltyTransaction', 'aiSession', 'aiCallbackTask'];
    const moved: Record<string, number> = {};
    await this.prisma.$transaction(async (tx) => {
      const db = tx as unknown as Record<string, { updateMany?: (a: unknown) => Promise<{ count: number }>; findFirst?: (a: unknown) => Promise<unknown>; deleteMany?: (a: unknown) => Promise<unknown> } | undefined>;
      for (const m of MOVE) {
        const r = await db[m]?.updateMany?.({ where: { tenantId, customerId: fromId }, data: { customerId: intoId } });
        if (r?.count) moved[m] = r.count;
      }
      // Whom she referred now count for the kept profile.
      await tx.customer.updateMany({ where: { tenantId, referredById: fromId }, data: { referredById: intoId } as never });
      // One AI memory per client: keep the kept profile's if it has one.
      const mem = db.customerMemory;
      if (mem?.findFirst && mem.updateMany && mem.deleteMany) {
        const has = await mem.findFirst({ where: { tenantId, customerId: intoId } });
        if (has) await mem.deleteMany({ where: { tenantId, customerId: fromId } });
        else await mem.updateMany({ where: { tenantId, customerId: fromId }, data: { customerId: intoId } });
      }
      await tx.customer.deleteMany({ where: { id: fromId, tenantId } });
      const notes = [into.notes, from.notes].filter((x) => x && x.trim()).join('\n');
      await tx.customer.updateMany({
        where: { id: intoId, tenantId },
        data: {
          lastName: into.lastName || from.lastName,
          email: into.email || from.email,
          phone: into.phone || from.phone,
          notes: notes || null,
          birthDate: into.birthDate ?? from.birthDate,
          loyaltyPoints: (into.loyaltyPoints ?? 0) + (from.loyaltyPoints ?? 0),
          importedSpentCents: (into.importedSpentCents ?? 0) + (from.importedSpentCents ?? 0),
          importedVisits: (into.importedVisits ?? 0) + (from.importedVisits ?? 0),
          lastVisitAt: [into.lastVisitAt, from.lastVisitAt].filter(Boolean).sort((a, b) => +b! - +a!)[0] ?? null,
          referredById: into.referredById ?? (from.referredById !== intoId ? from.referredById : null),
          neighborAt: into.neighborAt ?? from.neighborAt ?? null,
          neighborZip: into.neighborZip ?? from.neighborZip ?? null,
          smsConsent: into.smsConsent || from.smsConsent,
          smsConsentAt: into.smsConsentAt ?? from.smsConsentAt,
          // rt486: the removed profile's phone and email stay with the person.
          otherContacts: mergedContacts(into, from),
        } as never,
      });
    });
    await this.audit.log({
      tenantId, userId: user.userId, action: 'customer.merged', resourceType: 'customer', resourceId: intoId,
      metadata: { from: { id: from.id, name: `${from.firstName} ${from.lastName ?? ''}`.trim(), phone: from.phone, email: from.email }, moved },
    });
    return this.getById(user, intoId);
  }

  /**
   * rt486 — "Có thể là cùng một khách". A client booked at the desk with one
   * number and signs in online with an email that sits on an older profile:
   * two profiles, nothing in common but the name, so neither the account page
   * nor the wallet can join them on their own (joining strangers by name alone
   * would show one client another's bookings). The desk sees the candidates
   * here and merges with one tap. Full names of two words or more only; at
   * this salon only.
   */
  async maybeSame(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const db = this.prisma as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const c = await this.prisma.customer.findFirst({ where: { id, tenantId }, select: { id: true, firstName: true, lastName: true } });
    if (!c) throw new NotFoundException('Customer not found');
    const key = nameKey(c.firstName, c.lastName);
    const words = key.split(' ').filter(Boolean);
    if (words.length < 2 || key.length < 6 || /walk.?in|khach le|guest/.test(key)) return { items: [] };
    const tail = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim().split(/\s+/).pop() ?? '';
    const rows: Array<Record<string, any>> = await db.customer.findMany({ // eslint-disable-line @typescript-eslint/no-explicit-any
      where: { tenantId, id: { not: id }, OR: [{ firstName: { contains: tail, mode: 'insensitive' } }, { lastName: { contains: tail, mode: 'insensitive' } }] },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true, loyaltyPoints: true, createdAt: true, lastVisitAt: true },
      orderBy: { createdAt: 'asc' }, take: 300,
    });
    const hits = rows.filter((r) => nameKey(r.firstName, r.lastName) === key).slice(0, 5);
    const counts: Array<{ customerId: string; _count: { _all: number } }> = hits.length
      ? await db.appointment.groupBy({ by: ['customerId'], where: { tenantId, customerId: { in: hits.map((h) => h.id) } }, _count: { _all: true } }).catch(() => [])
      : [];
    const n = new Map(counts.map((x) => [x.customerId, x._count._all]));
    return {
      items: hits.map((h) => ({
        id: h.id, name: `${h.firstName} ${h.lastName ?? ''}`.trim(), phone: h.phone, email: h.email,
        points: h.loyaltyPoints ?? 0, bookings: n.get(h.id) ?? 0, since: h.createdAt, lastVisitAt: h.lastVisitAt,
      })),
    };
  }

  /** Delete a customer (and, by cascade, their appointments). Admin only. */
  async remove(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Customer not found');

    // A customer takes their appointments and loyalty ledger with them, so all
    // three go into the bin together — restoring a customer without their
    // history would be worse than not restoring at all.
    const appts = await this.prisma.appointment.findMany({ where: { tenantId, customerId: id } });
    const loyalty = await this.prisma.loyaltyTransaction.findMany({ where: { tenantId, customerId: id } });
    const label = `${existing.firstName} ${existing.lastName ?? ''}`.trim() + (existing.phone ? ` · ${existing.phone}` : '');

    await this.prisma.$transaction(async (tx) => {
      await this.trash.capture(tx, {
        tenantId, entity: 'customer', entityId: id, label,
        snapshot: { customer: existing, appointments: appts, loyalty },
        deletedByUserId: user.userId,
      });
      // deleteMany with tenantId is a safety net so a forged id can't touch another tenant.
      await tx.customer.deleteMany({ where: { id, tenantId } });
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'customer.deleted', resourceType: 'customer', resourceId: id });
    return { id, deleted: true };
  }
}
