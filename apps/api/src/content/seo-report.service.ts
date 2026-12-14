import { randomBytes } from 'crypto';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SETUP_KEY, cleanSetup } from './google-setup';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { dayKeyTz } from '../common/salon-time';
import { AiAnswersService } from './ai-answers.service';
import { saEmail, saToken } from './drive-sa';
import { INDUSTRY_KEY, SEO_PLAN_KEY, cleanIndustry, cleanPlan, industryClusters } from './seo-article';
import { fetchablePhotoUrl } from '../messenger/photo-bytes';
import { SITE_ARTICLES_KEY, SITE_STATE_KEY, cleanSettings } from './site-articles';
import {
  GA4_SCOPE, GOOGLE_CACHE_HOURS, GSC_SCOPE, LOG_MAX, SEO_REPORT_CACHE_KEY, SEO_REPORT_KEY, type Ga4Data, type GscData, type ReportSettings, type State,
  type SitePost, allPosts, sitePostsFrom,
  cleanGa4, cleanGscSite, cleanLogItem, cleanMark, cleanReportSettings, ga4Data, googleProblem, gscData, keywordRows, logSummary, mergeLog, posts, projectDays, standardLog, statusCounts, totals,
} from './seo-report';

type Row = Record<string, any>;
const SITE_POSTS_KEY = 'seo_report_site';
interface GoogleCache { at: string; key: string; gsc: GscData | null; gscError: string | null; ga4: Ga4Data | null; ga4Error: string | null; from: string; to: string }

/**
 * rt416 — the SEO report of ONE salon: what was published, which keywords are
 * covered, the standard checklist of work, and Google's own numbers when
 * the salon shared them with Lumio's read-only Google account. The owner sees
 * it in Lumio; anyone with the salon's report link sees the same report and
 * nothing else of the salon.
 */
