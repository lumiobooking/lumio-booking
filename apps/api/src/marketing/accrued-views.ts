/**
 * VIEWS A MONTH REALLY HAD — from every post, not only that month's posts.
 *
 * Facebook (when Meta gives no Page total) and TikTok give views per post,
 * as a lifetime number. The report used to add up the lifetime views of the
 * posts PUBLISHED in the month. A September video boosted with ads in
 * November then raised September's number and November looked like a
 * collapse — Akita, Dec 2026: "view giảm nghiêm trọng" in the month the ads
 * ran.
 *
 * Here a month's views are what every post GAINED inside the month:
 *     Σ over posts ( views at month end − views at month start )
 * read from each post's stored measurements (social_post_metrics, one row per
 * sync). A post published inside the month starts at 0.
 *
 * A post is rarely measured exactly at midnight on the 1st. Its views at a
 * moment are taken between the two readings around it (straight line), or —
 * before its first reading — between publishing (0) and that reading. A
 * boundary with no reading within 36 hours makes the number an ESTIMATE, and
 * it is labelled as one. Pure.
 */

export interface Reading { at: number; views: number | null }
export interface PostHistory {
  id: string;
  platform: string;
  publishedAt: number;
  readings: Reading[];
}

/** A reading this close to the boundary counts as measured there. */
export const EXACT_WITHIN_MS = 36 * 3_600_000;

export interface ViewsAt { v: number; exact: boolean }

/** The post's lifetime views at moment t, or null when it was never measured. */
export function viewsAt(h: PostHistory, t: number): ViewsAt | null {
  if (t <= h.publishedAt) return { v: 0, exact: true };
  const rs = h.readings.filter((r) => typeof r.views === 'number' && Number.isFinite(r.views)).sort((a, b) => a.at - b.at) as { at: number; views: number }[];
  if (!rs.length) return null;
  let before: { at: number; views: number } | null = null;
  let after: { at: number; views: number } | null = null;
  for (const r of rs) {
    if (r.at <= t) before = r;
    else { after = r; break; }
  }
  const near = (r: { at: number } | null) => !!r && Math.abs(t - r.at) <= EXACT_WITHIN_MS;
  if (before && after) {
    const span = after.at - before.at;
    const v = span > 0 ? before.views + ((after.views - before.views) * (t - before.at)) / span : before.views;
    return { v: Math.max(before.views, Math.min(after.views, v)), exact: near(before) || near(after) };
  }
  if (before) return { v: before.views, exact: near(before) };
  // Before the first reading: grown from 0 at publishing to that reading.
  const first = after!;
  const span = first.at - h.publishedAt;
  const v = span > 0 ? (first.views * (t - h.publishedAt)) / span : first.views;
  return { v: Math.max(0, Math.min(first.views, v)), exact: near(first) };
}

export interface AccruedPlatform {
  platform: string;
  /** Views gained in the month by every post. */
  views: number;
  /** Of which: posts published BEFORE the month (an older video boosted again). */
  fromOlder: number;
  /** Posts that gained views in the month. */
  posts: number;
  /** A boundary had no reading within 36 h — the number is interpolated. */
  estimated: boolean;
  /** The posts that gained most, for the report ("video tháng 9 được xem thêm …"). */
  top: { id: string; gained: number; publishedAt: string; older: boolean }[];
}

/**
 * @param from  month start (ms, salon timezone already applied)
 * @param to    month end, exclusive (ms)
 * @param now   now (ms) — a running month is counted up to now
 */
export function accruedViews(posts: PostHistory[], from: number, to: number, now: number): Record<string, AccruedPlatform> {
  const end = Math.min(to, now);
  const out: Record<string, AccruedPlatform> = {};
  if (end <= from) return out;
  for (const h of posts) {
    if (h.publishedAt >= end) continue;
    const b = viewsAt(h, end);
    if (!b) continue; // never measured: nothing honest to add
    const a = viewsAt(h, from) ?? { v: 0, exact: false };
    const gained = Math.max(0, Math.round(b.v - a.v));
    const p = (out[h.platform] ??= { platform: h.platform, views: 0, fromOlder: 0, posts: 0, estimated: false, top: [] });
    const older = h.publishedAt < from;
    p.views += gained;
    if (older) p.fromOlder += gained;
    if (gained > 0) {
      p.posts++;
      if (!a.exact || !b.exact) p.estimated = true;
      p.top.push({ id: h.id, gained, publishedAt: new Date(h.publishedAt).toISOString(), older });
    }
  }
  for (const p of Object.values(out)) p.top = p.top.sort((x, y) => y.gained - x.gained).slice(0, 5);
  return out;
}
