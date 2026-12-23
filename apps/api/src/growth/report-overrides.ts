/**
 * rt527 — "CHẾ ĐỘ SỬA" on the client's report. What the team changes by hand
 * on top of what the machine wrote: the summary line rewritten, a specialist's
 * note under a section, a section hidden while its numbers are not ready, the
 * rollout steps renamed or moved to another month, and steps of their own.
 * Stored per salon (setting row); the client link never sees internal notes.
 * Pure: no database here.
 */
export const OVERRIDES_KEY = 'report_overrides';
export const OVERRIDES_PREV_KEY = 'report_overrides_prev';

/** Sections a note can sit under / that can be hidden. Anything else is ignored. */
export const SECTION_IDS = [
  'tom-tat', 'hien-trang', 'tren-google', 'roi-o-dau', 'kenh', 'chien-luoc', 'lo-trinh-90', 'ke-hoach',
  'tien-do', 'viec-ket-qua', 'giu-khach-kq', 'tong-ket',
] as const;
/** Sections that hold the machine's own numbers: these can be hidden; the rest are the team's words. */
export const HIDEABLE = new Set<string>(['tren-google', 'roi-o-dau', 'kenh', 'tien-do', 'viec-ket-qua', 'giu-khach-kq', 'tong-ket', 'hien-trang']);
/** rt588: sections the client does NOT see until the team ticks them on — the graded "Tiệm đang ở đâu" is for a new client; an old one may read a grade as "what did you do this month". */
export const DEFAULT_HIDDEN = new Set<string>(['hien-trang']);
export const WHEN_CHOICES = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Hằng tuần', 'Hằng tháng'] as const;
export type StepStatus = 'done' | 'doing' | 'todo' | 'client';
const STATUSES = new Set<StepStatus>(['done', 'doing', 'todo', 'client']);

