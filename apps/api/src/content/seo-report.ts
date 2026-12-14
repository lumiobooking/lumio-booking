/**
 * rt416 — THE SEO REPORT EVERY SALON GETS.
 *
 * "tôi muốn mọi tiệm đều có bản báo cáo kiểu như này. lộ trình kế hoạch rõ
 * ràng và chuyên nghiệp" — the agency's own Looker report (overview, Google
 * Search, on-page/off-page work log, target keywords, daily articles), built
 * from what Lumio already knows about ONE salon, plus a 90-day roadmap.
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
export type LogStatus = 'done' | 'doing' | 'todo' | 'client';
export interface LogItem { id: string; month: string; group: LogGroup; item: string; detail: string; status: LogStatus; date: string | null; auto?: boolean }
export interface ReportSettings { token: string | null; gscSite: string | null; ga4Property: string | null; log: LogItem[] }
export const EMPTY_REPORT: ReportSettings = { token: null, gscSite: null, ga4Property: null, log: [] };

const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const GROUPS: LogGroup[] = ['tech', 'onpage', 'offpage'];
const STATUSES: LogStatus[] = ['done', 'doing', 'todo', 'client'];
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
export function cleanReportSettings(raw: unknown): ReportSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const log = (Array.isArray(r.log) ? r.log : []).map((x) => cleanLogItem(x, '1970-01-01')).filter(Boolean).slice(0, LOG_MAX) as LogItem[];
  return { token: typeof r.token === 'string' && /^[a-f0-9]{32,64}$/.test(r.token) ? r.token : null, gscSite: cleanGscSite(r.gscSite), ga4Property: cleanGa4(r.ga4Property), log };
}

// ------------------------------------------------------------------ what Lumio knows about the salon's SEO

export interface ArticleRow { id: string; status: string; topic: string; title: string | null; lang?: string; scheduledAt: Date | string; publishedAt: Date | string | null; wpUrl: string | null; createdAt?: Date | string; content?: Record<string, unknown> | null }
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
}

const day = (v: Date | string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);
const isLong = (a: ArticleRow) => (a.content as { kind?: string } | null)?.kind === 'long';
const wordsOf = (a: ArticleRow) => { const w = (a.content as { words?: unknown } | null)?.words; return typeof w === 'number' && w > 0 ? Math.round(w) : 0; };
const catOf = (a: ArticleRow) => one((a.content as { category?: unknown } | null)?.category, 40) || 'Dịch vụ';

export interface PostRow { id: string; date: string; title: string; category: string; url: string | null; words: number; long: boolean; keyword: string }
export function posts(articles: ArticleRow[]): PostRow[] {
  return articles.filter((a) => a.status === 'published' && a.publishedAt)
    .map((a) => ({ id: a.id, date: day(a.publishedAt)!, title: a.title ?? a.topic, category: catOf(a), url: a.wpUrl, words: wordsOf(a), long: isLong(a), keyword: a.topic }))
    .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
}

export interface KeywordRow { n: number; keyword: string; title: string; category: string; status: 'published' | 'approved' | 'draft' | 'writing' | 'waiting'; date: string | null; url: string | null }
/** The month's target keywords with where each one stands (the reference report's pages 4 and 5). */
export function keywordRows(plan: PlanItem[], articles: ArticleRow[]): KeywordRow[] {
  const by = new Map(articles.map((a) => [a.id, a]));
  return plan.map((k, i) => {
    const a = k.articleId ? by.get(k.articleId) : undefined;
    const status: KeywordRow['status'] = !a || a.status === 'dropped' ? 'waiting' : a.status === 'published' ? 'published' : a.status === 'approved' ? 'approved' : a.status === 'draft' || a.status === 'failed' ? 'draft' : 'writing';
    return { n: i + 1, keyword: k.keyword, title: a?.title ?? k.title, category: k.category, status, date: a ? day(a.publishedAt ?? a.scheduledAt) : null, url: a?.status === 'published' ? a.wpUrl : null };
  });
}

