import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationChannel, TenantStatus, WaitlistStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { bookingUrl } from '../common/public-url.util';
import { localeForCountry } from '../common/money';
import { cleanPerks, NEARBY_PERKS_KEY } from '../settings/nearby-perks';
import { salonYmd } from '../settings/promo-window';
import { samePhone } from '../customers/record-alerts';
import { whoHears } from './freed-slots';

/** Per salon: up to when cancelled times were looked at. */
const FREED_AT_KEY = 'waitlist_freed_at';

interface JoinDto { customerName: string; phone?: string; email?: string; serviceId?: string; preferredDate?: string; note?: string }

@Injectable()
export class WaitlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
  ) {}

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  /** Public: a customer joins the waitlist for a salon (by slug). */
  async joinBySlug(slug: string, dto: JoinDto) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug, deletedAt: null, status: TenantStatus.ACTIVE },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('Salon not found');
    const name = (dto.customerName ?? '').trim();
    if (!name) throw new BadRequestException('Please enter your name.');
    if (!dto.phone && !dto.email) throw new BadRequestException('Please give a phone or email so we can reach you.');
    const svc = dto.serviceId
      ? await this.prisma.service.findFirst({ where: { id: dto.serviceId, tenantId: tenant.id }, select: { id: true } })
      : null;
    await this.prisma.waitlistEntry.create({
      data: {
        tenantId: tenant.id,
        serviceId: svc?.id ?? null,
        customerName: name.slice(0, 80),
        phone: dto.phone?.slice(0, 40) || null,
        email: dto.email?.slice(0, 120) || null,
        preferredDate: dto.preferredDate?.slice(0, 10) || null,
        note: dto.note?.slice(0, 300) || null,
      },
    });
    return { ok: true };
  }

  /** Salon admin: list waitlist entries (newest first). */
  list(user: AuthenticatedUser) {
    return this.prisma.waitlistEntry.findMany({
      where: { tenantId: this.tenantId(user) },
      include: { service: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  /** Salon admin: tell a waiting customer a slot opened (email + SMS, booking link). */
  async notify(user: AuthenticatedUser, id: string) {
    return this.tell(this.tenantId(user), id, user.userId);
  }
  private async tell(tenantId: string, id: string, actorUserId: string | null, freed?: Date) {
    const e = await this.prisma.waitlistEntry.findFirst({ where: { id, tenantId }, include: { service: { select: { name: true } } } });
    if (!e) throw new NotFoundException('Waitlist entry not found');

    const n = await this.settings.getNotificationSettings(tenantId);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true, contactPhone: true, contactEmail: true, timezone: true } });
    const extra = await this.settings.getCompanyExtra(tenantId).catch(() => null) as { country?: string } | null; const locale = localeForCountry(extra?.country ?? '', tenant?.timezone); const vi = locale === 'vi-VN';
    const salon = tenant?.name ?? 'Our salon';
    const bookUrl = bookingUrl(tenant?.slug);
    const svc = e.service?.name ? (vi ? ` cho ${e.service.name}` : ` for ${e.service.name}`) : '';
    const at = freed ? new Intl.DateTimeFormat(locale, { timeZone: tenant?.timezone || 'UTC', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(freed) : '';
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
    const subject = vi ? `${salon} vừa có giờ trống` : `A spot just opened at ${salon}!`;
    const text = vi ? `Chào ${e.customerName}, ${salon} vừa có giờ trống${svc}${at ? `: ${at}` : ''}. Đặt lịch: ${bookUrl}` : `Hi ${e.customerName}, good news — a spot${svc} just opened up at ${salon}${at ? `: ${at}` : ''}. Book now: ${bookUrl}`;
    const html = vi ? `<p>Chào ${esc(e.customerName)},</p><p><strong>${esc(salon)}</strong> vừa có giờ trống${esc(svc)}${at ? `: <strong>${esc(at)}</strong>` : ''}.</p><p style="margin:16px 0"><a href="${bookUrl}" style="background:#16a34a;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600">Đặt giờ này</a></p><p style="color:#64748b;font-size:13px">Ai đặt trước thì được giữ giờ.</p>`
      : `<p>Hi ${esc(e.customerName)},</p><p>Good news — a spot${esc(svc)} just opened up at <strong>${esc(salon)}</strong>${at ? `: <strong>${esc(at)}</strong>` : ''}.</p><p style="margin:16px 0"><a href="${bookUrl}" style="background:#16a34a;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600">Book your spot</a></p><p style="color:#64748b;font-size:13px">First to book gets it — these fill fast!</p>`;
    const smsText = vi ? `${salon}: vừa có giờ trống${svc}${at ? `, ${at}` : ''}. Đặt lịch: ${bookUrl}` : `${salon}: a spot${svc} just opened${at ? `, ${at}` : ''}! Book now: ${bookUrl}. Reply STOP to opt out.`;

    const senderName = n.senderName || salon;
    const replyTo = n.replyTo || n.senderEmail || undefined;
    const smtp = n.smtp.user && n.smtp.pass
      ? { host: n.smtp.host, port: n.smtp.port, user: n.smtp.user, pass: n.smtp.pass, secure: n.smtp.secure, replyTo: n.replyTo || undefined, from: `${senderName} <${n.senderEmail || n.smtp.user}>` }
      : undefined;
    const brevo = n.brevo.apiKey && n.senderEmail
      ? { apiKey: n.brevo.apiKey, senderEmail: n.senderEmail, replyTo: n.replyTo || undefined, senderName: n.brevo.senderName || senderName }
      : undefined;
    const gmail = n.gmail.clientId && n.gmail.clientSecret && n.gmail.refreshToken && n.gmail.senderEmail
      ? { clientId: n.gmail.clientId, clientSecret: n.gmail.clientSecret, refreshToken: n.gmail.refreshToken, senderEmail: n.gmail.senderEmail, senderName, replyTo }
      : undefined;
    const related = { relatedType: 'waitlist', relatedId: e.id };

    const jobs: Promise<unknown>[] = [];
    if (e.email) jobs.push(this.notifications.send({ tenantId, channel: NotificationChannel.EMAIL, recipient: e.email, subject, body: text, html, smtp, brevo, gmail, mailService: n.mailService, senderName, replyTo, ...related }));
    if (e.phone) jobs.push(this.notifications.send({ tenantId, channel: NotificationChannel.SMS, recipient: e.phone, body: smsText, twilio: n.twilio, ...related }));
    await Promise.allSettled(jobs);

    await this.prisma.waitlistEntry.updateMany({ where: { id, tenantId }, data: { status: WaitlistStatus.NOTIFIED, notifiedAt: new Date() } });
    await this.audit.log({ tenantId, userId: actorUserId, action: 'waitlist.notified', resourceType: 'waitlist', resourceId: id, ...(freed ? { metadata: { auto: true, freed: freed.toISOString() } } : {}) });
    return { ok: true };
  }

  async getAuto(user: AuthenticatedUser): Promise<{ enabled: boolean }> { return { enabled: (await this.settings.getNearbyPerks(this.tenantId(user))).wait.enabled }; }
  async setAuto(user: AuthenticatedUser, enabled: boolean): Promise<{ enabled: boolean }> { await this.settings.updateNearbyPerks(user, { wait: { enabled } }); return { enabled }; }

  /** rt727: every salon that switched it on; one salon's trouble never stops the next. */
  async offerFreedTimes(now = new Date()): Promise<number> {
    const rows = await this.prisma.setting.findMany({ where: { key: NEARBY_PERKS_KEY }, select: { tenantId: true, value: true } });
    let told = 0;
    for (const r of rows) if (cleanPerks(r.value).wait.enabled) told += await this.offerFor(r.tenantId, now).catch(() => 0);
    return told;
  }
  /** rt728: which of them are the salon's neighbours, by the phone or email they left. */
  private async markNear<T extends { phone: string | null; email: string | null }>(tenantId: string, rows: T[]): Promise<(T & { near: boolean })[]> {
    const none = rows.map((r) => ({ ...r, near: false }));
    if (!(await this.settings.getNearbyPerks(tenantId)).hood.enabled) return none;
    const mine = await this.prisma.customer.findMany({ where: { tenantId, neighborAt: { not: null } } as never, select: { phone: true, email: true }, take: 5000 }).catch(() => []) as { phone: string | null; email: string | null }[];
    return rows.map((r) => ({ ...r, near: mine.some((c) => (!!r.email && !!c.email && r.email.toLowerCase() === c.email.toLowerCase()) || (!!r.phone && !!c.phone && samePhone(r.phone, c.phone))) }));
  }
  private async offerFor(tenantId: string, now: Date): Promise<number> {
    const at = { tenantId_key: { tenantId, key: FREED_AT_KEY } };
    const last = Date.parse(String(((await this.prisma.setting.findUnique({ where: at, select: { value: true } }))?.value as { at?: string } | null)?.at ?? ''));
    // never further back than half an hour: after a pause, yesterday's cancellations are not news
    const from = new Date(Math.max(Number.isFinite(last) ? last : 0, now.getTime() - 30 * 60_000));
    await this.prisma.setting.upsert({ where: at, update: { value: { at: now.toISOString() } }, create: { tenantId, key: FREED_AT_KEY, value: { at: now.toISOString() } } });
    const freed = await this.prisma.appointment.findMany({ where: { tenantId, status: 'CANCELLED', cancelledAt: { gt: from, lte: now }, startTime: { gt: now } }, select: { startTime: true, serviceId: true }, orderBy: { startTime: 'asc' }, take: 20 });
    if (!freed.length) return 0;
    const [tenant, rows] = await Promise.all([
      this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null, status: TenantStatus.ACTIVE }, select: { timezone: true } }),
      this.prisma.waitlistEntry.findMany({ where: { tenantId, status: WaitlistStatus.WAITING, createdAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } }, select: { id: true, serviceId: true, preferredDate: true, createdAt: true, phone: true, email: true }, take: 300 }),
    ]);
    if (!tenant || !rows.length) return 0;
    const waiting = await this.markNear(tenantId, rows);
    const heard = new Set<string>();
    for (const f of freed) for (const id of whoHears({ day: salonYmd(f.startTime, tenant.timezone), startTime: f.startTime, serviceId: f.serviceId }, waiting.filter((w) => !heard.has(w.id)), now)) { heard.add(id); await this.tell(tenantId, id, null, f.startTime).catch(() => undefined); }
    return heard.size;
  }

  /** Salon admin: change an entry's status (e.g. mark Converted). */
  async setStatus(user: AuthenticatedUser, id: string, status: string) {
    const tenantId = this.tenantId(user);
    const valid = ['WAITING', 'NOTIFIED', 'CONVERTED', 'CANCELLED'];
    if (!valid.includes(status)) throw new BadRequestException('Invalid status');
    const e = await this.prisma.waitlistEntry.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!e) throw new NotFoundException('Waitlist entry not found');
    await this.prisma.waitlistEntry.updateMany({ where: { id, tenantId }, data: { status: status as WaitlistStatus } });
    return { ok: true };
  }

  /** Salon admin: delete an entry. */
  async remove(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    await this.prisma.waitlistEntry.deleteMany({ where: { id, tenantId } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'waitlist.deleted', resourceType: 'waitlist', resourceId: id });
    return { ok: true };
  }
}
