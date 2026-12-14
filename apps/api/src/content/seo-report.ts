/**
 * rt416 — THE SEO REPORT EVERY SALON GETS.
 *
 * "tôi muốn mọi tiệm đều có bản báo cáo kiểu như này. lộ trình kế hoạch rõ
 * ràng và chuyên nghiệp" — the agency's own Looker report (overview, Google
 * Search, on-page/off-page work log, target keywords, daily articles), built
 * from what Lumio already knows about ONE salon. Its work plan is the standard checklist (page 3 of that report).
 *
 * Pure rules here. Nothing in the report is typed in by the model or made up:
 * a number Lumio does not have is shown as "chưa nối", never as zero.
 */
import { type PlanItem } from './seo-article';

export const SEO_REPORT_KEY = 'seo_report';
export const SEO_REPORT_CACHE_KEY = 'seo_report_google';
export const GOOGLE_CACHE_HOURS = 6;
export const LOG_MAX = 200;
export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
export const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';

export type LogGroup = 'tech' | 'onpage' | 'offpage';
export type LogStatus = 'done' | 'running' | 'doing' | 'todo' | 'client';
export interface LogItem { id: string; month: string; group: LogGroup; item: string; detail: string; status: LogStatus; date: string | null; auto?: boolean; std?: boolean; locked?: boolean }
/** The owner's own mark on a line of the standard checklist. */
export interface StdMark { status: LogStatus; detail: string; date: string | null }
export interface ReportSettings { token: string | null; gscSite: string | null; ga4Property: string | null; log: LogItem[]; std: Record<string, StdMark> }
export const EMPTY_REPORT: ReportSettings = { token: null, gscSite: null, ga4Property: null, log: [], std: {} };

const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const GROUPS: LogGroup[] = ['tech', 'onpage', 'offpage'];
const STATUSES: LogStatus[] = ['done', 'running', 'doing', 'todo', 'client'];
const dayOk = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** A Search Console property as Google names it: `sc-domain:example.com` or `https://example.com/`. */
export function cleanGscSite(v: unknown): string | null {
  const s = one(v, 200);
  if (/^sc-domain:[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) return s.toLowerCase();
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i.test(s)) return s.endsWith('/') ? s.toLowerCase() : `${s.toLowerCase()}/`;
  return null;
}
/** A GA4 property id is digits only (not the G-XXXX measurement id). */
export function cleanGa4(v: unknown): string | null { const s = one(v, 30).replace(/^properties\//, ''); return /^\d{6,14}$/.test(s) ? s : null; }

export function cleanLogItem(raw: unknown, today: string): LogItem | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const item = one(o.item, 80), detail = one(o.detail, 240);
  if (!item) return null;
  const date = dayOk(o.date);
  const status = STATUSES.includes(o.status as LogStatus) ? (o.status as LogStatus) : 'todo';
  return {
    id: /^[a-z0-9]{6,24}$/.test(String(o.id ?? '')) ? String(o.id) : Math.random().toString(36).slice(2, 12).padEnd(8, '0'),
    month: /^\d{4}-\d{2}$/.test(String(o.month ?? '')) ? String(o.month) : (date ?? today).slice(0, 7),
    group: GROUPS.includes(o.group as LogGroup) ? (o.group as LogGroup) : 'onpage', item, detail, status, date: status === 'done' ? date ?? today : date,
  };
}
export function cleanMark(raw: unknown, today: string): StdMark | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!STATUSES.includes(o.status as LogStatus)) return null;
  const status = o.status as LogStatus;
  return { status, detail: one(o.detail, 240), date: status === 'done' || status === 'running' ? dayOk(o.date) ?? today : null };
}
export function cleanReportSettings(raw: unknown): ReportSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const log = (Array.isArray(r.log) ? r.log : []).map((x) => cleanLogItem(x, '1970-01-01')).filter(Boolean).slice(0, LOG_MAX) as LogItem[];
  const std: Record<string, StdMark> = {};
  for (const [k, v] of Object.entries((r.std && typeof r.std === 'object' ? r.std : {}) as Record<string, unknown>)) { const m = cleanMark(v, '1970-01-01'); if (/^s-[a-z0-9-]{2,24}$/.test(k) && m) std[k] = m; }
  return { token: typeof r.token === 'string' && /^[a-f0-9]{32,64}$/.test(r.token) ? r.token : null, gscSite: cleanGscSite(r.gscSite), ga4Property: cleanGa4(r.ga4Property), log, std };
}

