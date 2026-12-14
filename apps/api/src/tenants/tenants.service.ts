import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, TenantStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashSecret } from '../auth/password.util';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { ListTenantsDto } from './dto/list-tenants.dto';
import { uniqueSlug } from './slug.util';
import { INDUSTRY_KEY, industryDef, resolveIndustry, writeIndustry } from '../common/industry';
import { presetFor } from '../common/markets';
import { addDaysToKey, dayKeyTz, startOfDayTz } from '../common/salon-time';
import { buildDemoBookings, demoAllowed, DEMO_CUSTOMERS, DEMO_SERVICES, DEMO_STAFF, DEMO_TENANT_KEY } from './demo-salon';
import {
  BOOKING_RULES_KEY, COMPANY_EXTRA_KEY, POS_SETTINGS_KEY,
  DEFAULT_BOOKING_RULES, DEFAULT_COMPANY_EXTRA, DEFAULT_POS_SETTINGS,
  NOTIFICATION_SETTINGS_KEY, REMINDER_SETTINGS_KEY, DEFAULT_REMINDER_SETTINGS,
} from '../settings/settings.constants';

const TENANT_PUBLIC_SELECT = {
  id: true,
  name: true,
  slug: true,
  status: true,
  market: true,
  timezone: true,
  businessType: true,
  city: true,
  region: true,
  postalCode: true,
  commissionPct: true,
  nearbyZips: true,
  contactEmail: true,
  planId: true,
  subscriptionStatus: true,
  billingExempt: true,
  accessUntil: true,
  accountGroupId: true,
  featureOverrides: true,
  plan: { select: { name: true, maxStaff: true, posEnabled: true, onlinePaymentEnabled: true, multiLocationEnabled: true, whiteLabelEnabled: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TenantSelect;

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- Multi-branch (chain) account groups -------------------------------

  /** All chain groups with their branches + linked chain users (grouping UI). */
  async listGroups() {
    return this.prisma.accountGroup.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        createdAt: true,
        tenants: { where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } },
        users: { select: { id: true, email: true, role: true }, orderBy: { email: 'asc' } },
      },
    });
  }

  /** Create a chain group. */
  async createGroup(user: AuthenticatedUser, name: string) {
    const clean = (name ?? '').trim();
    if (!clean) throw new BadRequestException('Group name is required');
    const group = await this.prisma.accountGroup.create({ data: { name: clean }, select: { id: true, name: true } });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'group.created', resourceType: 'account_group', resourceId: group.id });
    return group;
  }

  /** Rename a chain group. */
  async renameGroup(user: AuthenticatedUser, groupId: string, name: string) {
    const clean = (name ?? '').trim();
    if (!clean) throw new BadRequestException('Group name is required');
    const g = await this.prisma.accountGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!g) throw new NotFoundException('Group not found');
    await this.prisma.accountGroup.update({ where: { id: groupId }, data: { name: clean } });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'group.renamed', resourceType: 'account_group', resourceId: groupId });
    return { id: groupId, name: clean };
  }

  /** Assign (or clear, with null) a salon's chain group. */
  async setTenantGroup(user: AuthenticatedUser, tenantId: string, accountGroupId: string | null) {
    const tenant = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } });
    if (!tenant) throw new NotFoundException('Salon not found');
    if (accountGroupId) {
      const g = await this.prisma.accountGroup.findUnique({ where: { id: accountGroupId }, select: { id: true } });
      if (!g) throw new NotFoundException('Group not found');
    }
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { accountGroupId: accountGroupId || null } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'group.tenant_set', resourceType: 'tenant', resourceId: tenantId });
    return { id: tenantId, accountGroupId: accountGroupId || null };
  }

  /** Link a user (by login email) to a chain group → that login can switch all its branches. */
  async linkUserToGroup(user: AuthenticatedUser, groupId: string, email: string) {
    const g = await this.prisma.accountGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!g) throw new NotFoundException('Group not found');
    const target = await this.prisma.user.findUnique({
      where: { email: (email ?? '').trim().toLowerCase() },
      select: { id: true, email: true },
    });
    if (!target) throw new NotFoundException('No user with that email');
    await this.prisma.user.update({ where: { id: target.id }, data: { accountGroupId: groupId } });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'group.user_linked', resourceType: 'user', resourceId: target.id });
    return { userId: target.id, email: target.email, accountGroupId: groupId };
  }

  /** Remove a user from their chain group. */
  async unlinkUserFromGroup(user: AuthenticatedUser, userId: string) {
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found');
    await this.prisma.user.update({ where: { id: userId }, data: { accountGroupId: null } });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'group.user_unlinked', resourceType: 'user', resourceId: userId });
    return { userId, accountGroupId: null };
  }

  /** Delete a chain group. Branches + linked users are simply unlinked (their own
   * data is untouched). */
  async deleteGroup(user: AuthenticatedUser, groupId: string) {
    const g = await this.prisma.accountGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!g) throw new NotFoundException('Group not found');
    await this.prisma.tenant.updateMany({ where: { accountGroupId: groupId }, data: { accountGroupId: null } });
    await this.prisma.user.updateMany({ where: { accountGroupId: groupId }, data: { accountGroupId: null } });
    await this.prisma.accountGroup.delete({ where: { id: groupId } });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'group.deleted', resourceType: 'account_group', resourceId: groupId });
    return { id: groupId, deleted: true };
  }

  /** List tenants (platform-wide). SUPER_ADMIN only. */
  async list(filters: ListTenantsDto) {
    const where: Prisma.TenantWhereInput = { deletedAt: null };
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { slug: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.tenant.findMany({
      where,
      select: {
        ...TENANT_PUBLIC_SELECT,
        _count: { select: { users: true, staffMembers: true } },
        // The salon's admin login email (first SALON_ADMIN) so the UI can show it.
        users: { where: { role: UserRole.SALON_ADMIN }, select: { email: true }, orderBy: { createdAt: 'asc' }, take: 1 },
        // Assigned AI-hotline number so the Super Admin can manage it inline.
        voiceLine: { select: { lumioNumber: true, enabled: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Each salon's industry, read in one query (key = industry, scoped to these ids).
    const inds = rows.length
      ? await this.prisma.setting.findMany({ where: { key: INDUSTRY_KEY, tenantId: { in: rows.map((r) => r.id) } }, select: { tenantId: true, value: true } }).catch(() => [])
      : [];
    const byTenant = new Map(inds.map((r) => [r.tenantId, r.value]));
    return rows.map((r) => ({ ...r, industry: resolveIndustry(byTenant.get(r.id) ?? null, (r as { businessType?: string }).businessType ?? null) }));
  }

  async getById(id: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id, deletedAt: null },
      select: TENANT_PUBLIC_SELECT,
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  /**
   * Creates a tenant + its first Salon Admin in a single transaction so we
   * never end up with a salon that has no way to log in.
   */
  async create(dto: CreateTenantDto, actor: AuthenticatedUser) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.adminEmail.trim().toLowerCase() },
    });
    if (existingUser) {
      throw new ConflictException('A user with this email already exists');
    }

    if (dto.planId) {
      const plan = await this.prisma.plan.findUnique({ where: { id: dto.planId } });
      if (!plan) {
        throw new BadRequestException('Invalid planId');
      }
    }

    // Build a unique slug from the name against existing slugs.
    const existingSlugs = await this.prisma.tenant.findMany({ select: { slug: true } });
    const slug = uniqueSlug(dto.name, new Set(existingSlugs.map((t) => t.slug)));

    const passwordHash = await hashSecret(dto.adminPassword);

    // One choice at creation, and everything that travels with it comes along.
    //
    // Before this, opening a Vietnamese salon meant creating it and then
    // hunting through three settings screens to fix timezone, currency,
    // decimals and tips — and every one of those getting missed has a real
    // cost. The wrong timezone books people at the wrong hour; a missing
    // decimals=0 quoted a 200,000d manicure as d2,000.
    //
    // An explicit timezone from the form still wins: the preset is a sensible
    // starting point, not an override of something the operator has stated.
    const preset = presetFor(dto.market);

    const tenant = await this.prisma.$transaction(async (tx) => {
      const created = await tx.tenant.create({
        data: {
          name: dto.name,
          slug,
          market: preset.market,
          timezone: dto.timezone ?? preset.tenant.timezone,
          contactEmail: dto.contactEmail ?? dto.adminEmail.trim().toLowerCase(),
          planId: dto.planId ?? null,
          subscriptions: dto.planId
            ? { create: { planId: dto.planId, status: 'TRIALING' } }
            : undefined,
        },
        select: TENANT_PUBLIC_SELECT,
      });

      await tx.user.create({
        data: {
          tenantId: created.id,
          role: UserRole.SALON_ADMIN,
          email: dto.adminEmail.trim().toLowerCase(),
          passwordHash,
          firstName: dto.adminFirstName ?? null,
          lastName: dto.adminLastName ?? null,
        },
      });

      // Written as full rows merged over the shipped defaults, so a salon never
      // starts with a half-populated settings blob. In the same transaction as
      // the tenant: a salon that exists with the wrong currency is worse than
      // one that failed to be created at all.
      const rows: { key: string; value: object }[] = [
        { key: COMPANY_EXTRA_KEY, value: { ...DEFAULT_COMPANY_EXTRA, ...preset.companyExtra } },
        { key: BOOKING_RULES_KEY, value: { ...DEFAULT_BOOKING_RULES, ...preset.bookingRules } },
        { key: POS_SETTINGS_KEY, value: { ...DEFAULT_POS_SETTINGS, ...preset.posSettings } },
      ];
      for (const row of rows) {
        await tx.setting.create({ data: { tenantId: created.id, key: row.key, value: row.value } });
      }

      return created;
    });

    await this.audit.log({
      tenantId: tenant.id,
      userId: actor.userId,
      action: 'tenant.created',
      resourceType: 'tenant',
      resourceId: tenant.id,
      metadata: { name: tenant.name, slug: tenant.slug, market: preset.market, adminEmail: dto.adminEmail.trim().toLowerCase() },
    });

    return tenant;
  }

  async update(id: string, dto: UpdateTenantDto, actor: AuthenticatedUser) {
    await this.getById(id); // 404 if missing

    // An industry carries its businessType with it (Nha khoa → SERVICE, Cà phê → RESTAURANT…).
    const industry = dto.industry ? industryDef(dto.industry) : undefined;
    if (dto.industry && !industry) throw new BadRequestException('Unknown industry');
    if (industry) dto.businessType = industry.businessType;

    if (dto.planId) {
      const plan = await this.prisma.plan.findUnique({ where: { id: dto.planId } });
      if (!plan) {
        throw new BadRequestException('Invalid planId');
      }
    }

    // Slug is the public booking URL (lumiobooking.com/book/<slug>). Normalise to a
    // URL-safe form and make sure no other salon already owns it.
    let slug: string | undefined;
    if (dto.slug !== undefined) {
      slug = dto.slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      if (slug.length < 2) throw new BadRequestException('Booking URL (slug) must be at least 2 characters — letters, numbers and hyphens only.');
      const clash = await this.prisma.tenant.findFirst({ where: { slug, id: { not: id }, deletedAt: null }, select: { id: true } });
      if (clash) throw new ConflictException('That booking URL (slug) is already used by another salon.');
    }

    const updated = await this.prisma.tenant.update({
      where: { id },
      data: {
        name: dto.name,
        slug,
        timezone: dto.timezone,
        planId: dto.planId,
        contactEmail: dto.contactEmail,
        businessType: dto.businessType,
        // Label and feature availability only. Changing the market of a salon
        // that already has priced services and booked appointments must not
        // rewrite its currency — that would change what real customers are
        // charged. Money stays where the salon set it, under Settings.
        ...(dto.market !== undefined ? { market: dto.market } : {}),
        // Location. Empty string means "clear it" — a wrong city left in place
        // skews every content suggestion, so it has to be removable, and the
        // engine handles null by saying it does not know rather than guessing.
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.region !== undefined ? { region: dto.region.trim().toUpperCase() || null } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() || null } : {}),
        // Out of range becomes null, not a clamped value: 150 is a typo, and
        // quietly saving 99 would hide it behind a believable margin.
        ...(dto.commissionPct !== undefined ? (() => {
          const n = Number(String(dto.commissionPct).trim());
          return { commissionPct: Number.isFinite(n) && n > 0 && n < 100 ? Math.round(n) : null };
        })() : {}),
        ...(dto.nearbyZips !== undefined ? { nearbyZips: dto.nearbyZips.trim() || null } : {}),
      },
      select: TENANT_PUBLIC_SELECT,
    });

    // A restaurant needs at least one "reservation service" so the booking core
    // (which requires a serviceId) works. Seed a default one the first time.
    if (dto.businessType === 'RESTAURANT' || dto.businessType === 'REAL_ESTATE') {
      const svcCount = await this.prisma.service.count({ where: { tenantId: id } });
      if (svcCount === 0) {
        await this.prisma.service.create({
          data: dto.businessType === 'RESTAURANT'
            ? { tenantId: id, name: 'Table reservation', durationMinutes: 90, priceCents: 0, currency: 'USD', isActive: true }
            : { tenantId: id, name: 'Consultation call', durationMinutes: 30, priceCents: 0, currency: 'USD', isActive: true },
        });
      }
    }

    // Moving a salon to another market moves its COUNTRY with it.
    //
    // These are two fields for one fact, and until now only one of them moved.
    // `market` decides SMS routing, feature availability and money; `country`
    // sits in the company settings and decides the dial code, address parsing —
    // and, until this release, which market-specific panels the settings screen
    // showed. So a shop moved to Vietnam had its messages switched to the
    // Vietnamese carrier while the screen that configures that carrier stayed
    // hidden, and nothing said why.
    //
    // Currency is deliberately NOT moved, for the reason stated above the
    // update: prices already quoted to real customers must not change meaning
    // because someone corrected a label.
    if (dto.market !== undefined) {
      const country = presetFor(dto.market).companyExtra.country;
      const row = await this.prisma.setting
        .findFirst({ where: { tenantId: id, key: 'company_extra' }, select: { id: true, value: true } })
        .catch(() => null);
      const cur = (row?.value ?? {}) as Record<string, unknown>;
      if (String(cur.country ?? '') !== country) {
        const next = { ...cur, country };
        if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: next as never } }).catch(() => undefined);
        else await this.prisma.setting.create({ data: { tenantId: id, key: 'company_extra', value: next as never } }).catch(() => undefined);
      }
    }

    // The setting, and the marketing trade, for THIS tenant only.
    if (industry) await writeIndustry(this.prisma as never, id, industry.key);

    await this.audit.log({
      tenantId: id,
      userId: actor.userId,
      action: 'tenant.updated',
      resourceType: 'tenant',
      resourceId: id,
      metadata: { ...dto },
    });

    return updated;
  }

  /** Change tenant status (suspend / reactivate / cancel) with audit trail. */
  private async setStatus(
    id: string,
    status: TenantStatus,
    action: string,
    actor: AuthenticatedUser,
  ) {
    await this.getById(id);
    const updated = await this.prisma.tenant.update({
      where: { id },
      data: { status, subscriptionStatus: status === 'ACTIVE' ? undefined : 'PAST_DUE' },
      select: TENANT_PUBLIC_SELECT,
    });
    await this.audit.log({
      tenantId: id,
      userId: actor.userId,
      action,
      resourceType: 'tenant',
      resourceId: id,
      metadata: { status },
    });
    return updated;
  }

  suspend(id: string, actor: AuthenticatedUser) {
    return this.setStatus(id, TenantStatus.SUSPENDED, 'tenant.suspended', actor);
  }

  reactivate(id: string, actor: AuthenticatedUser) {
    return this.setStatus(id, TenantStatus.ACTIVE, 'tenant.reactivated', actor);
  }

  /** Soft delete: mark cancelled + set deletedAt. Data is retained. */
  async remove(id: string, actor: AuthenticatedUser) {
    await this.getById(id);
    const updated = await this.prisma.tenant.update({
      where: { id },
      data: { status: TenantStatus.CANCELLED, deletedAt: new Date() },
      select: { id: true, status: true },
    });
    await this.audit.log({
      tenantId: id,
      userId: actor.userId,
      action: 'tenant.deleted',
      resourceType: 'tenant',
      resourceId: id,
    });
    return updated;
  }

  /** Super Admin resets a salon's admin login password. */
  async resetAdminPassword(id: string, password: string, actor: AuthenticatedUser) {
    await this.getById(id);
    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    const adminUser = await this.prisma.user.findFirst({
      where: { tenantId: id, role: UserRole.SALON_ADMIN },
      orderBy: { createdAt: 'asc' },
    });
    if (!adminUser) {
      throw new BadRequestException('This salon has no admin user to reset');
    }
    const passwordHash = await hashSecret(password);
    // passwordChangedAt forces the salon admin to sign in again (old tokens die).
    await this.prisma.user.update({ where: { id: adminUser.id }, data: { passwordHash, passwordChangedAt: new Date() } });
    await this.audit.log({
      tenantId: id,
      userId: actor.userId,
      action: 'tenant.admin_password_reset',
      resourceType: 'user',
      resourceId: adminUser.id,
    });
    return { ok: true, email: adminUser.email };
  }

  /**
   * Super Admin sets manual access for a salon, independent of billing:
   *  - billingExempt: free salon (always open).
   *  - accessUntil: lock the salon after this date (null = no expiry).
   * Status is recalculated immediately so the change takes effect at once.
   */
  /**
   * Fill a DEMO salon with invented services, technicians, customers and three
   * days of bookings (demo-salon.ts) — for the App Store reviewer's login, the
   * store screenshots and sales demos. Only into a demo salon (demoAllowed);
   * every row carries this salon's tenantId. Its notifications and reminders
   * are switched off, so a reviewer clicking around never messages anyone.
   * Run again any day: missing catalogue is added, and days that already have
   * bookings are left alone (no doubles).
   */
  async loadDemoData(id: string, actor: AuthenticatedUser, now = new Date()) {
    const t = await this.prisma.tenant.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, timezone: true } });
    if (!t) throw new NotFoundException('Tenant not found');
    const [mark, customers, appointments] = await Promise.all([
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId: id, key: DEMO_TENANT_KEY } } }),
      this.prisma.customer.count({ where: { tenantId: id } }),
      this.prisma.appointment.count({ where: { tenantId: id } }),
    ]);
    const allowed = demoAllowed({ name: t.name, marked: !!mark, customers, appointments });
    if (!allowed.ok) throw new BadRequestException(allowed.reason);
    const tz = t.timezone || 'America/Chicago';

    const result = await this.prisma.$transaction(async (tx) => {
      // Mark it, and keep it quiet: no booking emails / texts, no reminders.
      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: id, key: DEMO_TENANT_KEY } },
        update: { value: { demo: true, refreshedAt: now.toISOString() } },
        create: { tenantId: id, key: DEMO_TENANT_KEY, value: { demo: true, createdAt: now.toISOString() } },
      });
      const notif = await tx.setting.findUnique({ where: { tenantId_key: { tenantId: id, key: NOTIFICATION_SETTINGS_KEY } } });
      const quiet = { ...((notif?.value as object) ?? {}), emailCustomerOnBooking: false, emailAdminOnBooking: false, smsCustomerOnBooking: false, smsAdminOnBooking: false };
      await tx.setting.upsert({ where: { tenantId_key: { tenantId: id, key: NOTIFICATION_SETTINGS_KEY } }, update: { value: quiet }, create: { tenantId: id, key: NOTIFICATION_SETTINGS_KEY, value: quiet } });
      const rem = { ...DEFAULT_REMINDER_SETTINGS, enabled: false };
      await tx.setting.upsert({ where: { tenantId_key: { tenantId: id, key: REMINDER_SETTINGS_KEY } }, update: { value: rem }, create: { tenantId: id, key: REMINDER_SETTINGS_KEY, value: rem } });

      // Catalogue: added once (matched by name), never duplicated.
      const serviceId = new Map<string, string>();
      for (const s of DEMO_SERVICES) {
        const found = await tx.service.findFirst({ where: { tenantId: id, name: s.name }, select: { id: true } });
        const row = found ?? await tx.service.create({ data: { tenantId: id, name: s.name, durationMinutes: s.durationMinutes, priceCents: s.priceCents, currency: 'USD', isActive: true }, select: { id: true } });
        serviceId.set(s.key, row.id);
      }
      const staffId = new Map<string, string>();
      for (const st of DEMO_STAFF) {
        let row = await tx.staffMember.findFirst({ where: { tenantId: id, firstName: st.firstName, lastName: st.lastName }, select: { id: true } });
        if (!row) {
          row = await tx.staffMember.create({ data: { tenantId: id, firstName: st.firstName, lastName: st.lastName, isActive: true, takesAppointments: true } as never, select: { id: true } });
          await tx.staffWorkingHour.createMany({ data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ tenantId: id, staffMemberId: row!.id, dayOfWeek, startTime: '09:00', endTime: '19:00', isActive: true })) });
          await tx.staffService.createMany({ data: [...serviceId.values()].map((sid) => ({ tenantId: id, staffMemberId: row!.id, serviceId: sid })), skipDuplicates: true });
        }
        staffId.set(st.key, row.id);
      }
      const customerId = new Map<string, string>();
      for (const c of DEMO_CUSTOMERS) {
        const row = await tx.customer.upsert({
          where: { tenantId_email: { tenantId: id, email: c.email } },
          update: {},
          create: { tenantId: id, firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone },
          select: { id: true },
        });
        customerId.set(c.key, row.id);
      }

      // Bookings for today and the next two days — skipping days that already have some.
      const today = dayKeyTz(now, tz);
      const from = startOfDayTz(today, tz);
      const to = startOfDayTz(addDaysToKey(today, 3), tz);
      const have = await tx.appointment.findMany({ where: { tenantId: id, startTime: { gte: from, lt: to } }, select: { startTime: true } });
      const busy = new Set(have.map((a) => dayKeyTz(a.startTime, tz)));
      const rows = buildDemoBookings(now, tz, busy);
      if (rows.length) {
        await tx.appointment.createMany({
          data: rows.map((r) => ({
            tenantId: id,
            customerId: customerId.get(r.customerKey)!,
            serviceId: serviceId.get(r.serviceKey)!,
            assignedStaffId: r.staffKey ? staffId.get(r.staffKey) ?? null : null,
            status: r.status as never,
            startTime: r.startTime, endTime: r.endTime,
            priceCents: r.priceCents, currency: 'USD',
            source: r.source, notes: r.notes,
            confirmedAt: r.confirmedAt, completedAt: r.completedAt, arrivedAt: r.arrivedAt,
            cancelledAt: r.cancelledAt, cancelledBy: r.cancelledBy,
            assignedAt: r.staffKey ? r.createdAt : null,
            createdAt: r.createdAt,
          })),
        });
      }
      return { services: serviceId.size, staff: staffId.size, customers: customerId.size, bookingsCreated: rows.length, daysSkipped: [...busy] };
    }, { timeout: 30_000 });

    // A demo salon never runs out of trial.
    await this.prisma.tenant.update({ where: { id }, data: { billingExempt: true, status: TenantStatus.ACTIVE } });
    await this.audit.log({ tenantId: id, userId: actor.userId, action: 'tenant.demo_data_loaded', resourceType: 'tenant', resourceId: id, metadata: result });
    return result;
  }

  async setAccess(id: string, dto: { billingExempt?: boolean; accessUntil?: string | null }, actor: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findFirst({ where: { id, deletedAt: null }, select: { id: true, billingExempt: true, accessUntil: true } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const billingExempt = typeof dto.billingExempt === 'boolean' ? dto.billingExempt : tenant.billingExempt;
    let accessUntil: Date | null = tenant.accessUntil;
    if (dto.accessUntil !== undefined) accessUntil = dto.accessUntil ? new Date(dto.accessUntil) : null;

    // Decide the resulting status: open unless a non-exempt salon is past its date.
    const expired = !billingExempt && !!accessUntil && accessUntil.getTime() < Date.now();
    const status = expired ? TenantStatus.SUSPENDED : TenantStatus.ACTIVE;

    await this.prisma.tenant.update({ where: { id }, data: { billingExempt, accessUntil, status } });
    await this.audit.log({ tenantId: id, userId: actor.userId, action: 'tenant.access_updated', resourceType: 'tenant', resourceId: id, metadata: { billingExempt, accessUntil: accessUntil?.toISOString() ?? null, status } });
    return { id, billingExempt, accessUntil: accessUntil?.toISOString() ?? null, status };
  }

  /**
   * Super Admin overrides plan features for ONE salon, independent of its plan.
   * Keys mirror the Plan booleans. A value of true/false forces the feature on/off;
   * null (or omitted) removes the override so the salon follows its plan again.
   * This is how a Starter salon can be granted, say, POS as a one-off add-on.
   */
  async setFeatureOverrides(id: string, overrides: Record<string, boolean | number | null>, actor: AuthenticatedUser) {
    const KEYS = ['posEnabled', 'onlinePaymentEnabled', 'multiLocationEnabled', 'whiteLabelEnabled'];
    const tenant = await this.prisma.tenant.findFirst({ where: { id, deletedAt: null }, select: { id: true, featureOverrides: true } });
    if (!tenant) throw new NotFoundException('Tenant not found');
    const raw = tenant.featureOverrides;
    const current: Record<string, boolean | number> =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, boolean | number>) } : {};
    for (const k of KEYS) {
      if (!overrides || !(k in overrides)) continue;
      const v = overrides[k];
      if (v === true || v === false) current[k] = v;
      else delete current[k]; // null → follow the plan
    }
    // rt258: a staff limit for THIS salon, over its plan's. 0 = unlimited; null = follow the plan.
    if (overrides && 'maxStaff' in overrides) {
      const v = overrides.maxStaff;
      if (v === null || v === undefined || (v as unknown) === '') delete current.maxStaff;
      else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 10000) throw new BadRequestException('maxStaff must be a whole number from 0 (unlimited) to 10000');
        current.maxStaff = n;
      }
    }
    for (const k of Object.keys(current)) if (!KEYS.includes(k) && k !== 'maxStaff') delete current[k];
    await this.prisma.tenant.update({ where: { id }, data: { featureOverrides: current as Prisma.InputJsonValue } });
    await this.audit.log({ tenantId: id, userId: actor.userId, action: 'tenant.feature_overrides_updated', resourceType: 'tenant', resourceId: id, metadata: current as Prisma.InputJsonValue });
    return { id, featureOverrides: current };
  }

  /** Super Admin changes a salon's admin LOGIN email. */
  async updateAdminEmail(id: string, newEmail: string, actor: AuthenticatedUser) {
    await this.getById(id);
    const email = (newEmail ?? '').trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid email address');
    }
    const adminUser = await this.prisma.user.findFirst({
      where: { tenantId: id, role: UserRole.SALON_ADMIN },
      orderBy: { createdAt: 'asc' },
    });
    if (!adminUser) {
      throw new BadRequestException('This salon has no admin user');
    }
    if (email === adminUser.email) {
      return { ok: true, email };
    }
    const clash = await this.prisma.user.findUnique({ where: { email } });
    if (clash) {
      throw new ConflictException('That email is already used by another account');
    }
    await this.prisma.user.update({ where: { id: adminUser.id }, data: { email } });
    await this.audit.log({
      tenantId: id,
      userId: actor.userId,
      action: 'tenant.admin_email_changed',
      resourceType: 'user',
      resourceId: adminUser.id,
      metadata: { from: adminUser.email, to: email },
    });
    return { ok: true, email };
  }

  /** Plans list for the create/edit forms + plan management. */
  listPlans() {
    return this.prisma.plan.findMany({
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        currency: true,
        billingInterval: true,
        maxStaff: true,
        maxBookingsPerMonth: true,
        ...({ maxAdBuildsPerMonth: true } as object),
        posEnabled: true,
        onlinePaymentEnabled: true,
        multiLocationEnabled: true,
        whiteLabelEnabled: true,
        isActive: true,
        priceMonthlyCents: true,
        priceYearlyCents: true,
        trialDays: true,
        tagline: true,
        featuresJson: true,
        publicVisible: true,
        highlighted: true,
        sortOrder: true,
        stripePriceMonthlyId: true,
        stripePriceYearlyId: true,
        paypalPlanMonthlyId: true,
        paypalPlanYearlyId: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { priceMonthlyCents: 'asc' }],
    });
  }

  async createPlan(user: AuthenticatedUser, dto: PlanInput) {
    const plan = await this.prisma.plan.create({ data: this.planData(dto) });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'plan.created', resourceType: 'plan', resourceId: plan.id });
    return plan;
  }

  async updatePlan(user: AuthenticatedUser, id: string, dto: PlanInput) {
    const exists = await this.prisma.plan.findUnique({ where: { id } });
    if (!exists) throw new BadRequestException('Plan not found');
    const plan = await this.prisma.plan.update({ where: { id }, data: this.planData(dto) });
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'plan.updated', resourceType: 'plan', resourceId: id });
    return plan;
  }

  async deletePlan(user: AuthenticatedUser, id: string) {
    const exists = await this.prisma.plan.findUnique({ where: { id } });
    if (!exists) throw new BadRequestException('Plan not found');
    // Detach salons on this plan (planId is nullable) and remove its subscription
    // rows (planId is required, so they must go) before deleting the plan.
    await this.prisma.$transaction([
      this.prisma.tenant.updateMany({ where: { planId: id }, data: { planId: null } }),
      this.prisma.subscription.deleteMany({ where: { planId: id } }),
      this.prisma.plan.delete({ where: { id } }),
    ]);
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'plan.deleted', resourceType: 'plan', resourceId: id });
    return { ok: true };
  }

  private planData(dto: PlanInput) {
    // Keep legacy priceCents in sync with the monthly price for older readers.
    const monthly = dto.priceMonthlyCents ?? dto.priceCents ?? 0;
    return {
      name: dto.name,
      description: dto.description ?? null,
      priceCents: monthly,
      currency: dto.currency ?? 'USD',
      maxStaff: dto.maxStaff ?? null,
      maxBookingsPerMonth: dto.maxBookingsPerMonth ?? null,
      // rt409: AI ad builds a month; blank = the platform default.
      ...(dto.maxAdBuildsPerMonth === undefined ? {} : { maxAdBuildsPerMonth: Number.isInteger(dto.maxAdBuildsPerMonth) && (dto.maxAdBuildsPerMonth as number) >= 0 && (dto.maxAdBuildsPerMonth as number) <= 1000 ? dto.maxAdBuildsPerMonth : null }),
      posEnabled: dto.posEnabled ?? false,
      onlinePaymentEnabled: dto.onlinePaymentEnabled ?? false,
      multiLocationEnabled: dto.multiLocationEnabled ?? false,
      whiteLabelEnabled: dto.whiteLabelEnabled ?? false,
      isActive: dto.isActive ?? true,
      priceMonthlyCents: monthly,
      priceYearlyCents: dto.priceYearlyCents ?? 0,
      trialDays: dto.trialDays ?? 14,
      tagline: dto.tagline ?? null,
      featuresJson: Array.isArray(dto.features) ? dto.features : [],
      publicVisible: dto.publicVisible ?? false,
      highlighted: dto.highlighted ?? false,
      sortOrder: dto.sortOrder ?? 0,
      // Note: Stripe/PayPal provider IDs are NOT set here — they're auto-managed
      // by the billing service (PayPal plans are cached on first checkout), so
      // editing a plan must never overwrite them.
    };
  }

}

export interface PlanInput {
  name: string;
  description?: string;
  priceCents?: number;
  currency?: string;
  maxStaff?: number | null;
  maxBookingsPerMonth?: number | null;
  maxAdBuildsPerMonth?: number | null;
  posEnabled?: boolean;
  onlinePaymentEnabled?: boolean;
  multiLocationEnabled?: boolean;
  whiteLabelEnabled?: boolean;
  isActive?: boolean;
  priceMonthlyCents?: number;
  priceYearlyCents?: number;
  trialDays?: number;
  tagline?: string | null;
  features?: string[];
  publicVisible?: boolean;
  highlighted?: boolean;
  sortOrder?: number;
  stripePriceMonthlyId?: string | null;
  stripePriceYearlyId?: string | null;
  paypalPlanMonthlyId?: string | null;
  paypalPlanYearlyId?: string | null;
}
