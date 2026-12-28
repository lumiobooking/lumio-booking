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

export type LeanAct = 'machine' | 'hand' | 'post';
type Say = { vi: string; en: string };
/**
 * rt718 — the bar at the foot of the day: when the post goes out, and the button that puts it on the calendar. It used
 * to stand only at the top of the panel, so a person writing the topic and caption further down found nowhere to
 * schedule the post (the CEO, 28/12/2026). `date` is the day as shown ("29/12"), `time` the post's hour in the shop's
 * own zone, `can` whether the idea has enough in it to be written by hand (words, and a network). Pure.
 */
export function leanBar(o: { stage: ReturnType<typeof leanStage>; hasPost: boolean; past: boolean; date: string; time: string; can: boolean }):
  { line: Say; main: { text: Say; act: LeanAct; filled: boolean } | null; second: { text: Say; act: LeanAct; off?: boolean } | null } {
  const at = o.time ? `${o.date} · ${o.time}` : o.date;
  if (!o.hasPost) {
    if (o.past) return { line: { vi: `Ngày ${o.date} đã qua. Muốn đăng thì dời sang ngày khác.`, en: `${o.date} has passed. Move it to another day to post it.` }, main: null, second: null };
    return {
      line: { vi: `Ngày ${o.date} chưa có lịch đăng`, en: `Nothing scheduled for ${o.date} yet` },
      main: { text: { vi: 'Máy tự làm bài', en: 'Machine makes it' }, act: 'machine', filled: true },
      second: { text: { vi: 'Tự soạn và lên lịch', en: 'Write & schedule' }, act: 'hand', ...(o.can ? {} : { off: true }) },
    };
  }
  if (o.stage.at === 4) return { line: { vi: `Đã đăng ${at}`, en: `Posted ${at}` }, main: { text: { vi: 'Xem bài đã đăng', en: 'See the post' }, act: 'post', filled: false }, second: null };
  if (o.stage.at === 3 && o.stage.tone === 'bad') return { line: { vi: 'Bài chưa đăng được', en: 'The post did not go out' }, main: { text: { vi: 'Xem lỗi và đăng lại', en: 'See why and post again' }, act: 'post', filled: true }, second: null };
  if (o.stage.at === 3) return { line: { vi: `Tự đăng ${at}`, en: `Goes out ${at}` }, main: { text: { vi: 'Đổi giờ hoặc sửa bài', en: 'Change the time or edit' }, act: 'machine', filled: false }, second: null };
  if (o.stage.at === 1) return { line: { vi: `Dự kiến ${at} · chưa có hình`, en: `Planned ${at} · no picture yet` }, main: { text: { vi: 'Mở bài để máy thiết kế', en: 'Open it to be designed' }, act: 'machine', filled: true }, second: null };
  return { line: { vi: `Dự kiến ${at} · chưa duyệt`, en: `Planned ${at} · not approved` }, main: { text: { vi: 'Xem và duyệt lịch đăng', en: 'Review and schedule' }, act: 'machine', filled: true }, second: null };
}
