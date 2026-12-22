import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BRIEF_KEY, cleanBrief } from './business-brief';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { AuditService } from '../audit/audit.service';
import { GoogleReviewsService } from '../google-reviews/google-reviews.service';
import { PlatformConfigService } from '../billing/platform-config.service';
import { INDUSTRY_KEY, seoTrade } from '../public/seo-trade';
import {
  aiCategory, aiPrompt, refineTrade, answerNames, cleanKeywords, defaultKeywords, gridPoints, gridSummary, GRID, KEEP_SCANS,
  MAX_KEYWORDS, namesFromAnswer, positionOf, readMapItems, gridFor, VIS_KEY, VIS_KW_KEY,
  type AiAnswer, type GridPoint, type KeywordRank, type VisibilityScan,
} from './visibility';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DFS = 'https://api.dataforseo.com/v3';
const VIS_PIN_KEY = 'visibility_pin';
/** DataForSEO location codes for the markets Lumio serves. */
const LOCATION_CODE: Record<string, number> = { US: 2840, CA: 2124, AU: 2036, VN: 2704, NZ: 2554, GB: 2826 };
const ENGINES: { key: 'chat_gpt' | 'gemini' | 'claude'; label: AiAnswer['engine']; prefer: RegExp; fallback: string }[] = [
  { key: 'chat_gpt', label: 'ChatGPT', prefer: /^gpt-4\.1-mini|^gpt-4o-mini|^gpt-4\.1|^gpt-4o/, fallback: 'gpt-4.1-mini' },
  { key: 'gemini', label: 'Gemini', prefer: /flash/, fallback: 'gemini-2.5-flash' },
  { key: 'claude', label: 'Claude', prefer: /sonnet|haiku/, fallback: 'claude-sonnet-4-0' },
];

/**
 * rt447 — measures where the salon stands on Google Maps and in AI answers,
 * and keeps the last 12 measurements in the salon's own settings row (one salon
 * never reads another's). Runs on the owner's button (once a day at most) and
 * once a month for every salon with a linked Google profile.
 */
@Injectable()
export class VisibilityService {
  private readonly logger = new Logger(VisibilityService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleReviewsService,
    private readonly audit: AuditService,
    private readonly platform: PlatformConfigService,
  ) {}
  private get db(): Row { return this.prisma as Row; }
  /** rt449: the keys the Super Admin typed in (Billing & keys page), else the env vars. Read per call. */
  private authCache: { at: number; v: string } | null = null;
  private async authOf(): Promise<string> {
    if (this.authCache && Date.now() - this.authCache.at < 60_000) return this.authCache.v;
    const l = ((await this.platform.get('dataforseo_login').catch(() => undefined)) ?? '').trim();
    const p = ((await this.platform.get('dataforseo_password').catch(() => undefined)) ?? '').trim();
    const v = l && p ? Buffer.from(`${l}:${p}`).toString('base64') : '';
    this.authCache = { at: Date.now(), v };
    return v;
  }
  private auth = '';

