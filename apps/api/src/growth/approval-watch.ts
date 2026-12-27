/**
 * rt710 — POSTS COMING UP THAT NOBODY HAS APPROVED (pure part).
 *
 * A post goes out only once a person approved it, so an unapproved one simply does not go out — and until now nothing
 * said so: a draft's hour passed in silence, and the calendar kept it as a draft on a day already gone. The CEO: "nếu
 * bài nào sắp tới lịch đăng rồi mà chưa duyệt thì thông báo thế nào".
 *
 *   · in the morning and after lunch (Vietnam, where the team works): ONE message for everything due in the next 36
 *     hours — one message, however many salons;
 *   · three hours before its time: ONE message more for the posts still not approved, each post once;
 *   · when the time has passed: ONE message, each post once — it did not go out, choose another time.
 *
 * Nothing is ever sent out unapproved because of this. Pure: the service reads, remembers and sends.
 */
export const HOUR = 3_600_000;
/** The morning and the afternoon message, by the clock in Vietnam. */
export const DIGEST_HOURS = [8, 14] as const;
export const DIGEST_AHEAD_H = 36;
export const URGENT_H = 3;
/** On the boards: what is due within a day is for now. */
export const DUE_H = 24;
/** A missed post is worth a message for this long; older ones only stay on the calendar. */
export const MISSED_H = 24;
/** A video waiting this long for its drawing means no designer page is open. */
export const STUCK_H = 3;
const TEAM_TZ = 'Asia/Ho_Chi_Minh';

export interface WatchPost { id: string; tenantId: string; salon: string; scheduledAt: Date }
export interface WatchState { digest?: string; urgent?: Record<string, string>; missed?: Record<string, string> }
export interface WatchMessage { kind: 'digest' | 'urgent' | 'missed'; title: string; body: string }

export function cleanState(raw: unknown): WatchState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as WatchState;
  const map = (m: unknown) => (m && typeof m === 'object' ? Object.fromEntries(Object.entries(m as Record<string, unknown>).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {});
  return { digest: typeof s.digest === 'string' ? s.digest : undefined, urgent: map(s.urgent), missed: map(s.missed) };
}

/** "còn 5 giờ", "còn 40 phút". */
export function left(at: Date, now: Date): string {
  const m = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60_000));
  return m < 60 ? `còn ${m} phút` : `còn ${Math.round(m / 60)} giờ`;
}
const list = (ps: WatchPost[], say: (p: WatchPost) => string) => ps.slice(0, 3).map(say).join(' · ') + (ps.length > 3 ? ` · và ${ps.length - 3} bài nữa` : '');

/** The digest slot `now` falls in ("2026-12-27/8"), or null outside the two hours. */
export function digestSlot(now: Date): string | null {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TEAM_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? ''; const h = Number(g('hour'));
  return (DIGEST_HOURS as readonly number[]).includes(h) ? `${g('year')}-${g('month')}-${g('day')}/${h}` : null;
}

/**
 * What to send now, and what to remember. `posts` = every unapproved post from MISSED_H ago to DIGEST_AHEAD_H ahead.
 * A post told of once at a step is not told of again at that step; moved to another time, it is a new promise.
 */
export function watch(posts: readonly WatchPost[], state: WatchState, now: Date): { messages: WatchMessage[]; state: WatchState } {
  const t = now.getTime(); const by = [...posts].sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
  const key = (p: WatchPost) => p.scheduledAt.toISOString();
  const s = cleanState(state); const out: WatchMessage[] = [];
  const live = new Set(posts.map((p) => p.id));
  const keep = (m: Record<string, string> | undefined) => Object.fromEntries(Object.entries(m ?? {}).filter(([id]) => live.has(id)));
  const next: WatchState = { digest: s.digest, urgent: keep(s.urgent), missed: keep(s.missed) };

  const missed = by.filter((p) => p.scheduledAt.getTime() <= t && t - p.scheduledAt.getTime() <= MISSED_H * HOUR && next.missed![p.id] !== key(p));
  if (missed.length) {
    out.push({ kind: 'missed', title: `${missed.length} bài lỡ giờ vì chưa duyệt`, body: `${list(missed, (p) => p.salon)}. Bài chưa đăng. Mở bài, chọn giờ mới rồi duyệt.` });
    for (const p of missed) next.missed![p.id] = key(p);
  }
  const urgent = by.filter((p) => p.scheduledAt.getTime() > t && p.scheduledAt.getTime() - t <= URGENT_H * HOUR && next.urgent![p.id] !== key(p));
  if (urgent.length) {
    out.push({ kind: 'urgent', title: `Gấp: ${urgent.length} bài sắp tới giờ mà chưa duyệt`, body: `${list(urgent, (p) => `${p.salon} ${left(p.scheduledAt, now)}`)}. Không duyệt thì bài không đăng.` });
    for (const p of urgent) next.urgent![p.id] = key(p);
  }
  const slot = digestSlot(now);
  if (slot && slot !== s.digest) {
    // the ones just told of as urgent are in that message already
    const due = by.filter((p) => p.scheduledAt.getTime() > t && p.scheduledAt.getTime() - t <= DIGEST_AHEAD_H * HOUR && !urgent.includes(p));
    if (due.length) out.push({ kind: 'digest', title: `${due.length} bài cần duyệt trong ${DIGEST_AHEAD_H} giờ tới`, body: `${list(due, (p) => `${p.salon} ${left(p.scheduledAt, now)}`)}.` });
    next.digest = slot;
  }
  return { messages: out, state: next };
}
