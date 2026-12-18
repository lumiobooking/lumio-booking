/**
 * rt497 — THE CONTENT CALENDAR AS THE TEAM'S WORK.
 *
 * The month calendar (rt478) says what goes out on which day. The content
 * staff also need: who makes it, by when it must be ready (so the client has
 * time to approve), and where it stands. The client sees the same days with a
 * short, honest status — and a missed day says where it moved, not "missed".
 *
 * Status comes from the real post first (posted → done; client-approved →
 * scheduled; drafted and sent for approval → review); the team's own mark
 * covers the earlier steps. Pure.
 */
export const CONTENT_WORK_KEY = 'growth_content_work';
/** Days before the posting day the post must be ready, so the client can approve it. */
export const LEAD_DAYS = 2;

export type Work = 'todo' | 'doing' | 'review' | 'scheduled' | 'done';
export const WORKS: Work[] = ['todo', 'doing', 'review', 'scheduled', 'done'];
export const WORK_VI: Record<Work, string> = {
  todo: 'Chưa làm', doing: 'Đang làm', review: 'Chờ khách duyệt', scheduled: 'Đã lên lịch', done: 'Đã đăng',
};

export interface WorkMark { owner?: string; status?: Work; note?: string; movedTo?: string; at?: string; by?: string }
export type WorkMarks = Record<string, WorkMark>;

/** What the scheduled posts of one day say (from scheduled_posts). */
export type PostState = 'posted' | 'approved' | 'waiting' | 'draft' | null;

export interface DayWork {
  owner: string | null; due: string; work: Work; workLabel: string;
  late: boolean; movedTo: string | null; note: string | null;
  /** what the client reads */
  client: string;
  clientTone: 'go' | 'blue' | 'warn' | 'bad' | 'faint';
}

const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

export function addDays(date: string, n: number): string {
  const t = new Date(`${date}T12:00:00Z`).getTime() + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** One mark from a request: only known fields, trimmed. Empty strings clear a field. */
export function cleanWorkMark(raw: unknown, prev: WorkMark = {}): WorkMark {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: WorkMark = { ...prev };
  if ('owner' in r) { const o = clip(r.owner, 60); if (o) out.owner = o; else delete out.owner; }
  if ('status' in r) { const s = String(r.status ?? ''); if ((WORKS as string[]).includes(s)) out.status = s as Work; else delete out.status; }
  if ('note' in r) { const n = clip(r.note, 300); if (n) out.note = n; else delete out.note; }
  if ('movedTo' in r) { if (isDay(r.movedTo)) out.movedTo = String(r.movedTo); else delete out.movedTo; }
  return out;
}

/** The stored map, read defensively: only day keys, only clean marks. */
export function cleanWorkMarks(raw: unknown): WorkMarks {
  const out: WorkMarks = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isDay(k)) continue;
    const m = cleanWorkMark(v);
    const at = (v as Record<string, unknown>)?.at; const by = (v as Record<string, unknown>)?.by;
    if (typeof at === 'string') m.at = at.slice(0, 40);
    if (typeof by === 'string') m.by = clip(by, 60);
    if (Object.keys(m).length) out[k] = m;
  }
  return out;
}

export function dayWork(x: { date: string; today: string; posted: boolean; post: PostState; mark?: WorkMark; writer?: string | null }): DayWork {
  const m = x.mark ?? {};
  const due = addDays(x.date, -LEAD_DAYS);
  const work: Work = x.posted || x.post === 'posted' ? 'done'
    : x.post === 'approved' ? 'scheduled'
    : x.post === 'waiting' ? 'review'
    : x.post === 'draft' ? (m.status === 'review' ? 'review' : 'doing')
    : m.status && m.status !== 'done' && m.status !== 'scheduled' ? m.status : (m.status ?? 'todo');
  const ready = work === 'scheduled' || work === 'done';
  const passed = x.date < x.today;
  const movedTo = m.movedTo && m.movedTo !== x.date ? m.movedTo : null;
  // A day the team already moved is handled, not late.
  const late = !ready && !(passed && movedTo) && (passed || due < x.today);
  let client: string; let clientTone: DayWork['clientTone'];
  if (work === 'done') { client = 'Đã đăng'; clientTone = 'go'; }
  else if (passed) {
    client = movedTo ? `Dời sang ${dm(movedTo)}` : 'Chưa đăng';
    clientTone = movedTo ? 'warn' : 'bad';
  } else if (work === 'scheduled') { client = 'Đã lên lịch'; clientTone = 'go'; }
  else if (work === 'review') { client = 'Chờ anh/chị duyệt'; clientTone = 'blue'; }
  else if (work === 'doing') { client = 'Đang chuẩn bị'; clientTone = 'warn'; }
  else { client = 'Sắp làm'; clientTone = 'faint'; }
  return {
    owner: m.owner ?? (x.writer ? clip(x.writer, 60) : null), due, work, workLabel: WORK_VI[work],
    late, movedTo, note: m.note ?? null, client, clientTone,
  };
}

/** The scheduled posts of one day → one state; the furthest along wins. */
export function postStateOf(rows: { status: string; approvedAt: Date | string | null; reviewRequestedAt: Date | string | null; postedAt: Date | string | null }[]): PostState {
  let best: PostState = null;
  const rank: Record<Exclude<PostState, null>, number> = { draft: 1, waiting: 2, approved: 3, posted: 4 };
  for (const r of rows) {
    if (/cancel|deleted|rejected/i.test(r.status)) continue;
    const s: PostState = r.postedAt || r.status === 'posted' ? 'posted' : r.approvedAt ? 'approved' : r.reviewRequestedAt || r.status === 'scheduled' ? 'waiting' : 'draft';
    if (!best || rank[s] > rank[best]) best = s;
  }
  return best;
}