@Injectable()
export class SeoReportService {
  private readonly log = new Logger(SeoReportService.name);
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly answers: AiAnswersService) {}
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private isOwner(user: AuthenticatedUser) { return user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN; }
  private ownerOnly(user: AuthenticatedUser) { if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới đổi được mục này.'); }

  private async setting(tenantId: string, key: string): Promise<unknown> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key }, select: { value: true } }).catch(() => null);
    return row?.value ?? null;
  }
  private async store(tenantId: string, key: string, value: unknown) {
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value: value as never }, create: { tenantId, key, value: value as never } });
  }
  private async settingsOf(tenantId: string): Promise<ReportSettings> { return cleanReportSettings(await this.setting(tenantId, SEO_REPORT_KEY)); }

  // ------------------------------------------------------------------ Google, through the salon's own sharing

  /** POST a read-only Google report. Returns the JSON, or the HTTP status that refused it (0 = Lumio has no Google account set up). */
  async googlePost(scope: string, url: string, body: unknown): Promise<{ ok: true; json: unknown } | { ok: false; status: number }> {
    let token: string;
    try { token = await saToken(scope); } catch { return { ok: false, status: 0 }; }
    try {
      const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, json: await res.json().catch(() => ({})) };
    } catch { return { ok: false, status: 599 }; }
  }

  private async google(tenantId: string, s: ReportSettings, today: string, force = false): Promise<GoogleCache | null> {
    if (!s.gscSite && !s.ga4Property) return null;
    const key = `${s.gscSite ?? ''}|${s.ga4Property ?? ''}`;
    const old = (await this.setting(tenantId, SEO_REPORT_CACHE_KEY)) as GoogleCache | null;
    const age = old?.at ? Date.now() - Date.parse(old.at) : Infinity;
    // A refusal is asked again after an hour (the owner may just have added the email); good numbers keep for six.
    const ttl = old && (old.gscError || old.ga4Error) ? 3_600_000 : GOOGLE_CACHE_HOURS * 3_600_000;
    if (!force && old && old.key === key && age < ttl) return old;
    // Search Console is two to three days behind: 28 full days ending three days ago.
    const end = new Date(`${today}T00:00:00Z`); end.setUTCDate(end.getUTCDate() - 3);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - 27);
    const from = start.toISOString().slice(0, 10), to = end.toISOString().slice(0, 10);
    const out: GoogleCache = { at: new Date().toISOString(), key, gsc: null, gscError: null, ga4: null, ga4Error: null, from, to };
    const email = saEmail();
    if (s.gscSite) {
      const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(s.gscSite)}/searchAnalytics/query`;
      const [q, d] = await Promise.all([
        this.googlePost(GSC_SCOPE, url, { startDate: from, endDate: to, dimensions: ['query'], rowLimit: 25 }),
        this.googlePost(GSC_SCOPE, url, { startDate: from, endDate: to, dimensions: ['date'], rowLimit: 60 }),
      ]);
      if (q.ok && d.ok) out.gsc = gscData(q.json, d.json); else out.gscError = googleProblem(!q.ok ? q.status : !d.ok ? d.status : 599, 'gsc', email);
    }
    if (s.ga4Property) {
      const url = `https://analyticsdata.googleapis.com/v1beta/properties/${s.ga4Property}:runReport`;
      const range = [{ startDate: from, endDate: to }];
      const metrics = [{ name: 'sessions' }, { name: 'screenPageViews' }];
      const [p, t, d] = await Promise.all([
        this.googlePost(GA4_SCOPE, url, { dateRanges: range, dimensions: [{ name: 'pagePath' }], metrics, orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 15 }),
        this.googlePost(GA4_SCOPE, url, { dateRanges: range, metrics: [...metrics, { name: 'totalUsers' }] }),
        this.googlePost(GA4_SCOPE, url, { dateRanges: range, dimensions: [{ name: 'date' }], metrics, limit: 60 }),
      ]);
      if (p.ok && t.ok) out.ga4 = ga4Data(p.json, t.json, d.ok ? d.json : null); else out.ga4Error = googleProblem(!p.ok ? p.status : !t.ok ? t.status : 599, 'ga4', email);
    }
    await this.store(tenantId, SEO_REPORT_CACHE_KEY, out).catch(() => undefined);
    return out;
  }

  // ------------------------------------------------------------------ the website's own list of posts

  /** GET a public WordPress REST URL. Public https hosts only; one redirect, to the same site, is followed. */
  async wpGet(url: string): Promise<unknown | null> {
    let at = fetchablePhotoUrl(url);
    for (let hop = 0; at && hop < 2; hop++) {
      try {
        const res = await fetch(at, { redirect: 'manual', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
        if (res.status >= 300 && res.status < 400) {
          const to = fetchablePhotoUrl(new URL(res.headers.get('location') ?? '', at).toString());
          const same = to && new URL(to).hostname.replace(/^www\./, '') === new URL(at).hostname.replace(/^www\./, '');
          at = same ? to : null;
          continue;
        }
        if (!res.ok) return null;
        const text = await res.text();
        return text.length > 6_000_000 ? null : JSON.parse(text);
      } catch { return null; }
    }
    return null;
  }

  /** Every post on the salon's site, as WordPress lists it publicly (up to 300). Kept for three hours. */
  private async sitePosts(tenantId: string, siteUrl: string | null, force = false): Promise<SitePost[] | null> {
    const base = siteUrl ? fetchablePhotoUrl(siteUrl) : null;
    if (!base) return null;
    const host = new URL(base).hostname;
    const old = (await this.setting(tenantId, SITE_POSTS_KEY)) as { at?: string; host?: string; posts?: SitePost[] } | null;
    if (!force && old?.at && old.host === host && Date.now() - Date.parse(old.at) < 3 * 3_600_000) return Array.isArray(old.posts) && old.posts.length ? old.posts : null;
    const root = `https://${host}/wp-json/wp/v2`;
    const rows: unknown[] = [];
    for (let page = 1; page <= 3; page++) {
      const got = await this.wpGet(`${root}/posts?per_page=100&page=${page}&_fields=date,link,title,content,categories`);
      if (!Array.isArray(got) || !got.length) break;
      rows.push(...got);
      if (got.length < 100) break;
    }
    const cats = rows.length ? await this.wpGet(`${root}/categories?per_page=100&_fields=id,name`) : null;
    const posts = sitePostsFrom(rows, cats, host);
    await this.store(tenantId, SITE_POSTS_KEY, { at: new Date().toISOString(), host, posts }).catch(() => undefined);
    return posts.length ? posts : null;
  }

  // ------------------------------------------------------------------ the report

  private async build(tenantId: string, opts: { force?: boolean; internal: boolean }) {
    const [tenant, s, planRaw, postingRaw, siteRaw, key, facts, articles]: any[] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true } }).catch(() => null),
      this.settingsOf(tenantId),
      this.setting(tenantId, SEO_PLAN_KEY), this.setting(tenantId, SITE_ARTICLES_KEY), this.setting(tenantId, SITE_STATE_KEY),
      this.db.apiKey.findFirst({ where: { tenantId, status: 'ACTIVE' }, select: { id: true } }).catch(() => null),
      this.answers.factsOf(tenantId),
      this.db.siteArticle.findMany({ where: { tenantId, status: { not: 'dropped' } }, orderBy: { scheduledAt: 'desc' }, take: 600 }).catch(() => []),
    ]);
    const today = dayKeyTz(new Date(), tenant?.timezone || 'UTC');
    const plan = cleanPlan(planRaw), posting = cleanSettings(postingRaw);
    const site = (siteRaw ?? {}) as { siteUrl?: string; version?: string; seenAt?: string };
    const seen = site.seenAt && !Number.isNaN(Date.parse(site.seenAt)) ? Date.parse(site.seenAt) : 0;
    const g = await this.google(tenantId, s as ReportSettings, today, opts.force).catch((e) => { this.log.warn(`seo report google: ${String(e).slice(0, 120)}`); return null; });
    const state: State = {
      today, siteState: !key ? 'no_key' : seen && Date.now() - seen < 3 * 86_400_000 ? 'ok' : seen ? 'quiet' : 'waiting', siteUrl: site.siteUrl ?? null, pluginVersion: site.version ?? null,
      postingOn: posting.on, perWeek: posting.days.filter(Boolean).length, auto: posting.auto, plan: plan.items, planMadeAt: plan.madeAt, articles,
      googleProfile: !!facts?.googleConnected, rating: facts?.rating ?? null, ratingCount: facts?.ratingCount ?? null, bookingUrl: facts?.bookingUrl ?? null,
      gsc: !!g?.gsc, ga4: !!g?.ga4, gscSet: !!(s as ReportSettings).gscSite, ga4Set: !!(s as ReportSettings).ga4Property,
      sitemapAt: cleanSetup(await this.db.setting.findFirst({ where: { tenantId, key: SETUP_KEY }, select: { value: true } }).then((x: any) => x?.value).catch(() => null)).sitemapAt,
    };
    // "Ngày đăng dự kiến" of the keywords not scheduled yet: the owner's next free publishing days.
    const takenDays = new Set<string>((articles as Row[]).filter((a) => ['planned', 'draft', 'approved'].includes(a.status)).map((a) => dayKeyTz(new Date(a.scheduledAt), tenant?.timezone || 'UTC')));
    state.projected = projectDays(posting.on, posting.days, today, takenDays, plan.items.filter((k) => k.status === 'todo').length);
    const industry = cleanIndustry(((await this.setting(tenantId, INDUSTRY_KEY)) as Row | null)?.items);
    state.industryCount = industry.length;
    state.sitePosts = await this.sitePosts(tenantId, state.siteUrl, opts.force).catch(() => null);
    const shown = allPosts(posts(articles), state.sitePosts);
    const manual = (s as ReportSettings).log;
    const log = mergeLog(standardLog(state, (s as ReportSettings).std), manual);
    const strip = <T extends { id?: string }>(rows: T[]) => (opts.internal ? rows : rows.map(({ id: _id, ...r }) => r));
    return {
      salon: tenant?.name ?? facts?.salon ?? '', site: state.siteUrl ? state.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : null, today, updatedAt: new Date().toISOString(),
      totals: totals(state), keywords: keywordRows(plan.items, articles, state.projected), posts: strip(shown).slice(0, 300),
      industry: { count: industry.length, clusters: industryClusters(industry), items: industry.slice(0, 500) },
      log: opts.internal ? log : log.map(({ id: _id, locked: _l, ...r }) => r), logSummary: logSummary(log), logStatus: statusCounts(log),
      posting: { on: posting.on, perWeek: state.perWeek, hour: posting.hour, auto: posting.auto },
      google: { range: g ? { from: g.from, to: g.to } : null, gsc: g?.gsc ?? null, gscError: g?.gscError ?? null, ga4: g?.ga4 ?? null, ga4Error: g?.ga4Error ?? null, gscSet: state.gscSet, ga4Set: state.ga4Set, readAt: g?.at ?? null },
      profile: { connected: state.googleProfile, rating: state.rating, ratingCount: state.ratingCount },
    };
  }

  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const s = await this.settingsOf(tenantId);
    return { ...(await this.build(tenantId, { internal: true })), canChange: this.isOwner(user), settings: { gscSite: s.gscSite, ga4Property: s.ga4Property, linkToken: this.isOwner(user) ? s.token : null }, googleEmail: saEmail() };
  }

  /** Read Google again now (the owner just added Lumio's email). */
  async refresh(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const s = await this.settingsOf(tenantId);
    return { ...(await this.build(tenantId, { internal: true, force: true })), canChange: true, settings: { gscSite: s.gscSite, ga4Property: s.ga4Property, linkToken: s.token }, googleEmail: saEmail() };
  }

  async saveSettings(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const cur = await this.settingsOf(tenantId);
    const next = { ...cur };
    if ('gscSite' in (body ?? {})) {
      const raw = String(body.gscSite ?? '').trim();
      next.gscSite = raw ? cleanGscSite(raw) : null;
      if (raw && !next.gscSite) throw new BadRequestException('Địa chỉ Search Console cần đúng dạng: sc-domain:tenmien.com hoặc https://tenmien.com/');
    }
    if ('ga4Property' in (body ?? {})) {
      const raw = String(body.ga4Property ?? '').trim();
      next.ga4Property = raw ? cleanGa4(raw) : null;
      if (raw && !next.ga4Property) throw new BadRequestException('Mã tài sản GA4 chỉ gồm chữ số (xem ở GA4 › Quản trị › Chi tiết tài sản), không phải mã G-XXXX.');
    }
    await this.store(tenantId, SEO_REPORT_KEY, next);
    await this.audit.log({ tenantId, userId: user.userId, action: 'seo_report.settings_saved', resourceType: 'setting', resourceId: tenantId, metadata: { gsc: !!next.gscSite, ga4: !!next.ga4Property } });
    return this.refresh(user);
  }

  /** The link the salon (or the agency for it) sends out. Turning it off, or making a new one, kills the old link at once. */
  async link(user: AuthenticatedUser, on: boolean) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const cur = await this.settingsOf(tenantId);
    const token = on ? randomBytes(20).toString('hex') : null;
    await this.store(tenantId, SEO_REPORT_KEY, { ...cur, token });
    await this.audit.log({ tenantId, userId: user.userId, action: on ? 'seo_report.link_created' : 'seo_report.link_revoked', resourceType: 'setting', resourceId: tenantId });
    return { linkToken: token };
  }

  async addLog(user: AuthenticatedUser, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const cur = await this.settingsOf(tenantId);
    const tz: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    const item = cleanLogItem({ ...(body ?? {}), id: undefined }, dayKeyTz(new Date(), tz?.timezone || 'UTC'));
    if (!item) throw new BadRequestException('Cần ghi tên hạng mục công việc.');
    if (cur.log.length >= LOG_MAX) throw new BadRequestException('Nhật ký đã đầy. Xoá bớt dòng cũ trước khi thêm.');
    await this.store(tenantId, SEO_REPORT_KEY, { ...cur, log: [item, ...cur.log] });
    await this.audit.log({ tenantId, userId: user.userId, action: 'seo_report.log_added', resourceType: 'setting', resourceId: tenantId, metadata: { item: item.item, status: item.status } });
    return this.view(user);
  }

  async setLog(user: AuthenticatedUser, id: string, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const cur = await this.settingsOf(tenantId);
    const hit = cur.log.find((x) => x.id === String(id ?? ''));
    if (!hit) throw new NotFoundException('Không tìm thấy dòng nhật ký này.');
    const log = body?.remove === true ? cur.log.filter((x) => x !== hit) : cur.log.map((x) => (x === hit ? cleanLogItem({ ...x, ...body, id: x.id }, x.date ?? `${x.month}-01`) ?? x : x));
    await this.store(tenantId, SEO_REPORT_KEY, { ...cur, log });
    await this.audit.log({ tenantId, userId: user.userId, action: body?.remove === true ? 'seo_report.log_removed' : 'seo_report.log_changed', resourceType: 'setting', resourceId: tenantId, metadata: { item: hit.item } });
    return this.view(user);
  }

  /** One choice on a line of the standard checklist that Lumio cannot check by itself. */
  async setStd(user: AuthenticatedUser, id: string, body: Row) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const cur = await this.settingsOf(tenantId);
    const tz: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    const today = dayKeyTz(new Date(), tz?.timezone || 'UTC');
    const key = String(id ?? '');
    // Which lines are a person's to mark depends on what Lumio can see right now; ask the same rules the report uses.
    const report = await this.build(tenantId, { internal: true });
    const line = (report.log as Row[]).find((x) => x.id === key && x.std);
    if (!line) throw new NotFoundException('Không tìm thấy hạng mục này.');
    if (line.locked) throw new BadRequestException('Hạng mục này Lumio tự kiểm tra từ dữ liệu của tiệm nên không sửa tay được.');
    const mark = cleanMark(body, today);
    if (!mark) throw new BadRequestException('Chọn một trạng thái: Hoàn thành, Đang chạy, Đang làm, Chưa làm hoặc Chờ khách.');
    await this.store(tenantId, SEO_REPORT_KEY, { ...cur, std: { ...cur.std, [key]: mark } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'seo_report.checklist_marked', resourceType: 'setting', resourceId: tenantId, metadata: { item: line.item, status: mark.status } });
    return this.view(user);
  }

  /** rt421: the same read-only report inside the salon's plan link (the link's own token was resolved by the caller). */
  async forLink(tenantId: string) { return this.build(tenantId, { internal: false }); }

  /** No login: the token is the credential and belongs to one salon's row or to none. */
  async publicReport(token: string) {
    const t = String(token ?? '');
    if (!/^[a-f0-9]{40}$/.test(t)) throw new NotFoundException('Link báo cáo không còn dùng được.');
    const hit: Row = await this.db.setting.findFirst({ where: { key: SEO_REPORT_KEY, value: { path: ['token'], equals: t } }, select: { tenantId: true, value: true } }).catch(() => null);
    if (!hit?.tenantId || cleanReportSettings(hit.value).token !== t) throw new NotFoundException('Link báo cáo không còn dùng được.');
    return this.build(String(hit.tenantId), { internal: false });
  }
}
