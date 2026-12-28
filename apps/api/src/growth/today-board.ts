/**
 * rt530 — "HÔM NAY". Everything a specialist owes one salon today, in one list.
 *
 * Before this, the same morning meant opening the plan, the approvals screen,
 * the reviews, the inbox, the stock and the report one after the other to find
 * out whether anything was waiting. This file only DECIDES: it is handed the
 * facts the service read from the salon's own rows and turns them into items,
 * each with a level (now / today / week), the screen where it is done, and a
 * stable key so "Xong" hides it until the underlying thing changes again.
 *
 * Nothing here is typed by a person — no new place to keep up to date. The
 * wording stays neutral across trades (a post, a client, a review), because
 * the same list serves a nail salon, a massage spa and a phở shop.
 *
 * Pure: no database, no clock except the one passed in.
 */

export const TODAY_DONE_KEY = 'today_done';
export type TodayLevel = 'now' | 'today' | 'week';
export type TodayKind = 'request' | 'failed' | 'review' | 'message' | 'post' | 'approval' | 'stock' | 'task' | 'step';

export interface TodayItem {
  key: string;
  level: TodayLevel;
  kind: TodayKind;
  title: string;
  detail: string;
  /** Short label of where the fact came from ("Lịch content · 2 giờ trước"). */
  source: string;
  /** The screen where the job is done (a salon route). */
  href: string;
  /** When it became due or happened (ISO), for sorting and "x giờ trước". */
  at: string | null;
  /** May be ticked off here (the rest disappear on their own when done where they live). */
  canDone: boolean;
  /** Rollout steps: the step key, so "Xong" marks the step itself. */
  stepKey?: string;
}

export interface TodayFacts {
  held: { id: string; preview: string; heldAt: string | null; scheduledAt: string; ask?: string | null; by?: string | null }[];
  /** Plan days the client asked to change, not touched by the team since. */
  ideaChanges: { day: string; topic: string; note: string; by: string; at: string }[];
  failed: { id: string; preview: string; error: string | null; scheduledAt: string }[];
  /** Scheduled within the next 3 days but not finished (writing / design). */
  unfinished: { id: string; preview: string; stage: string; scheduledAt: string }[];
  /** Finished, not yet approved by the salon, scheduled within 3 days. */
  /** rt710: drafts due within a day · drafts whose hour went by · videos no page is drawing */
  due: { id: string; preview: string; stage: string; scheduledAt: string }[];
  missed: { id: string; preview: string; stage: string; scheduledAt: string }[];
  stuck: { id: string; preview: string; stage: string; scheduledAt: string }[];
  unapproved: { id: string; preview: string; sentAt: string; scheduledAt: string }[];
  lowReviews: { id: string; stars: number; name: string | null; text: string | null; at: string | null }[];
  threads: { id: string; name: string | null; text: string | null; at: string | null; followUp: boolean; note: string | null }[];
  /** Photos and clips not used yet; null = the salon has no stock at all to read. */
  stock: number | null;
  /** Posts planned in the next 14 days (how long the stock must last). */
  planned14: number;
  tasks: { id: string; title: string; due: string | null; owner: string }[];
  steps: { key: string; name: string; work: string; when: string; status: string }[];
  /** rt712: the owner's answer about the programs, not acted on yet. */
  programs?: { kind: 'ask' | 'agreed'; by: string; at: string; note: string } | null;
}

export const emptyFacts = (): TodayFacts => ({
  held: [], ideaChanges: [], failed: [], unfinished: [], due: [], missed: [], stuck: [], unapproved: [], lowReviews: [], threads: [], stock: null, planned14: 0, tasks: [], steps: [],
});

const short = (s: string | null | undefined, n = 60) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const quote = (s: string | null | undefined, n = 60) => (short(s, n) ? `“${short(s, n)}”` : 'bài chưa có chữ');

