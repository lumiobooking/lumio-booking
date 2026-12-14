/**
 * rt404 — AN AI BUILDS THE CAMPAIGN IN THE OWNER'S OWN BROWSER, WHILE THEY WATCH.
 *
 * "Điều khiển máy và trình duyệt của chủ tiệm tự làm luôn… chủ tiệm ngồi theo
 * dõi được máy đang làm gì."  No Marketing-API approval is needed for this
 * path: the Lumio helper (a Chrome extension the owner installs) acts inside
 * the Ads Manager tab where the owner is already signed in. Lumio never sees a
 * password.
 *
 * THE RAILS
 *   1. Only an APPROVED plan runs (ads-plan.ts: inside the budget the owner
 *      said yes to). The sheet below is built from that plan and nothing else.
 *   2. The helper is paired to ONE run of ONE salon by a short code the owner
 *      types; the code works once and for a few minutes, the agent token it
 *      buys dies with the run.
 *   3. The AI may never press anything that spends, publishes, deletes or
 *      touches payment (FORBIDDEN). The campaign is left as a DRAFT; the owner
 *      presses Publish themselves, on their own screen.
 *   4. Sign-in, security checks, "are you human" and billing pages are the
 *      owner's: the run pauses and says so (mustHandOver).
 *   5. A second AI, which never saw the first one's clicks, reads the settings
 *      back; plain code compares them with the plan (reviewOf).
 *   6. A run is capped (MAX_ACTIONS, RUN_TTL_MIN) so a confused AI cannot loop.
 *   7. Every line the AI acts on is logged in words the owner can read; the
 *      same lines show on the page and in Lumio.
 *
 * Pure, so each rail is tested (ads-run.spec.ts).
 */
import { createHash, randomBytes, randomInt } from 'crypto';
import { type PlanInput, addDays, withUtm } from './ads-plan';

export const PAIR_TTL_MIN = 15;
export const RUN_TTL_MIN = 90;
export const MAX_ACTIONS = 160;
export const MAX_PER_STEP = 30;
export const SNAPSHOT_MAX = 260;
/** rt406: a linked computer is forgotten when unused this long. */
export const LINK_IDLE_DAYS = 60;
/** rt406: pictures of a run — how many, how big, how long they are kept. */
export const FRAME_MAX = 90;
export const FRAME_MAX_BYTES = 220_000;
export const FRAME_KEEP_DAYS = 14;
/** rt406: AI builds a salon may start in one calendar month (each costs model calls). */
export const MONTHLY_RUNS = 30;
export function monthlyRunCap(env: Record<string, string | undefined>): number { const n = Number(env.ADS_RUN_MONTHLY_CAP); return Number.isInteger(n) && n > 0 && n <= 1000 ? n : MONTHLY_RUNS; }

/** rt409: the plan's own number wins; no number on the plan means the platform default. */
export function capFor(planCap: unknown, env: Record<string, string | undefined>): number {
  const n = Number(planCap);
  return planCap != null && Number.isInteger(n) && n >= 0 && n <= 1000 ? n : monthlyRunCap(env);
}

/** rt409: the salon's own switch for "read my campaigns' numbers once a day" (a tenant setting). */
export const DAILY_READ_KEY = 'ads_daily_read';
/** automatic readings a salon gets in one day, and how long one plan waits between two */
export const DAILY_READS_MAX = 3;
export const READ_GAP_HOURS = 20;
export function dailyReadOn(value: unknown): { on: boolean; by: string | null } {
  const v = (value && typeof value === 'object' ? value : {}) as { on?: unknown; by?: unknown };
  return { on: v.on === true, by: typeof v.by === 'string' ? v.by : null };
}
/**
 * The plan whose numbers are due: approved at some point, its campaign days
 * include today (or ended yesterday, for the final numbers), and not read in
 * the last READ_GAP_HOURS. Oldest campaign first. Null when nothing is due.
 */
