import { basesOf } from '../content/media-store';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UploadsService } from '../uploads/uploads.service';
import { BookingsService } from '../bookings/bookings.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { hasCapability } from '../auth/capabilities';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { BOOKING_RULES_KEY } from '../settings/settings.constants';
import { currencyCode } from '../common/money';
import {
  DESIGN_KEY, KEEP_DAYS, MAX_PHOTOS, DesignSettings, cleanDesignInput, cleanDesignSettings, designAllowed, storagePath,
  levelSpan, endShiftMinutes, designQuoteText,
} from './design-photos';
import { NotificationsService } from '../notifications/notifications.service';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const OPEN: AppointmentStatus[] = [AppointmentStatus.PENDING, AppointmentStatus.ASSIGNED, AppointmentStatus.ACCEPTED, AppointmentStatus.CONFIRMED];
/** Uploads one appointment may make, all sends together: three photos, changed a few times. */
const MAX_UPLOADS = 12;

/**
 * rt469 — design photos a client sends for an appointment (./design-photos).
 *
 * Every read and write is scoped by the tenant: the public side through the
 * appointment's signed self-service token (it names one appointment, which
 * names one salon), the salon side through the signed-in user's tenant. A
 * technician sees only the appointments she is assigned; the desk (anyone with
 * the bookings capability) sees the whole salon.
 */
