/**
 * rt687 — the plan day in the four steps the team thinks in: Ý tưởng, Máy làm bài, Duyệt, Đăng. Pure, so it can be tested.
 */
import type { DayStep } from './plan-step';

/** Where the day stands, in the four steps the team thinks in. Pure. */
export function leanStage(st: DayStep | null, hasPost: boolean, hasMedia: boolean): { at: 0 | 1 | 2 | 3 | 4; label: string; tone: 'idle' | 'wait' | 'good' | 'bad' } {
  if (!hasPost || !st) return { at: 0, label: 'Chưa có bài', tone: 'idle' };
  switch (st.key) {
    case 'posted': return { at: 4, label: 'Đã đăng', tone: 'good' };
    case 'publishing': return { at: 3, label: 'Đang đăng', tone: 'good' };
    case 'failed': return { at: 3, label: 'Lỗi đăng', tone: 'bad' };
    case 'scheduled': return { at: 3, label: 'Đã lên lịch', tone: 'good' };
    case 'review': return { at: 3, label: 'Đã lên lịch · chờ tiệm xem', tone: 'wait' };
    case 'held': return { at: 2, label: 'Tiệm muốn sửa', tone: 'bad' };
    default: return hasMedia ? { at: 2, label: 'Chờ anh/chị duyệt', tone: 'wait' } : { at: 1, label: 'Bài chưa có hình', tone: 'wait' };
  }
}
