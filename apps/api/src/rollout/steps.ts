/**
 * rt760 — four things per shop, and nothing else: the programs show on the owner's link, somebody called and explained
 * them, the owner chose and said yes (a code only they receive), they are switched on and the shop knows how to use them.
 *
 * One and three are read from the shop's own account and the owner's own tap. Two is a call written down, which the owner
 * can deny. Four is refused until the programs the owner chose are really on. Nobody can report "on it" without a trace.
 * Like everything here it is read from the ledger; no state is stored. Pure: no database, no clock.
 */
import { voided, type Ev, type ShopRead, type Step } from './rollout';

export type Stage = Exclude<Step, 'done'> | 'doing' | 'finish';
export const STAGES: readonly Stage[] = ['none', 'talk', 'wait', 'doing', 'finish'];
/** No call, tick or note for this long after the owner's yes: shown to the lead. */
export const QUIET_DAYS = 2;
/** An owner who has not answered is reminded after this long. */
export const REMIND_DAYS = 2;
export const SWITCH = { key: 'switch', title: 'Bật chương trình và hướng dẫn tiệm áp dụng' } as const;
export const stepOf = (key: unknown): typeof SWITCH | null => (key === SWITCH.key ? SWITCH : null);
const keyOf = (e: Ev): string => String((e.data as { step?: unknown } | null)?.step ?? '');

export interface WorkRead {
  stage: Stage; /** the last step ticked, and who did */ done: Ev | null; stuck: { at: Date; by: string | null; note: string } | null; note: Ev | null;
  /** somebody spoke to the owner, and the owner has not said otherwise */
  talked: boolean; /** the last time anybody at Lumio did anything for this shop */ last: Ev | null;
}
export function readWork(events: readonly Ev[], read: ShopRead): WorkRead {
  const list = [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()); const gone = voided(list); let done: Ev | null = null; let stuck: Ev | null = null; let note: Ev | null = null;
  for (const e of list) {
    if (e.kind !== 'step' || keyOf(e) !== SWITCH.key) continue;
    if (e.result === 'done') { done = e; stuck = null; } else if (e.result === 'undo') done = null; else if (e.result === 'stuck') stuck = e;
    if (e.note) note = e;
  }
  const yes = Boolean(read.confirmed.programs); const talked = yes || list.some((e) => e.kind === 'contact' && e.result === 'talk' && !gone.has(e.id));
  return {
    stage: yes ? (done ? 'finish' : 'doing') : read.programs === 'wait' ? 'wait' : talked ? 'talk' : 'none', done: yes ? done : null, note, talked,
    stuck: yes && !done && stuck ? { at: stuck.createdAt, by: stuck.byName ?? null, note: String(stuck.note ?? '') } : null, last: [...list].reverse().find((e) => isWork(e) && !gone.has(e.id)) ?? null,
  };
}

/** What an employee does for a shop: a call, a reminder, the last step, a note on it, a report that it is stuck. */
export const isWork = (e: Ev): boolean => Boolean(e.userId) && (e.kind === 'contact' || e.kind === 'remind' || (e.kind === 'step' && e.result !== 'undo'));

/** One shop as the day's list sees it. `today` and the dates are day keys on the team's clock. */
export interface Due { id: string; name: string; stage: Stage; change: boolean; dueOn: string | null; /** the day of the last call, and of the last time it was handled */ calledOn: string | null; handledOn: string | null; /** the last call was not answered */ missed: boolean; waitDays: number | null }
/**
 * The shops one employee still has to do today: enough to reach the target, the most pressing first. An owner who answered,
 * a promised date, a yes that is not switched on, a yes that does not come, then shops nobody has explained anything to.
 */