@Injectable()
export class DesignsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Designs');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
    private readonly bookings: BookingsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  // ---------------------------------------------------------------- settings

  private async industryOf(tenantId: string): Promise<string> {
    const [t, row] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null),
    ]);
    return resolveIndustry(row?.value ?? null, t?.businessType ?? null);
  }

  async settingsFor(tenantId: string): Promise<DesignSettings> {
    const [row, industry] = await Promise.all([
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: DESIGN_KEY } } }).catch(() => null),
      this.industryOf(tenantId),
    ]);
    return cleanDesignSettings(row?.value ?? null, industry);
  }

  /** rt517: prices the client may see — the design menu's switch AND the booking page's (rt516). */
  private async clientSeesPrices(tenantId: string, s: DesignSettings): Promise<boolean> {
    if (!s.showPrices || !s.levels.length) return false;
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BOOKING_RULES_KEY } } }).catch(() => null);
    return row?.value?.showPricesOnBooking !== false;
  }

  /** The salon's own currency (Settings › booking rules), USD when none is set. */
  private async currencyOf(tenantId: string): Promise<string> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BOOKING_RULES_KEY } } }).catch(() => null);
    return currencyCode(row?.value?.currency) ?? 'USD';
  }

  async getSettings(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const allowed = designAllowed(await this.industryOf(tenantId));
    return { ...(await this.settingsFor(tenantId)), allowed, currency: await this.currencyOf(tenantId) };
  }

  async saveSettings(user: AuthenticatedUser, raw: unknown) {
    const tenantId = this.scope(user);
    const industry = await this.industryOf(tenantId);
    if (!designAllowed(industry)) throw new BadRequestException('Design photos are only for nail, lash and hair salons.');
    const value = cleanDesignSettings(raw, industry);
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: DESIGN_KEY } },
      create: { tenantId, key: DESIGN_KEY, value },
      update: { value },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'design.settings_saved', resourceType: 'setting', resourceId: DESIGN_KEY, metadata: { enabled: value.enabled, levels: value.levels.length } });
    return { ...value, allowed: true, currency: await this.currencyOf(tenantId) };
  }

  // ----------------------------------------------------------------- public

  /** The appointment a self-service token names, with what the page needs. */
  private async apptByToken(token: string): Promise<Row> {
    const id = this.bookings.appointmentIdFromToken(token);
    if (!id) throw new NotFoundException('This link has expired or is invalid.');
    const a: Row = await this.db.appointment.findUnique({
      where: { id },
      select: {
        id: true, tenantId: true, status: true, startTime: true, priceCents: true, currency: true,
        assignedStaff: { select: { firstName: true } },
        tenant: { select: { name: true, timezone: true } },
      },
    });
    if (!a) throw new NotFoundException('This link has expired or is invalid.');
    return a;
  }

  private async ownPrefix(tenantId: string): Promise<string[]> {
    return (await basesOf(this.uploads).catch(() => [] as string[])).map((base) => `${base}/${tenantId.replace(/[^a-zA-Z0-9_-]/g, '')}/`);
  }

  private view(row: Row | null) {
    if (!row) return null;
    return {
      photos: Array.isArray(row.photos) ? row.photos as string[] : [],
      level: row.level ?? null,
      levelName: row.levelName ?? null,
      note: row.note ?? '',
      priceMinCents: row.priceMinCents ?? null,
      priceMaxCents: row.priceMaxCents ?? null,
      extraMinutes: row.extraMinutes ?? 0,
      /** rt517: 'salon' = a technician or the desk picked the level; anything else is only the client's old hint. */
      levelBy: row.levelBy ?? null,
      levelAt: row.levelAt ?? null,
      seen: Boolean(row.seenAt),
      seenAt: row.seenAt ?? null,
      updatedAt: row.updatedAt ?? null,
    };
  }

  /**
   * rt472 — before booking: does this salon take design photos, and what does
   * a design cost (the whole span of its levels)? So a client with a picture
   * knows the salon works from one BEFORE booking, instead of leaving.
   */
  async publicMenu(slug: string) {
    // rt473: tenants carry no currency column — selecting one made this lookup
    // fail quietly, and every salon answered "no designs".
    const t: Row = await this.db.tenant.findFirst({ where: { slug: String(slug ?? '').toLowerCase() }, select: { id: true } }).catch(() => null);
    if (!t) return { enabled: false };
    const s = await this.settingsFor(t.id);
    if (!s.enabled) return { enabled: false };
    const prices = await this.clientSeesPrices(t.id, s);
    return {
      enabled: true,
      currency: await this.currencyOf(t.id),
      minCents: prices ? Math.min(...s.levels.map((l) => l.minCents)) : null,
      maxCents: prices ? Math.max(...s.levels.map((l) => l.maxCents)) : null,
    };
  }

  /**
   * The send-a-design page. rt517: the client sends photos and a note only; the
   * level is the salon's, so the client sees the menu's whole range as a guide
   * and, once a technician has looked, the level they picked.
   */
  async publicGet(token: string) {
    const a = await this.apptByToken(token);
    const s = await this.settingsFor(a.tenantId);
    const row: Row = await this.db.appointmentDesign.findFirst({ where: { tenantId: a.tenantId, appointmentId: a.id } }).catch(() => null);
    const prices = await this.clientSeesPrices(a.tenantId, s);
    const v = this.view(row);
    const bySalon = v?.levelBy === 'salon';
    return {
      enabled: s.enabled,
      open: s.enabled && OPEN.includes(a.status) && new Date(a.startTime).getTime() > Date.now() - 60 * 60_000,
      showPrices: prices,
      // Kept empty: the client no longer picks a level (older pages read it).
      levels: [],
      minCents: prices ? Math.min(...s.levels.map((l) => l.minCents)) : null,
      maxCents: prices ? Math.max(...s.levels.map((l) => l.maxCents)) : null,
      currency: a.currency || (await this.currencyOf(a.tenantId)),
      servicePriceCents: prices ? (a.priceCents ?? 0) : 0,
      tech: a.assignedStaff?.firstName ?? null,
      salon: a.tenant?.name ?? '',
      maxPhotos: MAX_PHOTOS,
      design: v ? {
        ...v,
        level: bySalon ? v.level : null,
        levelName: bySalon ? v.levelName : null,
        priceMinCents: bySalon && prices ? v.priceMinCents : null,
        priceMaxCents: bySalon && prices ? v.priceMaxCents : null,
        extraMinutes: bySalon ? v.extraMinutes : 0,
      } : null,
    };
  }

  private async openAppt(token: string): Promise<Row> {
    const a = await this.apptByToken(token);
    const s = await this.settingsFor(a.tenantId);
    if (!s.enabled) throw new BadRequestException('This salon does not take design photos.');
    if (!OPEN.includes(a.status) || new Date(a.startTime).getTime() < Date.now() - 60 * 60_000) {
      throw new BadRequestException('This appointment can no longer be changed.');
    }
    return a;
  }

  /** One photo, before the send: stored in the salon's own folder. */
  async publicPhoto(token: string, dataUrl: string) {
    const a = await this.openAppt(token);
    const row: Row = await this.db.appointmentDesign.findFirst({ where: { tenantId: a.tenantId, appointmentId: a.id }, select: { id: true, uploads: true } }).catch(() => null);
    if ((row?.uploads ?? 0) >= MAX_UPLOADS) throw new BadRequestException('Too many photos for this appointment.');
    const url = await this.uploads.uploadDataUrl(a.tenantId, String(dataUrl ?? ''));
    await this.db.appointmentDesign.upsert({
      where: { appointmentId: a.id },
      create: { tenantId: a.tenantId, appointmentId: a.id, photos: [], uploads: 1 },
      update: { uploads: { increment: 1 } },
    });
    return { url };
  }

  /**
   * The send: photos and a note. rt517: whatever level an old page still sends
   * is ignored — the salon picks it. A level the salon already picked stays
   * (its time is on the appointment); the changed photo asks the tech to look again.
   */
  async publicSave(token: string, raw: unknown) {
    const a = await this.openAppt(token);
    const s = await this.settingsFor(a.tenantId);
    const input = cleanDesignInput(raw, s, await this.ownPrefix(a.tenantId));
    if (!input.photos.length && !input.note) throw new BadRequestException('Add a photo or a note.');
    const prev: Row = await this.db.appointmentDesign.findFirst({ where: { tenantId: a.tenantId, appointmentId: a.id }, select: { levelBy: true } }).catch(() => null);
    const keepSalonLevel = prev?.levelBy === 'salon';
    const data = {
      photos: input.photos,
      note: input.note || null,
      ...(keepSalonLevel ? {} : { level: null, levelName: null, priceMinCents: null, priceMaxCents: null, extraMinutes: 0 }),
      seenAt: null,
      seenBy: null,
    };
    const row: Row = await this.db.appointmentDesign.upsert({
      where: { appointmentId: a.id },
      create: { tenantId: a.tenantId, appointmentId: a.id, ...data },
      update: data,
    });
    await this.audit.log({ tenantId: a.tenantId, userId: null, action: 'design.sent', resourceType: 'appointment', resourceId: a.id, metadata: { photos: input.photos.length } });
    return { ok: true, design: (await this.publicGet(token)).design ?? this.view(row) };
  }

  // ------------------------------------------------------------------ salon

  private scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return tenantId;
  }

  /** A technician without the desk's bookings capability: her own appointments only. */
  private async ownStaffId(user: AuthenticatedUser, tenantId: string): Promise<string | null> {
    if (user.role !== UserRole.STAFF) return null;
    if (hasCapability(user.role, user.staffRole ?? null, 'bookings', user.staffCaps)) return null;
    const s: Row = await this.db.staffMember.findFirst({ where: { tenantId, userId: user.userId }, select: { id: true } });
    if (!s) throw new ForbiddenException('No staff profile is linked to this account');
    return s.id;
  }

  /** Which appointments in a window have a design — for the 📷 on the calendar. */
  async list(user: AuthenticatedUser, from?: string, to?: string) {
    const tenantId = this.scope(user);
    const staffId = await this.ownStaffId(user, tenantId);
    const f = from ? new Date(from) : new Date(Date.now() - 7 * 86400_000);
    const t = to ? new Date(to) : new Date(f.getTime() + 45 * 86400_000);
    if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) throw new BadRequestException('Bad date');
    const rows: Row[] = await this.db.appointmentDesign.findMany({
      where: {
        tenantId,
        appointment: { tenantId, startTime: { gte: f, lt: t }, ...(staffId ? { assignedStaffId: staffId } : {}) },
      },
      select: { appointmentId: true, photos: true, levelName: true, levelBy: true, seenAt: true, note: true },
      take: 500,
    });
    return rows
      .map((r) => ({ appointmentId: r.appointmentId, photos: Array.isArray(r.photos) ? r.photos.length : 0, level: r.levelBy === 'salon' ? (r.levelName ?? null) : null, seen: Boolean(r.seenAt), note: Boolean(r.note) }))
      .filter((r) => r.photos > 0 || r.note);
  }

  private async apptFor(user: AuthenticatedUser, appointmentId: string): Promise<{ tenantId: string; a: Row }> {
    const tenantId = this.scope(user);
    const staffId = await this.ownStaffId(user, tenantId);
    const a: Row = await this.db.appointment.findFirst({ where: { id: appointmentId, tenantId }, select: { id: true, assignedStaffId: true, currency: true } });
    if (!a) throw new NotFoundException('Appointment not found');
    if (staffId && a.assignedStaffId !== staffId) throw new ForbiddenException('Not your appointment');
    return { tenantId, a };
  }

  async get(user: AuthenticatedUser, appointmentId: string) {
    const { tenantId, a } = await this.apptFor(user, appointmentId);
    const row: Row = await this.db.appointmentDesign.findFirst({ where: { tenantId, appointmentId } });
    const v = this.view(row);
    if (!(v && (v.photos.length || v.note))) return null;
    const s = await this.settingsFor(tenantId);
    return { ...v, currency: a.currency || (await this.currencyOf(tenantId)), levels: s.levels };
  }

  async markSeen(user: AuthenticatedUser, appointmentId: string) {
    const { tenantId } = await this.apptFor(user, appointmentId);
    const r = await this.db.appointmentDesign.updateMany({ where: { tenantId, appointmentId }, data: { seenAt: new Date(), seenBy: user.userId } });
    if (!r.count) throw new NotFoundException('No design for this appointment');
    await this.audit.log({ tenantId, userId: user.userId, action: 'design.seen', resourceType: 'appointment', resourceId: appointmentId });
    return { ok: true };
  }

  /**
   * rt517 — the technician (or the desk) picks the design's level after looking
   * at the photo. Its minutes move the appointment's end by the difference from
   * what was applied before; its range is written on the design for checkout;
   * `notify` texts the client the level (and the price, unless the salon keeps
   * prices private). `level: null` takes the level off again.
   */
  async setLevel(user: AuthenticatedUser, appointmentId: string, body: unknown) {
    const { tenantId } = await this.apptFor(user, appointmentId);
    const b = (body && typeof body === 'object' ? body : {}) as { level?: unknown; notify?: unknown };
    const s = await this.settingsFor(tenantId);
    const key = b.level == null || b.level === '' ? null : String(b.level).slice(0, 40);
    const span = key ? levelSpan(s, key) : null;
    if (key && !span) throw new BadRequestException('Mức này không có trong bảng giá mẫu · Unknown level');
    const row: Row = await this.db.appointmentDesign.findFirst({ where: { tenantId, appointmentId } });
    if (!row) throw new NotFoundException('No design for this appointment');
    const a: Row = await this.db.appointment.findFirst({
      where: { id: appointmentId, tenantId },
      select: { id: true, status: true, startTime: true, endTime: true, priceCents: true, addons: true, assignedStaffId: true, currency: true, customer: { select: { firstName: true, phone: true } }, assignedStaff: { select: { firstName: true } }, tenant: { select: { name: true, timezone: true, market: true } } },
    });
    if (!a) throw new NotFoundException('Appointment not found');
    // The level is a LINE on the visit, like any extra: its minutes move the end,
    // its price joins the visit's price, and checkout picks it up with the rest.
    // A new level replaces the old line, so it is never counted twice.
    type Line = { id?: string; name?: string; priceCents?: number; durationMinutes?: number; kind?: string; staffMemberId?: string | null; rangeMinCents?: number; rangeMaxCents?: number };
    const lines: Line[] = Array.isArray(a.addons) ? [...(a.addons as Line[])] : [];
    const at = lines.findIndex((l) => l?.kind === 'design');
    const prevLine = at >= 0 ? lines[at] : null;
    // A design picked before levels became lines moved the end only (minutesApplied).
    const prevMinutes = prevLine ? Math.max(0, Number(prevLine.durationMinutes) || 0) : Math.max(0, Number(row.minutesApplied) || 0);
    const prevPrice = prevLine ? Math.max(0, Number(prevLine.priceCents) || 0) : 0;
    const line: Line | null = span ? {
      kind: 'design', name: `Design · ${span.name}`, priceCents: span.minCents, durationMinutes: span.minutes,
      rangeMinCents: span.minCents, rangeMaxCents: span.maxCents, staffMemberId: a.assignedStaffId ?? null,
    } : null;
    if (at >= 0) { if (line) lines[at] = line; else lines.splice(at, 1); } else if (line) lines.push(line);
    const shift = endShiftMinutes(prevMinutes, span?.minutes ?? 0);
    const priceShift = (span?.minCents ?? 0) - prevPrice;
    const open = OPEN.includes(a.status);
    let endTime: Date = new Date(a.endTime);
    if (open) {
      endTime = new Date(endTime.getTime() + shift * 60_000);
      if (endTime.getTime() <= new Date(a.startTime).getTime()) endTime = new Date(new Date(a.startTime).getTime() + 5 * 60_000);
      await this.db.appointment.updateMany({
        where: { id: appointmentId, tenantId },
        data: { endTime, priceCents: Math.max(0, (Number(a.priceCents) || 0) + priceShift), addons: lines },
      });
    }
    await this.db.appointmentDesign.updateMany({
      where: { tenantId, appointmentId },
      data: {
        level: span?.key ?? null, levelName: span?.name ?? null,
        priceMinCents: span ? span.minCents : null, priceMaxCents: span ? span.maxCents : null,
        extraMinutes: span?.minutes ?? 0, minutesApplied: open ? (span?.minutes ?? 0) : (row.minutesApplied ?? 0),
        levelBy: span ? 'salon' : null, levelAt: span ? new Date() : null,
        seenAt: row.seenAt ?? new Date(), seenBy: row.seenBy ?? user.userId,
      },
    });
    // Another booking of the same technician that now starts before this one ends.
    const clash: Row = open && shift > 0 && a.assignedStaffId ? await this.db.appointment.findFirst({
      where: { tenantId, assignedStaffId: a.assignedStaffId, id: { not: appointmentId }, status: { in: OPEN }, startTime: { lt: endTime, gte: new Date(a.startTime) } },
      select: { startTime: true }, orderBy: { startTime: 'asc' },
    }).catch(() => null) : null;
    let notified = false;
    if (span && b.notify === true && a.customer?.phone && this.notifications) {
      const vi = String(a.tenant?.market ?? '').toUpperCase() === 'VN' || String(a.tenant?.timezone ?? '').startsWith('Asia/Ho_Chi_Minh');
      const tz = a.tenant?.timezone || 'America/Chicago';
      const when = new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(a.startTime));
      const text = designQuoteText({
        salon: (a.tenant?.name ?? '').trim() || 'Salon', first: a.customer?.firstName ?? null, tech: a.assignedStaff?.firstName ?? null,
        level: span.name, minCents: span.minCents, maxCents: span.maxCents, minutes: span.minutes,
        currency: a.currency || (await this.currencyOf(tenantId)), showPrice: await this.clientSeesPrices(tenantId, s), when, vi,
      });
      try {
        const r = await this.notifications.send({ tenantId, channel: 'SMS' as never, recipient: a.customer.phone, body: text, relatedType: 'appointment', relatedId: appointmentId }) as unknown as { status?: string } | null;
        notified = !r || r.status !== 'FAILED';
      } catch { notified = false; }
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'design.level_set', resourceType: 'appointment', resourceId: appointmentId, metadata: { level: span?.key ?? null, shift, notified } });
    return { ok: true, design: await this.get(user, appointmentId), endTime: endTime.toISOString(), shiftMinutes: open ? shift : 0, clashAt: clash?.startTime ?? null, notified };
  }

  // -------------------------------------------------------------- retention

  onModuleInit() {
    const on = process.env.HOUSEKEEPING_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    setTimeout(() => void this.sweep(), 5 * 60_000).unref?.();
    this.timer = setInterval(() => void this.sweep(), 6 * 3600_000);
    this.timer.unref?.();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Photos of visits more than KEEP_DAYS ago: files deleted, then the rows. */
  async sweep(now = Date.now()): Promise<{ rows: number; files: number }> {
    try {
      const cutoff = new Date(now - KEEP_DAYS * 86400_000);
      const rows: Row[] = await this.db.appointmentDesign.findMany({
        where: { appointment: { startTime: { lt: cutoff } } },
        select: { id: true, photos: true },
        take: 200,
      });
      if (!rows.length) return { rows: 0, files: 0 };
      const bases = await basesOf(this.uploads).catch(() => [] as string[]);
      const paths = rows.flatMap((r) => (Array.isArray(r.photos) ? r.photos : []).map((u: string) => bases.map((b) => storagePath(String(u), b)).find(Boolean) ?? null)).filter((p): p is string => !!p);
      const { deleted } = paths.length ? await this.uploads.deletePaths(paths) : { deleted: 0 };
      await this.db.appointmentDesign.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      if (rows.length) this.log.log(`Design photos: ${rows.length} old design(s) removed, ${deleted} file(s).`);
      return { rows: rows.length, files: deleted };
    } catch (e) {
      this.log.warn(`Design sweep failed: ${(e as Error).message}`);
      return { rows: 0, files: 0 };
    }
  }
}