  private scope(user: AuthenticatedUser) {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  /** The stored measurements, newest first. */
  async scans(tenantId: string): Promise<VisibilityScan[]> {
    const row: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: VIS_KEY } } }).catch(() => null);
    return Array.isArray(row?.value) ? (row!.value as VisibilityScan[]) : [];
  }

  async keywords(tenantId: string): Promise<string[]> {
    const row: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: VIS_KW_KEY } } }).catch(() => null);
    const own = cleanKeywords(row?.value);
    if (own.length) return own;
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, market: true } });
    const [ind, services] = await Promise.all([
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null),
      this.db.service.findMany({ where: { tenantId }, select: { name: true }, take: 60 }).catch(() => []),
    ]);
    const names = (services as Row[]).map((s) => s.name);
    // rt536: what the business brief says customers type comes first.
    const br: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BRIEF_KEY } } }).catch(() => null);
    const fromBrief = cleanBrief(br?.value).keywords;
    if (fromBrief.length) return fromBrief.slice(0, MAX_KEYWORDS);
    const trade = refineTrade(seoTrade({ businessType: t?.businessType, storedIndustry: ind?.value ?? null, tenantName: t?.name, serviceNames: names }), t?.name ?? '');
    return defaultKeywords(trade, `${t?.name ?? ''} ${names.join(' ')}`, String(t?.market ?? '').toUpperCase() === 'VN').slice(0, MAX_KEYWORDS);
  }

  /** What the report shows: the latest scan and the one before it, plus the keywords in use. */
  async view(tenantId: string) {
    const [list, kws] = await Promise.all([this.scans(tenantId), this.keywords(tenantId)]);
    // A browser key for the Maps JavaScript API (restricted by website in Google Cloud),
    // so the area grid sits on a real map that zooms. Without it: a still map.
    const mapsKey = ((await this.platform.get('google_maps_browser_key').catch(() => undefined)) ?? '').trim() || null;
    // rt452: before the first measurement, the map still opens on the shop (from its Google profile).
    let center: { lat: number; lng: number; name: string } | null = null;
    if (!list[0]) {
      const hit = this.centerCache.get(tenantId);
      if (hit && Date.now() - hit.at < 6 * 3600_000) center = hit.v;
      else {
        const p = await this.google.fetchProfile(tenantId).catch(() => null);
        this.auth = await this.authOf();
        const at = p ? await this.pinOf(tenantId, p).catch(() => null) : null;
        center = p && at ? { lat: at.lat, lng: at.lng, name: p.title } : null;
        this.centerCache.set(tenantId, { at: Date.now(), v: center });
      }
    }
    return { latest: list[0] ?? null, previous: list[1] ?? null, keywords: kws, configured: !!(await this.authOf()), mapsKey, center };
  }

  /**
   * rt453: Google's Business Information API leaves latlng empty for most
   * listings (it is only set when the owner moved the pin by hand). The shop's
   * point then comes from its place id through DataForSEO, once, and is kept in
   * the salon's own settings.
   */
  private async pinOf(tenantId: string, p: { lat: number | null; lng: number | null; placeId: string | null; address: { country: string } | null }): Promise<{ lat: number; lng: number } | null> {
    if (p.lat !== null && p.lng !== null) return { lat: p.lat, lng: p.lng };
    if (!p.placeId) return null;
    const row: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: VIS_PIN_KEY } } }).catch(() => null);
    const kept = row?.value as { placeId?: string; lat?: number; lng?: number } | undefined;
    if (kept?.placeId === p.placeId && typeof kept.lat === 'number' && typeof kept.lng === 'number') return { lat: kept.lat, lng: kept.lng };
    if (!this.auth) return null;
    const code = LOCATION_CODE[(p.address?.country ?? '').toUpperCase()] ?? 2840;
    const r = await this.post('/business_data/google/my_business_info/live', [{ keyword: `place_id:${p.placeId}`, location_code: code, language_code: 'en' }]);
    const it = r?.tasks?.[0]?.result?.[0]?.items?.[0];
    if (typeof it?.latitude !== 'number' || typeof it?.longitude !== 'number') return null;
    const pin = { placeId: p.placeId, lat: it.latitude as number, lng: it.longitude as number };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: VIS_PIN_KEY } }, create: { tenantId, key: VIS_PIN_KEY, value: pin }, update: { value: pin } }).catch(() => undefined);
    return { lat: pin.lat, lng: pin.lng };
  }

  private centerCache = new Map<string, { at: number; v: { lat: number; lng: number; name: string } | null }>();

  async viewFor(user: AuthenticatedUser) { return this.view(this.scope(user)); }

  async setKeywords(user: AuthenticatedUser, v: unknown) {
    const tenantId = this.scope(user);
    const kws = cleanKeywords(v);
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: VIS_KW_KEY } },
      create: { tenantId, key: VIS_KW_KEY, value: kws }, update: { value: kws },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'visibility.keywords', resourceType: 'setting', resourceId: VIS_KW_KEY, metadata: { keywords: kws } }).catch(() => undefined);
    return this.view(tenantId);
  }

  /** The owner's "Đo lại" button: at most once in 20 hours. */
  async scanNow(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const last = (await this.scans(tenantId))[0];
    // rt454: new keywords are measured at once; the same keywords at most once in 20 hours.
    const same = last && JSON.stringify(last.keywords.map((k) => k.keyword)) === JSON.stringify(await this.keywords(tenantId));
    if (last && same && Date.now() - new Date(last.at).getTime() < 20 * 3600_000) {
      throw new BadRequestException('Đã đo các từ khoá này trong 20 giờ qua. Thứ hạng Google thay đổi chậm, đo lại vào ngày mai (đổi từ khoá thì đo được ngay).');
    }
    const scan = await this.scan(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'visibility.scan', resourceType: 'setting', resourceId: VIS_KEY, metadata: { keywords: scan.keywords.length } }).catch(() => undefined);
    return this.view(tenantId);
  }

  /**
   * rt579 — the budget for paid measurements (DataForSEO grid + AI answers, ~100 paid calls a scan).
   * Every ATTEMPT is counted before any call goes out, success or not, so nothing can run on a loop:
   * at most SCAN_PER_DAY a day and SCAN_PER_MONTH a month per salon, and the monthly sweep tries a salon
   * once a month — a scan that failed is not retried every hour.
   */
  private async spend(tenantId: string, by: 'owner' | 'sweep'): Promise<void> {
    const key = 'visibility_budget';
    const row: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key } } }).catch(() => null);
    const now = new Date(); const month = now.toISOString().slice(0, 7); const day = now.toISOString().slice(0, 10);
    const v = (row?.value ?? {}) as Row;
    const m = v.month === month ? Number(v.monthCount) || 0 : 0;
    const d = v.day === day ? Number(v.dayCount) || 0 : 0;
    if (by === 'sweep' && m > 0) throw new BadRequestException('Tháng này đã đo cho tiệm này.');
    if (m >= SCAN_PER_MONTH) throw new BadRequestException(`Tháng này đã đo ${m} lần — đủ hạn mức (${SCAN_PER_MONTH} lần/tháng) để giữ chi phí. Tháng sau đo tiếp.`);
    if (d >= SCAN_PER_DAY) throw new BadRequestException(`Hôm nay đã đo ${d} lần — tối đa ${SCAN_PER_DAY} lần/ngày để giữ chi phí. Đo lại vào ngày mai.`);
    const value = { month, monthCount: m + 1, day, dayCount: d + 1, lastAt: now.toISOString(), lastBy: by };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, value }, update: { value } });
  }

  /** One full measurement for one salon, saved. */
  async scan(tenantId: string, by: 'owner' | 'sweep' = 'owner'): Promise<VisibilityScan> {
    this.auth = await this.authOf();
    if (!this.auth) throw new BadRequestException('Máy chủ chưa có khoá DataForSEO.');
    await this.spend(tenantId, by);
    const p = await this.google.fetchProfile(tenantId);
    if (!p) throw new BadRequestException('Chưa đọc được hồ sơ Google Business Profile của tiệm. Kiểm tra lại kết nối Google trong Tích hợp.');
    this.auth = await this.authOf();
    const at = await this.pinOf(tenantId, p);
    if (!at) throw new BadRequestException('Hồ sơ Google của tiệm chưa có vị trí trên bản đồ (chưa có địa chỉ hoặc place id).');
    p.lat = at.lat; p.lng = at.lng;
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, market: true, city: true } });
    const vi = String(t?.market ?? '').toUpperCase() === 'VN' || p.address?.country === 'VN';
    const us = { name: p.title || t?.name || '', placeId: p.placeId };
    const kws = await this.keywords(tenantId);
    const lang = vi ? 'vi' : 'en';

    // 1. Each keyword, searched at the shop's own door.
    const keywords: KeywordRank[] = await Promise.all(kws.map(async (keyword) => {
      const list = await this.maps(keyword, p.lat!, p.lng!, lang);
      return { keyword, position: list ? positionOf(list, us) : null, top: (list ?? []).slice(0, 3), leader: list?.[0]?.name ?? null };
    }));

    // 2. rt454: every keyword at 25 points around the shop (the report lets the owner switch keyword).
    // rt556: a city in Vietnam is dense — a café's customers come from ~1 km, so the points are 500 m apart, shown in km
    // rt557: judged on 5 miles (US/CA/AU) or 8 km (VN) around the shop
    // rt567: inner Ho Chi Minh City covers ~5 km each way instead of 8 km.
    const area = gridFor(vi ? 'VN' : (t?.market ?? 'US'), { lat: p.lat, lng: p.lng });
    const step = area.stepMi;
    const pts = gridPoints(p.lat, p.lng, GRID, step);
    const grids: NonNullable<VisibilityScan['grid']>[] = [];
    for (const kw of kws) {
      const res: (GridPoint & { top3: string[] })[] = [];
      const where = new Map<string, { lat: number; lng: number }>();
      for (let i = 0; i < pts.length; i += 10) {
        const part = await Promise.all(pts.slice(i, i + 10).map(async (pt) => {
          const list = await this.maps(kw, pt.lat, pt.lng, lang);
          for (const x of (list ?? []).slice(0, 3)) if (x.lat != null && x.lng != null && !where.has(x.name)) where.set(x.name, { lat: x.lat, lng: x.lng });
          return { ...pt, position: list ? positionOf(list, us) : null, leader: list?.[0]?.name ?? null, top3: (list ?? []).slice(0, 3).map((x) => x.name) };
        }));
        res.push(...part);
      }
      const sum = gridSummary(res, us.name);
      grids.push({ keyword: kw, size: GRID, stepMi: step, unit: area.unit, points: res.map(({ top3: _t, ...x }) => x), top3: sum.top3, competitors: sum.competitors.map((c) => ({ ...c, ...(where.get(c.name) ?? {}) })) });
    }
    const grid = grids[0] ?? null;

    // 3. The AI assistants, asked as a customer would.
    const ind: Row | null = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null);
    const trade = refineTrade(seoTrade({ businessType: t?.businessType, storedIndustry: ind?.value ?? null, tenantName: t?.name }), t?.name ?? '');
    const city = p.address?.locality || t?.city || null;
    let ai: VisibilityScan['ai'] = null;
    if (city) {
      const prompt = aiPrompt(aiCategory(trade, `${t?.name ?? ''} ${kws.join(' ')}`, vi), city, vi);
      const answers = await Promise.all(ENGINES.map((e) => this.askAi(e, prompt, us.name)));
      ai = { prompt, answers };
    }

    const scan: VisibilityScan = { at: new Date().toISOString(), name: us.name, city, center: { lat: p.lat, lng: p.lng }, keywords, grid, grids, ai };
    const keep = [scan, ...(await this.scans(tenantId))].slice(0, KEEP_SCANS);
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: VIS_KEY } },
      create: { tenantId, key: VIS_KEY, value: keep }, update: { value: keep },
    });
    return scan;
  }

  /** Google Maps results at one point (top 20), or null when the call failed. */
  private async maps(keyword: string, lat: number, lng: number, lang: string) {
    const r = await this.post('/serp/google/maps/live/advanced', [{ keyword, location_coordinate: `${lat},${lng},15z`, language_code: lang, depth: 20, device: 'mobile' }]);
    const items = r?.tasks?.[0]?.result?.[0]?.items;
    return Array.isArray(items) ? readMapItems(items).slice(0, 20) : null;
  }

  private modelCache = new Map<string, { at: number; name: string }>();
  private async model(e: (typeof ENGINES)[number]): Promise<string> {
    const hit = this.modelCache.get(e.key);
    if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.name;
    let name = e.fallback;
    try {
      const r = await fetch(`${DFS}/ai_optimization/${e.key}/llm_responses/models`, { headers: { authorization: `Basic ${this.auth}` }, signal: AbortSignal.timeout(20_000) });
      const j = (await r.json().catch(() => null)) as Row | null;
      const list: string[] = (j?.tasks?.[0]?.result ?? []).map((x: Row) => String(x.model_name ?? '')).filter(Boolean);
      name = list.find((m) => e.prefer.test(m)) ?? list[0] ?? e.fallback;
    } catch { /* keep the fallback */ }
    this.modelCache.set(e.key, { at: Date.now(), name });
    return name;
  }

  private async askAi(e: (typeof ENGINES)[number], prompt: string, salonName: string): Promise<AiAnswer> {
    const model = await this.model(e);
    const r = await this.post(`/ai_optimization/${e.key}/llm_responses/live`, [{ user_prompt: prompt, model_name: model, max_output_tokens: 600 }]);
    const task = r?.tasks?.[0];
    if (!task || (task.status_code && task.status_code !== 20000)) {
      return { engine: e.label, model, names: [], mentioned: false, error: String(task?.status_message ?? 'Không gọi được').slice(0, 120) };
    }
    const text = ((task.result?.[0]?.items ?? []) as Row[])
      .flatMap((it) => (Array.isArray(it.sections) ? it.sections : []))
      .map((s: Row) => String(s.text ?? '')).join('\n');
    return { engine: e.label, model, names: namesFromAnswer(text).slice(0, 5), mentioned: answerNames(text, salonName) };
  }

  private async post(path: string, body: unknown): Promise<Row | null> {
    try {
      const r = await fetch(`${DFS}${path}`, {
        method: 'POST', headers: { authorization: `Basic ${this.auth}`, 'content-type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(90_000),
      });
      return (await r.json().catch(() => null)) as Row | null;
    } catch (err) {
      this.logger.warn(`DataForSEO ${path}: ${String(err).slice(0, 120)}`);
      return null;
    }
  }

  /** rt449 — Super Admin: which keys are set (masked, never the full value). */
  async keysStatus() {
    const g = async (k: string) => ((await this.platform.get(k).catch(() => undefined)) ?? '').trim();
    const [login, pass, maps] = await Promise.all([g('dataforseo_login'), g('dataforseo_password'), g('google_maps_browser_key')]);
    return { dataforseoLogin: login ? maskKey(login, false) : null, dataforseoPassword: pass ? maskKey(pass) : null, mapsKey: maps ? maskKey(maps) : null };
  }

  async saveKeys(userId: string | null, dto: { dataforseoLogin?: unknown; dataforseoPassword?: unknown; mapsKey?: unknown }) {
    const val = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : undefined);
    const updates = { dataforseo_login: val(dto.dataforseoLogin), dataforseo_password: val(dto.dataforseoPassword), google_maps_browser_key: val(dto.mapsKey) };
    await this.platform.setMany(updates);
    this.authCache = null;
    await this.audit.log({ tenantId: null, userId, action: 'platform.visibility_keys_updated', resourceType: 'platform_config', resourceId: 'visibility_keys', metadata: { changed: Object.keys(updates).filter((k) => updates[k as keyof typeof updates]) } }).catch(() => undefined);
    return this.keysStatus();
  }

  /** "Kiểm tra kết nối": DataForSEO answers with the account's balance when the login is right. */
  async testKeys() {
    this.authCache = null;
    const a = await this.authOf();
    if (!a) return { ok: false, message: 'Chưa nhập Login và API password.' };
    try {
      const r = await fetch(`${DFS}/appendix/user_data`, { headers: { authorization: `Basic ${a}` }, signal: AbortSignal.timeout(20_000) });
      const j = (await r.json().catch(() => null)) as Row | null;
      const task = j?.tasks?.[0];
      if (r.status === 401 || (task && task.status_code !== 20000)) return { ok: false, message: `DataForSEO từ chối: ${String(task?.status_message ?? j?.status_message ?? r.status).slice(0, 120)}` };
      const bal = task?.result?.[0]?.money?.balance;
      return { ok: true, message: typeof bal === 'number' ? `Kết nối được. Số dư DataForSEO: $${bal.toFixed(2)}.` : 'Kết nối được.' };
    } catch (e) {
      return { ok: false, message: `Không gọi được DataForSEO: ${String(e).slice(0, 100)}` };
    }
  }

  /** Monthly: every active salon with a linked Google profile and no scan this month. */
  async sweep(limit = 120) {
    if (!(await this.authOf())) return 0;
    const month = new Date().toISOString().slice(0, 7);
    const rows: Row[] = await this.db.setting.findMany({ where: { key: 'googleReviews' }, select: { tenantId: true, value: true }, take: 2000 });
    let n = 0;
    for (const r of rows) {
      if (n >= limit) break;
      const v = r.value as Row;
      if (!v?.connected || !v?.locationId) continue;
      const t: Row | null = await this.db.tenant.findUnique({ where: { id: r.tenantId }, select: { status: true } });
      if (!t || t.status !== 'ACTIVE') continue;
      const last = (await this.scans(r.tenantId))[0];
      if (last && last.at.slice(0, 7) === month) continue;
      try { await this.scan(r.tenantId, 'sweep'); n++; } catch (e) { this.logger.warn(`Visibility ${r.tenantId}: ${(e as Error).message}`); }
    }
    return n;
  }
}

/** rt579: paid measurements per salon — owner button, keyword changes and the monthly sweep together. */
export const SCAN_PER_DAY = 2;
export const SCAN_PER_MONTH = 6;

/** "Alza••••FjOY": enough to recognise a key, never enough to use it. */
export function maskKey(v: string, secret = true): string {
  if (!secret) return v;
  return v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-4)}`;
}