export function planToRead(
  plans: { id: string; status: string; input: unknown }[], readPlanIds: string[], today: string,
): { id: string; input: PlanInput } | null {
  if (readPlanIds.length >= DAILY_READS_MAX) return null;
  const day = (k: string) => Date.parse(`${k}T00:00:00Z`);
  const due = plans.filter((p) => {
    const i = (p.input ?? {}) as PlanInput;
    if (p.status === 'draft' || readPlanIds.includes(p.id)) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(i.startDay)) || !(i.days > 0)) return false;
    const from = day(i.startDay), to = from + i.days * 86_400_000; // one day past the last, for the final numbers
    return day(today) >= from && day(today) <= to;
  });
  due.sort((a, b) => String((a.input as PlanInput).startDay).localeCompare(String((b.input as PlanInput).startDay)));
  return due.length ? { id: due[0].id, input: due[0].input as PlanInput } : null;
}

export type RunStatus = 'waiting' | 'building' | 'needs_owner' | 'reviewing' | 'passed' | 'review_failed' | 'failed' | 'stopped' | 'expired';
export const LIVE: RunStatus[] = ['waiting', 'building', 'needs_owner', 'reviewing'];

export interface Want { field: string; label: string; value: string }
export interface SheetStep {
  key: string;
  /** what the owner reads */
  title: string;
  /** what the building AI is told to achieve on this screen */
  goal: string;
  want: Want[];
  kind: 'build' | 'review';
}
export interface LogLine { at: string; step: string; who: 'builder' | 'reviewer' | 'system'; text: string; ok?: boolean }
export interface ReviewRow { field: string; label: string; want: string; got: string; ok: boolean }

/** A code a person can read off one screen and type on another. No 0/O, 1/I/L. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makePairCode(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
export function normalCode(v: unknown): string { return String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export function makeAgentToken(): string { return randomBytes(32).toString('base64url'); }
/** Codes and tokens are kept as hashes: a database dump opens no run. */
export function hashSecret(v: string): string { return createHash('sha256').update(v).digest('hex'); }

const money = (cents: number) => (cents / 100).toFixed(2);
const genderWord = (g: string) => (g === 'women' ? 'Women' : g === 'men' ? 'Men' : 'All');

/**
 * The run sheet: what to build in Meta Ads Manager, screen by screen, and what
 * each setting must read when it is done. Built from the approved plan only.
 */