// ------------------------------------------------------------------ what Lumio knows about the salon's SEO

export interface ArticleRow { id: string; status: string; topic: string; title: string | null; lang?: string; scheduledAt: Date | string; publishedAt: Date | string | null; wpUrl: string | null; createdAt?: Date | string; content?: Record<string, unknown> | null }
/**
 * "Ngày đăng dự kiến" for the keywords nobody scheduled yet: the owner's next publishing days that are still free,
 * one keyword a day, in the plan's order. Empty when the schedule is off (a date Lumio cannot keep is not shown).
 */
export function projectDays(on: boolean, days: boolean[], today: string, taken: Set<string>, count: number): string[] {
  const out: string[] = [];
  if (!on || !days.some(Boolean)) return out;
  const d = new Date(`${today}T12:00:00Z`);
  for (let i = 0; i < 500 && out.length < count; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    const k = d.toISOString().slice(0, 10);
    if (days[(d.getUTCDay() + 6) % 7] && !taken.has(k)) out.push(k);
  }
  return out;
}

export interface State {
  today: string;                       // the salon's own day
  siteState: 'no_key' | 'waiting' | 'quiet' | 'ok'; siteUrl: string | null; pluginVersion: string | null;
  postingOn: boolean; perWeek: number; auto: boolean;
  plan: PlanItem[]; planMadeAt: string | null;
  articles: ArticleRow[];
  googleProfile: boolean;              // Google Business Profile connected to Lumio
  rating: number | null; ratingCount: number | null;
  bookingUrl: string | null;
  gsc: boolean; ga4: boolean;          // settings filled AND Google answered
  gscSet: boolean; ga4Set: boolean;
  projected?: string[];              // the next free publishing days, for keywords not scheduled yet
  sitePosts?: SitePost[] | null;     // every post on the website (WordPress's own list), when it answered
  industryCount?: number;            // researched industry keywords pasted in
  sitemapAt?: string | null;         // rt423: Lumio submitted the sitemap to Search Console
}

const day = (v: Date | string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);
const isLong = (a: ArticleRow) => (a.content as { kind?: string } | null)?.kind === 'long';
const wordsOf = (a: ArticleRow) => { const w = (a.content as { words?: unknown } | null)?.words; return typeof w === 'number' && w > 0 ? Math.round(w) : 0; };
const phrasesOf = (a?: ArticleRow) => { const n = (a?.content as { phrases?: unknown } | null | undefined)?.phrases; return typeof n === 'number' && n >= 0 ? n : null; };
const catOf = (a: ArticleRow) => one((a.content as { category?: unknown } | null)?.category, 40) || 'Dịch vụ';

export interface PostRow { id: string; date: string; title: string; category: string; url: string | null; words: number; long: boolean; keyword: string; kind?: 'lumio' | 'existing' }

// ------------------------------------------------------------------ rt420: every post on the website, read from WordPress itself

