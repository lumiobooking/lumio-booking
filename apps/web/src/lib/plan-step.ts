import type { SheetPost } from '../components/PlanSheet';

/**
 * rt529 — ONE LINE OF STEPS FOR A DAY. "Lịch content" replaces the Plan tab and
 * the post schedule: a day goes Ý tưởng → Đang làm → Hoàn tất → Khách duyệt →
 * Đã lên lịch → Đã đăng. Only a finished post (stage "ready") has a time; before
 * that the day only says what is being worked on, so nobody reads it as done.
 */
export interface DayStep { key: 'idea' | 'writing' | 'design' | 'blocked' | 'held' | 'review' | 'scheduled' | 'publishing' | 'posted' | 'failed'; no: number; icon: string; bg: string; ink: string; vi: string; en: string; timed: boolean }
export function stepOf(post: SheetPost | null): DayStep {
  const S = (key: DayStep['key'], no: number, icon: string, bg: string, ink: string, vi: string, en: string, timed = false): DayStep => ({ key, no, icon, bg, ink, vi, en, timed });
  if (!post) return S('idea', 1, '💡', 'rgba(148,163,184,.14)', 'var(--c94a3b8)', 'Ý tưởng', 'Idea');
  if (post.status === 'posted') return S('posted', 6, '✅', 'rgba(34,197,94,.14)', 'var(--ink-good)', 'Đã đăng', 'Posted', true);
  if (post.status === 'failed' || post.status === 'expired') return S('failed', 5, '⚠️', 'rgba(239,68,68,.14)', 'var(--ink-bad)', 'Lỗi đăng', 'Failed');
  if (post.status === 'publishing') return S('publishing', 6, '⏫', 'rgba(56,189,248,.14)', 'var(--ink-sky)', 'Đang đăng', 'Publishing', true);
  if (post.held) return S('held', 2, '✍', 'rgba(239,68,68,.14)', 'var(--ink-bad)', 'Khách muốn sửa', 'Client changes');
  if (post.stage === 'writing') return S('writing', 2, '✍', 'rgba(59,130,246,.14)', 'var(--ink-link)', 'Đang viết', 'Writing');
  if (post.stage === 'design') return S('design', 2, '🎨', 'rgba(168,85,247,.14)', '#a855f7', 'Đang thiết kế', 'In design');
  if (post.status !== 'scheduled') return S('blocked', 3, '📝', 'rgba(245,158,11,.14)', 'var(--ink-warn)', 'Chưa đủ để đăng', 'Not ready');
  if (!post.approvedAt) return S('review', 4, '⏳', 'rgba(245,158,11,.14)', 'var(--ink-warn)', 'Chờ khách duyệt', 'Awaiting client', true);
  return S('scheduled', 5, '🗓️', 'rgba(20,184,166,.14)', '#14b8a6', 'Đã lên lịch', 'Scheduled', true);
}
