/** rt755 — "Triển khai cho khách": what the screens share. The server decides every state; this file only names and colours them. */
import type { CSSProperties } from 'react';

export type Step = 'none' | 'talk' | 'wait' | 'done';
export type Part = 'all' | 'media' | 'programs';
export interface Line {
  id: string; name: string; assigneeId: string | null; who: string | null; media: Step; programs: Step; all: Step; lib: { photos: number; videos: number; waiting: number }; sent: boolean; picks: number;
  last: { at: string; by: string | null; result: string; dueOn: string | null } | null; said: string | null; change: boolean; denied: boolean; opened: string | null; since: string | null; noContact: boolean;
}
export type MyLine = Line & { phone: string | null; free: boolean; talkedToday: boolean };
export interface DayCount { contacted: number; missed: number; confirmed: number; denied: number }
export interface MineData { lead?: boolean; name: string; today: string; target: number; day: DayCount; shops: MyLine[] }
export interface BoardData {
  boss?: boolean; day: string; today: string; target: number; totals: { shops: number } & Record<Part, Record<Step, number>>; texts: number;
  staff: ({ id: string; name: string; team: string; done: number; total: number } & DayCount)[]; people: { id: string; name: string; team: string }[]; shops: Line[]; off: { id: string; name: string }[];
  todo: {
    denied: { id: string; name: string; by: string | null; calledAt: string | null; at: string }[]; asks: { id: string; name: string; by: string; phone: string | null; email: string | null; nowPhone: string | null; nowEmail: string | null; staff: string | null }[];
    staffContact: { id: string; name: string; staff: string }[]; stale: { id: string; name: string; who: string | null; days: number }[]; unassigned: number; noContact: number;
  };
}
export interface ShopEvent { id: string; at: string; kind: string; by: string | null; result: string | null; media: string | null; programs: string | null; note: string | null; dueOn: string | null; items: string[] | null; to: string | null; void: boolean }
export interface ShopFile extends Line {
  phone: string | null; link: string; plan: boolean; off: boolean; today: string; picked: string[]; askNow: string[]; ask: { media: string | null; programs: string | null; dueOn: string | null; note: string | null } | null; events: ShopEvent[];
  owner: { phone: string | null; email: string | null; by: string; at: string; ask: { phone: string | null; email: string | null; by: string; at: string } | null };
}

export const T = { ink: 'var(--cf1f5f9)', body: 'var(--ce2e8f0)', mute: 'var(--c94a3b8)', bg: 'var(--c0b1120)', panel: 'var(--c111827)', line: 'var(--line)', edge: 'var(--c334155)', good: 'var(--ink-good)', warn: 'var(--ink-warn)', link: 'var(--ink-link)' };
export const STEP: Record<Step, { name: string; sub: string; fill: string }> = {
  done: { name: 'Khách đã xác nhận', sub: 'Chủ tiệm tự bấm, có mã', fill: '#1f8a55' },
  wait: { name: 'Chờ khách xác nhận', sub: 'Đã trao đổi, khách chưa bấm', fill: '#e39a2d' },
  talk: { name: 'Đang trao đổi', sub: 'Khách còn cân nhắc hoặc muốn sửa', fill: '#7fa3ea' },
  none: { name: 'Chưa liên hệ', sub: 'Cần gọi trước', fill: 'var(--c475569)' },
};
export const ORDER: Step[] = ['done', 'wait', 'talk', 'none'];
export const RESULT: Record<string, string> = { talk: 'Đã nói chuyện', noanswer: 'Không nghe máy', later: 'Hẹn gọi lại' };

export const btn = (on = false): CSSProperties => ({ font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: '0 14px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${on ? T.ink : T.edge}`, background: on ? T.ink : 'transparent', color: on ? T.bg : T.body });
export const solid: CSSProperties = { font: 'inherit', fontSize: 15, fontWeight: 600, minHeight: 48, padding: '0 18px', borderRadius: 10, cursor: 'pointer', border: 0, background: '#17603c', color: '#ffffff' };
export const quiet: CSSProperties = { font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: 0, border: 0, background: 'none', color: T.link, cursor: 'pointer', textAlign: 'left' };
export const card: CSSProperties = { background: T.panel, border: `1px solid ${T.line}`, borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box', minWidth: 0 };
export const field: CSSProperties = { font: 'inherit', fontSize: 16, minHeight: 46, borderRadius: 10, border: `1px solid ${T.edge}`, padding: '9px 12px', background: T.bg, color: T.ink, boxSizing: 'border-box', width: '100%', minWidth: 0 };
export const h2: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 600, color: T.ink };
export const warnBox: CSSProperties = { background: 'rgba(194,65,12,.12)', borderRadius: 12, padding: '12px 14px', display: 'grid', gap: 6, color: T.ink };

const TZ = 'Asia/Ho_Chi_Minh';
export const dayText = (d: string): string => { const [y, m, x] = d.split('-').map(Number); return `${['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][new Date(Date.UTC(y, m - 1, x)).getUTCDay()]}, ${String(x).padStart(2, '0')}/${String(m).padStart(2, '0')}`; };
export const shift = (d: string, n: number): string => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const clock = (iso: string): string => new Date(iso).toLocaleTimeString('vi-VN', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
/** "Hôm nay, 10:20" · "Hôm qua, 15:30" · "28/12" — on the team's own clock. */
export function when(iso: string, today: string): string {
  const d = new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }); if (d === today) return `Hôm nay, ${clock(iso)}`; if (d === shift(today, -1)) return `Hôm qua, ${clock(iso)}`; return `${d.slice(8)}/${d.slice(5, 7)}, ${clock(iso)}`;
}
export const libText = (l: Line['lib']): string => `Kho có ${l.photos} hình, ${l.videos} video${l.waiting ? `, ${l.waiting} bài sắp tới đang chờ` : ''}`;
/** The five piles of an employee's day. A shop is in one of them only. */
export function pileOf(s: MyLine, today: string): 'call' | 'wait' | 'later' | 'done' {
  if (s.all === 'done') return 'done'; if (s.change) return 'call';
  const due = s.last?.dueOn ?? null; if (due && due <= today && s.last && !sameDay(s.last.at, today)) return 'call';
  if ((s.media === 'wait' || s.programs === 'wait') && s.media !== 'none' && s.programs !== 'none') return 'wait';
  if (s.talkedToday || (due && due > today)) return 'later'; return 'call';
}
const sameDay = (iso: string, today: string): boolean => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }) === today;
