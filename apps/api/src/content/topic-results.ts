/**
 * rt672 — WHICH SUBJECT OF THE PLAN BROUGHT BOOKINGS.
 *
 * rt631 counts the bookings made through each post's own link. A shop owner does not think in posts, though, and
 * neither does the team when it decides what to make more of: they think in the fifteen subjects the month repeats
 * (brand, hero service, real results … offer, book). This folds the per-post counts into those subjects, for one shop.
 *
 * What the number is — said wherever it is shown: bookings made through the booking link Lumio writes under a post.
 * Someone who saw the post and then called, walked in, or booked from Google is not in it. It is a FLOOR, and it is
 * there to compare subjects with each other, never to promise a result. A post that went out before links were marked
 * is not "measured" and is left out of the average rather than read as zero. Pure.
 */
import { MONTH_SLOTS, type SlotKey } from '../growth/content-calendar';

export interface TopicRow { slot: SlotKey; day: number; topic: string; goal: string; posted: number; measured: number; bookings: number }
export interface TopicResults { rows: TopicRow[]; posted: number; measured: number; bookings: number; best: SlotKey | null }

export function topicResults(
  /** the plan's days and the post each one became */
  entries: readonly { day: string; postId?: string | null }[],
  /** this shop's posts that went out: was its link marked, and how many bookings carry its mark */
  posts: readonly { id: string; measured: boolean; bookings: number }[],
): TopicResults {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const rows: TopicRow[] = MONTH_SLOTS.map((s) => ({ slot: s.slot, day: s.day, topic: s.topic, goal: s.goal, posted: 0, measured: 0, bookings: 0 }));
  const seen = new Set<string>();
  for (const e of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e?.day ?? '')) || !e.postId || seen.has(e.postId)) continue;
    const p = byId.get(e.postId); if (!p) continue;
    const row = rows.find((r) => r.day === Number(e.day.slice(8, 10))); if (!row) continue;
    seen.add(e.postId);
    row.posted += 1;
    if (p.measured) { row.measured += 1; row.bookings += Math.max(0, Math.round(p.bookings) || 0); }
  }
  const sum = (k: 'posted' | 'measured' | 'bookings') => rows.reduce((n, r) => n + r[k], 0);
  const top = [...rows].filter((r) => r.bookings > 0).sort((a, b) => b.bookings - a.bookings || a.day - b.day)[0];
  return { rows, posted: sum('posted'), measured: sum('measured'), bookings: sum('bookings'), best: top?.slot ?? null };
}
