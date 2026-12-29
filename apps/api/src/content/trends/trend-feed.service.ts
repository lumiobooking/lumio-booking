import { isWashHouse } from '../../common/wash-house';
import { ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ContentService } from '../content.service';
import { PinterestConnectService } from './pinterest-connect.service';
import { chat as llmChat } from '../../common/llm';
import { AiUsageService } from '../../common/ai-usage.service';
import { styleFor } from '../design-style';
import { AuthenticatedUser, resolveTenantScope } from '../../common/tenant/tenant-context';
import { localizeDeep, bi, type Txt } from '../i18n';
import { trendLinks } from '../trend-sources';
import { TRADE_PROFILE_KEY, cleanTradeProfile, customScope, customTenantOf, queriesOf } from '../trade-profile';
import {
  TREND_LENS_KEY, RESTAURANT_JUDGE_NOTE, cleanTrendLens, lensFingerprint, lensMissOf, lensPrompt, lensQueries, lensScope, lensTenantOf, lensWho,
  mayTryLens, wantsTrendLens, type TrendLens,
} from './trend-lens';
import {
  queriesFor, scopeOf, knownTrades, marketCodes, parseYouTube, parseInstagram, parseGoogleTrends, parsePinterest, minePhrases,
  rankItems, diversify, overlay, overlayQueries, needsRefresh, relevant, withGrowth, STALE_AFTER_HOURS,
  type TrendItem, type RisingQuery, type TrendSource, type TradeQueries,
} from './trend-feed';

const GRAPH = 'https://graph.facebook.com/' + (process.env.META_GRAPH_VERSION || 'v21.0');
const YT = 'https://www.googleapis.com/youtube/v3';
const DFS = 'https://api.dataforseo.com/v3';
const PIN = 'https://api.pinterest.com/v5';

/** One stored pull: (scope, source, tenant) → items. */
interface SnapshotRow {
  id: string;
  scope: string;
  source: TrendSource;
  tenantId: string | null;
  items: unknown;
  fetchedAt: Date | null;
  error: string | null;
}

/**
 * Pulls the trend feeds and serves them to salons — the half that talks to
 * the network and the database. Every rule about WHAT comes back is in
 * ./trend-feed.ts, where it can be tested with a fixture.
 *
 * TENANT ISOLATION
 *
 * Shared rows (YouTube, Google) have no tenant: they are about the trade, not
 * about anyone's business, and every salon in the same trade and market reads
 * the same one. Instagram rows are per tenant and are fetched with THAT
 * tenant's own connected account; the read path filters them by the tenant on
 * the JWT, and a tenant's row is never read on another's behalf.
 *
 * KEYS
 *
 * Each feed switches itself off when its key is missing, and says so in the
 * payload, so a deployment without a YouTube key shows "not configured" in
 * the right place rather than an empty screen with no explanation.
 */
/** The two fields a hashtag lookup needs from a connected Page. */
interface IgPage { igId: string; pageToken: string }

/**
 * A hashtag as Instagram will accept it.
 *
 * Letters, digits and underscore only — Instagram's own rule — with the # and
 * any whitespace stripped, because that is what people type. Returns null
 * rather than a guess when nothing usable is left: sending a junk tag spends
 * one of the account's thirty unique tags for the week.
 */
export function cleanHashtag(raw: unknown): string | null {
  const t = String(raw ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9_]{2,60}$/.test(t)) return null;
  return t.toLowerCase();
}

/** Both languages, because the same message is read by a Vietnamese staffer
 *  and by an English-speaking App Review reviewer. */
const ERR = {
  noTenant: { code: 'no_tenant', en: 'No salon is selected.', vi: 'Chưa chọn tiệm.' },
  badTag: {
    code: 'bad_tag',
    en: 'Use letters, numbers and underscore only — for example nailart or gelmanicure.',
    vi: 'Chỉ dùng chữ, số và gạch dưới — ví dụ nailart hoặc gelmanicure.',
  },
  notConnected: {
    code: 'not_connected',
    en: 'No Instagram Business account is connected. Connect the Facebook Page that has Instagram linked, then try again.',
    vi: 'Chưa nối tài khoản Instagram Business. Kết nối Trang Facebook có liên kết Instagram rồi thử lại.',
  },
} as const;

/**
 * Meta's hashtag errors, in one sentence somebody can act on — in both
 * languages, and with Meta's own words kept behind them for the support
 * ticket. A paraphrase is for the screen; the exact string is evidence.
 */
