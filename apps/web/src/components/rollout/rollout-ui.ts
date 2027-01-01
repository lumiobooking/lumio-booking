/** rt755 — "Triển khai cho khách": what the screens share. The server decides every state; this file only names and colours them. */
import type { CSSProperties } from 'react';

export type Step = 'none' | 'talk' | 'wait' | 'done';
/** rt760: four stages a boss can say out loud. */
export type Stage = Exclude<Step, 'done'> | 'doing' | 'finish';
export type Todo = { id: string; name: string; why: string };
export interface LogRow { id: string; userId: string; by: string | null; shopId: string; shop: string; at: string; kind: string; result: string | null; step: string | null; note: string | null; void: boolean }
export interface DayWork { worked: number; calls: number; steps: number; jobs: number; first: string | null; last: string | null }
export interface Line {
  id: string; name: string; assigneeId: string | null; who: string | null; media: Step; programs: Step; all: Step; lib: { photos: number; videos: number; waiting: number }; sent: boolean; picks: number;
  last: { at: string; by: string | null; result: string; dueOn: string | null } | null; said: string | null; change: boolean; denied: boolean; opened: string | null; since: string | null; noContact: boolean;
  stage: Stage; /** shown on the link, explained, agreed, running */ marks: boolean[]; stuck: { at: string; by: string | null; note: string } | null; moved: { at: string; by: string | null } | null;
}
export type MyLine = Line & { phone: string | null; free: boolean; talkedToday: boolean };
export interface DayCount { contacted: number; missed: number; confirmed: number; denied: number }
export interface MineData { left: Todo[]; lead?: boolean; name: string; today: string; target: number; day: DayCount; work: DayWork; log: LogRow[]; shops: MyLine[] }
export interface BoardData {
  boss?: boolean; day: string; today: string; target: number; totals: { shops: number }; texts: number; hidden: number;
  staff: ({ id: string; name: string; team: string; done: number; finish: number; total: number; work: DayWork; week: number[]; left: Todo[] } & DayCount)[]; week: string[]; stages: Record<Stage, number>; log: LogRow[]; people: { id: string; name: string; team: string; lead: boolean }[]; shops: Line[]; off: { id: string; name: string }[];
  todo: {
    denied: { id: string; name: string; by: string | null; calledAt: string | null; at: string }[]; asks: { id: string; name: string; by: string; phone: string | null; email: string | null; nowPhone: string | null; nowEmail: string | null; staff: string | null }[];
    staffContact: { id: string; name: string; staff: string }[]; stale: { id: string; name: string; who: string | null; days: number }[]; stuck: { id: string; name: string; who: string | null; note: string; at: string }[]; quiet: { id: string; name: string; who: string | null; days: number }[]; unassigned: number; noContact: number;
  };
}
export interface ShopEvent { id: string; at: string; kind: string; by: string | null; result: string | null; media: string | null; programs: string | null; note: string | null; dueOn: string | null; items: string[] | null; to: string | null; step?: string | null; void: boolean }
export interface ShopFile extends Line {
  seen: { ok: boolean; text: string }; tick: { at: string; by: string | null; note: string | null; mine: boolean } | null; phone: string | null; link: string; /** the owner's own link, and its password when it is still the usual one */ plan: string | null; pin: string | null; me: string; off: boolean; today: string; picked: string[]; askNow: string[]; ask: { media: string | null; programs: string | null; dueOn: string | null; note: string | null } | null; events: ShopEvent[];
  owner: { phone: string | null; email: string | null; by: string; at: string; ask: { phone: string | null; email: string | null; by: string; at: string } | null };
}

export const T = { ink: 'var(--cf1f5f9)', body: 'var(--ce2e8f0)', mute: 'var(--c94a3b8)', bg: 'var(--c0b1120)', panel: 'var(--c111827)', line: 'var(--line)', edge: 'var(--c334155)', good: 'var(--ink-good)', warn: 'var(--ink-warn)', link: 'var(--ink-link)' };
export const STAGE: Record<Stage, { name: string; fill: string }> = {
  none: { name: 'Chưa ai giải thích cho khách', fill: '#c2410c' },
  talk: { name: 'Đã gọi, khách chưa quyết', fill: '#e39a2d' },
  wait: { name: 'Đã gọi, chờ khách xác nhận', fill: '#e39a2d' },
  doing: { name: 'Khách đã đồng ý, chưa bật', fill: '#3f6fe0' },
  finish: { name: 'Đang chạy ở tiệm', fill: '#1f8a55' },
};
export const STAGES: Stage[] = ['none', 'talk', 'wait', 'doing', 'finish'];
/** The four piles on the boss's page; a call without an answer and a call waiting for the yes are one pile. */
export const PILES: { key: string; name: string; in: Stage[] }[] = [
  { key: 'none', name: 'Chưa ai giải thích', in: ['none'] }, { key: 'wait', name: 'Đã gọi, chờ khách trả lời', in: ['talk', 'wait'] }, { key: 'doing', name: 'Khách đồng ý, chưa bật', in: ['doing'] }, { key: 'finish', name: 'Đang chạy ở tiệm', in: ['finish'] },
];
/** What the boss pastes to an employee who is behind. Facts of today only. */
export function nudge(name: string, worked: number, target: number, left: readonly Todo[]): string {
  const list = left.slice(0, 10).map((x, i) => `${i + 1}. ${x.name}: ${x.why.charAt(0).toLowerCase()}${x.why.slice(1)}`).join('\n');
  return `${name} ơi, hôm nay em mới làm ${worked}/${target} tiệm. Các tiệm cần gọi tiếp trong hôm nay:\n${list}\nEm vào Lumio Support, mục Triển khai cho khách, gọi xong tiệm nào ghi lại ngay tiệm đó nhé.`;
}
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
/** What a line of the day's log says. */
export const logText = (e: LogRow): string => (e.kind === 'contact' ? RESULT[e.result ?? ''] ?? 'Liên hệ' : e.kind === 'remind' ? 'Nhắc khách xác nhận' : e.result === 'done' ? 'Đã bật chương trình và hướng dẫn tiệm' : e.result === 'stuck' ? 'Đang vướng' : 'Bỏ đánh dấu đã bật');
