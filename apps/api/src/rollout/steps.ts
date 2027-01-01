/**
 * rt759 — what has to be done for a shop, step by step, once its owner has said yes.
 *
 * The owner's yes (a code only they receive) opens the steps of that part; before it nothing here can be ticked.
 * An employee ticks a step and writes what was done. Three steps are not taken on anybody's word: files, posts and
 * programs are looked up in the shop's own account, and a tick is refused until they are really there.
 * Like everything here it is read from the ledger (kind 'step', 'skip'); no state is stored. Pure: no database, no clock.
 */
import { ITEMS, STEPS, voided, type Ev, type Item, type ShopRead, type Step } from './rollout';

export type Stage = Exclude<Step, 'done'> | 'doing' | 'finish';
export const STAGES: readonly Stage[] = ['none', 'talk', 'wait', 'doing', 'finish'];
/** No tick, note or call for this long while steps are open: shown to the lead. */
export const QUIET_DAYS = 3;
export type Proof = 'files' | 'posts' | 'programs';
export interface StepDef { key: string; part: Item | 'end'; title: string; hint: string; href: string | null; open: string | null; proof?: Proof }
export const STEP_LIST: readonly StepDef[] = [
  { key: 'guide', part: 'media', title: 'Gửi link và hướng dẫn chủ tiệm gửi hình', hint: 'Gửi cho ai, qua ứng dụng nào, khách hẹn gửi khi nào.', href: '/salon/approve-posts', open: 'Lấy link của tiệm' },
  { key: 'files', part: 'media', title: 'Nhận hình và video của tiệm', hint: 'Nhận bao nhiêu, còn thiếu loại nào.', href: '/salon/office/library', open: 'Mở kho của tiệm', proof: 'files' },
  { key: 'sort', part: 'media', title: 'Kiểm tra hình và xếp đúng chủ đề', hint: 'Bỏ hình nào, chủ đề nào còn thiếu hình.', href: '/salon/office/library', open: 'Mở kho của tiệm' },
  { key: 'posts', part: 'media', title: 'Lên lịch bài bằng hình của tiệm', hint: 'Lên được mấy bài, đến ngày nào.', href: '/salon/content?tab=queue', open: 'Mở lịch bài', proof: 'posts' },
  { key: 'setup', part: 'programs', title: 'Kiểm tra giá, mức ưu đãi và điều kiện', hint: 'Đã kiểm lại với bảng giá nào, có gì cần sửa.', href: '/salon/marketing/programs', open: 'Mở trang Kéo khách' },
  { key: 'switch', part: 'programs', title: 'Bật các chương trình khách đã chọn', hint: 'Bật những chương trình nào.', href: '/salon/marketing/programs', open: 'Mở trang Kéo khách', proof: 'programs' },
  { key: 'teach', part: 'programs', title: 'Hướng dẫn tiệm cách áp dụng với khách', hint: 'Hướng dẫn ai, họ đã nắm chưa.', href: null, open: null },
  { key: 'tell', part: 'programs', title: 'Lên bài giới thiệu chương trình', hint: 'Bài nào, đăng ngày nào.', href: '/salon/content?tab=queue', open: 'Mở lịch bài' },
  { key: 'hand', part: 'end', title: 'Kiểm tra lại toàn bộ và báo chủ tiệm', hint: 'Báo cho ai, chủ tiệm nói gì.', href: null, open: null },
];
export const stepOf = (key: unknown): StepDef | null => STEP_LIST.find((s) => s.key === key) ?? null;
const keyOf = (e: Ev): string => String((e.data as { step?: unknown } | null)?.step ?? '');

/** lock = the owner has not agreed to this part, or the step before is open */
export type StepState = 'done' | 'next' | 'lock';
export interface StepRead { key: string; part: Item | 'end'; state: StepState; /** since when it is reported stuck, and why */ stuck: { at: Date; by: string | null; note: string } | null; done: Ev | null; /** the last thing written on it */ note: Ev | null }
export interface WorkRead {
  steps: StepRead[]; skip: Item[]; media: Stage; programs: Stage; all: Stage;
  /** steps done and steps in all, with the two that come first: the talk and the owner's yes */
  done: number; total: number; stuck: { step: string; at: Date; by: string | null; note: string } | null;
  /** the last time anybody at Lumio did anything for this shop */
  last: Ev | null;
}