export interface Totals { posts: number; words: number; longPosts: number; keywords: number; keywordsPublished: number; keywordsLeft: number; posts30: number; words30: number; avgWords: number; lastPost: string | null; categories: { name: string; posts: number; words: number }[]; perWeek: { week: string; posts: number }[] }
export function totals(s: State): Totals {
  const p = posts(s.articles), k = keywordRows(s.plan, s.articles);
  const since = new Date(`${s.today}T00:00:00Z`); since.setUTCDate(since.getUTCDate() - 30);
  const cut = since.toISOString().slice(0, 10);
  const recent = p.filter((x) => x.date > cut);
  const cats = new Map<string, { name: string; posts: number; words: number }>();
  for (const x of p) { const c = cats.get(x.category) ?? { name: x.category, posts: 0, words: 0 }; c.posts++; c.words += x.words; cats.set(x.category, c); }
  // the last 8 weeks, Monday-first, oldest first — a week with no post shows as 0, not as a gap
  const monday = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const weeks: { week: string; posts: number }[] = [];
  const m0 = new Date(`${monday(s.today)}T12:00:00Z`);
  for (let i = 7; i >= 0; i--) { const w = new Date(m0); w.setUTCDate(w.getUTCDate() - i * 7); weeks.push({ week: w.toISOString().slice(0, 10), posts: 0 }); }
  for (const x of p) { const w = weeks.find((y) => y.week === monday(x.date)); if (w) w.posts++; }
  const words = p.reduce((n, x) => n + x.words, 0), counted = p.filter((x) => x.words > 0);
  return {
    posts: p.length, words, longPosts: p.filter((x) => x.long).length, keywords: k.length, keywordsPublished: k.filter((x) => x.status === 'published').length, keywordsLeft: k.filter((x) => x.status === 'waiting').length,
    posts30: recent.length, words30: recent.reduce((n, x) => n + x.words, 0), avgWords: counted.length ? Math.round(counted.reduce((n, x) => n + x.words, 0) / counted.length) : 0, lastPost: p[0]?.date ?? null,
    categories: [...cats.values()].sort((a, b) => b.words - a.words || b.posts - a.posts).slice(0, 12), perWeek: weeks,
  };
}

// ------------------------------------------------------------------ the work log: what the system itself can vouch for

const verGte = (v: string | null, min: [number, number, number]) => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v ?? ''); if (!m) return false; const a = [Number(m[1]), Number(m[2]), Number(m[3])]; for (let i = 0; i < 3; i++) { if (a[i] !== min[i]) return a[i] > min[i]; } return true; };

/**
 * Work the system can see for itself. A line is "done" only when the data
 * says so; the rest is "todo" or "client" (waiting on the salon) — so the log
 * can never claim work that did not happen.
 */
export function autoLog(s: State): LogItem[] {
  const month = s.today.slice(0, 7);
  const p = posts(s.articles);
  const first = p.length ? p[p.length - 1].date : null;
  const firstLong = [...p].reverse().find((x) => x.long)?.date ?? null;
  const L = (id: string, group: LogGroup, item: string, detail: string, status: LogStatus, date: string | null = null): LogItem => ({ id, month: (date ?? s.today).slice(0, 7) || month, group, item, detail, status, date, auto: true });
  const site = s.siteUrl ? s.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'website';
  return [
    L('a-site', 'tech', 'Nối website WordPress với Lumio', s.siteState === 'ok' ? `${site}, plugin Lumio ${s.pluginVersion ?? ''}`.trim() : s.siteState === 'no_key' ? 'Cần tạo khoá và cài plugin Lumio trên website' : 'Đã có khoá, website chưa hỏi Lumio', s.siteState === 'ok' ? 'done' : s.siteState === 'no_key' ? 'client' : 'doing'),
    L('a-gsc', 'tech', 'Google Search Console', s.gsc ? 'Lumio đang đọc số liệu tìm kiếm' : s.gscSet ? 'Đã nhập, Google chưa cho đọc (cần thêm email Lumio vào Search Console)' : 'Chưa nối: cần thêm email Lumio vào Search Console của website', s.gsc ? 'done' : 'client'),
    L('a-ga4', 'tech', 'Google Analytics 4', s.ga4 ? 'Lumio đang đọc số liệu truy cập' : s.ga4Set ? 'Đã nhập, Google chưa cho đọc (cần thêm email Lumio vào GA4)' : 'Chưa nối: cần thêm email Lumio vào GA4 của website', s.ga4 ? 'done' : 'client'),
    L('a-plan', 'onpage', 'Nghiên cứu từ khoá và lịch nội dung', s.plan.length ? `${s.plan.length} từ khoá mục tiêu, ${new Set(s.plan.map((k) => k.category)).size} chuyên mục` : 'Chưa lập lịch từ khoá', s.plan.length ? 'done' : 'todo', s.plan.length ? (s.planMadeAt ?? '').slice(0, 10) || null : null),
    L('a-standard', 'onpage', 'Chuẩn hoá nội dung bài mới', '2.000–2.600 từ, H2/H3, bảng, hỏi đáp, mở bài trả lời thẳng', firstLong ? 'done' : s.plan.length ? 'doing' : 'todo', firstLong),
    L('a-meta', 'onpage', 'Tiêu đề SEO và mô tả', 'Viết riêng cho từng bài: tiêu đề tối đa 65 ký tự, mô tả 120–160 ký tự', firstLong ? 'done' : 'todo', firstLong),
    L('a-schema', 'onpage', 'Schema bài viết', verGte(s.pluginVersion, [1, 8, 1]) ? 'BlogPosting + FAQPage trên mỗi bài' : verGte(s.pluginVersion, [1, 8, 0]) ? 'FAQPage trên mỗi bài (BlogPosting cần plugin 1.8.1)' : 'Cần plugin Lumio 1.8.1 trên website', verGte(s.pluginVersion, [1, 8, 1]) && p.length ? 'done' : verGte(s.pluginVersion, [1, 8, 0]) ? 'doing' : 'todo', verGte(s.pluginVersion, [1, 8, 1]) ? first : null),
    L('a-images', 'onpage', 'Hình ảnh trong bài', 'Ảnh của tiệm trước, có chú thích (alt); ảnh minh hoạ có ghi nguồn', firstLong ? 'done' : 'todo', firstLong),
    L('a-daily', 'onpage', 'Đăng bài theo lịch', s.postingOn ? `${s.perWeek} bài mỗi tuần, ${s.auto ? 'máy tự đăng' : 'chủ tiệm duyệt trước'}` : 'Đang tắt', s.postingOn ? 'doing' : 'todo', first),
    L('a-gbp', 'offpage', 'Hồ sơ Google Business', s.googleProfile ? `Đã nối với Lumio${s.rating ? `, ${s.rating} sao / ${s.ratingCount ?? 0} đánh giá` : ''}` : 'Chưa nối: chủ hồ sơ cần cấp quyền cho Lumio', s.googleProfile ? 'done' : 'client'),
    L('a-book', 'offpage', 'Link đặt lịch trong mỗi bài', s.bookingUrl ? 'Mỗi bài kết bằng link đặt lịch của tiệm' : 'Tiệm chưa có link đặt lịch', s.bookingUrl && p.length ? 'done' : s.bookingUrl ? 'doing' : 'todo', s.bookingUrl ? first : null),
  ];
}