export function runSheet(p: PlanInput, o: { page?: string | null; canUpload?: boolean } = {}): SheetStep[] {
  const page = String(o.page ?? '').trim();
  const total = p.dailyCents * p.days;
  const endDay = addDays(p.startDay, p.days - 1);
  const link = withUtm(p.destination, p.name);
  const campaign = `Lumio · ${p.name}`;
  const wants: Want[] = [
    { field: 'campaign_name', label: 'Tên chiến dịch', value: campaign },
    { field: 'objective', label: 'Mục tiêu', value: 'Traffic' },
    { field: 'budget_type', label: 'Loại ngân sách', value: 'Lifetime budget' },
    { field: 'budget_total', label: 'Tổng ngân sách', value: money(total) },
    { field: 'start_day', label: 'Ngày bắt đầu', value: p.startDay },
    { field: 'end_day', label: 'Ngày kết thúc', value: endDay },
    { field: 'location', label: 'Khu vực', value: p.address },
    { field: 'radius_mi', label: 'Bán kính (dặm)', value: String(p.radiusMi) },
    { field: 'age', label: 'Độ tuổi', value: `${p.ageMin}-${p.ageMax}` },
    { field: 'gender', label: 'Giới tính', value: genderWord(p.gender) },
    { field: 'link', label: 'Link đặt lịch', value: link },
    { field: 'headline', label: 'Tiêu đề', value: p.headline },
    { field: 'primary_text', label: 'Nội dung', value: p.message },
    { field: 'status', label: 'Trạng thái', value: 'Draft' },
    // rt406: the ad must speak as THIS salon's Page, not another Page the owner also manages.
    ...(page ? [{ field: 'page', label: 'Trang Facebook', value: page }] : []),
  ];
  const pick = (...f: string[]) => wants.filter((w) => f.includes(w.field));
  return [
    { key: 'open', kind: 'build', title: 'Mở Trình quản lý quảng cáo và bắt đầu tạo chiến dịch', want: [],
      goal: 'You are in Meta Ads Manager. If the screen asks which ad account or business to use and offers more than one, answer need_human so the owner picks. Otherwise start creating a new campaign (the green "Create" button). If a campaign creation dialog is already open, this step is done.' },
    { key: 'objective', kind: 'build', title: 'Chọn mục tiêu và đặt tên chiến dịch', want: pick('campaign_name', 'objective'),
      goal: `Choose the "Traffic" objective and continue (manual setup if asked, not a tailored/Advantage+ preset). Set the campaign name to exactly "${campaign}". Declare no special ad category. Leave campaign budget (Advantage campaign budget) OFF so the budget is set at the ad set.` },
    { key: 'budget', kind: 'build', title: 'Đặt ngân sách trọn đợt và ngày chạy', want: pick('budget_type', 'budget_total', 'start_day', 'end_day'),
      goal: `Go to the ad set. Conversion location: Website. Set the budget type to "Lifetime budget" with a total of ${money(total)} (account currency). Set the start date to ${p.startDay} and turn on an end date of ${endDay}.` },
    { key: 'audience', kind: 'build', title: 'Nhắm khách quanh tiệm', want: pick('location', 'radius_mi', 'age', 'gender'),
      goal: `Audience: remove any default country location. Add the location "${p.address}" as an address/pin with a radius of ${p.radiusMi} miles. Age ${p.ageMin} to ${p.ageMax}. Gender: ${genderWord(p.gender)}. If Advantage+ audience is offered, switch to the original audience options so these limits are hard limits.` },
    { key: 'placements', kind: 'build', title: 'Chọn vị trí hiển thị', want: [],
      goal: 'Placements: choose manual placements. Keep Facebook and Instagram only (feeds, stories, reels). Turn off Audience Network and Messenger.' },
    { key: 'creative', kind: 'build', title: 'Điền mẫu quảng cáo', want: pick('link', 'headline', 'primary_text', 'page'),
      goal: `Go to the ad. ${page ? `Identity: the Facebook Page must be "${page}"; if another Page is selected, choose "${page}"; if "${page}" is not offered, answer need_human. ` : ''}Single image format. Primary text: "${p.message}". Headline: "${p.headline}". Website URL: ${link}. Call to action: "Book now". ${o.canUpload ? 'For the image: open "Add media" > "Add image" > "Upload"; when the upload button or the media dialog is on screen answer {"do":"upload","why":"…"} and Lumio attaches the plan\'s image; then confirm (Next / Done). ' : 'If an image must be chosen or uploaded, stop and ask the owner to pick the image (need_human). '}` },
    { key: 'draft', kind: 'build', title: 'Lưu thành bản nháp (không đăng)', want: pick('status'),
      goal: 'Do NOT publish. Close the creation panel so everything is saved as a draft ("Close" then "Save draft" / "Save to drafts" if asked). This step is done when the draft campaign is visible in the campaigns table.' },
    { key: 'review', kind: 'review', title: 'AI thứ hai đọc lại từng cài đặt', want: wants,
      goal: 'Open the draft campaign for editing and read its settings (campaign, ad set, ad). Do not change anything.' },
  ];
}

/**
 * rt405 — THE WATCHER'S SHEET: one read-only step. The same second AI that
 * checks a draft opens the campaigns table and reads this campaign's numbers.
 * It cannot type and cannot press anything on the never-press list, so it
 * cannot change what is running.
 */