export interface Stamp { at: string; by: string }
export interface TextMark extends Stamp { text: string }
export interface StepEdit extends Partial<Stamp> { name?: string; when?: string; internal?: string }
export interface CustomStep extends Stamp { id: string; name: string; work: string; when: string; status: StepStatus; note: string; internal: string }
export interface ReportOverrides {
  headline: TextMark | null;
  notes: Record<string, TextMark>;
  hidden: string[];
  /** rt588: default-hidden sections the team has turned on for the client */
  shown?: string[];
  steps: Record<string, StepEdit>;
  custom: CustomStep[];
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isSection = (id: unknown): id is string => typeof id === 'string' && (SECTION_IDS as readonly string[]).includes(id);
const whenOf = (v: unknown, fallback: string) => ((WHEN_CHOICES as readonly string[]).includes(String(v)) ? String(v) : fallback);
const stampOf = (v: unknown): Stamp => {
  const o = (v ?? {}) as Partial<Stamp>;
  return { at: typeof o.at === 'string' ? o.at : '', by: typeof o.by === 'string' ? o.by.slice(0, 80) : '' };
};

export function emptyOverrides(): ReportOverrides {
  return { headline: null, notes: {}, hidden: [], steps: {}, custom: [] };
}

/** Whatever is stored → a clean object (unknown sections and junk dropped). */
export function cleanOverrides(raw: unknown): ReportOverrides {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = emptyOverrides();
  const h = o.headline as Partial<TextMark> | null | undefined;
  if (h && str(h.text, 400)) out.headline = { text: str(h.text, 400), ...stampOf(h) };
  for (const [id, n] of Object.entries((o.notes ?? {}) as Record<string, Partial<TextMark>>)) {
    if (isSection(id) && n && str(n.text, 600)) out.notes[id] = { text: str(n.text, 600), ...stampOf(n) };
  }
  out.hidden = [...new Set((Array.isArray(o.hidden) ? o.hidden : []).filter((x) => typeof x === 'string' && HIDEABLE.has(x)))] as string[];
  out.shown = [...new Set((Array.isArray(o.shown) ? o.shown : []).filter((x) => typeof x === 'string' && DEFAULT_HIDDEN.has(x)))] as string[];
  for (const id of DEFAULT_HIDDEN) {
    if (out.shown.includes(id)) out.hidden = out.hidden.filter((x) => x !== id);
    else if (!out.hidden.includes(id)) out.hidden.push(id);
  }
  for (const [key, s] of Object.entries((o.steps ?? {}) as Record<string, StepEdit>)) {
    if (!/^[a-z]{2,20}$/.test(key) || !s) continue;
    const e: StepEdit = { ...stampOf(s) };
    if (str(s.name, 80)) e.name = str(s.name, 80);
    if (s.when && (WHEN_CHOICES as readonly string[]).includes(s.when)) e.when = s.when;
    if (str(s.internal, 300)) e.internal = str(s.internal, 300);
    if (e.name || e.when || e.internal) out.steps[key] = e;
  }
  out.custom = (Array.isArray(o.custom) ? o.custom : []).slice(0, 40).map((c: Partial<CustomStep>) => ({
    id: /^[a-z0-9]{4,16}$/.test(String(c?.id)) ? String(c.id) : '',
    name: str(c?.name, 80), work: str(c?.work, 200), when: whenOf(c?.when, 'Tháng 1'),
    status: STATUSES.has(c?.status as StepStatus) ? (c!.status as StepStatus) : 'todo',
    note: str(c?.note, 300), internal: str(c?.internal, 300), ...stampOf(c),
  })).filter((c) => c.id && c.name);
  return out;
}

export type OverridePatch =
  | { kind: 'headline'; text: string | null }
  | { kind: 'note'; id: string; text: string | null }
  | { kind: 'hide'; id: string; hidden: boolean }
  | { kind: 'step'; key: string; name?: string; when?: string; internal?: string }
  | { kind: 'custom'; id?: string; name: string; work?: string; when?: string; status?: string; note?: string; internal?: string }
  | { kind: 'removeCustom'; id: string };

/** One change by the team → the next overrides. Throws a plain message when the change makes no sense. */
export function applyPatch(cur: ReportOverrides, raw: unknown, by: string, now: Date, newId: () => string): ReportOverrides {
  const p = (raw ?? {}) as Record<string, unknown>;
  const st: Stamp = { at: now.toISOString(), by: by.slice(0, 80) };
  const next: ReportOverrides = { ...cur, notes: { ...cur.notes }, steps: { ...cur.steps }, hidden: [...cur.hidden], shown: [...(cur.shown ?? [])], custom: [...cur.custom] };
  switch (p.kind) {
    case 'headline': {
      const text = str(p.text, 400);
      next.headline = text ? { text, ...st } : null;
      return next;
    }
    case 'note': {
      if (!isSection(p.id)) throw new Error('Mục không hợp lệ.');
      const text = str(p.text, 600);
      if (text) next.notes[p.id] = { text, ...st }; else delete next.notes[p.id];
      return next;
    }
    case 'hide': {
      if (typeof p.id !== 'string' || !HIDEABLE.has(p.id)) throw new Error('Mục này không ẩn được.');
      next.hidden = p.hidden ? [...new Set([...next.hidden, p.id])] : next.hidden.filter((x) => x !== p.id);
      if (DEFAULT_HIDDEN.has(p.id)) {
        const sh = (next.shown ?? []).filter((x) => x !== p.id);
        next.shown = p.hidden ? sh : [...sh, p.id];
      }
      return next;
    }
    case 'step': {
      const key = String(p.key ?? '');
      if (!/^[a-z]{2,20}$/.test(key)) throw new Error('Bước không hợp lệ.');
      const e: StepEdit = { ...(next.steps[key] ?? {}), ...st };
      if ('name' in p) { const n = str(p.name, 80); if (n) e.name = n; else delete e.name; }
      if ('when' in p) { if ((WHEN_CHOICES as readonly string[]).includes(String(p.when))) e.when = String(p.when); else delete e.when; }
      if ('internal' in p) { const n = str(p.internal, 300); if (n) e.internal = n; else delete e.internal; }
      next.steps[key] = e;
      return next;
    }
    case 'custom': {
      const name = str(p.name, 80);
      if (!name) throw new Error('Nhập tên việc.');
      const id = typeof p.id === 'string' && next.custom.some((c) => c.id === p.id) ? p.id : newId();
      if (id === p.id || next.custom.length < 40) {
        const old = next.custom.find((c) => c.id === id);
        const row: CustomStep = {
          id, name, work: str(p.work ?? old?.work, 200), when: whenOf(p.when ?? old?.when, 'Tháng 1'),
          status: STATUSES.has(p.status as StepStatus) ? (p.status as StepStatus) : old?.status ?? 'todo',
          note: 'note' in p ? str(p.note, 300) : old?.note ?? '', internal: 'internal' in p ? str(p.internal, 300) : old?.internal ?? '', ...st,
        };
        next.custom = old ? next.custom.map((c) => (c.id === id ? row : c)) : [...next.custom, row];
        return next;
      }
      throw new Error('Đã đủ 40 việc thêm tay.');
    }
    case 'removeCustom':
      next.custom = next.custom.filter((c) => c.id !== p.id);
      return next;
    default:
      throw new Error('Không rõ thay đổi.');
  }
}

export interface RolloutRow {
  key: string; no: number; name: string; work: string; when: string; see: string | null;
  status: StepStatus; auto: boolean; evidence: string; note: string; markedAt: string | null; markedBy: string | null;
  custom?: boolean; internal?: string; editedAt?: string | null;
}

/** The 8 steps with the team's renames and month moves, then the team's own steps. */
export function mergeRollout(steps: RolloutRow[], ov: ReportOverrides): RolloutRow[] {
  const base = steps.map((s) => {
    const e = ov.steps[s.key];
    return e ? { ...s, name: e.name ?? s.name, when: e.when ?? s.when, internal: e.internal ?? '', editedAt: e.at || null } : s;
  });
  const extra = ov.custom.map((c, i) => ({
    key: `c-${c.id}`, no: base.length + i + 1, name: c.name, work: c.work, when: c.when, see: null, status: c.status,
    auto: false, evidence: '', note: c.note, markedAt: c.at || null, markedBy: c.by || null, custom: true, internal: c.internal, editedAt: c.at || null,
  }));
  return [...base, ...extra];
}

/** What the client link may see: no internal notes, no names of who edited. */
export function publicOverrides(ov: ReportOverrides): ReportOverrides {
  const strip = <T extends Partial<Stamp>>(x: T): T => ({ ...x, by: '' });
  const steps: Record<string, StepEdit> = {};
  for (const [k, s] of Object.entries(ov.steps)) { const { internal: _i, ...rest } = s; void _i; steps[k] = strip(rest); }
  const notes: Record<string, TextMark> = {};
  for (const [k, n] of Object.entries(ov.notes)) notes[k] = strip(n);
  return {
    headline: ov.headline ? strip(ov.headline) : null, notes, hidden: [...ov.hidden], steps,
    custom: ov.custom.map((c) => strip({ ...c, internal: '' })),
  };
}