/** A post as the site's public WordPress API lists it (the agency's sheet tab "Bai_viet"). */
export interface SitePost { date: string; title: string; url: string; category: string; words: number }
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
export function plainText(html: unknown): string {
  return String(html ?? '').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => { const c = Number(n); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : ' '; })
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => { const c = parseInt(n, 16); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : ' '; })
    .replace(/&([a-z]+);/gi, (m, n) => ENT[String(n).toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();
}
/** Read `/wp-json/wp/v2/posts` rows defensively: only https links on the site's own host, a date, a title. */
export function sitePostsFrom(rows: unknown, cats: unknown, host: string): SitePost[] {
  const names = new Map<number, string>();
  for (const c of Array.isArray(cats) ? cats : []) { const o = (c ?? {}) as { id?: unknown; name?: unknown }; if (typeof o.id === 'number') names.set(o.id, plainText(o.name).slice(0, 40)); }
  const out: SitePost[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const o = (r ?? {}) as { date?: unknown; link?: unknown; title?: { rendered?: unknown }; content?: { rendered?: unknown }; categories?: unknown };
    const date = dayOk(String(o.date ?? '').slice(0, 10));
    let url: URL | null = null;
    try { url = new URL(String(o.link ?? '')); } catch { url = null; }
    const title = plainText(o.title?.rendered).slice(0, 160);
    if (!date || !url || url.protocol !== 'https:' || url.hostname.replace(/^www\./, '') !== host.replace(/^www\./, '') || !title) continue;
    const cat = Array.isArray(o.categories) ? names.get(Number(o.categories[0])) : undefined;
    const text = plainText(o.content?.rendered);
    out.push({ date, title, url: url.toString(), category: cat || 'Uncategorized', words: text ? text.split(' ').length : 0 });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
const sameUrl = (a: string | null, b: string | null) => !!a && !!b && a.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') === b.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
/**
 * The list the report shows: every post on the website when WordPress answered (each marked as Lumio's or as one that
 * was there before), otherwise only the posts Lumio published.
 */
export function allPosts(mine: PostRow[], site: SitePost[] | null | undefined): PostRow[] {
  if (!site || !site.length) return mine.map((p) => ({ ...p, kind: 'lumio' as const }));
  const rows: PostRow[] = site.map((s, i) => {
    const m = mine.find((p) => sameUrl(p.url, s.url));
    return { id: m?.id ?? `site-${i}`, date: s.date, title: s.title, category: s.category, url: s.url, words: s.words || m?.words || 0, long: !!m?.long, keyword: m?.keyword ?? '', kind: m ? 'lumio' : 'existing' };
  });
  // a Lumio post the site's list does not carry yet (just published, API page limit) still counts
  for (const p of mine) if (!site.some((s) => sameUrl(p.url, s.url))) rows.push({ ...p, kind: 'lumio' });
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
export function posts(articles: ArticleRow[]): PostRow[] {
  return articles.filter((a) => a.status === 'published' && a.publishedAt)
    .map((a) => ({ id: a.id, date: day(a.publishedAt)!, title: a.title ?? a.topic, category: catOf(a), url: a.wpUrl, words: wordsOf(a), long: isLong(a), keyword: a.topic }))
    .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
}

export interface KeywordRow { n: number; keyword: string; title: string; category: string; status: 'published' | 'approved' | 'draft' | 'writing' | 'waiting'; date: string | null; url: string | null; phrases: number | null }
/** The month's target keywords with where each one stands (the reference report's pages 4 and 5). */
export function keywordRows(plan: PlanItem[], articles: ArticleRow[], projected: string[] = []): KeywordRow[] {
  const by = new Map(articles.map((a) => [a.id, a]));
  let next = 0;
  return plan.map((k, i) => {
    const a = k.articleId ? by.get(k.articleId) : undefined;
    const status: KeywordRow['status'] = !a || a.status === 'dropped' ? 'waiting' : a.status === 'published' ? 'published' : a.status === 'approved' ? 'approved' : a.status === 'draft' || a.status === 'failed' ? 'draft' : 'writing';
    return { n: i + 1, keyword: k.keyword, title: a?.title ?? k.title, category: k.category, status, date: a && status !== 'waiting' ? day(a.publishedAt ?? a.scheduledAt) : projected[next++] ?? null, url: a?.status === 'published' ? a.wpUrl : null, phrases: phrasesOf(a) };
  });
}

export interface Totals { sitePosts: number | null; existingPosts: number | null; siteWords: number | null; phrases: number | null; industry: number; posts: number; words: number; longPosts: number; keywords: number; keywordsPublished: number; keywordsLeft: number; posts30: number; words30: number; avgWords: number; lastPost: string | null; categories: { name: string; posts: number; words: number }[]; perWeek: { week: string; posts: number }[] }
export function totals(s: State): Totals {
  const mine = posts(s.articles), k = keywordRows(s.plan, s.articles, s.projected);
  const site = s.sitePosts && s.sitePosts.length ? allPosts(mine, s.sitePosts) : null;
  // counts of Lumio's work stay Lumio's; categories and the weekly chart show the whole site when WordPress answered
  const p = site ?? mine;
  const withPhrases = k.filter((x) => x.status === 'published' && x.phrases !== null);
  const since = new Date(`${s.today}T00:00:00Z`); since.setUTCDate(since.getUTCDate() - 30);
  const cut = since.toISOString().slice(0, 10);
  const recent = mine.filter((x) => x.date > cut);
  const cats = new Map<string, { name: string; posts: number; words: number }>();
  for (const x of p) { const c = cats.get(x.category) ?? { name: x.category, posts: 0, words: 0 }; c.posts++; c.words += x.words; cats.set(x.category, c); }
  // the last 8 weeks, Monday-first, oldest first — a week with no post shows as 0, not as a gap
  const monday = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const weeks: { week: string; posts: number }[] = [];
  const m0 = new Date(`${monday(s.today)}T12:00:00Z`);
  for (let i = 7; i >= 0; i--) { const w = new Date(m0); w.setUTCDate(w.getUTCDate() - i * 7); weeks.push({ week: w.toISOString().slice(0, 10), posts: 0 }); }
  for (const x of p) { const w = weeks.find((y) => y.week === monday(x.date)); if (w) w.posts++; }
  const words = p.reduce((n, x) => n + x.words, 0), counted = mine.filter((x) => x.words > 0);
  const mineWords = mine.reduce((n, x) => n + x.words, 0);
  return {
    sitePosts: site ? site.length : null, existingPosts: site ? site.filter((x) => x.kind === 'existing').length : null, siteWords: site ? words : null,
    phrases: withPhrases.length ? withPhrases.reduce((n, x) => n + (x.phrases ?? 0), 0) : null, industry: s.industryCount ?? 0,
    posts: mine.length, words: mineWords, longPosts: mine.filter((x) => x.long).length, keywords: k.length, keywordsPublished: k.filter((x) => x.status === 'published').length, keywordsLeft: k.filter((x) => x.status === 'waiting').length,
    posts30: recent.length, words30: recent.reduce((n, x) => n + x.words, 0), avgWords: counted.length ? Math.round(counted.reduce((n, x) => n + x.words, 0) / counted.length) : 0, lastPost: p[0]?.date ?? null,
    categories: [...cats.values()].sort((a, b) => b.words - a.words || b.posts - a.posts).slice(0, 12), perWeek: weeks,
  };
}

// ------------------------------------------------------------------ the work log: what the system itself can vouch for

const verGte = (v: string | null, min: [number, number, number]) => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v ?? ''); if (!m) return false; const a = [Number(m[1]), Number(m[2]), Number(m[3])]; for (let i = 0; i < 3; i++) { if (a[i] !== min[i]) return a[i] > min[i]; } return true; };

/**
 * THE STANDARD CHECKLIST — the agency's own work plan (its report's page 3),
 * the same lines for every salon, so nobody has to write a plan by hand.
 *
 * Where Lumio can see the answer in the salon's data, the line states it and
 * cannot be edited ("locked"): the checklist never claims work that did not
 * happen. Where it cannot (a plugin installed on the site, a sitemap sent),
 * the line starts as "Chưa làm" and the owner or the agency marks it with one
 * choice.
 */
export function standardLog(s: State, marks: Record<string, StdMark> = {}): LogItem[] {
  const p = posts(s.articles);
  const first = p.length ? p[p.length - 1].date : null;
  const firstLong = [...p].reverse().find((x) => x.long)?.date ?? null;
  const planDay = s.plan.length ? (s.planMadeAt ?? '').slice(0, 10) || null : null;
  const site = s.siteUrl ? s.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'website';
  const cats = new Set(s.plan.map((k) => k.category)).size;
  const out: LogItem[] = [];
  /** A line Lumio knows the answer to. `known` false = Lumio cannot tell, the mark (if any) speaks. */
  const sys = (id: string, group: LogGroup, item: string, detail: string, status: LogStatus, date: string | null, known: boolean) => {
    const m = marks[id];
    const use = known || !m ? { status, detail, date } : { status: m.status, detail: m.detail || detail, date: m.date };
    out.push({ id, month: (use.date ?? s.today).slice(0, 7), group, item, detail: use.detail, status: use.status, date: use.date, std: true, auto: known, locked: known });
  };
  /** A line only a person can vouch for. */
  const man = (id: string, group: LogGroup, item: string, detail: string, waitsOnClient = false) => sys(id, group, item, detail, waitsOnClient ? 'client' : 'todo', null, false);

  // Kỹ thuật & đo lường
  sys('s-site', 'tech', 'Nối website với Lumio', s.siteState === 'ok' ? `${site}, plugin Lumio ${s.pluginVersion ?? ''}`.trim() : s.siteState === 'no_key' ? 'Cần tạo khoá và cài plugin Lumio trên website' : 'Đã có khoá, website chưa hỏi Lumio', s.siteState === 'ok' ? 'done' : s.siteState === 'no_key' ? 'client' : 'doing', null, true);
  sys('s-gsc', 'tech', 'Xác minh Google Search Console', s.gsc ? 'Lumio đang đọc số liệu tìm kiếm' : 'Xác minh website và thêm email Lumio làm người xem', s.gsc ? 'done' : 'client', null, s.gsc);
  if (s.sitemapAt) sys('s-sitemap', 'tech', 'Gửi sơ đồ trang (sitemap) lên GSC', 'Lumio đã gửi sơ đồ trang lên Search Console', 'done', s.sitemapAt.slice(0, 10), true);
  else man('s-sitemap', 'tech', 'Gửi sơ đồ trang (sitemap) lên GSC', 'wp-sitemap.xml hoặc sitemap của plugin SEO');
  sys('s-ga4', 'tech', 'Google Analytics 4', s.ga4 ? 'Lumio đang đọc số liệu truy cập' : 'Tạo tài sản GA4 và thêm email Lumio làm người xem', s.ga4 ? 'done' : 'client', null, s.ga4);
  man('s-gtm', 'tech', 'Google Tag Manager', 'Cài và publish container trên website');
  man('s-conv', 'tech', 'Đo chuyển đổi', 'Bấm gọi, bấm nhắn tin, gửi form đặt lịch');
  man('s-keyev', 'tech', 'Đánh dấu sự kiện chính GA4', 'Gọi, nhắn tin, đặt lịch');
  man('s-bing', 'tech', 'Bing Webmaster Tools', 'Nhập site từ GSC, gửi sitemap');
  sys('s-report', 'tech', 'Báo cáo tự động', s.gsc && s.ga4 ? 'Kết nối GA4 + Search Console' : s.gsc || s.ga4 ? 'Mới nối một trong hai nguồn Google' : 'Chờ nối GA4 và Search Console', s.gsc && s.ga4 ? 'done' : s.gsc || s.ga4 ? 'doing' : 'todo', null, true);
  // Onpage
  sys('s-plan', 'onpage', 'Nghiên cứu từ khóa & lịch nội dung', s.plan.length ? `${s.plan.length} từ khóa chính, ${cats} cụm chủ đề` : 'Chưa lập lịch từ khóa', s.plan.length ? 'done' : 'todo', planDay, true);
  man('s-seoplugin', 'onpage', 'Cài plugin SEO (Rank Math)', 'Cài và bật trên website');
  man('s-seoconf', 'onpage', 'Cấu hình plugin SEO', 'Tiêu đề/mô tả mặc định, schema LocalBusiness, sitemap');
  sys('s-standard', 'onpage', 'Chuẩn hóa nội dung bài mới', '2.000–2.600 từ, H2/H3, bảng, FAQ, mở bài trả lời thẳng', firstLong ? 'done' : s.plan.length ? 'doing' : 'todo', firstLong, true);
  sys('s-meta', 'onpage', 'Tiêu đề SEO & meta description', 'Viết riêng cho từng bài mới (≤65 / 120–160 ký tự)', firstLong ? 'done' : 'todo', firstLong, true);
  sys('s-schema', 'onpage', 'Schema bài viết', verGte(s.pluginVersion, [1, 8, 1]) ? 'BlogPosting + FAQPage' : verGte(s.pluginVersion, [1, 8, 0]) ? 'FAQPage (BlogPosting cần plugin Lumio 1.8.1)' : 'Cần plugin Lumio 1.8.1 trên website', verGte(s.pluginVersion, [1, 8, 1]) && p.length ? 'done' : verGte(s.pluginVersion, [1, 8, 0]) ? 'doing' : 'todo', verGte(s.pluginVersion, [1, 8, 1]) && p.length ? first : null, true);
  sys('s-images', 'onpage', 'Tối ưu hình ảnh', 'Ảnh có alt + chú thích, ảnh minh hoạ ghi nguồn, tải về thư viện của website', firstLong ? 'done' : 'todo', firstLong, true);
  sys('s-internal', 'onpage', 'Liên kết nội bộ', 'Mục "Bài liên quan" cuối mỗi bài (tối đa 5 bài đã đăng)', p.length >= 2 ? 'running' : 'todo', p.length >= 2 ? p[p.length - 2].date : null, true);
  sys('s-daily', 'onpage', 'Đăng bài tự động theo lịch', s.postingOn ? `${s.perWeek === 7 ? '1 bài/ngày' : `${s.perWeek} bài/tuần`}, ${s.auto ? 'máy tự đăng' : 'duyệt trước khi đăng'}` : 'Lịch đăng đang tắt', s.postingOn ? 'running' : 'todo', s.postingOn ? first : null, true);
  man('s-oldmeta', 'onpage', 'Tối ưu tiêu đề/meta bài cũ', 'Các bài có sẵn chưa có tiêu đề SEO và mô tả riêng');
  man('s-mapbtn', 'onpage', 'Nút bản đồ trỏ về hồ sơ Google Maps', 'Trỏ tới hồ sơ doanh nghiệp, không trỏ tới toạ độ');
  // Offpage
  sys('s-gbp', 'offpage', 'Quyền quản lý Google Business Profile', s.googleProfile ? `Đã nối với Lumio${s.rating ? `, ${s.rating} sao / ${s.ratingCount ?? 0} đánh giá` : ''}` : 'Chủ hồ sơ cần cấp quyền cho Lumio', s.googleProfile ? 'done' : 'client', null, s.googleProfile);
  man('s-gbpsite', 'offpage', 'Gắn website vào Google Business Profile', 'Link kèm UTM google/organic/gbp');
  man('s-nap', 'offpage', 'Đồng nhất NAP (tên, địa chỉ, SĐT)', 'Thống nhất giữa website, Maps và các danh bạ');
  man('s-backlink', 'offpage', 'Xây dựng backlink', 'Danh bạ địa phương, báo và trang ngành');
  return out;
}
/** Ids of the standard lines a person may mark (Lumio cannot see their answer). */
export function markable(s: State): Set<string> { return new Set(standardLog(s).filter((x) => !x.locked).map((x) => x.id)); }

export function mergeLog(std: LogItem[], manual: LogItem[]): LogItem[] {
  const rank: Record<LogStatus, number> = { running: 0, doing: 1, client: 2, todo: 3, done: 4 };
  return [...std, ...manual].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || rank[a.status] - rank[b.status]));
}
export function logSummary(log: LogItem[]): { month: string; group: LogGroup; total: number; done: number }[] {
  const m = new Map<string, { month: string; group: LogGroup; total: number; done: number }>();
  for (const x of log) { const k = `${x.month}|${x.group}`; const r = m.get(k) ?? { month: x.month, group: x.group, total: 0, done: 0 }; r.total++; if (x.status === 'done' || x.status === 'running') r.done++; m.set(k, r); }
  return [...m.values()].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)));
}
export function statusCounts(log: LogItem[]): Record<LogStatus, number> {
  const c: Record<LogStatus, number> = { done: 0, running: 0, doing: 0, todo: 0, client: 0 };
  for (const x of log) c[x.status]++;
  return c;
}