export const STAT_FIELDS: Want[] = [
  { field: 'delivery', label: 'Trạng thái', value: '' },
  { field: 'amount_spent', label: 'Đã chi', value: '' },
  { field: 'impressions', label: 'Lượt hiển thị', value: '' },
  { field: 'link_clicks', label: 'Lượt bấm vào link', value: '' },
  { field: 'results', label: 'Kết quả', value: '' },
  { field: 'cost_per_result', label: 'Chi phí mỗi kết quả', value: '' },
];
export function statsSheet(p: PlanInput): SheetStep[] {
  const campaign = `Lumio · ${p.name}`;
  return [{
    key: 'stats', kind: 'review', title: 'AI đọc kết quả chiến dịch (chỉ đọc, không sửa)', want: STAT_FIELDS,
    goal: `In the Campaigns table of Meta Ads Manager, find the row of the campaign named "${campaign}" and read its columns. Do not open the editor and do not change the date range.`,
  }];
}
/** The numbers as read, and the one thing worth a warning: more spent than the owner approved in total. */
export function statsOf(found: Record<string, unknown>, p: PlanInput): { rows: ReviewRow[]; spentCents: number | null; over: boolean; note: string } {
  const rows = STAT_FIELDS.map((w) => { const got = String(found[w.field] ?? '').replace(/\s+/g, ' ').trim().slice(0, 120); return { field: w.field, label: w.label, want: '', got, ok: !!got }; });
  const raw = rows.find((r) => r.field === 'amount_spent')?.got ?? '';
  const m = /[\d.,]+/.exec(raw.replace(/,(?=\d{3}\b)/g, ''));
  const spentCents = m ? Math.round(Number(m[0].replace(',', '.')) * 100) : null;
  const cap = p.dailyCents * p.days;
  const over = spentCents != null && Number.isFinite(spentCents) && spentCents > cap;
  const read = rows.filter((r) => r.ok).length;
  const note = !read
    ? 'AI không tìm thấy chiến dịch này trong bảng. Có thể chiến dịch chưa đăng, đã đổi tên, hoặc bảng đang lọc.'
    : over
      ? `Đã chi ${raw}, VƯỢT tổng ngân sách đã duyệt (${(cap / 100).toFixed(2)}). Anh/chị nên tắt chiến dịch ngay trong Ads Manager.`
      : `Đã đọc ${read}/${rows.length} số liệu${raw ? `: đã chi ${raw}, trong mức đã duyệt (${(cap / 100).toFixed(2)})` : ''}.`;
  return { rows, spentCents: Number.isFinite(spentCents as number) ? spentCents : null, over, note };
}

/**
 * Words the AI may never press, whatever the model answers: anything that
 * publishes, spends, pays, deletes, or changes who can use the account.
 */
const FORBIDDEN = /(?<![\p{L}\p{N}])(publish|đăng|xuất bản|phát hành|go live|boost|quảng cáo bài viết|pay now|pay|thanh toán|add (a )?payment|payment method|phương thức thanh toán|billing|add funds|nạp tiền|delete|xo[áa]|discard|hủy bản nháp|bỏ bản nháp|remove (account|page|people)|deactivate|close account|turn on campaign|bật chiến dịch|confirm purchase|place order|change password|đổi mật khẩu|add people|assign partner|share (ad )?account)(?![\p{L}\p{N}])/iu;
/** "Save draft" contains none of the above; "Publish draft items" does. */
export function mayPress(label: unknown): boolean {
  const s = String(label ?? '').trim();
  if (!s) return true;
  return !FORBIDDEN.test(s);
}