/** "2 giờ trước", "hôm qua", "3 ngày trước" — Vietnamese, rough on purpose. */
export function ago(iso: string | null, now: Date): string {
  if (!iso) return '';
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút trước`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.round(h / 24);
  return d <= 1 ? 'hôm qua' : `${d} ngày trước`;
}

/** "thứ Hai 21/12" in the salon's time zone. */
export function dayLabel(iso: string, tz: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wd: Record<string, string> = { Mon: 'thứ Hai', Tue: 'thứ Ba', Wed: 'thứ Tư', Thu: 'thứ Năm', Fri: 'thứ Sáu', Sat: 'thứ Bảy', Sun: 'Chủ nhật' };
  return `${wd[get('weekday')] ?? ''} ${get('day')}/${get('month')}`.trim();
}

const STAGE_VI: Record<string, string> = { writing: 'chưa viết xong', design: 'chưa thiết kế xong' };

/** The list, most urgent first. `done` = keys ticked off (key → ISO when). */
export function buildToday(f: TodayFacts, now: Date, tz: string, done: Record<string, string> = {}): TodayItem[] {
  const out: TodayItem[] = [];
  const push = (i: TodayItem) => { if (!(i.canDone && done[i.key])) out.push(i); };

  for (const p of f.held) push({
    key: `held:${p.id}:${p.heldAt ?? ''}`, level: 'now', kind: 'request',
    title: `Khách yêu cầu sửa bài ${quote(p.preview, 50)}`,
    detail: `${p.ask ? `${p.by ? `${short(p.by, 30)}: ` : ''}${quote(p.ask, 160)} · ` : ''}Bài dừng lại, không tự đăng cho tới khi sửa xong và bấm “Gửi tiệm duyệt lại”. Dự kiến đăng ${dayLabel(p.scheduledAt, tz)}.`,
    source: `Lịch content${p.heldAt ? ` · ${ago(p.heldAt, now)}` : ''}`,
    href: `/salon/content?tab=queue&view=list&post=${p.id}`, at: p.heldAt, canDone: false,
  });
  for (const c of f.ideaChanges) push({
    key: `idea:${c.day}:${c.at}`, level: 'now', kind: 'request',
    title: `Khách muốn đổi ý tưởng ngày ${c.day.slice(8, 10)}/${c.day.slice(5, 7)}${c.topic ? `: ${quote(c.topic, 50)}` : ''}`,
    detail: `${short(c.by, 30)}: ${quote(c.note, 160)} · Sửa ý tưởng trong Lịch content, khách thấy ngay trên link.`,
    source: `Link kế hoạch · ${ago(c.at, now)}`,
    href: `/salon/content?tab=queue&day=${c.day}`, at: c.at, canDone: false,
  });
  if (f.programs) push({
    key: `programs:${f.programs.kind}:${f.programs.at}`, level: 'now', kind: 'request',
    title: f.programs.kind === 'ask' ? 'Khách muốn điều chỉnh chương trình' : 'Khách đã chốt chương trình, cần cài đặt',
    detail: f.programs.kind === 'ask' ? `${short(f.programs.by, 30)}: ${quote(f.programs.note, 160)}` : `${short(f.programs.by, 30)} đã chốt. Mở mục Triển khai, hoàn tất các việc rồi bắt đầu chạy.`,
    source: `Link kế hoạch · ${ago(f.programs.at, now)}`, href: '/salon/marketing/programs', at: f.programs.at, canDone: false,
  });
  for (const p of f.failed) push({
    key: `failed:${p.id}`, level: 'now', kind: 'failed',
    title: `Bài đăng lỗi: ${quote(p.preview, 50)}`,
    detail: p.error ? `Lý do: ${short(p.error, 140)}` : 'Kênh không nhận bài. Mở bài để xem lý do và đăng lại.',
    source: `Lịch content · ${dayLabel(p.scheduledAt, tz)}`,
    href: `/salon/content?tab=queue&view=list&post=${p.id}`, at: p.scheduledAt, canDone: false,
  });
  for (const r of f.lowReviews) push({
    key: `review:${r.id}`, level: 'now', kind: 'review',
    title: `Đánh giá ${r.stars}★ trên Google${r.name ? ` của ${short(r.name, 30)}` : ''} cần xử lý`,
    detail: r.text ? `${quote(r.text, 110)} · Liên hệ khách và trả lời công khai trong 48 giờ.` : 'Không có lời. Liên hệ khách và trả lời công khai trong 48 giờ.',
    source: `Google · ${ago(r.at, now)}`,
    href: '/salon/reviews-replies', at: r.at, canDone: true,
  });
  for (const t of f.threads) push({
    key: `thread:${t.id}:${t.at ?? ''}`, level: t.followUp ? 'today' : 'now', kind: 'message',
    title: t.followUp ? `Hẹn liên hệ lại ${t.name ? short(t.name, 30) : 'khách'} hôm nay` : `Tin nhắn của ${t.name ? short(t.name, 30) : 'khách'} chưa ai trả lời`,
    detail: t.followUp ? (t.note ? short(t.note, 140) : 'Đã hẹn gọi hoặc nhắn lại hôm nay.') : (t.text ? quote(t.text, 140) : 'AI đã nhường cho người trả lời.'),
    source: `Messenger · ${ago(t.at, now)}`,
    href: `/salon/inbox`, at: t.at, canDone: true,
  });
  for (const p of f.due) push({
    key: `due:${p.id}`, level: 'now', kind: 'approval',
    title: `Bài chưa duyệt, đăng trong ${Math.max(1, Math.round((new Date(p.scheduledAt).getTime() - now.getTime()) / 3_600_000))} giờ nữa`,
    detail: `${quote(p.preview, 70)} · Không duyệt thì bài không đăng.`,
    source: `Lịch content · ${dayLabel(p.scheduledAt, tz)}`,
    href: `/salon/content?tab=queue&post=${p.id}&approve=1`, at: p.scheduledAt, canDone: false,
  });
  // one row a salon: on 27/12/2026 the list held 243 of these from 61 salons, and nothing else could be seen
  if (f.missed.length) {
    const last = f.missed[f.missed.length - 1]; const n = f.missed.length;
    push({
      key: `missed:${f.missed.map((p) => p.id).sort().join(',')}`, level: 'now', kind: 'approval',
      title: n > 1 ? `${n} bài lỡ giờ vì chưa duyệt` : `Bài ${dayLabel(last.scheduledAt, tz)} lỡ giờ vì chưa duyệt`,
      detail: `${quote(last.preview, 70)}${n > 1 ? ` và ${n - 1} bài nữa trong 3 ngày qua` : ''} · Bài chưa đăng. Chọn giờ mới rồi duyệt, hoặc huỷ bài.`,
      source: 'Lịch content',
      href: `/salon/content?tab=queue&post=${last.id}&approve=1`, at: last.scheduledAt, canDone: true,
    });
  }
  if (f.stuck.length) push({
    key: `stuck:${f.stuck.map((p) => p.id).sort().join(',')}`, level: 'now', kind: 'post',
    title: `${f.stuck.length} video chờ dựng quá 3 giờ`,
    detail: 'Video chỉ được dựng khi có trang Máy dựng đang mở. Mở trang Máy dựng trên một máy luôn bật, hoặc mở bài và bấm “Thiết kế lại toàn bộ”.',
    source: 'Máy dựng',
    href: `/salon/content?tab=queue&post=${f.stuck[0].id}&approve=1`, at: f.stuck[0].scheduledAt, canDone: false,
  });
  for (const p of f.unfinished) push({
    key: `unfinished:${p.id}`, level: 'today', kind: 'post',
    title: `Bài ${dayLabel(p.scheduledAt, tz)} ${STAGE_VI[p.stage] ?? 'chưa duyệt'}`,
    detail: `${quote(p.preview, 70)} · Bài chưa duyệt thì không lên lịch đăng.`,
    source: 'Lịch content',
    href: `/salon/content?tab=queue&post=${p.id}`, at: p.scheduledAt, canDone: false,
  });
  if (f.unapproved.length) {
    const first = [...f.unapproved].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
    push({
      key: `approve:${f.unapproved.map((p) => p.id).sort().join(',')}`, level: 'today', kind: 'approval',
      title: `${f.unapproved.length} bài chờ khách duyệt`,
      detail: `Bài sớm nhất đăng ${dayLabel(first.scheduledAt, tz)}. Chưa duyệt vẫn đăng đúng giờ; nhắc khách nếu cần ý kiến.`,
      source: 'Lịch content',
      href: '/salon/content?tab=queue&view=list', at: first.sentAt, canDone: true,
    });
  }
  if (f.stock !== null) {
    const need = Math.max(4, f.planned14);
    if (f.stock < need) push({
      key: `stock:${f.stock}`, level: f.stock === 0 ? 'now' : 'today', kind: 'stock',
      title: f.stock === 0 ? 'Kho hết ảnh, clip chưa dùng' : `Kho còn ${f.stock} ảnh, clip chưa dùng`,
      detail: `Hai tuần tới có ${f.planned14} bài. Nhắn tiệm gửi thêm ảnh, clip quay bằng điện thoại như bình thường.`,
      source: 'Kho & dựng',
      href: '/salon/office/library', at: null, canDone: true,
    });
  }
  const today = ymd(now, tz);
  const week = ymd(new Date(now.getTime() + 7 * 86_400_000), tz);
  for (const t of f.tasks) {
    if (t.due && t.due > week) continue;
    push({
      key: `task:${t.id}`, level: t.due && t.due <= today ? 'today' : 'week', kind: 'task',
      title: short(t.title, 120),
      detail: `${t.due ? (t.due < today ? `Trễ hạn ${t.due.slice(8, 10)}/${t.due.slice(5, 7)}` : `Hạn ${t.due.slice(8, 10)}/${t.due.slice(5, 7)}`) : 'Chưa đặt hạn'}${t.owner ? ` · ${short(t.owner, 30)}` : ''}`,
      source: 'Việc của team',
      href: '/salon/office/growth?view=team', at: t.due, canDone: false,
    });
  }
  for (const s of f.steps) {
    if (s.status === 'done') continue;
    push({
      key: `step:${s.key}`, level: 'week', kind: 'step',
      title: `${s.name}: ${short(s.work, 90)}`,
      detail: `${s.when}${s.status === 'client' ? ' · Đang chờ tiệm' : s.status === 'doing' ? ' · Đang làm' : ''}. Khách thấy bước này trong báo cáo.`,
      source: 'Lộ trình',
      href: '/salon/office/growth?view=team', at: null, canDone: true, stepKey: s.key,
    });
  }
  return sortToday(out);
}

const LEVEL_RANK: Record<TodayLevel, number> = { now: 0, today: 1, week: 2 };
const KIND_RANK: Record<TodayKind, number> = { request: 0, failed: 1, review: 2, message: 3, stock: 4, post: 5, approval: 6, task: 7, step: 8 };

export function sortToday<T extends Pick<TodayItem, 'level' | 'kind' | 'at'>>(items: T[]): T[] {
  return [...items].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]
    || KIND_RANK[a.kind] - KIND_RANK[b.kind]
    || String(a.at ?? '9').localeCompare(String(b.at ?? '9')));
}

export function ymd(d: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch { return d.toISOString().slice(0, 10); }
}

/** The ticked-off keys as stored: bounded, and anything older than 30 days forgotten. */
export function cleanDone(raw: unknown, now: Date): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  const cutoff = now.getTime() - 30 * 86_400_000;
  const rows = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => typeof k === 'string' && k.length <= 600 && typeof v === 'string' && new Date(v).getTime() >= cutoff)
    .sort((a, b) => String(b[1]).localeCompare(String(a[1])))
    .slice(0, 400);
  for (const [k, v] of rows) out[k] = v as string;
  return out;
}

export interface TodayCounts { now: number; today: number; week: number }
export const countToday = (items: Pick<TodayItem, 'level'>[]): TodayCounts => ({
  now: items.filter((i) => i.level === 'now').length,
  today: items.filter((i) => i.level === 'today').length,
  week: items.filter((i) => i.level === 'week').length,
});