export function dueToday(shops: readonly Due[], need: number, today: string): { id: string; name: string; why: string }[] {
  const rank = (s: Due): [number, string] | null => {
    if (s.stage === 'finish') return null; if (s.change) return [0, 'Khách muốn chỉnh, gọi lại'];
    if (s.handledOn === today) return s.missed ? [8, 'Lúc nãy chưa nghe máy, gọi lại'] : null;
    if (s.stage === 'doing') return [2, 'Khách đã đồng ý, cần bật chương trình'];
    const due = s.dueOn && (!s.calledOn || s.dueOn >= s.calledOn) ? s.dueOn : null; if (due && due > today) return null; if (due) return [1, 'Đến ngày hẹn gọi lại'];
    if (s.stage === 'wait') return (s.waitDays ?? 0) >= REMIND_DAYS ? [3, `Khách chưa xác nhận ${s.waitDays} ngày, nhắc lại`] : null;
    return s.stage === 'none' ? [4, s.calledOn ? 'Lần trước chưa nghe máy' : 'Chưa ai giải thích cho khách'] : [5, 'Đã nói chuyện, khách chưa quyết'];
  };
  return shops.flatMap((s) => { const r = rank(s); return r ? [{ id: s.id, name: s.name, why: r[1], n: r[0] }] : []; }).sort((a, b) => a.n - b.n || a.name.localeCompare(b.name)).slice(0, Math.max(0, need)).map(({ id, name, why }) => ({ id, name, why }));
}

export interface DayWork { /** shops moved forward: spoken to, or a step done */ worked: number; calls: number; steps: number; /** everything written down, each step of a shop once */ jobs: number; first: Date | null; last: Date | null }
/** Ticking, un-ticking and ticking again is one step; a call an owner denied is no work at all. */
export function workOf(events: readonly Ev[], userId: string, from: Date, to: Date): DayWork {
  const gone = voided(events); const standing = new Map<string, string>();
  for (const e of [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) if (e.kind === 'step' && (e.result === 'done' || e.result === 'undo')) { const k = `${e.tenantId} ${keyOf(e)}`; if (e.result === 'done') standing.set(k, e.id); else standing.delete(k); }
  const stands = new Set(standing.values()); const mine = events.filter((e) => isWork(e) && e.userId === userId && e.createdAt >= from && e.createdAt < to && !gone.has(e.id) && (e.kind !== 'step' || e.result !== 'done' || stands.has(e.id)));
  const ticks = mine.filter((e) => e.kind === 'step' && e.result === 'done'); const calls = mine.filter((e) => e.kind === 'contact'); const times = mine.map((e) => e.createdAt.getTime());
  return {
    worked: new Set([...ticks, ...calls.filter((e) => e.result === 'talk')].map((e) => e.tenantId)).size, calls: new Set(calls.map((e) => e.tenantId)).size, steps: ticks.length,
    jobs: new Set(mine.map((e) => `${e.tenantId} ${e.kind} ${keyOf(e)}`)).size, first: times.length ? new Date(Math.min(...times)) : null, last: times.length ? new Date(Math.max(...times)) : null,
  };
}

/** What the shop's own account says about the programs its owner chose. waiting null = an older set that cannot be read. */
export interface Seen { ok: boolean; text: string }
export function seenOf(picks: number, waiting: string[] | null): Seen {
  if (!picks) return { ok: false, text: 'Khách chưa chọn chương trình nào trên link' };
  if (!waiting) return { ok: true, text: `Khách chọn ${picks} phần` };
  return waiting.length ? { ok: false, text: `Còn ${waiting.length} phần chưa bật: ${waiting.slice(0, 3).join(', ')}${waiting.length > 3 ? '…' : ''}` } : { ok: true, text: `Cả ${picks} phần khách chọn đã sẵn sàng` };
}
/** The sentence saying why this cannot be written, or null. */
export function stepStop(work: WorkRead, act: string, note: string, seen: Seen): string | null {
  if (act === 'undo') return work.done ? null : 'Việc này chưa được đánh dấu xong.'; if (act !== 'done' && act !== 'stuck') return 'Chọn việc cần ghi.';
  if (work.stage !== 'doing' && work.stage !== 'finish') return 'Khách chưa xác nhận nên chưa làm được việc này.'; if (work.done) return 'Việc này đã xong rồi.';
  if (act === 'done' && !seen.ok) return `Chưa đánh dấu xong được. ${seen.text}.`; if (note.length < 3) return act === 'stuck' ? 'Ghi rõ đang vướng gì.' : 'Ghi đã hướng dẫn ai ở tiệm.'; return null;
}