export function mergeLog(auto: LogItem[], manual: LogItem[]): LogItem[] {
  const rank: Record<LogStatus, number> = { doing: 0, client: 1, todo: 2, done: 3 };
  return [...auto, ...manual].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : rank[a.status] - rank[b.status] || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)));
}
export function logSummary(log: LogItem[]): { month: string; group: LogGroup; total: number; done: number }[] {
  const m = new Map<string, { month: string; group: LogGroup; total: number; done: number }>();
  for (const x of log) { const k = `${x.month}|${x.group}`; const r = m.get(k) ?? { month: x.month, group: x.group, total: 0, done: 0 }; r.total++; if (x.status === 'done') r.done++; m.set(k, r); }
  return [...m.values()].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)));
}

// ------------------------------------------------------------------ the 90-day roadmap

export interface Step { title: string; detail: string; status: LogStatus; who: 'Lumio' | 'Tiệm' | 'Lumio + tiệm' }
export interface Phase { n: number; name: string; when: string; goal: string; steps: Step[]; done: number }
/**
 * Three phases, the same for every salon, each step's status read from the
 * salon's own data. A step nobody can verify from data stays "todo" until
 * someone records it in the work log — the roadmap never ticks itself.
 */
export function roadmap(s: State, manual: LogItem[] = []): Phase[] {
  const t = totals(s);
  const logged = (re: RegExp): LogStatus | null => manual.find((x) => re.test(x.item))?.status ?? null;
  const st = (done: boolean, doing = false, client = false): LogStatus => (done ? 'done' : doing ? 'doing' : client ? 'client' : 'todo');
  const phases: Omit<Phase, 'done'>[] = [
    { n: 1, name: 'Nền tảng', when: 'Tuần 1–2', goal: 'Website nối với Lumio, đo được kết quả, có lịch từ khoá.', steps: [
      { title: 'Nối website WordPress', detail: 'Cài plugin Lumio, dán khoá của tiệm.', status: st(s.siteState === 'ok', s.siteState === 'waiting' || s.siteState === 'quiet', s.siteState === 'no_key'), who: 'Lumio + tiệm' },
      { title: 'Đo lường: Search Console và GA4', detail: 'Thêm email Lumio vào hai công cụ để báo cáo tự cập nhật.', status: st(s.gsc && s.ga4, s.gsc || s.ga4, true), who: 'Lumio + tiệm' },
      { title: 'Lịch 30 từ khoá mục tiêu', detail: 'Theo dịch vụ và khu vực của tiệm, chia chuyên mục.', status: st(s.plan.length >= 10, s.plan.length > 0), who: 'Lumio' },
      { title: 'Hồ sơ Google Business nối với Lumio', detail: 'Để theo dõi đánh giá và trả lời đúng hạn.', status: st(s.googleProfile, false, true), who: 'Tiệm' },
    ] },
    { n: 2, name: 'Nội dung', when: 'Tuần 3–8', goal: 'Đăng đều theo lịch cho tới khi phủ hết 30 từ khoá.', steps: [
      { title: 'Đăng bài theo lịch', detail: s.postingOn ? `${s.perWeek} bài mỗi tuần.` : 'Bật lịch đăng bài.', status: st(false, s.postingOn && t.posts > 0), who: 'Lumio' },
      { title: '10 bài dài đầu tiên', detail: `${Math.min(t.longPosts, 10)}/10 bài đã đăng.`, status: st(t.longPosts >= 10, t.longPosts > 0), who: 'Lumio' },
      { title: 'Phủ hết lịch từ khoá', detail: t.keywords ? `${t.keywordsPublished}/${t.keywords} từ khoá đã có bài.` : 'Chờ lịch từ khoá.', status: st(t.keywords > 0 && t.keywordsPublished >= t.keywords, t.keywordsPublished > 0), who: 'Lumio' },
      { title: 'Schema và hỏi đáp trên mỗi bài', detail: 'BlogPosting + FAQPage để Google và AI đọc được.', status: st(verGte(s.pluginVersion, [1, 8, 1]) && t.posts > 0, verGte(s.pluginVersion, [1, 8, 0])), who: 'Lumio' },
    ] },
    { n: 3, name: 'Mở rộng', when: 'Tuần 9–12', goal: 'Dựa vào số Google Search để viết tiếp và sửa bài cũ.', steps: [
      { title: 'Đọc số Google Search hằng tháng', detail: 'Từ khoá nào đã có lượt hiển thị thì viết thêm bài hỗ trợ.', status: logged(/google search|search console/i) ?? st(false, s.gsc && t.posts >= 10), who: 'Lumio' },
      { title: 'Lịch từ khoá đợt 2', detail: 'Thêm 30 từ khoá theo những gì khách thật sự tìm.', status: logged(/đợt 2|dot 2/i) ?? st(s.plan.length > 30, false), who: 'Lumio' },
      { title: 'Cập nhật bài cũ', detail: 'Bổ sung giá, hỏi đáp và link nội bộ cho bài đã đăng trên 60 ngày.', status: logged(/cập nhật bài cũ|bài cũ/i) ?? 'todo', who: 'Lumio' },
      { title: 'Danh bạ địa phương và liên kết', detail: 'Yelp, Bing Places, Apple Maps trỏ về website và link đặt lịch.', status: logged(/yelp|bing|apple|danh bạ|liên kết/i) ?? 'todo', who: 'Lumio + tiệm' },
    ] },
  ];
  return phases.map((p) => ({ ...p, done: p.steps.filter((x) => x.status === 'done').length }));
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
export interface Ga4Data { sessions: number; views: number; users: number; pages: { path: string; sessions: number; views: number }[] }
export function ga4Data(byPage: unknown, total: unknown): Ga4Data {
  const rows = (j: unknown) => ((j as { rows?: unknown[] } | null)?.rows ?? []) as { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
  const pages = rows(byPage).map((r) => ({ path: one(r.dimensionValues?.[0]?.value, 160), sessions: num(r.metricValues?.[0]?.value), views: num(r.metricValues?.[1]?.value) })).filter((p) => p.path).slice(0, 15);
  const t = rows(total)[0]?.metricValues ?? [];
  return { sessions: num(t[0]?.value), views: num(t[1]?.value), users: num(t[2]?.value), pages };
}
/** A plain reason the owner can act on, never Google's raw error text. */
export function googleProblem(status: number, what: 'gsc' | 'ga4', email: string | null): string {
  const who = email ?? 'email của Lumio';
  if (status === 403 || status === 404) return what === 'gsc' ? `Search Console chưa cho Lumio đọc. Vào Search Console › Cài đặt › Người dùng và quyền, thêm ${who} (quyền Hạn chế), và kiểm tra địa chỉ website nhập đúng như trong Search Console.` : `GA4 chưa cho Lumio đọc. Vào GA4 › Quản trị › Quản lý quyền truy cập tài sản, thêm ${who} (vai trò Người xem), và kiểm tra mã tài sản (chỉ gồm chữ số).`;
  if (status === 400) return what === 'gsc' ? 'Địa chỉ website chưa đúng dạng Search Console dùng (sc-domain:tenmien.com hoặc https://tenmien.com/).' : 'Mã tài sản GA4 chưa đúng (chỉ gồm chữ số, không phải mã G-XXXX).';
  if (status === 0) return 'Máy chủ Lumio chưa cài tài khoản Google để đọc số liệu.';
  return 'Google đang không trả lời. Lumio sẽ thử lại sau.';
}
