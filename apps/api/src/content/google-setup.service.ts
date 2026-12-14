import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { saEmail, saToken } from './drive-sa';
import { marketOf } from '../common/markets';
import { SITE_STATE_KEY } from './site-articles';
import { SEO_REPORT_KEY, cleanGscSite, cleanReportSettings } from './seo-report';
import {
  EMPTY_SETUP, SETUP_KEY, SETUP_SCOPES, type SetupState, type Step, agencyAccount, cleanSetup, due, measurementOk, nextStep, propertiesOf,
  siteKey, sitemapFor, steps, streamFor, tokenFrom,
} from './google-setup';

type Row = Record<string, any>;
type G = { ok: true; json: Row } | { ok: false; status: number; message: string };

/** rt423 — connect one salon's site to Search Console and GA4 through Lumio's own Google account. */
@Injectable()
export class GoogleSetupService {
  private readonly log = new Logger(GoogleSetupService.name);
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}
  private get db(): Row { return this.prisma as Row; }

  private async setting(tenantId: string, key: string): Promise<unknown> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key }, select: { value: true } }).catch(() => null);
    return row?.value ?? null;
  }
  private async store(tenantId: string, key: string, value: unknown) {
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value: value as never }, create: { tenantId, key, value: value as never } });
  }

  /** One Google call. Kept apart so a test can stand in for Google. */
  async google(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown): Promise<G> {
    let token: string;
    try { token = await saToken(SETUP_SCOPES); } catch (e) { return { ok: false, status: 0, message: String(e).slice(0, 160) }; }
    try {
      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25_000) });
      const text = await res.text();
      let json: Row = {};
      try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
      if (!res.ok) return { ok: false, status: res.status, message: String((json as Row)?.error?.message ?? res.statusText).slice(0, 200) };
      return { ok: true, json };
    } catch (e) { return { ok: false, status: 599, message: String(e).slice(0, 160) }; }
  }

  private why(step: Step, r: G): string {
    if (r.ok) return '';
    if (r.status === 0) return 'Máy chủ Lumio chưa cài tài khoản Google.';
    if (r.status === 403 && step === 'ga4') return 'Tài khoản Google của Lumio chưa có quyền Người chỉnh sửa trong tài khoản GA "Lumio Agency…", hoặc chưa bật Google Analytics Admin API.';
    if (r.status === 403) return 'Google từ chối (kiểm tra đã bật Site Verification API và Search Console API trong Google Cloud).';
    if (step === 'verify') return 'Google chưa thấy mã xác minh trên trang chủ. Nếu website có bộ nhớ đệm (LiteSpeed, WP Rocket…), xoá bộ nhớ đệm trang chủ; Lumio sẽ thử lại sau.';
    return `Google trả lỗi ${r.status}: ${r.message}`;
  }

  private async context(tenantId: string) {
    const [raw, site, report, tenant]: Row[] = await Promise.all([
      this.setting(tenantId, SETUP_KEY), this.setting(tenantId, SITE_STATE_KEY), this.setting(tenantId, SEO_REPORT_KEY),
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true } }).catch(() => null),
    ]);
    const siteUrl = siteKey((site as Row | null)?.siteUrl);
    let s = cleanSetup(raw);
    if (s.site && siteUrl && s.site !== siteUrl) s = { ...EMPTY_SETUP }; // a different site: start over
    const rep = cleanReportSettings(report);
    return { s, siteUrl, site: (site ?? {}) as Row, rep, tenant };
  }

  /** What the plugin should print: the verification code, and the GA4 tag only when Lumio made that property. */
  async forPlugin(tenantId: string): Promise<{ verify: string | null; ga4: string | null }> {
    const { s, siteUrl } = await this.context(tenantId);
    if (!siteUrl || s.site !== siteUrl) return { verify: null, ga4: null };
    return { verify: s.token, ga4: s.ga4Mode === 'created' && measurementOk(s.measurementId) ? s.measurementId : null };
  }

  /** Do the next steps for one salon, as far as they go now. */
  async run(tenantId: string, opts: { force?: boolean; actor?: string | null } = {}): Promise<SetupState> {
    const { s: start, siteUrl, site, rep, tenant } = await this.context(tenantId);
    let s: SetupState = { ...start, site: siteUrl };
    if (!opts.force && !due(s)) return s;
    const seen = typeof site.googleVerify === 'string' ? site.googleVerify : null;
    let tried = false, err: string | null = null;
    for (let guard = 0; guard < 6; guard++) {
      const step = nextStep(s, siteUrl, site.version ?? null, seen, !!rep.ga4Property);
      if (step === 'site' || step === 'plugin' || step === 'done' || step === 'wait_tag') break;
      tried = true;
      const enc = encodeURIComponent(siteUrl!);
      if (step === 'token') {
        const r = await this.google('POST', 'https://www.googleapis.com/siteVerification/v1/token', { site: { type: 'SITE', identifier: siteUrl }, verificationMethod: 'META' });
        const t = r.ok ? tokenFrom(r.json.token) : null;
        if (!t) { err = this.why(step, r) || 'Google không trả mã xác minh.'; break; }
        s = { ...s, token: t };
        break; // the plugin prints it on its next call; verifying now would fail
      }
      if (step === 'verify') {
        const r = await this.google('POST', 'https://www.googleapis.com/siteVerification/v1/webResource?verificationMethod=META', { site: { type: 'SITE', identifier: siteUrl } });
        if (!r.ok) { err = this.why(step, r); break; }
        s = { ...s, verifiedAt: new Date().toISOString() };
        continue;
      }
      if (step === 'gsc') {
        const r = await this.google('PUT', `https://www.googleapis.com/webmasters/v3/sites/${enc}`);
        if (!r.ok) { err = this.why(step, r); break; }
        s = { ...s, gscAt: new Date().toISOString() };
        if (!rep.gscSite && cleanGscSite(siteUrl)) { rep.gscSite = cleanGscSite(siteUrl); await this.store(tenantId, SEO_REPORT_KEY, rep); }
        continue;
      }
      if (step === 'sitemap') {
        const map = sitemapFor(siteUrl!, site.sitemap);
        const r = await this.google('PUT', `https://www.googleapis.com/webmasters/v3/sites/${enc}/sitemaps/${encodeURIComponent(map)}`);
        if (!r.ok) { err = this.why(step, r); break; }
        s = { ...s, sitemapAt: new Date().toISOString(), sitemap: map };
        continue;
      }
      if (step === 'ga4') {
        const got = await this.ga4(siteUrl!, tenant);
        if ('error' in got) { err = got.error; break; }
        s = { ...s, ga4Property: got.property, measurementId: got.measurementId, ga4Mode: got.mode };
        if (!rep.ga4Property) { rep.ga4Property = got.property; await this.store(tenantId, SEO_REPORT_KEY, rep); }
        continue;
      }
    }
    // Only a refusal waits before the next try; a step that worked lets the next one go at once.
    s = { ...s, lastError: err, ...(tried ? (err ? { lastTryAt: new Date().toISOString(), tries: s.tries + 1 } : { lastTryAt: null, tries: 0 }) : {}) };
    await this.store(tenantId, SETUP_KEY, s);
    if (tried && JSON.stringify(start) !== JSON.stringify({ ...s, lastTryAt: start.lastTryAt, tries: start.tries, lastError: start.lastError })) {
      await this.audit.log({ tenantId, userId: opts.actor ?? null, action: 'google_setup.progress', resourceType: 'setting', resourceId: tenantId, metadata: { verified: !!s.verifiedAt, gsc: !!s.gscAt, sitemap: !!s.sitemapAt, ga4: s.ga4Mode, error: err } });
    }
    return s;
  }

  /** The salon's GA4: one Lumio can already see for this site, else a new one in the agency's account. */
  private async ga4(site: string, tenant: Row | null): Promise<{ property: string; measurementId: string | null; mode: 'matched' | 'created' } | { error: string }> {
    const sums = await this.google('GET', 'https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200');
    if (!sums.ok) return { error: this.why('ga4', sums) };
    for (const p of propertiesOf(sums.json, 60)) {
      const st = await this.google('GET', `https://analyticsadmin.googleapis.com/v1beta/properties/${p.id}/dataStreams?pageSize=50`);
      const mid = st.ok ? streamFor(st.json, site) : null;
      if (mid !== null) return { property: p.id, measurementId: mid || null, mode: 'matched' };
    }
    const account = agencyAccount(sums.json, process.env.GA4_AGENCY_ACCOUNT ?? null);
    if (!account) return { error: 'Chưa thấy tài khoản GA tên "Lumio Agency…" mà Lumio có quyền Người chỉnh sửa, nên chưa tạo được GA4.' };
    const name = `${String(tenant?.name ?? 'Tiệm').slice(0, 60)} · ${new URL(site).hostname}`;
    const prop = await this.google('POST', 'https://analyticsadmin.googleapis.com/v1beta/properties', { parent: `accounts/${account}`, displayName: name, timeZone: tenant?.timezone && tenant.timezone !== 'UTC' ? tenant.timezone : 'America/Los_Angeles', currencyCode: marketOf(tenant?.market).currency });
    const pid = prop.ok ? /^properties\/(\d+)$/.exec(String(prop.json.name ?? ''))?.[1] : null;
    if (!pid) return { error: this.why('ga4', prop) || 'Google không trả mã tài sản GA4.' };
    const stream = await this.google('POST', `https://analyticsadmin.googleapis.com/v1beta/properties/${pid}/dataStreams`, { type: 'WEB_DATA_STREAM', displayName: new URL(site).hostname, webStreamData: { defaultUri: site.replace(/\/$/, '') } });
    const mid = stream.ok ? String(stream.json?.webStreamData?.measurementId ?? '') : '';
    if (!measurementOk(mid)) return { error: this.why('ga4', stream) || 'Google không trả mã đo GA4.' };
    return { property: pid, measurementId: mid, mode: 'created' };
  }

  /** The owner's screen. */
  async view(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    const { s, siteUrl, site, rep } = await this.context(tenantId);
    const step = nextStep(s, siteUrl, site.version ?? null, typeof site.googleVerify === 'string' ? site.googleVerify : null, !!rep.ga4Property);
    return { step, site: siteUrl, pluginVersion: site.version ?? null, email: saEmail(), lastError: s.lastError, lastTryAt: s.lastTryAt, ga4Mode: s.ga4Mode, sitemap: s.sitemap, steps: steps(s, step, { gscReadable: !!rep.gscSite, ga4Readable: !!rep.ga4Property, ga4Set: !!rep.ga4Property }) };
  }
  async runNow(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm hoặc đội Lumio mới chạy được mục này.');
    await this.run(tenantId, { force: true, actor: user.userId });
    return this.view(user);
  }

  /** Every salon whose site spoke to Lumio lately and is not fully connected — a few per sweep. */
  async sweep(limit = 15): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: SITE_STATE_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []);
    let n = 0;
    for (const r of rows) {
      if (n >= limit) break;
      const seen = Date.parse(String((r.value as Row | null)?.seenAt ?? ''));
      if (!seen || Date.now() - seen > 3 * 86_400_000) continue;
      try { const before = cleanSetup(await this.setting(String(r.tenantId), SETUP_KEY)); if (before.verifiedAt && before.gscAt && before.sitemapAt && before.ga4Property) continue; await this.run(String(r.tenantId)); n++; }
      catch (e) { this.log.warn(`google setup failed for one salon: ${String(e).slice(0, 120)}`); }
    }
    return n;
  }
}
