/**
 * rt475 — "VIỆC TUẦN NÀY". The team's to-do list for one salon.
 *
 * A specialist sees what to do this week, who does it and by when; ticking it
 * done puts it straight into the client's report under "Lumio đã làm", with
 * the day and the person. The list lives in the salon's own settings row, so
 * one salon's work never shows in another's report.
 *
 * Pure: cleaning a task, the week a day belongs to, and the suggestions read
 * off the report (where clients are lost, the next rollout step, what the
 * salon still owes).
 */

export const TASKS_KEY = 'team_tasks';
export const MAX_TASKS = 300;

export type TaskStatus = 'todo' | 'done';
export interface TeamTask {
  id: string;
  title: string;
  detail: string;
  owner: string;
  due: string | null;
  status: TaskStatus;
  /** false = internal (the client never sees it, even when done) */
  client: boolean;
  source: string | null;
  createdAt: string;
  createdBy: string | null;
  doneAt: string | null;
  doneBy: string | null;
}

const str = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const day = (v: unknown) => { const s = String(v ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

/** A task as stored: everything bounded, nothing a client can be shown that was not meant for them. */
export function cleanTask(raw: unknown, base?: Partial<TeamTask>): TeamTask | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<TeamTask>;
  const title = str(r.title ?? base?.title, 140);
  if (!title) return null;
  const status: TaskStatus = (r.status ?? base?.status) === 'done' ? 'done' : 'todo';
  return {
    id: str(base?.id ?? r.id, 40),
    title,
    detail: str(r.detail ?? base?.detail, 400),
    owner: str(r.owner ?? base?.owner, 60),
    due: r.due === null ? null : day(r.due) ?? base?.due ?? null,
    status,
    client: typeof r.client === 'boolean' ? r.client : base?.client ?? true,
    source: str(r.source ?? base?.source, 40) || null,
    createdAt: base?.createdAt ?? new Date().toISOString(),
    createdBy: base?.createdBy ?? null,
    doneAt: status === 'done' ? base?.doneAt ?? null : null,
    doneBy: status === 'done' ? base?.doneBy ?? null : null,
  };
}

/** Monday of the week a day belongs to (YYYY-MM-DD). */
export function weekStart(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  const dow = (t.getUTCDay() + 6) % 7;
  return new Date(t.getTime() - dow * 86400_000).toISOString().slice(0, 10);
}

/** Done tasks a client may see, in a month (salon calendar), newest first. */
export function doneInMonth(tasks: TeamTask[], month: string): { title: string; detail: string; owner: string; at: string }[] {
  return tasks
    .filter((t) => t.status === 'done' && t.client && t.doneAt && t.doneAt.slice(0, 7) === month)
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
    .map((t) => ({ title: t.title, detail: t.detail, owner: t.owner, at: (t.doneAt ?? '').slice(0, 10) }));
}

export interface TaskSuggestion { title: string; detail: string; source: string }

/**
 * What the report says to do next — never invented. A suggestion the list
 * already has (same source, not done) is not offered again.
 */
export function suggestTasks(input: {
  worstLeak?: { key: string; symptom: string; lumio: string } | null;
  rollout?: { key: string; no: number; name: string; work: string; status: string }[];
  owe?: { item: string; detail: string }[];
  checks?: { key: string; state: string; title: string; fix: string }[];
  /** rt481: the stage of the 90-day plan the salon is in — its open tasks are the team's work this week */
  stage?: { no: number; name: string; tasks: { t: string; state: string }[] } | null;
}, open: TeamTask[]): TaskSuggestion[] {
  const out: TaskSuggestion[] = [];
  if (input.stage) {
    input.stage.tasks.forEach((t, i) => {
      if (t.state === 'todo' || t.state === 'doing') out.push({ title: t.t, detail: `Chặng ${input.stage!.no} · ${input.stage!.name}`, source: `stage:${input.stage!.no}:${i}` });
      else if (t.state === 'client') out.push({ title: `Nhắc tiệm: ${t.t}`, detail: `Chặng ${input.stage!.no} đang chờ tiệm`, source: `stage:${input.stage!.no}:${i}` });
    });
  }
  if (input.worstLeak) out.push({ title: `Sửa chỗ mất khách: ${input.worstLeak.symptom.toLowerCase()}`, detail: input.worstLeak.lumio, source: `leak:${input.worstLeak.key}` });
  for (const s of (input.rollout ?? []).filter((x) => x.status === 'todo' || x.status === 'doing').sort((a, b) => a.no - b.no).slice(0, 2)) {
    out.push({ title: `Bước ${s.no} · ${s.name}`, detail: s.work, source: `step:${s.key}` });
  }
  for (const o of (input.owe ?? []).slice(0, 2)) out.push({ title: `Nhắc tiệm: ${o.item}`, detail: o.detail, source: `owe:${o.item.slice(0, 30)}` });
  for (const c of (input.checks ?? []).filter((x) => x.state === 'warn').slice(0, 2)) out.push({ title: `Số liệu: ${c.title}`, detail: c.fix, source: `check:${c.key}` });
  const have = new Set(open.filter((t) => t.status === 'todo' && t.source).map((t) => t.source));
  return out.filter((s) => !have.has(s.source));
}
