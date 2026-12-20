/**
 * rt533 — "ĐĂNG ĐỦ CHƯA". The month's posts against what was promised, as
 * the client reads it: how many the plan holds, how many should be out by
 * today, how many are out, how many slipped, and where they went.
 *
 * Counted from the plan's own days (the 15-post month plan, CalDay.status /
 * work) and the real posts the networks returned — nothing typed. A day moved
 * to another date counts once, on the date it moved to.
 */
export interface ScoreDay {
  date: string;
  status: 'done' | 'missed' | 'today' | 'planned';
  posts: { platform: string }[];
  work?: { work: string; movedTo: string | null } | undefined;
}

export interface PostScore {
  planned: number;
  dueByToday: number;
  posted: number;
  /** due by today and not posted */
  late: number;
  /** ready and booked to go out on its day */
  scheduled: number;
  /** posted / dueByToday, 0–100; null before the first post was due */
  onTime: number | null;
  channels: { platform: string; count: number }[];
  verdict: 'ahead' | 'on' | 'behind' | 'early';
}

const isPosted = (d: ScoreDay) => d.status === 'done' || d.work?.work === 'done';

export function postScore(days: ScoreDay[], today: string): PostScore {
  const live = days.filter((d) => !d.work?.movedTo);
  const planned = live.length;
  const due = live.filter((d) => d.date <= today);
  const posted = live.filter(isPosted).length;
  const postedDue = due.filter(isPosted).length;
  const late = due.filter((d) => !isPosted(d) && d.date < today).length;
  const scheduled = live.filter((d) => !isPosted(d) && d.work?.work === 'scheduled').length;
  const by = new Map<string, number>();
  for (const d of live) for (const p of d.posts ?? []) { const k = String(p.platform || 'other').toLowerCase(); by.set(k, (by.get(k) ?? 0) + 1); }
  const onTime = due.length ? Math.round((postedDue / due.length) * 100) : null;
  const verdict: PostScore['verdict'] = !due.length ? 'early' : posted > due.length ? 'ahead' : late === 0 ? 'on' : 'behind';
  return {
    planned, dueByToday: due.length, posted, late, scheduled, onTime,
    channels: [...by.entries()].map(([platform, count]) => ({ platform, count })).sort((a, b) => b.count - a.count),
    verdict,
  };
}

export const CHANNEL_VI: Record<string, string> = {
  facebook: 'Facebook', instagram: 'Instagram', google: 'Google', gbp: 'Google', tiktok: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', web: 'Website', website: 'Website',
};