export function igSearchError(raw: string): { code: string; en: string; vi: string } {
  const e = String(raw ?? '').toLowerCase();
  if (/public content access|\(#10\)|permission|instagram_basic/.test(e)) {
    return {
      code: 'permission',
      en: 'Instagram refused the hashtag search: this app has not been granted the Instagram Public Content Access feature yet, or the Page token is missing instagram_basic. Reconnect the Page and grant both.',
      vi: 'Instagram từ chối tìm hashtag: app chưa được cấp feature "Instagram Public Content Access", hoặc token Trang thiếu quyền instagram_basic. Kết nối lại Trang và tick đủ.',
    };
  }
  if (/#4|limit|rate/.test(e)) {
    return {
      code: 'rate_limit',
      en: 'Instagram allows 30 unique hashtags per 7 days for each account, and this one has reached it. The limit rolls off as the week passes.',
      vi: 'Instagram cho tối đa 30 hashtag khác nhau trong 7 ngày cho mỗi tài khoản — tài khoản này đã dùng hết. Hạn mức sẽ tự nhả dần theo tuần.',
    };
  }
  if (/#190|expired|invalid/.test(e)) {
    return {
      code: 'expired',
      en: 'The Facebook connection has expired. Reconnect the Page under Channels.',
      vi: 'Kết nối Facebook đã hết hạn — vào mục Kết nối kênh social để nối lại Trang.',
    };
  }
  if (/no results|not found|#803/.test(e)) {
    return {
      code: 'not_found',
      en: 'Instagram has no public posts for that hashtag. Try a more common one.',
      vi: 'Instagram không có bài công khai nào cho hashtag đó. Thử một hashtag phổ biến hơn.',
    };
  }
  return { code: 'unknown', en: `Instagram refused the request: ${raw}`, vi: `Instagram từ chối yêu cầu: ${raw}` };
}

@Injectable()
export class TrendFeedService {
  private readonly log = new Logger(TrendFeedService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    /** The connected Pinterest account, when the Super Admin pressed the button. Optional for the specs. */
    @Optional() private readonly pinterest?: PinterestConnectService,
    @Optional() private readonly usage?: AiUsageService,
  ) {}

  /**
   * rt393 — A SECOND PAIR OF EYES ON THE MORNING PULL. Word lists catch the
   * obvious (a massage gun, a beard "massage"); they cannot tell a clip a
   * salon could film tomorrow from a physiotherapy lecture that says the same
   * words. One call per trade per market per morning reads every kept title
   * and caption and keeps only what a customer of THIS trade would want to
   * see from a local shop. Fail-open: if the model is unavailable the word
   * filter's result stands, so the screen is never emptied by an outage.
   */
  async judge(scope: string, items: TrendItem[]): Promise<TrendItem[]> {
    if (!items.length) return items;
    // Who the posts are for. A trade the design styles know by name, or —
    // rt393 — a business with its own profile, in the words of that profile.
    const trade = scope.split(':')[0].toUpperCase();
    const alias: Record<string, string> = { SALON: 'NAIL', BROW: 'LASH', PMU: 'LASH', BAKERY: 'CAFE', BUBBLE_TEA: 'CAFE' };
    const known = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE'];
    let who: string | null = null;
    let note = '';
    const custom = customTenantOf(scope);
    const lensOf = lensTenantOf(scope);
    if (lensOf) {
      // rt396: a restaurant read through its own lens is judged as THAT kitchen.
      const lens = await this.lensFor(lensOf);
      who = lens ? lensWho(styleFor('RESTAURANT').label, lens) : `${styleFor('RESTAURANT').label}. ${styleFor('RESTAURANT').brief}`;
      note = RESTAURANT_JUDGE_NOTE;
    } else if (custom) {
      const row = await this.prisma.setting.findFirst({ where: { tenantId: custom, key: TRADE_PROFILE_KEY }, select: { value: true } }).catch(() => null);
      const t = (row?.value as { trade?: { vi?: unknown; en?: unknown } } | null)?.trade;
      const en = typeof t?.en === 'string' ? t.en.trim().slice(0, 60) : '';
      const vi = typeof t?.vi === 'string' ? t.vi.trim().slice(0, 60) : '';
      who = en || vi ? [en, vi && `(${vi})`].filter(Boolean).join(' ') : null;
    } else {
      const key = alias[trade] ?? trade;
      if (known.includes(key)) { const st = styleFor(key); who = `${st.label}. ${st.brief}`; }
      if (wantsTrendLens(key)) note = RESTAURANT_JUDGE_NOTE;
    }
    if (!who) return items;
    // Every item is read — in batches, so a long morning is judged whole.
    const keep = new Set<number>();
    for (let start = 0; start < items.length; start += 60) {
      const batch = items.slice(start, start + 60);
      const ids = await this.judgeBatch(scope, who, batch, note);
      if (!ids) return items; // the model was not there or did not answer: the word filter's list stands
      ids.forEach((i) => keep.add(start + i));
    }
    return items.filter((_, i) => keep.has(i));
  }

  private async judgeBatch(scope: string, who: string, batch: TrendItem[], note = ''): Promise<number[] | null> {
    const list = batch.map((it, i) => `${i}. [${it.source}] ${it.title}${it.text && it.text !== it.title ? ` — ${it.text.replace(/\s+/g, ' ').slice(0, 220)}` : ''}`).join('\n');
    try {
      const out = await llmChat({
        system: 'You choose reference videos and posts for the social media of ONE kind of small local business. Reply with ONE JSON object only.',
        messages: [{ role: 'user', content:
          `Business: ${who}\n`
          + note
          + 'Keep an item only if a shop of this kind could make the same kind of post with its own staff and customers, and its local customers would want to see it: the service being done, the finished result, before/after, the place and the experience, tips a customer cares about, seasonal looks.\n'
          + 'Drop: products or gadgets for sale (press-on nails, nail pens, printers, massage guns, devices, chairs), product tests and reviews, home DIY hacks and gimmicks a customer would not book a shop for, content written for practitioners, students or other trades, medical or gross content (popping, blackheads, injuries), another kind of business, travel, comedy, news, anything unrelated. When unsure, drop it.\n'
          + `Items:\n${list}\n\nReturn {"keep":[indexes]}.` }],
        max_tokens: 400,
        timeoutMs: 30_000,
      });
      this.usage?.record({ feature: 'content-ideas', tenantId: null, model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown', input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0 });
      if (!out.ok) return null;
      const text = out.reply.content.filter((b): b is { type: 'text'; text: string } => b.type === 'text').map((b) => b.text).join('');
      const m = /\{[\s\S]*\}/.exec(text);
      const keep = m ? (JSON.parse(m[0]) as { keep?: unknown }).keep : null;
      if (!Array.isArray(keep)) return null;
      return keep.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < batch.length);
    } catch (e) {
      this.log.warn(`trend judge skipped ${scope}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  /** Loose access: the model exists on deploy but not in the local client. */
  private get rows() {
    return (this.prisma as unknown as Record<string, {
      findMany: (a: unknown) => Promise<unknown>;
      findFirst: (a: unknown) => Promise<unknown>;
      upsert: (a: unknown) => Promise<unknown>;
    }>).trendSnapshot;
  }

  private get youtubeKey() { return process.env.YOUTUBE_API_KEY || ''; }
  private get dfsAuth() {
    const login = process.env.DATAFORSEO_LOGIN || '';
    const pass = process.env.DATAFORSEO_PASSWORD || '';
    return login && pass ? Buffer.from(`${login}:${pass}`).toString('base64') : '';
  }
  /** A refresh token from the connect button or the env var — the button's wins. */
  private get pinterestRefresh(): string {
    return this.pinterest?.refreshToken() || (process.env.PINTEREST_REFRESH_TOKEN || '').trim();
  }
  private get pinterestConfigured() {
    return Boolean((process.env.PINTEREST_ACCESS_TOKEN || '').trim()
      || (process.env.PINTEREST_APP_ID && process.env.PINTEREST_APP_SECRET && this.pinterestRefresh));
  }

  /** A refreshed Pinterest token, exchanged at most once an hour. */
  private pinCache: { token: string; until: number } | null = null;
  private async pinterestToken(): Promise<string> {
    // Trimmed: a value pasted into a dashboard can carry a trailing newline,
    // and Pinterest answers that with the same 401 as a wrong token.
    const direct = (process.env.PINTEREST_ACCESS_TOKEN || '').trim();
    if (direct) return direct;
    if (this.pinCache && Date.now() < this.pinCache.until) return this.pinCache.token;
    const id = (process.env.PINTEREST_APP_ID || '').trim();
    const secret = (process.env.PINTEREST_APP_SECRET || '').trim();
    const refresh = this.pinterestRefresh;
    if (!id || !secret || !refresh) throw new Error('not_configured');
    // The two strings the code exchange returns look alike and get swapped:
    // access tokens start "pina_", refresh tokens "pinr_". Say so before
    // asking Pinterest, whose answer is a bare "grant is invalid".
    if (refresh.startsWith('pina_')) {
      throw new Error('PINTEREST_REFRESH_TOKEN là access token (pina_…) — cần refresh token (pinr_…), hoặc đặt chuỗi này vào PINTEREST_ACCESS_TOKEN');
    }
    const r = await this.getJson(`${PIN}/oauth/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refresh)}`,
    });
    const token = (r.body as { access_token?: string })?.access_token;
    if (!r.ok || !token) {
      const hint = r.status === 401
        ? ' — token hết hiệu lực (đã Reset app secret?). Đội Lumio bấm "Kết nối lại" Pinterest ở trang cấu hình.'
        : '';
      throw new Error(`pinterest token ${r.status}: ${JSON.stringify(r.body).slice(0, 160)}${hint}`);
    }
    const expires = Number((r.body as { expires_in?: number })?.expires_in ?? 3600);
    this.pinCache = { token, until: Date.now() + Math.min(expires - 300, 24 * 3600) * 1000 };
    return token;
  }

  // ---- storage ---------------------------------------------------------------

  /** The unique handle: shared rows say so instead of carrying a null. */
  private keyOf(scope: string, source: TrendSource, tenantId: string | null) {
    return `${scope}:${source}:${tenantId ?? 'shared'}`;
  }

  /**
   * The search vocabulary for a scope. A trade scope reads the built-in
   * table; a business's own scope (CUSTOM-<tenant>:<market>, see
   * trade-profile) reads the profile written for it — falling back to the
   * catch-all trade if that profile is gone, so a pull never throws for
   * want of words.
   */
  private async queriesForScope(scope: string): Promise<TradeQueries> {
    const [industry, market] = scope.split(':');
    const lensOf = lensTenantOf(scope);
    if (lensOf) {
      const lens = await this.lensFor(lensOf);
      const base = queriesFor('RESTAURANT', market);
      return lens ? lensQueries(lens, base) : base;
    }
    const tenantId = customTenantOf(scope);
    if (!tenantId) return queriesFor(industry, market);
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: TRADE_PROFILE_KEY }, select: { value: true } }).catch(() => null);
    const p = cleanTradeProfile(row?.value);
    return p ? queriesOf(p) : queriesFor('SERVICE', market);
  }

  /** Where a business's trends live: its own scope when it has a profile, else its trade's. */
  private async scopeFor(tenantId: string, ctx: { industry: string; tradeProfile: unknown; region: { market?: string | null } }): Promise<string> {
    if (ctx.tradeProfile) return customScope(tenantId, ctx.region.market);
    // rt396: a restaurant with a lens reads its own feed, not every restaurant's.
    if (wantsTrendLens(ctx.industry) && await this.lensFor(tenantId)) return lensScope(tenantId, ctx.region.market);
    return scopeOf(ctx.industry, ctx.region.market);
  }

  /** rt396: where a scope's trade-wide rows (Google, Pinterest) live. */
  private sharedScope(scope: string): string {
    return lensTenantOf(scope) ? scopeOf('RESTAURANT', scope.split(':')[1]) : scope;
  }

  /** rt396: this tenant's lens, or null. Tenant-scoped read of its own setting. */
  private async lensFor(tenantId: string): Promise<TrendLens | null> {
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: TREND_LENS_KEY }, select: { value: true } }).catch(() => null);
    return cleanTrendLens(row?.value);
  }

  /**
   * rt396: write a restaurant's lens from its name, description and menu.
   * One small model call per restaurant, repeated only when the menu or the
   * description changes; a miss is remembered for a week. Returns the lens in
   * force. Everything read and written here is this tenant's own.
   */
  async ensureLens(tenantId: string, opts: { force?: boolean } = {}): Promise<TrendLens | null> {
    const [tenant, profRow, curRow, menu, services] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, market: true, city: true } as never })
        .catch(() => null) as Promise<{ name?: string | null; businessType?: string | null; market?: string | null; city?: string | null } | null>,
      this.prisma.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: TREND_LENS_KEY }, select: { id: true, value: true } }).catch(() => null),
      (this.prisma as unknown as { menuItem?: { findMany: (a: unknown) => Promise<unknown> } }).menuItem
        ?.findMany({ where: { tenantId }, select: { name: true, category: true }, take: 60 }).catch(() => []) as Promise<{ name: string; category?: string | null }[]> | undefined,
      this.prisma.service.findMany({ where: { tenantId, isActive: true }, select: { name: true }, take: 40 }).catch(() => []) as Promise<{ name: string }[]>,
    ]);
    if (!tenant) return null;
    const prof = (profRow?.value ?? {}) as Record<string, string>;
    const declared = String(prof.trade ?? '').toUpperCase();
    const industry = knownTrades().includes(declared) ? declared : String(tenant.businessType ?? '');
    if (!wantsTrendLens(industry)) return null;
    const dishes = [...(menu ?? []).map((m) => m.name), ...services.map((x) => x.name)].filter(Boolean);
    const categories = [...new Set((menu ?? []).map((m) => String(m.category ?? '').trim()).filter(Boolean))];
    const whatWeDo = String(prof.whatWeDo ?? '').trim();
    const name = String(tenant.name ?? '').trim();
    const fp = lensFingerprint(name, whatWeDo, dishes);
    const cur = cleanTrendLens(curRow?.value);
    if (cur && cur.generatedFrom === fp && !opts.force) return cur;
    if (!opts.force && !mayTryLens(lensMissOf(curRow?.value), fp, new Date())) return cur;

    const save = async (value: Record<string, unknown>) => {
      if (curRow?.id) await this.prisma.setting.update({ where: { id: curRow.id }, data: { value: value as never } }).catch(() => null);
      else await this.prisma.setting.create({ data: { tenantId, key: TREND_LENS_KEY, value: value as never } }).catch(() => null);
    };
    const { system, user } = lensPrompt({ tenantName: name, whatWeDo, menu: dishes, categories, market: String(tenant.market ?? 'US').toUpperCase(), city: String(tenant.city ?? '') });
    const out = await llmChat({ system, messages: [{ role: 'user', content: user }], max_tokens: 700, timeoutMs: 30_000 }).catch(() => null);
    this.usage?.record({ feature: 'content-ideas', tenantId, model: out?.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown', input: out?.ok ? out.reply.usage?.input ?? 0 : 0, output: out?.ok ? out.reply.usage?.output ?? 0 : 0 });
    // The model was not there: nothing is recorded, the next tick may ask again.
    if (!out || !out.ok) return cur;
    const text = out.reply.content.filter((b): b is { type: 'text'; text: string } => b.type === 'text').map((b) => b.text).join('');
    let parsed: unknown = null;
    try { const m = /\{[\s\S]*\}/.exec(text); parsed = m ? JSON.parse(m[0]) : null; } catch { parsed = null; }
    const lens = cleanTrendLens(parsed ? { ...(parsed as object), generatedFrom: fp, generatedAt: new Date().toISOString() } : null);
    if (!lens) {
      // It answered, and could not say what this place serves. Keep the old lens if any; remember the miss.
      if (!cur) await save({ missAt: new Date().toISOString(), generatedFrom: fp });
      return cur;
    }
    await save(lens as unknown as Record<string, unknown>);
    return lens;
  }

  private async read(scope: string, source: TrendSource, tenantId: string | null): Promise<SnapshotRow | null> {
    return await this.rows?.findFirst({ where: { key: this.keyOf(scope, source, tenantId) } }).catch(() => null) as SnapshotRow | null;
  }

  private async write(scope: string, source: TrendSource, tenantId: string | null, items: unknown[] | null, error: string | null) {
    // A failed pull keeps yesterday's items and records the error beside them:
    // a screen that shows last night's trends with a warning is better than one
    // that goes blank because a quota ran out at 6am.
    const data = error
      ? { error: error.slice(0, 400) }
      : { items: items as never, fetchedAt: new Date(), error: null };
    await this.rows?.upsert({
      where: { key: this.keyOf(scope, source, tenantId) },
      create: { key: this.keyOf(scope, source, tenantId), scope, source, tenantId, items: (items ?? []) as never, fetchedAt: error ? null : new Date(), error: error ? error.slice(0, 400) : null },
      update: data,
    }).catch((e: unknown) => this.log.warn(`snapshot write failed ${scope}/${source}: ${String(e).slice(0, 120)}`));
  }

  // ---- the pulls -------------------------------------------------------------

  private async getJson(url: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<{ ok: boolean; status: number; body: unknown }> {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
  }

  /** YouTube: last week's videos for each trade query, by views, with stats. */
  async pullYouTube(scope: string): Promise<TrendItem[]> {
    const key = this.youtubeKey;
    if (!key) throw new Error('not_configured');
    const [industry, market] = scope.split(':');
    const q = await this.queriesForScope(scope);
    const codes = marketCodes(market);
    // rt396: one cuisine in one week is a handful of videos; a lens looks back a month.
    const since = new Date(Date.now() - (lensTenantOf(scope) ? 30 : 7) * 86_400_000).toISOString();
    const all: TrendItem[] = [];
    for (const term of q.youtube) {
      // 25, not 10: the relevance filter below throws away the comedy channel
      // and the light-ring unboxing that view-count search puts at the top,
      // and a list of ten leaves five.
      const s = await this.getJson(
        `${YT}/search?part=id&type=video&maxResults=25&order=viewCount&regionCode=${codes.region}`
        + `&relevanceLanguage=${codes.lang}&publishedAfter=${encodeURIComponent(since)}&q=${encodeURIComponent(term)}&key=${key}`,
      );
      if (!s.ok) throw new Error(`youtube search ${s.status}: ${JSON.stringify(s.body).slice(0, 160)}`);
      const ids = ((s.body as { items?: { id?: { videoId?: string } }[] })?.items ?? [])
        .map((i) => i.id?.videoId).filter((x): x is string => Boolean(x));
      if (!ids.length) continue;
      const v = await this.getJson(`${YT}/videos?part=snippet,statistics,contentDetails&id=${ids.join(',')}&key=${key}`);
      if (!v.ok) throw new Error(`youtube videos ${v.status}`);
      all.push(...parseYouTube((v.body as { items?: unknown })?.items, term));
    }
    return this.judge(scope, relevant(all, industry, market, q));
  }

  /** Google Trends via DataForSEO: what is rising around the trade's seed terms. */
  async pullGoogle(scope: string): Promise<RisingQuery[]> {
    const auth = this.dfsAuth;
    if (!auth) throw new Error('not_configured');
    const [, market] = scope.split(':');
    const q = await this.queriesForScope(scope);
    const codes = marketCodes(market);
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 86_400_000);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const body = q.google.map((keyword) => ({
      keywords: [keyword],
      location_code: codes.dataforseoLocation,
      language_code: codes.lang,
      date_from: day(from),
      date_to: day(to),
      type: 'web',
      item_types: ['google_trends_queries_list'],
    }));
    const r = await this.getJson(`${DFS}/keywords_data/google_trends/explore/live`, {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }, 30_000);
    if (!r.ok) throw new Error(`dataforseo ${r.status}`);
    const tasks = ((r.body as { tasks?: { status_code?: number; result?: unknown[] }[] })?.tasks ?? []);
    const out: RisingQuery[] = [];
    for (const t of tasks) {
      if (t.status_code !== 20000) continue;
      for (const res of t.result ?? []) out.push(...parseGoogleTrends(res));
    }
    return out;
  }

  /** Pinterest Trends: this week's growing keywords in the trade's corner of Pinterest. */
  async pullPinterest(scope: string): Promise<RisingQuery[]> {
    if (!this.pinterestConfigured) throw new Error('not_configured');
    const [industry, market] = scope.split(':');
    const region = marketCodes(market).pinterestRegion;
    if (!region) throw new Error('not_configured'); // market Pinterest Trends does not cover
    const token = await this.pinterestToken();
    const q = await this.queriesForScope(scope);
    const url = (withInterests: boolean) =>
      `${PIN}/trends/keywords/${region}/top/growing?limit=50`
      + (withInterests && q.pinterestInterests.length ? `&interests=${encodeURIComponent(q.pinterestInterests.join(','))}` : '');
    const auth = { headers: { authorization: `Bearer ${token}` } };
    let r = await this.getJson(url(true), auth);
    // An interest value Pinterest no longer recognises is their enum drifting,
    // not our morning failing: ask again for the whole market and let the
    // trade filter in parsePinterest do the narrowing.
    if (!r.ok && r.status === 400 && q.pinterestInterests.length) r = await this.getJson(url(false), auth);
    if (!r.ok) {
      const msg = (r.body as { message?: string })?.message ?? JSON.stringify(r.body)?.slice(0, 160);
      throw new Error(`pinterest ${r.status}: ${msg}`);
    }
    return parsePinterest(r.body, industry, 10, q);
  }

  /** Instagram: top media on the trade's hashtags, as THIS tenant's connected account. */
  async pullInstagram(tenantId: string, scope: string): Promise<TrendItem[]> {
    // The page we ask THROUGH must be one that actually has Instagram linked.
    // Selecting the tenant's oldest row and hoping was wrong twice over: a
    // salon that connected a second Page later, and now any salon with a Zalo
    // OA (which lives in this same table with no igId), would resolve to a row
    // without Instagram and report 'not_connected' — a status the screen
    // suppresses, so the panel went quietly empty while the salon's Instagram
    // was connected and fine. Ask the same question feedFor asks.
    const pg = await this.prisma.messengerPage.findFirst({
      where: { tenantId, igId: { not: null } },
      orderBy: { createdAt: 'asc' },
      select: { igId: true, pageToken: true },
    }).catch(() => null);
    if (!pg?.igId || !pg.pageToken) throw new Error('not_connected');
    const q = await this.queriesForScope(scope);
    const all: TrendItem[] = [];
    for (const tag of q.hashtags) all.push(...await this.igTag(pg as IgPage, tag));
    // Hashtag media is on-topic by construction, so only the script check
    // does any work here — and a caption that is all emoji passes it.
    return this.judge(scope, relevant(all, scope.split(':')[0], null, q));
  }

  /**
   * One hashtag, as this salon's own Instagram account sees it.
   *
   * Two calls, because Instagram splits them: a hashtag has to be resolved to
   * an id before its media can be read, and both are charged against the same
   * account. Pulled out of pullInstagram so a person can ask for a single tag
   * on demand — which is also the only way the feature can be SHOWN to
   * somebody, rather than merely running overnight.
   */
  private async igTag(pg: IgPage, tag: string): Promise<TrendItem[]> {
    const s = await this.getJson(
      `${GRAPH}/ig_hashtag_search?user_id=${encodeURIComponent(pg.igId)}&q=${encodeURIComponent(tag)}&access_token=${encodeURIComponent(pg.pageToken)}`,
    );
    const hid = (s.body as { data?: { id?: string }[] })?.data?.[0]?.id;
    if (!s.ok || !hid) {
      const msg = (s.body as { error?: { message?: string } })?.error?.message ?? `hashtag search ${s.status}`;
      throw new Error(msg);
    }
    const m = await this.getJson(
      `${GRAPH}/${hid}/top_media?user_id=${encodeURIComponent(pg.igId)}`
      + `&fields=id,media_type,media_url,permalink,like_count,caption,timestamp&limit=15`
      + `&access_token=${encodeURIComponent(pg.pageToken)}`,
    );
    if (!m.ok) {
      const msg = (m.body as { error?: { message?: string } })?.error?.message ?? `top_media ${m.status}`;
      throw new Error(msg);
    }
    return parseInstagram((m.body as { data?: unknown })?.data, tag);
  }

  /**
   * Look up one hashtag the salon typed, now.
   *
   * WHY THIS EXISTS AT ALL
   *
   * The overnight pull already reads Instagram hashtags, but nobody can WATCH
   * it: a feed simply appears, and from the outside there is no way to tell
   * that Instagram's public content is where it came from. Meta's App Review
   * asks to see the end-to-end experience of the use case — a person doing the
   * thing the permission is for — and an overnight job is not something a
   * person does.
   *
   * So the same capability gets a front door: the salon types a hashtag, sees
   * the top public posts on it, and turns one into a post of their own. That
   * is the use case, in three visible steps, with the permission plainly doing
   * the work in the middle.
   *
   * The 30-hashtags-per-7-days cap is Instagram's, per account, and counts
   * UNIQUE tags rather than calls — so the count is reported back and the
   * screen can say it before somebody burns the week's allowance on typos.
   */
  async searchHashtag(user: AuthenticatedUser, rawTag: unknown): Promise<{
    ok: boolean;
    tag: string;
    items: unknown[];
    error: { code: string; en: string; vi: string } | null;
  }> {
    const tenantId = resolveTenantScope(user);
    const tag = cleanHashtag(rawTag);
    if (!tenantId) {
      return { ok: false, tag: '', items: [], error: ERR.noTenant };
    }
    if (!tag) {
      return { ok: false, tag: '', items: [], error: ERR.badTag };
    }

    const pg = await this.prisma.messengerPage.findFirst({
      where: { tenantId, igId: { not: null } },
      orderBy: { createdAt: 'asc' },
      select: { igId: true, pageToken: true },
    }).catch(() => null);
    if (!pg?.igId || !pg.pageToken) {
      return { ok: false, tag, items: [], error: ERR.notConnected };
    }

    try {
      const found = await this.igTag({ igId: pg.igId, pageToken: pg.pageToken }, tag);
      // The same shaping the nightly feed gets, so a searched card and a fed
      // card are the same object on screen and in the composer.
      const cards = overlay(rankItems(found), { services: [], events: [] }, new Date());
      return { ok: true, tag, items: cards, error: null };
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      return { ok: false, tag, items: [], error: igSearchError(raw) };
    }
  }

  /**
   * Meta's hashtag errors, in one sentence the person fixing it can act on.
   * The raw text is kept behind it: paraphrase is for the screen, the exact
   * string is for the support ticket.
   */
  private explainIgError(raw: string): string {
    const e = raw.toLowerCase();
    if (/#100|supported fields|nonexisting field/.test(e)) {
      return 'Instagram đổi danh sách field cho hashtag media — báo đội Lumio cập nhật pullInstagram (bỏ field không hỗ trợ khỏi tham số fields). — ' + raw;
    }
    if (/public content access|\(#10\)|permission|instagram_basic/.test(e)) {
      return 'Instagram từ chối tìm hashtag: token Page thiếu quyền instagram_basic hoặc app chưa được cấp feature "Instagram Public Content Access" (App Review). Kết nối lại Page và tick đủ; với tiệm khách hàng cần xin duyệt feature này. — ' + raw;
    }
    if (/#190|expired|invalid/.test(e)) return 'Kết nối Facebook đã hết hạn — vào Cài đặt → Messenger kết nối lại Trang. — ' + raw;
    if (/#4|limit|rate/.test(e)) return 'Instagram giới hạn 30 hashtag/tuần cho mỗi tài khoản — chờ tới tuần sau. — ' + raw;
    return raw;
  }

  // ---- the daily job ---------------------------------------------------------

  /**
   * The previous pull's items, for the day-over-day percent — but only when
   * that pull is old enough to mean something. A forced re-pull an hour after
   * the last one would otherwise print "+1%" on every card, which is noise
   * dressed as a number.
   */
  private baseline(row: SnapshotRow | null): TrendItem[] {
    if (!row?.fetchedAt || !Array.isArray(row.items)) return [];
    const ageH = (Date.now() - new Date(row.fetchedAt).getTime()) / 3_600_000;
    return ageH >= 12 ? (row.items as TrendItem[]) : [];
  }

  /**
   * Refresh one shared scope's feeds, each only when older than a day —
   * unless forced, which the support team's "Pull again" does so a fix to a
   * key or a filter can be seen now rather than tomorrow.
   */
  async refreshShared(scope: string, opts: { force?: boolean } = {}): Promise<{ youtube: boolean; google: boolean; pinterest: boolean }> {
    const out = { youtube: false, google: false, pinterest: false };
    const yt = await this.read(scope, 'youtube', null);
    if (opts.force || needsRefresh(yt?.fetchedAt)) {
      try {
        // Yesterday's row is what makes today's percent honest.
        const items = withGrowth(await this.pullYouTube(scope), this.baseline(yt));
        await this.write(scope, 'youtube', null, items, null);
        out.youtube = true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg !== 'not_configured') this.log.warn(`youtube ${scope}: ${msg.slice(0, 160)}`);
        await this.write(scope, 'youtube', null, null, msg);
        // rt393e: a forced refresh that cannot pull (the day's YouTube quota
        // is spent) still cleans what is on screen: this morning's items are
        // filtered and judged again under today's rules and written back.
        if (opts.force) await this.rejudge(scope, yt).catch(() => undefined);
      }
    }
    // rt396: search demand and Pinterest are about the trade, not one kitchen —
    // a restaurant's lens shares the trade's rows, so a paid pull is made once
    // per market and not once per restaurant. A forced refresh of one
    // restaurant does not re-buy them either.
    const tradeScope = this.sharedScope(scope);
    const forceShared = opts.force && tradeScope === scope;
    const g = await this.read(tradeScope, 'google', null);
    if (forceShared || needsRefresh(g?.fetchedAt)) {
      try {
        const items = await this.pullGoogle(tradeScope);
        await this.write(tradeScope, 'google', null, items, null);
        out.google = true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg !== 'not_configured') this.log.warn(`google trends ${scope}: ${msg.slice(0, 160)}`);
        await this.write(tradeScope, 'google', null, null, msg);
      }
    }
    const pn = await this.read(tradeScope, 'pinterest', null);
    if (forceShared || needsRefresh(pn?.fetchedAt)) {
      try {
        const items = await this.pullPinterest(tradeScope);
        await this.write(tradeScope, 'pinterest', null, items, null);
        out.pinterest = true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg !== 'not_configured') this.log.warn(`pinterest ${scope}: ${msg.slice(0, 160)}`);
        await this.write(tradeScope, 'pinterest', null, null, msg);
      }
    }
    return out;
  }

  /** Refresh one tenant's Instagram feed, only when older than a day. */
  async refreshInstagram(tenantId: string, scope: string, opts: { force?: boolean } = {}): Promise<boolean> {
    const cur = await this.read(scope, 'instagram', tenantId);
    if (!opts.force && !needsRefresh(cur?.fetchedAt)) return false;
    try {
      const items = withGrowth(await this.pullInstagram(tenantId, scope), this.baseline(cur));
      await this.write(scope, 'instagram', tenantId, items, null);
      return true;
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      if (raw !== 'not_connected') this.log.warn(`instagram ${tenantId}: ${raw.slice(0, 160)}`);
      await this.write(scope, 'instagram', tenantId, null, raw === 'not_connected' ? raw : this.explainIgError(raw));
      return false;
    }
  }

  /**
   * Called from the hourly planner tick. Idempotent: every pull checks its
   * own age first, so an extra tick after a Render restart costs a few reads
   * and no API calls.
   */
  async refreshAll(): Promise<{ scopes: number; pulls: number; instagram: number }> {
    const tenants = await this.prisma.tenant.findMany({
      where: { status: 'ACTIVE', deletedAt: null } as never,
      select: { id: true, businessType: true, market: true } as never,
      take: 500,
    }).catch(() => []) as { id: string; businessType?: string | null; market?: string | null }[];
    // The scope a business READS is decided by the trade it declared and by
    // whether it has a profile of its own — the same answer feedFor gives.
    // Grouping by the enum alone pulled nail feeds for a restaurant that had
    // declared itself one, and pulled nothing at all for its real scope.
    const [profiles, owned] = await Promise.all([
      this.prisma.setting.findMany({ where: { key: 'business_profile' }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []) as Promise<{ tenantId: string; value: unknown }[]>,
      this.prisma.setting.findMany({ where: { key: TRADE_PROFILE_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []) as Promise<{ tenantId: string; value: unknown }[]>,
    ]);
    const declared = new Map(profiles.map((p) => [p.tenantId, String(((p.value ?? {}) as { trade?: string }).trade ?? '').toUpperCase()]));
    const hasOwn = new Set(owned.filter((o) => cleanTradeProfile(o.value)).map((o) => o.tenantId));
    // rt396: restaurants get a lens of their own; a few are written per tick so a
    // morning with many new restaurants does not become one long burst of calls.
    const lensRows = await this.prisma.setting.findMany({ where: { key: TREND_LENS_KEY }, select: { tenantId: true, value: true }, take: 2000 }).catch(() => []) as { tenantId: string; value: unknown }[];
    const hasLens = new Set(lensRows.filter((o) => cleanTrendLens(o.value)).map((o) => o.tenantId));
    const lensSeen = new Set(lensRows.map((o) => o.tenantId));
    // rt737: a "spa" whose menu is head washes reads the massage trade's feed (content.service gather), so that is what is pulled for it
    const spas = tenants.filter((t) => declared.get(t.id) === 'SPA').map((t) => t.id);
    const lines = spas.length ? await Promise.resolve((this.prisma as unknown as { service?: { findMany?: (a: unknown) => Promise<{ tenantId: string; name: string; category?: { name?: string | null } | null }[]> } }).service?.findMany?.({ where: { tenantId: { in: spas }, isActive: true }, select: { tenantId: true, name: true, category: { select: { name: true } } }, take: 5000 })).catch(() => []) ?? [] : [];
    const washes = new Set(spas.filter((id) => isWashHouse(lines.filter((x) => x.tenantId === id).map((x) => ({ name: x.name, cat: x.category?.name ?? null })))));
    let lensWritten = 0;
    const scopes = new Map<string, string[]>();
    for (const t of tenants) {
      const trade = declared.get(t.id);
      const industry = washes.has(t.id) ? 'MASSAGE' : trade && knownTrades().includes(trade) ? trade : t.businessType;
      if (!hasOwn.has(t.id) && wantsTrendLens(industry) && !hasLens.has(t.id) && lensWritten < 5 && (!lensSeen.has(t.id) || lensWritten < 2)) {
        lensWritten += 1;
        if (await this.ensureLens(t.id).catch(() => null)) hasLens.add(t.id);
      }
      const s = hasOwn.has(t.id) ? customScope(t.id, t.market) : wantsTrendLens(industry) && hasLens.has(t.id) ? lensScope(t.id, t.market) : scopeOf(industry, t.market);
      scopes.set(s, [...(scopes.get(s) ?? []), t.id]);
    }
    let pulls = 0; let instagram = 0;
    for (const [scope, ids] of scopes) {
      const r = await this.refreshShared(scope).catch(() => ({ youtube: false, google: false, pinterest: false }));
      pulls += Number(r.youtube) + Number(r.google) + Number(r.pinterest);
      for (const id of ids) {
        if (await this.refreshInstagram(id, scope).catch(() => false)) instagram += 1;
      }
    }
    return { scopes: scopes.size, pulls, instagram };
  }

  // ---- what the salon reads --------------------------------------------------

  private async rejudge(scope: string, row: SnapshotRow | null) {
    const items = Array.isArray(row?.items) ? (row!.items as TrendItem[]) : [];
    if (!items.length) return;
    const [industry, market] = scope.split(':');
    const q = await this.queriesForScope(scope);
    const kept = await this.judge(scope, relevant(items, industry, market, q));
    await (this.prisma as unknown as { trendSnapshot?: { updateMany: (a: unknown) => Promise<unknown> } }).trendSnapshot?.updateMany({
      where: { key: this.keyOf(scope, 'youtube', null) }, data: { items: kept as never },
    });
  }

  /** A refresh the support team can press. Forced: they press it to SEE a fix, not to wait for it. */
  async refreshFor(user: AuthenticatedUser) {
    // Forced pulls spend quota and paid calls, so the button is the team's,
    // not the salon's — and the API says so, not just the screen.
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) {
      throw new ForbiddenException('Chỉ đội Lumio kéo lại được — bảng tự cập nhật mỗi sáng.');
    }
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return { ok: false };
    const ctx = await this.content.gather(tenantId);
    // rt396: the team pressed it to see a fix — a restaurant's lens is (re)written first.
    if (!ctx.tradeProfile && wantsTrendLens(ctx.industry)) await this.ensureLens(tenantId, { force: true }).catch(() => null);
    const scope = await this.scopeFor(tenantId, ctx);
    await this.refreshShared(scope, { force: true });
    await this.refreshInstagram(tenantId, scope, { force: true });
    return { ok: true };
  }

  async feedFor(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return null;
    return this.feedForTenant(tenantId);
  }

  /**
   * rt344: the trend cards for the client's plan link. Only what a client
   * needs to choose a sample — picture, title, source, how fast it moves,
   * whether it matches a service the salon sells. No team notes, no tools,
   * no keyword strips. Tenant from the verified link token only.
   */
  async samplesForTenant(tenantId: string): Promise<Array<{ id: string; source: string; title: string; url: string; thumbUrl: string | null; durationSec: number | null; countLabel: string | null; perDayLabel: string | null; ageLabel: string | null; matchesService: string | null }>> {
    const feed = await this.feedForTenant(tenantId).catch(() => null) as unknown as { items?: Array<Record<string, unknown>> } | null;
    return (feed?.items ?? [])
      .filter((c) => c.source === 'youtube' || c.source === 'instagram')
      .slice(0, 12)
      .map((c) => ({
        id: String(c.id), source: String(c.source), title: String(c.title ?? '').slice(0, 160), url: String(c.url ?? ''),
        thumbUrl: typeof c.thumbUrl === 'string' ? c.thumbUrl : null, durationSec: typeof c.durationSec === 'number' ? c.durationSec : null,
        countLabel: (c.countLabel as string | null) ?? null, perDayLabel: (c.perDayLabel as string | null) ?? null, ageLabel: (c.ageLabel as string | null) ?? null,
        matchesService: (c.matchesService as string | null) ?? null,
      }));
  }

  async feedForTenant(tenantId: string) {
    const ctx = await this.content.gather(tenantId);
    const scope = await this.scopeFor(tenantId, ctx);

    const [yt, g, ig, pn] = await Promise.all([
      this.read(scope, 'youtube', null),
      this.read(this.sharedScope(scope), 'google', null),
      this.read(scope, 'instagram', tenantId),
      this.read(this.sharedScope(scope), 'pinterest', null),
    ]);
    const now = new Date();
    const items = (r: SnapshotRow | null) => (Array.isArray(r?.items) ? (r!.items as TrendItem[]) : []);
    // rt393: the stored snapshots are filtered again on read, so a rule added
    // today cleans this morning's pull without waiting for tomorrow's.
    const qRead = await this.queriesForScope(scope);
    const ranked = diversify(rankItems(relevant([...items(yt), ...items(ig)], scope.split(':')[0], scope.split(':')[1], qRead)), 4, 12);

    // The overlay: what THIS salon sells, and what its state is walking into.
    const services = ctx.signals.services.map((s) => s.name);
    const events = ctx.events.map((e) => ({ name: e.name, daysAway: e.daysAway }));
    const cards = overlay(ranked, { services, events }, now);
    const rising = overlayQueries(Array.isArray(g?.items) ? (g!.items as RisingQuery[]) : [], services).slice(0, 10);
    const pinterestRising = overlayQueries(Array.isArray(pn?.items) ? (pn!.items as RisingQuery[]) : [], services).slice(0, 10);

    // The free layer: the trade's live vocabulary, mined from the titles and
    // captions already pulled this morning. Costs no API call and needs no
    // key, so it is the one keyword list every salon has from day one —
    // Google Trends and Pinterest add to it, they do not replace it. Our own
    // search terms are excluded, or the list would just read them back.
    const q = await this.queriesForScope(scope);
    const mined = overlayQueries(
      minePhrases([...items(yt), ...items(ig)], { seeds: [...q.youtube, ...q.hashtags] }),
      services,
    ) as (RisingQuery & { posts: number })[];

    // The team's hand-picked notes: the layer a person wrote.
    const notes = await this.prisma.trendNote.findMany({
      where: { industry: ctx.industry, active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: { createdAt: 'desc' }, take: 4,
    }).catch(() => []) as { id: string; title: string; body: string; region: string | null; createdAt: Date }[];
    const picks = notes
      .filter((n) => !n.region || [ctx.region.region, ctx.region.city].filter(Boolean).some((r) => String(r).toLowerCase() === n.region!.toLowerCase()))
      .map((n) => ({ id: n.id, title: n.title, body: n.body, at: n.createdAt }));

    const ageHours = (r: SnapshotRow | null) => (r?.fetchedAt ? (now.getTime() - new Date(r.fetchedAt).getTime()) / 3_600_000 : null);
    const state = (r: SnapshotRow | null, configured: boolean): { configured: boolean; fetchedAt: Date | null; stale: boolean; error: Txt | null } => ({
      configured,
      fetchedAt: r?.fetchedAt ?? null,
      stale: (ageHours(r) ?? Infinity) > STALE_AFTER_HOURS,
      error: r?.error && r.error !== 'not_configured' && r.error !== 'not_connected'
        ? bi(`Lần kéo gần nhất lỗi: ${r.error}`, `Last pull failed: ${r.error}`)
        : null,
    });
    const igConnected = Boolean(await this.prisma.messengerPage.findFirst({
      where: { tenantId, igId: { not: null } }, select: { id: true },
    }).catch(() => null));

    const newest = [yt, g, ig, pn].map((r) => r?.fetchedAt).filter(Boolean).map((d) => new Date(d as Date).getTime());
    const fetchedAt = newest.length ? new Date(Math.max(...newest)) : null;

    const payload = {
      scope,
      fetchedAt,
      stale: fetchedAt ? (now.getTime() - fetchedAt.getTime()) / 3_600_000 > STALE_AFTER_HOURS : true,
      regionLabel: ctx.region.label,
      items: cards,
      rising,
      pinterestRising,
      mined,
      picks,
      sources: {
        youtube: state(yt, Boolean(this.youtubeKey)),
        google: state(g, Boolean(this.dfsAuth)),
        instagram: { ...state(ig, igConnected), connected: igConnected },
        pinterest: state(pn, this.pinterestConfigured && Boolean(marketCodes(ctx.region.market).pinterestRegion)),
      },
      // The old link list, kept as the third layer: where to go and look for
      // yourself, with the salon's own topics shown once.
      links: trendLinks({
        industry: ctx.industry,
        market: ctx.region.market,
        region: ctx.region.region,
        city: ctx.region.city,
        services: ctx.signals.services.map((s) => ({ name: s.name, count: s.count })),
        keywords: ctx.signals.keywords.map((k) => ({ keyword: k.keyword, count: k.count })),
        events: ctx.events.map((e) => ({ name: e.name, daysAway: e.daysAway, note: e.note })),
      }),
    };
    return { ...localizeDeep(payload, 'vi'), en: localizeDeep(payload, 'en') };
  }
}
