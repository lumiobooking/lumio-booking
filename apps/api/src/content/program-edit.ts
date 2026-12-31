/**
 * rt753 — THE OWNER CHANGES A LINE, AND BOTH SIDES AGREE BEFORE IT RUNS.
 *
 * On the plan link the owner opens a line, moves its numbers or writes what they would like, sees what it then costs,
 * and sends it. Lumio says yes, offers another level, or keeps it as it is with a reason. What was agreed takes the
 * place of the old words; a line already running is switched over by a team member. Nothing sent from a link changes
 * the shop's settings by itself, and what the owner has not seen is never called agreed.
 *
 * Kept with the program itself (settings key `client_plays`, per tenant). Pure: no database, no clock.
 */
import { cleanLevels, type BoardLevels } from './program-board';

export type EditField = Exclude<keyof BoardLevels, 'sup' | 'own'>;
export interface FieldSpec { unit: 'percent' | 'money' | 'days' | 'week' | 'people'; min: number; max: number }
/** Money in minor units: cents, or whole đồng. The same ends as cleanLevels, so a number is never moved after it was sent. */
const P = (max: number) => () => ({ unit: 'percent' as const, min: 1, max }); const D = (min: number, max: number) => () => ({ unit: 'days' as const, min, max });
const M = (us: [number, number], vn: [number, number]) => (v: boolean) => ({ unit: 'money' as const, min: (v ? vn : us)[0], max: (v ? vn : us)[1] });
const SPEC: Record<EditField, (vn: boolean) => FieldSpec> = {
  quiet: P(40), two: P(40), visit: P(40), tenth: P(50), card: P(50), days: () => ({ unit: 'week', min: 1, max: 6 }),
  away: D(30, 120), refill: D(7, 60), fix: D(3, 30), redo: D(1, 14), tries: () => ({ unit: 'people', min: 1, max: 10 }),
  back: M([100, 10_000], [10_000, 1_000_000]), pre: M([100, 5000], [5000, 200_000]), hood: M([100, 5000], [5000, 200_000]),
  gain: M([500, 5000], [10_000, 500_000]), trio: M([500, 5000], [10_000, 500_000]), soon: M([500, 5000], [10_000, 500_000]), duo: M([500, 5000], [10_000, 500_000]),
};
export const fieldSpec = (f: EditField, vn: boolean): FieldSpec => SPEC[f](vn);
/** The numbers of each line. A line that is not here is changed in words. */
export const FIELDS_OF: Record<string, EditField[]> = {
  quiet: ['quiet', 'days'], two: ['two'], visits: ['visit', 'tenth'], invite: ['back'], back: ['back', 'away'], long: ['back'], gc: ['card'], hood: ['hood'], pre: ['pre'], fix: ['fix'], refill: ['refill'],
  gain: ['gain'], trio: ['trio'], soon: ['soon'], duo: ['duo'], try1: ['tries'], redo: ['redo'],
};
/** The other lines that say the same number: they move with it. */
export const sharedWith = (key: string, set: Partial<BoardLevels>): string[] => Object.keys(FIELDS_OF).filter((k) => k !== key && FIELDS_OF[k].some((f) => set[f] !== undefined));

export type EditWords = { title?: string; sub?: string; head?: string; big?: string; rules?: string };
const WORDS: [keyof EditWords, number][] = [['title', 80], ['sub', 180], ['head', 70], ['big', 160], ['rules', 320]];
export interface LineEdit {
  /** change = its numbers or words · stop / start = a running line paused, or taken up again */
  kind: 'change' | 'stop' | 'start';
  set: Partial<BoardLevels>; want: string; by: string; at: string;
  /** new = waits for Lumio · offer = Lumio offered something else, waits for the owner · done = agreed · kept = stays as it was */
  state: 'new' | 'offer' | 'done' | 'kept';
  offer: { set: Partial<BoardLevels>; words: EditWords } | null; reply: string; repliedAt: string | null; repliedBy: string | null;
}
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, max) : '');

/** Only this line's numbers, inside their ends. */
export function cleanSet(key: string, raw: unknown, vn: boolean, trade: unknown): Partial<BoardLevels> {
  const o = obj(raw); const out: Partial<BoardLevels> = {};
  for (const f of FIELDS_OF[key] ?? []) {
    const v = o[f]; if (v === undefined || v === null || v === '') continue;
    if (f === 'days') { const d = Array.isArray(v) ? [...new Set(v.map(Number))].filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : []; if (d.length && d.length < 7) out.days = cleanLevels({ days: d }, vn, trade).days; continue; }
    const s = fieldSpec(f, vn); const n = Math.round(Number(v)); if (Number.isFinite(n)) (out as Record<string, unknown>)[f] = Math.min(s.max, Math.max(s.min, n));
  }
  return out;
}
export function cleanWords(raw: unknown): EditWords { const o = obj(raw); const out: EditWords = {}; for (const [k, max] of WORDS) { const s = str(o[k], max); if (s) out[k] = s; } return out; }
/** What of `set` really differs from what is there now. */
export function moved(set: Partial<BoardLevels>, lv: BoardLevels): Partial<BoardLevels> {
  return Object.fromEntries(Object.entries(set).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(lv[k as EditField]))) as Partial<BoardLevels>;
}
export function cleanEdits(raw: unknown, keys: readonly string[], vn: boolean, trade: unknown): Record<string, LineEdit> {
  const out: Record<string, LineEdit> = {};
  for (const [k, v] of Object.entries(obj(raw))) {
    const o = obj(v); const at = str(o.at, 40); if (!keys.includes(k) || !at) continue;
    const of = obj(o.offer); const state = ['new', 'offer', 'done', 'kept'].includes(String(o.state)) ? (o.state as LineEdit['state']) : 'new';
    const offer = o.offer ? { set: cleanSet(k, of.set, vn, trade), words: cleanWords(of.words) } : null;
    out[k] = { kind: o.kind === 'stop' || o.kind === 'start' ? o.kind : 'change', set: cleanSet(k, o.set, vn, trade), want: str(o.want, 300), by: str(o.by, 60), at, state: state === 'offer' && !offer ? 'new' : state, offer, reply: str(o.reply, 300), repliedAt: str(o.repliedAt, 40) || null, repliedBy: str(o.repliedBy, 80) || null };
  }
  return out;
}
/** Still open: somebody has to say something. */
export const openEdit = (e: LineEdit | null | undefined): boolean => e?.state === 'new' || e?.state === 'offer';
/** A settled one is told to the owner for two weeks, then it is just how the line is. */
export const shownEdit = (e: LineEdit | null | undefined, now: number): boolean => !!e && (openEdit(e) || now - Date.parse(e.repliedAt ?? e.at) < 14 * 86_400_000);
