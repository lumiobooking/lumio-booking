import { partnerLinkHost } from './partner-host';
import { Injectable, Logger } from '@nestjs/common';
import { TenantStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { GoogleReviewsService, type GbpProfile } from '../google-reviews/google-reviews.service';
import { AuditService } from '../audit/audit.service';
import { toE164, dialCodeFor } from '../common/phone';
import { namesMatch } from '../google-reviews/location-match';
import { buildUpload, type FeedTenant } from './feed';
import { readSftpEnv, sftpErrorHint, type SftpConfig, readSandboxMirror } from './sftp-config';
import { allowedCountries, cleanForFeed, isAllCaps, lintTenant, titleCase, type TenantLint } from './feed-lint';

/**
 * GOOGLE "BOOK ONLINE" FOR EVERY SALON — the daily feed to Actions Center.
 *
 * Reads each eligible salon (active, Google-linked, button on), judges it with
 * the lint, builds the three feeds from the ones that pass, and uploads them to
 * Google's SFTP drop once a day. The agency sees, per salon, whether it is in
 * the feed and what to fix if not.
 *
 * Tenant isolation: every read is by tenant id from a list this service itself
 * builds from `tenant`; a salon's settings are read under its own id only; a
 * salon that is deleted, cancelled, suspended, unlinked or switched off is not
 * in the list, so it is in no feed. Nothing here writes to a salon's data
 * except the one explicit "fix the name" the agency asks for, which is audited.
 */

/** Per-salon switch and the cached Google listing. One setting row per tenant. */
export const GOOGLE_BOOK_KEY = 'google_book';
export const GBP_PROFILE_KEY = 'gbp_profile';
/** The last run, kept on the platform's own pseudo-tenant row is not possible (settings need a tenant) — kept in memory + logs. */

export interface GoogleBookSetting { enabled: boolean }
const DEFAULT: GoogleBookSetting = { enabled: true };

/** platform_config key of the last daily feed run. */
const LAST_RUN_KEY = 'rwg_feed_last_run';

export interface RunReport { at: string; tenants: number; ready: number; held: number; files: string[]; uploaded: boolean; error?: string; hint?: string; sandbox?: boolean; user?: string | null; withdrawn?: boolean; /** The sandbox copy (readSandboxMirror). */ mirror?: { user: string; uploaded: boolean; error?: string } }
export interface SftpTestResult { ok: boolean; at: string; host: string | null; user: string | null; port: number; dir: string; sandbox: boolean; files?: number; ms?: number; error?: string; hint?: string; missing?: string[] }

/** Which Google environment the credentials point at — the agency sets RWG_SANDBOX=1 while on the sandbox user. */
export function rwgSandbox(env: Record<string, string | undefined>): boolean { return env.RWG_SANDBOX === '1' || env.NEXT_PUBLIC_RWG_SANDBOX === '1'; }

/**
 * THE "BOOK" LINK ON EACH SALON'S GOOGLE PROFILE — the part that does not wait
 * for Google to accept Lumio as an Actions Center partner. The salon's own
 * appointment link (Business Profile → Bookings) is set to its Lumio booking
 * page (/{slug}/gbp, which tags the visit as Google Maps) through the Place
 * Actions API, every night and on demand. One row per salon records how it went.
 */
export const GBP_BOOKING_LINK_KEY = 'gbp_booking_link';
export interface BookingLinkState { state: 'linked' | 'skipped' | 'error' | 'removed'; uri: string | null; at: string; reason?: string; others?: number }
export interface LinkRunReport { at: string; linked: number; skipped: number; failed: number; removed: number }

/** Why a salon gets no Book link: switched off, nothing to book, or the Google profile is not hers. Null = it gets one. */
export function bookingLinkBlock(lint: TenantLint): string | null {
  // Outside the partner region is about the Actions Center feed only — the salon's own Book link still goes on.
  if (lint.status === 'off' && !lint.issues.some((i) => i.code === 'outside_region')) return lint.issues[0]?.message ?? 'Đang tắt';
  const hit = lint.issues.find((i) => i.code === 'google_not_linked' || i.code === 'google_mismatch' || i.code === 'no_services');
  return hit ? hit.message : null;
}

/** Same business by name: a shared distinctive word, or the very same name once case and punctuation go ("T U Nails"). */
export function sameBusinessName(a: string, b: string): boolean {
  const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return (fold(a) !== '' && fold(a) === fold(b)) || namesMatch(a, b);
}

export function listingNameOf(title: string | null | undefined): string | null {
  const t = (title ?? '').trim();
  if (!t) return null;
  return isAllCaps(t) ? titleCase(t) : t;
}

/** The salon's Google Maps listing — what Google's partner form asks for ("5 of your merchants' Business Profiles"). */
function mapsUrlOf(p: { mapsUri?: string | null; placeId?: string | null } | null | undefined): string | null {
  if (!p) return null;
  if (p.mapsUri) return p.mapsUri;
  if (p.placeId) return `https://www.google.com/maps/place/?q=place_id:${p.placeId}`;
  return null;
}

@Injectable()
export class GoogleBookService {
  private readonly logger = new Logger('GoogleBook');
  private lastRun: RunReport | null = null;
  private lastLinkRun: LinkRunReport | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly google: GoogleReviewsService,
    private readonly audit: AuditService,
  ) {}

  private webUrl(): string { return (process.env.WEB_URL ?? process.env.NEXT_PUBLIC_WEB_URL ?? 'https://lumiobooking.com').replace(/\/$/, ''); }

  /**
   * Where the links in the PARTNER feed point: RWG_LINK_HOST (e.g.
   * https://book.lumiobooking.com) when set, else the main domain. Google's
   * brand domain is then the partner host only, so whatever Google does with
   * partner links never touches the salons' everyday lumiobooking.com links
   * (7/11/2026: a main-domain brand broke every salon's Maps "Book online").
   * The Book link on each salon's own Google profile keeps the main domain.
   */
  partnerUrl(): string { return partnerLinkHost(process.env) ?? this.webUrl(); }

  async getSetting(tenantId: string): Promise<GoogleBookSetting> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: GOOGLE_BOOK_KEY } } }).catch(() => null);
    return { ...DEFAULT, ...((row?.value ?? {}) as Partial<GoogleBookSetting>) };
  }

  async setEnabled(tenantId: string, enabled: boolean, userId: string): Promise<GoogleBookSetting> {
    const value = { enabled: Boolean(enabled) };
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key: GOOGLE_BOOK_KEY } }, create: { tenantId, key: GOOGLE_BOOK_KEY, value }, update: { value } });
    await this.audit.log({ tenantId, userId, action: 'google_book.toggled', resourceType: 'setting', resourceId: GOOGLE_BOOK_KEY, metadata: value });
    return value;
  }

  /** The salon's booking page as its Google "Book" link: the /gbp path marks the visit as Google Maps. */
  bookingUri(slug: string): string { return `${this.webUrl()}/${encodeURIComponent(slug)}/gbp`; }

  /** Lumio's own hosts: a link on one of these is Lumio's to replace. */
  private ownHosts(): string[] {
    const hosts = new Set<string>(['lumiobooking.com']);
    for (const u of [process.env.WEB_URL, process.env.NEXT_PUBLIC_WEB_URL, this.webUrl(), partnerLinkHost(process.env)]) {
      try { if (u) hosts.add(new URL(u).host.toLowerCase()); } catch { /* not a URL */ }
    }
    return [...hosts];
  }

  async bookingLinkState(tenantId: string): Promise<BookingLinkState | null> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: GBP_BOOKING_LINK_KEY } } }).catch(() => null);
    return (row?.value ?? null) as BookingLinkState | null;
  }

  /**
   * Put (or keep) the salon's Lumio booking page as the preferred "Book" link
   * on ITS OWN Google profile. Only a salon that is on, linked to its own
   * listing and has something to book gets one; a salon switched off has
   * Lumio's link taken back off. Never throws: the result is recorded.
   */
  async syncBookingLink(tenantId: string, userId: string | null = null): Promise<BookingLinkState> {
    const at = new Date().toISOString();
    let out: BookingLinkState;
    try {
      const { tenant, lint } = await this.inspect(tenantId);
      const uri = this.bookingUri(tenant.slug);
      const block = bookingLinkBlock(lint);
      const prev = await this.bookingLinkState(tenantId);
      // rt543: a PERSON pressing the button for a switched-off salon removes Lumio's link even when
      // this record never saw it linked (a link added by hand, or before records were kept).
      if (block && lint.issues.some((i) => i.code === 'disabled') && (prev?.state === 'linked' || userId)) {
        // Taking a salon's Book link off its Google profile is done ONLY by a
        // person, for that salon (the agency's per-salon button). The nightly
        // run never removes one: on 7/11/2026 all salons were switched off to
        // pull them from the partner FEED, and the owner chose to keep their
        // Book links — switching off the feed must not also take the links
        // down. The state is left as it was, so a later explicit run still
        // knows the link is Lumio's to remove.
        if (!userId) return prev as BookingLinkState;
        const r = await this.google.syncBookingActionLink(tenantId, uri, this.ownHosts(), false);
        out = !(Array.isArray(r.steps) && r.steps.length === 0)
          ? { state: 'removed', uri: null, at, reason: block }
          : { state: 'skipped', uri: null, at, reason: 'Không có link Lumio nào Google cho sửa trên hồ sơ này. Link Google tự nhận diện chỉ tắt được trong Business Profile → Đặt chỗ.' };
      } else if (block) {
        out = { state: 'skipped', uri: null, at, reason: block };
      } else {
        const r = await this.google.syncBookingActionLink(tenantId, uri, this.ownHosts(), true);
        out = { state: 'linked', uri, at, others: r.others };
      }
    } catch (e) {
      out = { state: 'error', uri: null, at, reason: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
    }
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: GBP_BOOKING_LINK_KEY } },
      create: { tenantId, key: GBP_BOOKING_LINK_KEY, value: out as never },
      update: { value: out as never },
    }).catch(() => undefined);
    if (userId) {
      await this.audit.log({ tenantId, userId, action: 'google_book.booking_link', resourceType: 'setting', resourceId: GBP_BOOKING_LINK_KEY, metadata: { state: out.state, uri: out.uri } }).catch(() => undefined);
    }
    return out;
  }

  /** Every live salon, one by one (each under its own id and its own Google connection). */
  async syncAllBookingLinks(): Promise<LinkRunReport> {
    const rows = await this.prisma.tenant.findMany({ where: { deletedAt: null, status: TenantStatus.ACTIVE }, select: { id: true }, orderBy: { name: 'asc' }, take: 2000 });
    const rep: LinkRunReport = { at: new Date().toISOString(), linked: 0, skipped: 0, failed: 0, removed: 0 };
    for (const r of rows) {
      const s = await this.syncBookingLink(r.id);
      if (s.state === 'linked') rep.linked += 1;
      else if (s.state === 'removed') rep.removed += 1;
      else if (s.state === 'error') rep.failed += 1;
      else rep.skipped += 1;
    }
    this.lastLinkRun = rep;
    this.logger.log(`Google Book links: ${rep.linked} linked, ${rep.skipped} skipped, ${rep.failed} failed, ${rep.removed} removed.`);
    return rep;
  }

  getLastLinkRun(): LinkRunReport | null { return this.lastLinkRun; }

  /** The cached listing, refreshed from Google when older than a week (or forced). */
  async profile(tenantId: string, force = false): Promise<GbpProfile | null> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: GBP_PROFILE_KEY } } }).catch(() => null);
    const cached = (row?.value ?? null) as GbpProfile | null;
    const fresh = cached?.fetchedAt && Date.now() - Date.parse(cached.fetchedAt) < 7 * 86_400_000;
    if (cached && fresh && !force) return cached;
    const live = await this.google.fetchProfile(tenantId);
    if (!live) return cached;
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key: GBP_PROFILE_KEY } }, create: { tenantId, key: GBP_PROFILE_KEY, value: live as never }, update: { value: live as never } }).catch(() => undefined);
    return live;
  }

  /** One salon as the feed sees it, plus what the lint says. Only this salon's rows are read. */
  async inspect(tenantId: string, opts: { refreshProfile?: boolean } = {}): Promise<{ tenant: FeedTenant; lint: TenantLint; profile: GbpProfile | null }> {
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true, name: true, slug: true, status: true, contactPhone: true, timezone: true, market: true, businessType: true } as never }) as unknown as { id: string; name: string; slug: string; status: string; contactPhone: string | null; timezone: string; market?: string | null; businessType?: string | null } | null;
    if (!t) throw new Error('Salon not found');
    const [setting, extra, rules, deposit, gbr, profile, services] = await Promise.all([
      this.getSetting(tenantId),
      this.settings.getCompanyExtra(tenantId),
      this.settings.getBookingRules(tenantId),
      this.settings.getDepositSettings(tenantId),
      this.google.getSettings(tenantId),
      this.profile(tenantId, opts.refreshProfile),
      this.prisma.service.findMany({
        where: { tenantId, archivedAt: null } as never,
        select: { id: true, name: true, description: true, priceCents: true, durationMinutes: true, isActive: true, category: { select: { name: true } }, ...({ walkInOnly: true, priceFrom: true } as object) } as never,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      }) as unknown as Promise<{ id: string; name: string; description: string | null; priceCents: number; durationMinutes: number; isActive: boolean; walkInOnly?: boolean; priceFrom?: boolean; category: { name: string } | null }[]>,
    ]);
    const dial = dialCodeFor(t.market ?? null, t.timezone ?? null);
    const phoneRaw = profile?.phone || t.contactPhone || '';
    const phone = phoneRaw ? (toE164(phoneRaw, dial) || phoneRaw) : null;
    const vi = (t.market ?? '').toUpperCase() === 'VN' || (t.timezone ?? '').startsWith('Asia/Ho_Chi_Minh');
    const feedTenant: FeedTenant = {
      id: t.id,
      slug: t.slug,
      name: t.name,
      // A listing shouted on Maps itself goes in Title Case — Google matches names without case, and refuses ALL CAPS.
      listingName: listingNameOf(profile?.title),
      phone,
      website: profile?.website || extra.website || null,
      address: profile?.address ?? null,
      unstructuredAddress: extra.address || null,
      lat: profile?.lat ?? null,
      lng: profile?.lng ?? null,
      currency: rules.currency || 'USD',
      locale: vi ? 'vi' : 'en',
      cancelNoticeHours: rules.selfCancelEnabled ? rules.selfCancelNoticeHours : 0,
      depositRequired: Boolean(deposit.enabled && deposit.scope === 'all'),
      services: services.map((s) => ({
        id: s.id, name: s.name, description: s.description, priceCents: s.priceCents, durationMinutes: s.durationMinutes,
        category: s.category?.name ?? null, isActive: s.isActive, walkInOnly: Boolean(s.walkInOnly), priceFrom: Boolean(s.priceFrom),
      })),
    };
    const googleLinked = Boolean(gbr.connected && gbr.locationId);
    // Judge by the listing as Google shows it today (the cached profile), falling back to the title saved at link time.
    const listedAs = profile?.title || gbr.locationTitle || '';
    const googleMismatch = googleLinked && Boolean(listedAs) && !sameBusinessName(listedAs, t.name);
    const notAppointments = t.businessType === 'RESTAURANT' || t.businessType === 'REAL_ESTATE';
    const lint = lintTenant(feedTenant, { googleLinked, googleMismatch, notAppointments, enabled: setting.enabled && t.status === TenantStatus.ACTIVE, countries: allowedCountries(process.env.RWG_COUNTRIES) });
    return { tenant: feedTenant, lint, profile };
  }

  /** Every live salon, inspected. The agency's readiness board. */
  async readiness(): Promise<{ id: string; name: string; slug: string; status: TenantLint['status']; feedable: number; issues: TenantLint['issues']; profileTitle: string | null; profileAt: string | null; mapsUrl: string | null; bookingLink: BookingLinkState | null }[]> {
    const rows = await this.prisma.tenant.findMany({ where: { deletedAt: null, status: TenantStatus.ACTIVE }, select: { id: true }, orderBy: { name: 'asc' }, take: 2000 });
    const out: Awaited<ReturnType<GoogleBookService['readiness']>> = [];
    for (const r of rows) {
      try {
        const { tenant, lint, profile } = await this.inspect(r.id);
        out.push({ id: tenant.id, name: tenant.name, slug: tenant.slug, status: lint.status, feedable: lint.feedable, issues: lint.issues, profileTitle: profile?.title ?? null, profileAt: profile?.fetchedAt ?? null, mapsUrl: mapsUrlOf(profile), bookingLink: await this.bookingLinkState(r.id) });
      } catch (e) {
        this.logger.warn(`readiness: ${r.id}: ${String(e).slice(0, 120)}`);
      }
    }
    return out;
  }

  /** The six files of today's upload, built from the salons that pass. */
  async buildFeeds(now = new Date()): Promise<{ files: { name: string; body: string }[]; ready: string[]; held: string[] }> {
    const board = await this.readiness();
    const ready: FeedTenant[] = [];
    const held: string[] = [];
    for (const row of board) {
      if (row.status !== 'ready') { if (row.status === 'fix') held.push(row.id); continue; }
      const { tenant } = await this.inspect(row.id);
      ready.push(cleanForFeed(tenant).tenant);
    }
    return { files: buildUpload(ready, this.partnerUrl(), now), ready: ready.map((t) => t.id), held };
  }

  /**
   * The daily run: build, then upload over SFTP when the Partner Portal
   * credentials are configured (RWG_SFTP_HOST / RWG_SFTP_USER / RWG_SFTP_KEY,
   * key = private key PEM; RWG_SFTP_PORT optional). Without them the feeds are
   * only built — the agency can download them from the readiness screen.
   */
  /**
   * @param opts.withdraw  Upload the feeds even when NO salon is ready — empty
   *   files, which tell Google (complete snapshot) to drop every merchant. Only
   *   on purpose, from the agency's button: an empty board by accident (a
   *   database hiccup) must never wipe everyone, so the nightly run never does it.
   *   Used 7/11/2026 when sandbox matching broke production "Book online".
   */
  async runDaily(now = new Date(), opts: { links?: boolean; withdraw?: boolean } = {}): Promise<RunReport> {
    const report: RunReport = { at: now.toISOString(), tenants: 0, ready: 0, held: 0, files: [], uploaded: false };
    // The Book link on each salon's own profile does not depend on the partner
    // feed (or on SFTP): it runs first, every night. The agency's "upload now"
    // skips it (it has its own button) so the upload answers in seconds.
    if (opts.links !== false) {
      try { await this.syncAllBookingLinks(); } catch (e) { this.logger.warn(`Booking links: ${String(e).slice(0, 160)}`); }
    }
    try {
      const { files, ready, held } = await this.buildFeeds(now);
      report.tenants = ready.length + held.length; report.ready = ready.length; report.held = held.length; report.files = files.map((f) => f.name);
      if (!ready.length && !opts.withdraw) { report.error = 'no salon ready'; await this.keepRun(report); return report; }
      if (!ready.length) report.withdrawn = true;
      const env = readSftpEnv(process.env);
      report.sandbox = rwgSandbox(process.env); report.user = env.user;
      if (!env.config) {
        report.error = env.keyProblem ?? `SFTP chưa cấu hình (thiếu ${env.missing.join(', ')})`;
        await this.keepRun(report); return report;
      }
      await this.sftpUpload(env.config, files);
      report.uploaded = true;
      this.logger.log(`Uploaded ${files.length} feed files for ${ready.length} salons (${held.length} held back) to ${report.sandbox ? 'SANDBOX' : 'PRODUCTION'} as ${env.user}.`);
      // Same files to the sandbox user until launch — its failure never undoes the production upload.
      const mirror = report.sandbox ? null : readSandboxMirror(process.env, env.config);
      if (mirror) {
        report.mirror = { user: mirror.user, uploaded: false };
        try {
          await this.sftpUpload(mirror, files);
          report.mirror.uploaded = true;
          this.logger.log(`Also uploaded to SANDBOX as ${mirror.user}.`);
        } catch (e) {
          report.mirror.error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
          this.logger.warn(`Sandbox copy failed: ${report.mirror.error}`);
        }
      }
    } catch (e) {
      report.error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      report.hint = sftpErrorHint(report.error);
      this.logger.error(`Feed run failed: ${report.error}`);
    }
    await this.keepRun(report);
    return report;
  }

  getLastRun(): RunReport | null { return this.lastRun; }

  /** The last daily run, kept in the database so a restart neither forgets it nor uploads twice (./feed-schedule). */
  private async keepRun(report: RunReport): Promise<void> {
    this.lastRun = report;
    await Promise.resolve().then(() => this.prisma.platformConfig.upsert({ where: { key: LAST_RUN_KEY }, create: { key: LAST_RUN_KEY, value: JSON.stringify(report) }, update: { value: JSON.stringify(report) } })).catch(() => undefined);
  }

  /** The last run: this process's, else the stored one. */
  async lastRunStored(): Promise<RunReport | null> {
    if (this.lastRun) return this.lastRun;
    const row = await Promise.resolve().then(() => this.prisma.platformConfig.findUnique({ where: { key: LAST_RUN_KEY } })).catch(() => null);
    if (!row?.value) return null;
    try { this.lastRun = JSON.parse(row.value) as RunReport; } catch { return null; }
    return this.lastRun;
  }

  /** Loaded on demand so an environment without the library still boots. */
  private async sftpClient(conn: SftpConfig): Promise<SftpLike> {
    const modName = 'ssh2-sftp-client';
    const mod = (await import(modName)) as { default?: new () => SftpLike } & (new () => SftpLike);
    const Client = (mod.default ?? mod) as new () => SftpLike;
    const sftp = new Client();
    await sftp.connect({ host: conn.host, port: conn.port, username: conn.user, privateKey: conn.key, readyTimeout: 20_000 });
    return sftp;
  }

  /**
   * "Thử kết nối": log in to Google's drop with today's credentials and list
   * it — nothing is written. The first thing to press after pasting the key.
   */
  async sftpTest(): Promise<SftpTestResult> {
    const env = readSftpEnv(process.env);
    const base = { at: new Date().toISOString(), host: env.host, user: env.user, port: env.port, dir: env.dir, sandbox: rwgSandbox(process.env) };
    if (!env.config) return { ...base, ok: false, missing: env.missing, error: env.keyProblem ?? `Thiếu ${env.missing.join(', ')}`, hint: env.keyProblem ? undefined : 'Đặt các biến này trên Render (service API) rồi Save — Render tự deploy lại.' };
    const t0 = Date.now();
    let sftp: SftpLike | null = null;
    try {
      sftp = await this.sftpClient(env.config);
      const list = await sftp.list(env.config.dir);
      return { ...base, ok: true, files: Array.isArray(list) ? list.length : 0, ms: Date.now() - t0 };
    } catch (e) {
      const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      return { ...base, ok: false, ms: Date.now() - t0, error, hint: sftpErrorHint(error) };
    } finally {
      await sftp?.end().catch(() => undefined);
    }
  }

  private async sftpUpload(conn: SftpConfig, files: { name: string; body: string }[]): Promise<void> {
    const sftp = await this.sftpClient(conn);
    try {
      // In buildUpload's order: each feed's descriptor, then that feed's data
      // file. Google requires the descriptor BEFORE the first data file of its
      // feed (it was the other way round here, and nothing was ingested).
      for (const f of files) await sftp.put(Buffer.from(f.body, 'utf8'), `${conn.dir.replace(/\/$/, '')}/${f.name}`);
    } finally {
      await sftp.end().catch(() => undefined);
    }
  }

  /** The one write the agency may ask for: a shouted name becomes Title Case. Audited. */
  async fixName(tenantId: string, userId: string): Promise<{ name: string }> {
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true, name: true } });
    if (!t) throw new Error('Salon not found');
    // The Maps listing's own spelling wins when it is the same business and not shouted itself.
    const listing = (await this.profile(tenantId).catch(() => null))?.title?.trim() || '';
    const name = listing && namesMatch(listing, t.name) && !isAllCaps(listing) ? listing : titleCase(t.name);
    if (name !== t.name) {
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { name } });
      await this.audit.log({ tenantId, userId, action: 'google_book.name_fixed', resourceType: 'tenant', resourceId: tenantId, metadata: { from: t.name, to: name } });
    }
    return { name };
  }

  /** Same for a service name — only a service of THIS salon. */
  async fixServiceName(tenantId: string, serviceId: string, userId: string): Promise<{ name: string }> {
    const s = await this.prisma.service.findFirst({ where: { id: serviceId, tenantId }, select: { id: true, name: true } });
    if (!s) throw new Error('Service not found');
    const name = titleCase(s.name);
    if (name !== s.name) {
      await this.prisma.service.update({ where: { id: serviceId }, data: { name } });
      await this.audit.log({ tenantId, userId, action: 'google_book.service_name_fixed', resourceType: 'service', resourceId: serviceId, metadata: { from: s.name, to: name } });
    }
    return { name };
  }
}

interface SftpLike {
  connect(o: { host: string; port: number; username: string; privateKey: string; readyTimeout?: number }): Promise<unknown>;
  list(dir: string): Promise<unknown[]>;
  put(data: Buffer, remotePath: string): Promise<unknown>;
  end(): Promise<unknown>;
}
