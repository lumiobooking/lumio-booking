/**
 * rt497/rt499 — ONE MONTH, THREE VIEWS, ONE SOURCE EACH.
 *
 * The month used to live in four places that did not read each other. Now:
 *   - the PLAN (Bài đăng › Plan tháng, the plan sheet) is the only place the
 *     team plans a day: what it is about;
 *   - the POSTS (Bài đăng › Bảng việc / Lịch tháng) are the only place the
 *     work happens and its state is kept: writing, design, sent for
 *     approval, approved, posted;
 *   - the client's document (B · Lịch cả tháng) and the team's summary read
 *     both, and keep nothing of their own.
 * When a salon's plan is still empty, the document shows the agency's weekly
 * rotation as a SUGGESTION ("chưa chốt"), and the team can pour it into the
 * plan with one press ("Điền gợi ý"), where they edit it like any other day.
 *
 * Pure.
 */
import type { TopicKey } from './content-calendar';

export type Work = 'todo' | 'doing' | 'review' | 'scheduled' | 'done';
export const WORK_VI: Record<Work, string> = {
  todo: 'Chưa có bài', doing: 'Đang làm', review: 'Chờ khách duyệt', scheduled: 'Đã lên lịch', done: 'Đã đăng',
};
/** Days before the posting day a post must be ready, so the client can approve it. */
export const LEAD_DAYS = 2;

/** The plan sheet's pillars ↔ the calendar's topics. */
export const PILLAR_TOPIC: Record<string, TopicKey> = {
  inspiration: 'result', promotion: 'offer', feedback: 'review', cta: 'retain', education: 'knowledge', behind: 'space',
};
export const TOPIC_PILLAR: Record<TopicKey, string> = {
  service: 'inspiration', knowledge: 'education', result: 'inspiration', review: 'feedback', offer: 'promotion', space: 'behind', retain: 'cta',
};
export const FORMAT_KIND: Record<string, 'video' | 'photo' | 'carousel'> = { video: 'video', story: 'video', poster: 'photo', album: 'carousel' };
export const KIND_FORMAT: Record<'video' | 'photo' | 'carousel', string> = { video: 'video', photo: 'poster', carousel: 'album' };

/** One day's scheduled posts (scheduled_posts), as the work state reads them. */
export interface PostRow {
  status: string; stage?: string | null;
  approvedAt: Date | string | null; reviewRequestedAt: Date | string | null; postedAt: Date | string | null;
  writerName?: string | null; designerName?: string | null;
}

export interface DayWork {
  work: Work; workLabel: string; owner: string | null; due: string; late: boolean;
  /** what the client reads */
  client: string; clientTone: 'go' | 'blue' | 'warn' | 'bad' | 'faint';
  movedTo: string | null;
}

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
export function addDays(date: string, n: number): string {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

/** The furthest post of the day wins. Cancelled posts do not count. */
export function postOf(rows: PostRow[]): { state: 'posted' | 'approved' | 'waiting' | 'draft' | null; row: PostRow | null } {
  const rank = { draft: 1, waiting: 2, approved: 3, posted: 4 } as const;
  let best: { state: keyof typeof rank; row: PostRow } | null = null;
  for (const r of rows) {
    if (/cancel|deleted|rejected/i.test(r.status)) continue;
    const s: keyof typeof rank = r.postedAt || r.status === 'posted' ? 'posted' : r.approvedAt ? 'approved' : r.reviewRequestedAt || r.status === 'scheduled' ? 'waiting' : 'draft';
    if (!best || rank[s] > rank[best.state]) best = { state: s, row: r };
  }
  return { state: best?.state ?? null, row: best?.row ?? null };
}

/** Where a day stands — from the posts only. Nothing is typed twice. */
export function dayWork(x: { date: string; today: string; posted: boolean; rows: PostRow[]; movedTo?: string | null }): DayWork {
  const { state, row } = postOf(x.rows);
  const work: Work = x.posted || state === 'posted' ? 'done' : state === 'approved' ? 'scheduled' : state === 'waiting' ? 'review' : state === 'draft' ? 'doing' : 'todo';
  const stage = row?.stage ?? null;
  const workLabel = work === 'doing' ? (stage === 'design' ? 'Đang thiết kế' : stage === 'writing' ? 'Đang viết' : 'Đang làm') : WORK_VI[work];
  const owner = (stage === 'design' ? row?.designerName : row?.writerName) || row?.writerName || row?.designerName || null;
  const due = addDays(x.date, -LEAD_DAYS);
  const ready = work === 'scheduled' || work === 'done';
  const passed = x.date < x.today;
  const movedTo = x.movedTo && x.movedTo !== x.date ? x.movedTo : null;
  const late = !ready && !(passed && movedTo) && (passed || due < x.today);
  let client: string; let clientTone: DayWork['clientTone'];
  if (work === 'done') { client = 'Đã đăng'; clientTone = 'go'; }
  else if (passed) { client = movedTo ? `Dời sang ${dm(movedTo)}` : 'Chưa đăng'; clientTone = movedTo ? 'warn' : 'bad'; }
  else if (work === 'scheduled') { client = 'Đã lên lịch'; clientTone = 'go'; }
  else if (work === 'review') { client = 'Chờ anh/chị duyệt'; clientTone = 'blue'; }
  else if (work === 'doing') { client = 'Đang chuẩn bị'; clientTone = 'warn'; }
  else { client = 'Sắp làm'; clientTone = 'faint'; }
  return { work, workLabel, owner: owner ? String(owner).slice(0, 60) : null, due, late, client, clientTone, movedTo };
}