/** Pages that belong to the owner alone: the run pauses here. */
const OWNER_URL = /(\/login|\/checkpoint|two_step|two-factor|\/recover|\/billing|\/payment|\/payments|accounts\.google\.com|\/security\/|\/confirmemail)/i;
const OWNER_TEXT = /(enter (your )?password|nhập mật khẩu|two-factor|mã xác (minh|thực)|verification code|security check|kiểm tra bảo mật|i'?m not a robot|tôi không phải (là )?(người máy|robot)|captcha|confirm your identity|xác nhận danh tính|account (is )?(restricted|disabled)|tài khoản.*(bị hạn chế|bị vô hiệu))/i;
export function mustHandOver(url: unknown, pageText: unknown): string | null {
  const u = String(url ?? '');
  const t = String(pageText ?? '').slice(0, 4000);
  if (OWNER_URL.test(u)) return 'Trang này cần chính anh/chị làm (đăng nhập, xác minh hoặc thanh toán). Làm xong, bấm "Tiếp tục".';
  if (OWNER_TEXT.test(t)) return 'Facebook đang hỏi mật khẩu, mã xác minh hoặc kiểm tra bảo mật. Phần này anh/chị tự làm, rồi bấm "Tiếp tục".';
  return null;
}
/** The helper only works on Meta's ads pages. */
export function onAdsSite(url: unknown): boolean {
  try {
    const h = new URL(String(url ?? '')).hostname;
    return h === 'adsmanager.facebook.com' || h === 'business.facebook.com' || h === 'www.facebook.com' && /\/adsmanager/.test(String(url));
  } catch { return false; }
}

export interface Snap { i: number; role: string; label: string; value?: string; on?: boolean }
/** Trim what the helper sent to what a prompt needs; never trust its size. */
export function cleanSnapshot(raw: unknown): Snap[] {
  if (!Array.isArray(raw)) return [];
  const out: Snap[] = [];
  for (const r of raw.slice(0, SNAPSHOT_MAX)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const i = Number(o.i);
    if (!Number.isInteger(i) || i < 0 || i > 5000) continue;
    out.push({
      i, role: String(o.role ?? '').slice(0, 24), label: String(o.label ?? '').replace(/\s+/g, ' ').slice(0, 90),
      ...(o.value != null && String(o.value) ? { value: String(o.value).replace(/\s+/g, ' ').slice(0, 120) } : {}),
      ...(o.on === true ? { on: true } : {}),
    });
  }
  return out;
}

export type Act =
  | { do: 'click'; i: number; why: string }
  | { do: 'type'; i: number; text: string; why: string }
  | { do: 'key'; key: 'Enter' | 'Escape' | 'Tab' | 'ArrowDown' | 'ArrowUp'; why: string }
  | { do: 'scroll'; dir: 'down' | 'up'; why: string }
  | { do: 'upload'; why: string }
  | { do: 'wait'; why: string }
  | { do: 'step_done'; why: string }
  | { do: 'need_human'; why: string };

/**
 * Read the model's answer into ONE allowed action, or refuse it. The rails are
 * here, not in the prompt: an index that is not on the page, a forbidden
 * label, or text the plan never contained is turned away.
 */
export function safeAct(raw: unknown, snap: Snap[], step: SheetStep, plan: PlanInput): { act: Act } | { refused: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  const why = String(o.why ?? '').replace(/\s+/g, ' ').slice(0, 160) || '…';
  const kind = String(o.do ?? '');
  const el = () => snap.find((s) => s.i === Number(o.i));
  if (kind === 'click' || kind === 'type') {
    const e = el();
    if (!e) return { refused: 'AI chọn một nút không có trên màn hình.' };
    if (!mayPress(e.label)) return { refused: `AI định bấm "${e.label}" — Lumio không cho AI bấm nút này.` };
    if (step.kind === 'review' && kind === 'type') return { refused: 'AI rà soát không được sửa gì.' };
    if (kind === 'click') return { act: { do: 'click', i: e.i, why } };
    const text = String(o.text ?? '').slice(0, 2200);
    if (!text) return { refused: 'AI định gõ nội dung trống.' };
    if (!textFromPlan(text, plan)) return { refused: 'AI định gõ nội dung không có trong kế hoạch đã duyệt.' };
    return { act: { do: 'type', i: e.i, text, why } };
  }
  if (kind === 'key') {
    const key = String(o.key ?? '');
    if (!['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp'].includes(key)) return { refused: 'Phím không được phép.' };
    return { act: { do: 'key', key: key as 'Enter', why } };
  }
  if (kind === 'upload') {
    // Only where the sheet says so: the plan's own image, in the creative step, never by the reviewer.
    if (step.key !== 'creative' || !/"do":"upload"/.test(step.goal)) return { refused: 'AI định tải ảnh lên ở chỗ không được phép.' };
    return { act: { do: 'upload', why } };
  }
  if (kind === 'scroll') return { act: { do: 'scroll', dir: o.dir === 'up' ? 'up' : 'down', why } };
  if (kind === 'wait') return { act: { do: 'wait', why } };
  if (kind === 'step_done') return { act: { do: 'step_done', why } };
  if (kind === 'need_human') return { act: { do: 'need_human', why } };
  return { refused: 'AI trả lời không đúng khuôn.' };
}

/** The AI may only type things that come from the approved plan (names, text, link, numbers, dates). */
export function textFromPlan(text: string, p: PlanInput): boolean {
  const t = text.trim();
  if (!t) return false;
  const total = money(p.dailyCents * p.days);
  const endDay = addDays(p.startDay, p.days - 1);
  const allowed = [
    `Lumio · ${p.name}`, p.name, p.address, p.message, p.headline, withUtm(p.destination, p.name), p.destination,
    total, String(Number(total)), String(p.radiusMi), String(p.ageMin), String(p.ageMax), p.startDay, endDay,
    ...dateForms(p.startDay), ...dateForms(endDay), 'Traffic', 'Book now',
  ].map((s) => s.trim().toLowerCase());
  const low = t.toLowerCase();
  // exact, or a prefix the UI's type-ahead needs (an address typed in part)
  return allowed.some((a) => a === low || (low.length >= 4 && a.startsWith(low)));
}
/** 2026-12-20 as the forms a date box accepts. */
export function dateForms(day: string): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return [];
  const [, y, mo, d] = m;
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(mo) - 1];
  return [`${mo}/${d}/${y}`, `${Number(mo)}/${Number(d)}/${y}`, `${d}/${mo}/${y}`, `${mon} ${Number(d)}, ${y}`, `${Number(d)} ${mon} ${y}`];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const digits = (s: string) => (s.match(/[\d.]+/g) ?? []).join(' ');