export function readWork(events: readonly Ev[], read: ShopRead): WorkRead {
  const list = [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const skip = ITEMS.filter((i) => { const e = [...list].reverse().find((x) => x.kind === 'skip' && (x.data as { item?: unknown })?.item === i); return !read.confirmed[i] && e?.result === 'on'; });
  const parts = ITEMS.filter((i) => !skip.includes(i)); const ticked = new Map<string, Ev>(); const stuckOn = new Map<string, Ev>(); const noted = new Map<string, Ev>();
  for (const e of list) {
    if (e.kind !== 'step') continue; const k = keyOf(e);
    if (e.result === 'done') { ticked.set(k, e); stuckOn.delete(k); } else if (e.result === 'undo') ticked.delete(k); else if (e.result === 'stuck') stuckOn.set(k, e); else if (e.result === 'clear') stuckOn.delete(k);
    if (e.note) noted.set(k, e);
  }
  const shown = STEP_LIST.filter((d) => d.part === 'end' || parts.includes(d.part as Item)); let gate = ''; const steps: StepRead[] = [];
  for (const d of shown) {
    const done = ticked.get(d.key) ?? null; const agreed = d.part === 'end' ? shown.every((x) => x.part === 'end' || ticked.has(x.key)) : Boolean(read.confirmed[d.part]);
    const state: StepState = done ? 'done' : agreed && gate !== d.part ? 'next' : 'lock'; if (!done) gate = d.part; const s = state === 'done' ? null : stuckOn.get(d.key);
    steps.push({ key: d.key, part: d.part, state, done, note: noted.get(d.key) ?? null, stuck: s ? { at: s.createdAt, by: s.byName ?? null, note: String(s.note ?? '') } : null });
  }
  const stage = (i: Item): Stage => { const st = read[i]; if (st !== 'done') return st; return steps.every((s) => s.part !== i || s.state === 'done') ? 'finish' : 'doing'; };
  const end = steps.find((s) => s.key === 'hand'); const yes = parts.some((i) => read.confirmed[i]); const low = parts.map((i) => read[i]).sort((a, b) => STEPS.indexOf(a) - STEPS.indexOf(b))[0] ?? 'none';
  const agreed = parts.length > 0 && parts.every((i) => read[i] === 'done'); const all: Stage = agreed && end?.state === 'done' ? 'finish' : yes ? 'doing' : (low as Stage);
  const bad = steps.filter((s) => s.stuck).sort((a, b) => a.stuck!.at.getTime() - b.stuck!.at.getTime())[0]; const gone = voided(list);
  const talked = yes || list.some((e) => e.kind === 'contact' && e.result === 'talk' && !gone.has(e.id));
  return {
    steps, skip, media: stage('media'), programs: stage('programs'), all, done: (talked ? 1 : 0) + (agreed ? 1 : 0) + steps.filter((s) => s.state === 'done').length, total: steps.length + 2,
    stuck: bad ? { step: bad.key, at: bad.stuck!.at, by: bad.stuck!.by, note: bad.stuck!.note } : null, last: [...list].reverse().find((e) => isWork(e) && !gone.has(e.id)) ?? null,
  };
}

/** What an employee does for a shop: a call, a tick, a note on a step, a report that it is stuck. */
export const isWork = (e: Ev): boolean => Boolean(e.userId) && (e.kind === 'contact' || (e.kind === 'step' && e.result !== 'undo' && e.result !== 'clear'));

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

/** What the shop's own account shows, for the steps that are not taken on somebody's word. */
export interface Evidence { files: number; fresh: number; posts: number; picks: number; waiting: string[] | null }
export interface Seen { ok: boolean; text: string }
export function seenOf(proof: Proof, v: Evidence): Seen {
  if (proof === 'files') return v.files ? { ok: true, text: v.fresh ? `Kho của tiệm nhận ${v.fresh} file từ lúc khách xác nhận` : `Chưa có file mới từ lúc khách xác nhận, kho đang có ${v.files} file cũ` } : { ok: false, text: 'Kho của tiệm chưa có file nào' };
  if (proof === 'posts') return v.posts ? { ok: true, text: `Có ${v.posts} bài sắp tới trên lịch` } : { ok: false, text: 'Lịch của tiệm chưa có bài nào sắp tới' };
  if (!v.picks) return { ok: false, text: 'Khách chưa chọn chương trình nào' };
  if (!v.waiting) return { ok: true, text: `Khách chọn ${v.picks} chương trình` };
  return v.waiting.length ? { ok: false, text: `Còn ${v.waiting.length} chương trình chưa bật: ${v.waiting.slice(0, 3).join(', ')}${v.waiting.length > 3 ? '…' : ''}` } : { ok: true, text: `Cả ${v.picks} chương trình khách chọn đã sẵn sàng` };
}

/** The sentence saying why this cannot be written, or null. */
export function stepStop(work: WorkRead, key: string, act: string, note: string, seen: Seen | null): string | null {
  const s = work.steps.find((x) => x.key === key); if (!s) return 'Bước này không áp dụng cho tiệm.';
  if (act === 'undo') { if (s.state !== 'done') return 'Bước này chưa được đánh dấu xong.'; return work.steps.some((x, i) => i > work.steps.indexOf(s) && (x.part === s.part || x.part === 'end') && x.state === 'done') ? 'Bỏ đánh dấu bước sau trước.' : null; }
  if (act !== 'done' && act !== 'stuck' && act !== 'note') return 'Chọn việc cần ghi.';
  if (s.state === 'lock') return s.part === 'end' ? 'Làm xong các bước trước rồi mới bàn giao.' : 'Khách chưa xác nhận phần này, hoặc bước trước chưa xong.';
  if (act !== 'note' && s.state === 'done') return 'Bước này đã xong rồi.';
  if (act === 'done' && seen && !seen.ok) return `Chưa đánh dấu xong được. ${seen.text}.`;
  if (note.length < 3 && !(act === 'done' && seen)) return act === 'stuck' ? 'Ghi rõ đang vướng gì.' : 'Ghi ngắn gọn đã làm gì.';
  return null;
}