// ------------------------------------------------------------------ Google's answers, read defensively

export interface GscData { clicks: number; impressions: number; ctr: number; position: number; queries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[]; days: { date: string; clicks: number; impressions: number }[] }
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
export function gscData(byQuery: unknown, byDate: unknown): GscData {
  const rows = (j: unknown) => ((j as { rows?: unknown[] } | null)?.rows ?? []) as { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }[];
  const days = rows(byDate).filter((r) => dayOk(r.keys?.[0])).map((r) => ({ date: String(r.keys![0]), clicks: num(r.clicks), impressions: num(r.impressions) })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const clicks = days.reduce((n, d) => n + d.clicks, 0), impressions = days.reduce((n, d) => n + d.impressions, 0);
  const pos = rows(byDate).reduce((n, r) => n + num(r.position) * num(r.impressions), 0);
  return {
    clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? Math.round((pos / impressions) * 10) / 10 : 0,
    queries: rows(byQuery).map((r) => ({ query: one(r.keys?.[0], 120), clicks: num(r.clicks), impressions: num(r.impressions), ctr: num(r.ctr), position: Math.round(num(r.position) * 10) / 10 })).filter((q) => q.query).slice(0, 25), days,
  };
}
export interface Ga4Data { sessions: number; views: number; users: number; pages: { path: string; sessions: number; views: number }[]; days: { date: string; sessions: number; views: number }[] }
export function ga4Data(byPage: unknown, total: unknown, byDate?: unknown): Ga4Data {
  const rows = (j: unknown) => ((j as { rows?: unknown[] } | null)?.rows ?? []) as { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
  const pages = rows(byPage).map((r) => ({ path: one(r.dimensionValues?.[0]?.value, 160), sessions: num(r.metricValues?.[0]?.value), views: num(r.metricValues?.[1]?.value) })).filter((p) => p.path).slice(0, 15);
  const t = rows(total)[0]?.metricValues ?? [];
  const days = rows(byDate).map((r) => { const d = String(r.dimensionValues?.[0]?.value ?? ''); return { date: /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : '', sessions: num(r.metricValues?.[0]?.value), views: num(r.metricValues?.[1]?.value) }; }).filter((x) => x.date).sort((a, b) => (a.date < b.date ? -1 : 1));
  return { sessions: num(t[0]?.value), views: num(t[1]?.value), users: num(t[2]?.value), pages, days };
}
/** A plain reason the owner can act on, never Google's raw error text. */
export function googleProblem(status: number, what: 'gsc' | 'ga4', email: string | null): string {
  const who = email ?? 'email của Lumio';
  if (status === 403 || status === 404) return what === 'gsc' ? `Search Console chưa cho Lumio đọc. Vào Search Console › Cài đặt › Người dùng và quyền, thêm ${who} (quyền Hạn chế), và kiểm tra địa chỉ website nhập đúng như trong Search Console.` : `GA4 chưa cho Lumio đọc. Vào GA4 › Quản trị › Quản lý quyền truy cập tài sản, thêm ${who} (vai trò Người xem), và kiểm tra mã tài sản (chỉ gồm chữ số).`;
  if (status === 400) return what === 'gsc' ? 'Địa chỉ website chưa đúng dạng Search Console dùng (sc-domain:tenmien.com hoặc https://tenmien.com/).' : 'Mã tài sản GA4 chưa đúng (chỉ gồm chữ số, không phải mã G-XXXX).';
  if (status === 0) return 'Máy chủ Lumio chưa cài tài khoản Google để đọc số liệu.';
  return 'Google đang không trả lời. Lumio sẽ thử lại sau.';
}