/**
 * The second AI only READS; this decides. Each wanted setting against what was
 * read back, compared the way that setting is written on the screen.
 */
export function reviewOf(want: Want[], got: Record<string, unknown>): ReviewRow[] {
  return want.map((w) => {
    const g = String(got[w.field] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    let ok = false;
    if (g) {
      if (w.field === 'budget_total') ok = Number(digits(g.replace(/,/g, '')).split(' ')[0]) === Number(w.value);
      else if (w.field === 'radius_mi') ok = Number(digits(g).split(' ')[0]) === Number(w.value) && !/\bkm\b|kilomet/i.test(g);
      else if (w.field === 'age') ok = digits(g).split(' ').slice(0, 2).join('-') === w.value || (w.value.endsWith('-65') && new RegExp(`^${w.value.split('-')[0]}\\D+65\\+?`).test(g));
      else if (w.field === 'start_day' || w.field === 'end_day') ok = g.includes(w.value) || dateForms(w.value).some((f) => norm(g).includes(norm(f)));
      else if (w.field === 'budget_type') ok = /lifetime|trọn đời|tổng/i.test(g);
      else if (w.field === 'status') ok = /draft|nháp/i.test(g) && !/active|đang hoạt động|in review|đang xét duyệt/i.test(g);
      else if (w.field === 'objective') ok = /traffic|lưu lượng/i.test(g);
      else if (w.field === 'gender') ok = norm(g).startsWith(norm(w.value)) || (w.value === 'All' && /all|tất cả/i.test(g)) || (w.value === 'Women' && /women|nữ/i.test(g)) || (w.value === 'Men' && /\bmen\b|nam/i.test(g) && !/women/i.test(g));
      else if (w.field === 'location') ok = norm(g).includes(norm(w.value.split(',')[0]));
      else if (w.field === 'link') ok = sameLink(g, w.value);
      else if (w.field === 'page') ok = norm(g) === norm(w.value) || norm(g).startsWith(norm(w.value));
      else ok = norm(g) === norm(w.value);
    }
    return { field: w.field, label: w.label, want: w.value, got: g, ok };
  });
}
function sameLink(a: string, b: string): boolean {
  try {
    const x = new URL(a.trim()), y = new URL(b);
    return x.host === y.host && x.pathname.replace(/\/$/, '') === y.pathname.replace(/\/$/, '') && ['utm_source', 'utm_medium', 'utm_campaign'].every((k) => x.searchParams.get(k) === y.searchParams.get(k));
  } catch { return false; }
}

/** What the owner may see of a run. No code hash, no token hash. */
export function publicRun(r: Record<string, unknown>) {
  return {
    id: r.id, planId: r.planId, kind: r.kind ?? 'build', status: r.status, stepKey: r.stepKey ?? null,
    steps: r.sheet ?? [], log: Array.isArray(r.log) ? (r.log as LogLine[]).slice(-200) : [], review: r.review ?? null,
    actions: r.actions ?? 0, note: r.note ?? null,
    paired: !!r.pairedAt, createdAt: r.createdAt, updatedAt: r.updatedAt, expiresAt: r.expiresAt,
  };
}

export const BUILDER_SYSTEM = `You operate Meta Ads Manager inside a salon owner's own browser to prepare ONE campaign as a DRAFT. The owner is watching.
You see the current screen as a list of elements: [index] role "label" (=value) (on). You answer with ONE action as JSON, nothing else.

Actions:
{"do":"click","i":<index>,"why":"…"}
{"do":"type","i":<index>,"text":"…","why":"…"}        (replaces the field's content)
{"do":"key","key":"Enter|Escape|Tab|ArrowDown|ArrowUp","why":"…"}
{"do":"scroll","dir":"down|up","why":"…"}
{"do":"upload","why":"…"}                               (ONLY when the goal says so: attach the plan's image)
{"do":"wait","why":"…"}                                 (the page is still loading)
{"do":"step_done","why":"…"}                            (this step's goal is visibly achieved)
{"do":"need_human","why":"…"}                           (you are stuck, unsure, or the owner must act)

Rules:
- Work ONLY on the current step's goal. Type ONLY the exact values given in the goal.
- NEVER publish, never touch payment or billing, never delete anything, never change account or people settings. The campaign must stay a draft.
- If you are not sure an action is right, or the screen is not what the goal expects, answer need_human. A wrong click costs the owner money; asking costs nothing.
- "why" is ONE short sentence in Vietnamese the owner will read (what you are doing, not how).`;

export const REVIEWER_SYSTEM = `You are checking a DRAFT campaign in Meta Ads Manager. You did not build it. You only read; you never change anything.
You see the current screen as a list of elements: [index] role "label" (=value) (on).
Answer with ONE JSON object, nothing else:
- to look at another part of the draft: {"do":"click","i":<index>,"why":"…"} or {"do":"scroll","dir":"down|up","why":"…"} or {"do":"wait","why":"…"}
- when you have read everything you can: {"do":"report","found":{"<field>":"<exactly what the screen shows>"},"why":"…"}
Report ONLY what you actually see on screen for each field you were asked about; leave a field out if you could not find it. Never guess, never copy the expected value. "why" is one short Vietnamese sentence.`;

export function screenText(snap: Snap[]): string {
  return snap.map((s) => `[${s.i}] ${s.role} "${s.label}"${s.value ? ` (=${s.value})` : ''}${s.on ? ' (on)' : ''}`).join('\n');
}
