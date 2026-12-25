/**
 * THE PLAN SHEET — one slot per day, filled by the team before anything is posted.
 *
 * WHERE THIS COMES FROM
 *
 * The agency planned every client in a Google Sheet: a week per band, a day
 * per column, and the same six rows under every day — Pillar, Topic, Detail,
 * Link pic, Air (which networks), Format. Staff filled the sheet first and
 * only then made posts out of it. That order is the point: a month is
 * planned as a whole, in one glance, and each cell becomes a post later.
 *
 * This is that sheet, kept per salon and per month. One entry per calendar
 * day (a salon rarely posts twice in a day; when it does, the second post is
 * scheduled straight from the composer). An entry carries the six columns
 * and, once it has been turned into a scheduled post, the post's id — so
 * the sheet shows "scheduled" where the sheet used to show nothing.
 *
 * STORAGE
 *
 * A Setting row per month, `content_plan_sheet:YYYY-MM`, holding a map of
 * day → entry — the month-brief pattern, no migration. Saves are per day and
 * per field: the client sends only what changed, the server merges it into
 * the stored entry. Two people editing two days of the same month at once
 * can, in theory, cross; the window is one read-modify-write and the cost
 * is one field, which is why this is acceptable and a table would not buy
 * enough to be worth a migration on a live database.
 */

/**
 * rt624 — ONE PLANNER. A month laid out on the route's fixed topics is the
 * plan; "Tự động đăng bài" used to schedule posts of its own beside it (its
 * own weekdays, no topic), and the calendar filled with posts that belonged to
 * no topic (Lumio Salon, Dec 2026: 10 of 14). The owner's ruling (24/12/2026):
 * a shop that has a route gets posts only from the plan, and the team approves
 * them. This says whether a shop's sheets carry a route — a day still holding
 * the brief the route writes ("Chủ đề: … · Mục tiêu: …"). Pure.
 */
export function followsRoute(sheets: readonly unknown[]): boolean {
  for (const sheet of sheets) {
    if (!sheet || typeof sheet !== 'object') continue;
    for (const e of Object.values(sheet as Record<string, unknown>)) {
      if (e && typeof e === 'object' && /^Chủ đề: .+ · Mục tiêu: /.test(String((e as { detail?: unknown }).detail ?? ''))) return true;
    }
  }
  return false;
}

export const PLAN_SHEET_KEY = 'content_plan_sheet';

/**
 * rt644: how many of the plan's days from `today` through the next `days` have no post yet — the days that will each
 * need a picture or a clip from the shop's library. Pure.
 */
export function daysWaiting(sheets: readonly unknown[], today: string, days = 21): number {
  const end = new Date(`${today}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + days); const last = end.toISOString().slice(0, 10);
  let n = 0;
  for (const sheet of sheets) {
    if (!sheet || typeof sheet !== 'object') continue;
    for (const [day, e] of Object.entries(sheet as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today || day > last || !e || typeof e !== 'object') continue;
      const x = e as { topic?: unknown; postId?: unknown };
      if (String(x.topic ?? '').trim() && !x.postId) n += 1;
    }
  }
  return n;
}

/** What the post is FOR. The sheet's dropdown, plus two the agency uses in practice. */
export const PILLARS = ['inspiration', 'promotion', 'feedback', 'cta', 'education', 'behind'] as const;
export type Pillar = typeof PILLARS[number];

/** The shape of the asset the designer makes. */
export const FORMATS = ['poster', 'album', 'video', 'story'] as const;
export type Format = typeof FORMATS[number];

/** Where it airs. Same ids as the publishing channels, so an entry maps onto a post 1:1. */
export const AIR = ['facebook', 'instagram', 'tiktok', 'google'] as const;
export type Air = typeof AIR[number];

export interface PlanEntry {
  /** "YYYY-MM-DD", salon-local. */
  day: string;
  /** A built-in pillar id or one this salon added (see ./plan-tags). */
  pillar: string;
  /** The headline the team writes first — "Jelly French Is Having a Moment". */
  topic: string;
  /** The caption body, ready to paste. */
  detail: string;
  /** A link to the picture / clip / Drive folder — a pointer, not an upload. */
  mediaUrl: string;
  air: Air[];
  /** A built-in format id or one this salon added (see ./plan-tags). */
  format: string;
  /** The scheduled post this entry became, once it did. */
  postId: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  /**
   * What the salon said about this day's IDEA through its plan link
   * (13/11/2026): approved, or "change this" with a note. Absent = nobody has
   * answered yet. Written only by the link (setClientDecision); the team
   * cannot set it, and it clears itself when the team changes what was
   * approved — an approval is for the words the client read.
   */
  client?: ClientDecision | null;
}

export interface ClientDecision {
  state: 'approved' | 'change';
  /** The name the person typed on the link — a label, not an identity. */
  by: string;
  at: string;
  /** What to change, in the client's words. Only with state 'change'. */
  note: string;
}

export const CLIENT_NOTE_MAX = 1000;

function cleanDecision(raw: unknown): ClientDecision | null {
  const o = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null;
  if (!o || (o.state !== 'approved' && o.state !== 'change')) return null;
  return {
    state: o.state,
    by: str(o.by, 60) || 'Tiệm',
    at: typeof o.at === 'string' ? o.at : '',
    note: o.state === 'change' ? str(o.note, CLIENT_NOTE_MAX) : '',
  };
}

export type PlanSheet = Record<string, PlanEntry>;

export const ENTRY_LIMITS = { topic: 200, detail: 3000, mediaUrl: 800 } as const;

export function isDayKey(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
}

export function emptyEntry(day: string): PlanEntry {
  return { day, pillar: '', topic: '', detail: '', mediaUrl: '', air: [], format: '', postId: null, updatedAt: null, updatedBy: null };
}

const str = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
/**
 * A pillar or format id. Built-in ids pass as before; a salon's own ones are
 * minted by ./plan-tags as "c-" + a short random slug. Anything else — a
 * label typed where an id belongs, a script — reads as empty, the same way an
 * unknown built-in id always has.
 */
const tagId = (v: unknown, builtIn: readonly string[]): string =>
  typeof v === 'string' && (builtIn.includes(v) || /^c-[a-z0-9]{4,24}$/.test(v)) ? v : '';

/** A stored or submitted entry, validated. Never throws; junk reads as empty. */
export function cleanEntry(raw: unknown, day: string): PlanEntry {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const airRaw = Array.isArray(o.air) ? o.air : [];
  const air = Array.from(new Set(airRaw.filter((a): a is Air => typeof a === 'string' && (AIR as readonly string[]).includes(a))));
  return {
    day,
    pillar: tagId(o.pillar, PILLARS),
    topic: str(o.topic, ENTRY_LIMITS.topic),
    detail: str(o.detail, ENTRY_LIMITS.detail),
    mediaUrl: str(o.mediaUrl, ENTRY_LIMITS.mediaUrl),
    air,
    format: tagId(o.format, FORMATS),
    postId: typeof o.postId === 'string' && o.postId ? o.postId.slice(0, 64) : null,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null,
    updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy : null,
    ...(cleanDecision(o.client) ? { client: cleanDecision(o.client) } : {}),
  };
}

/** True when somebody has typed something — an empty slot is not stored. */
export function entryHasContent(e: PlanEntry): boolean {
  return Boolean(e.pillar || e.topic || e.detail || e.mediaUrl || e.air.length || e.format || e.postId);
}

/** The fields a client may send. Anything else in the body is ignored. */
export const PATCHABLE = ['pillar', 'topic', 'detail', 'mediaUrl', 'air', 'format', 'postId'] as const;

/**
 * Merge what one person changed into what is stored. Only the keys PRESENT
 * in the patch move — a phone that saves the topic must not blank the
 * detail somebody else finished a minute ago. `postId: null` is a real
 * value (the post was deleted; unlink it), so presence is tested with `in`.
 */
export function mergeEntry(current: PlanEntry | null, patch: unknown, day: string, who: string, now: Date): PlanEntry {
  const base = current ?? emptyEntry(day);
  const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...base };
  for (const k of PATCHABLE) if (k in p) next[k] = p[k];
  const merged = cleanEntry(next, day);
  // The client approved (or commented on) the idea AS THEY READ IT. If the
  // team changes any of what they read, the answer no longer covers it and
  // the day goes back to waiting. Linking a post or pasting a media link is
  // not a change to the idea.
  if (merged.client && IDEA_FIELDS.some((k) => JSON.stringify(merged[k]) !== JSON.stringify(base[k]))) delete merged.client;
  return { ...merged, updatedAt: now.toISOString(), updatedBy: who };
}

/** The parts of a slot the client reads and answers for. */
export const IDEA_FIELDS = ['pillar', 'topic', 'detail', 'air', 'format'] as const;

/** A day is put to the client once it says what the post is about. */
export function ideaReady(e: PlanEntry | null | undefined): boolean {
  return Boolean(e && (e.topic || e.detail));
}

/**
 * Where a day's idea stands, in the client's words:
 *   wait     — written, nobody at the salon has answered
 *   held     — the salon asked for a change; the team is on it
 *   making   — approved (or already turned into a post that is not ready to
 *              show yet): the team is producing it
 * A day whose post the client can already see is not an idea any more; the
 * caller leaves it to the post list.
 */
export function ideaStatusOf(e: PlanEntry): 'wait' | 'held' | 'making' {
  if (e.client?.state === 'change') return 'held';
  if (e.client?.state === 'approved' || e.postId) return 'making';
  return 'wait';
}

/** The client's answer, stamped onto the day. Does not touch updatedAt/By — the team did not edit. */
export function setClientDecision(e: PlanEntry, state: 'approved' | 'change', by: string, note: string, now: Date): PlanEntry {
  return { ...e, client: { state, by: str(by, 60) || 'Tiệm', at: now.toISOString(), note: state === 'change' ? str(note, CLIENT_NOTE_MAX) : '' } };
}

/**
 * Move one day's slot to another day. If the other day already holds a
 * slot, the two trade places — dragging onto a planned day must never
 * swallow what was there. Each moved slot takes its new day and the mover's
 * by-line; everything else (words, chips, the linked post) travels as is.
 * Returns what each day holds afterwards; null means that day is now empty.
 */
export function swapEntries(
  atFrom: PlanEntry | null, atTo: PlanEntry | null, from: string, to: string, who: string, now: Date,
): { from: PlanEntry | null; to: PlanEntry | null } {
  const land = (e: PlanEntry | null, day: string): PlanEntry | null =>
    e && entryHasContent(e) ? { ...cleanEntry(e, day), updatedAt: now.toISOString(), updatedBy: who } : null;
  return { from: land(atTo, from), to: land(atFrom, to) };
}

/** A stored month, validated, with empty and misfiled entries dropped. */
export function cleanSheet(raw: unknown, month: string): PlanSheet {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: PlanSheet = {};
  for (const [day, v] of Object.entries(o)) {
    if (!isDayKey(day) || !day.startsWith(month)) continue;
    const e = cleanEntry(v, day);
    if (entryHasContent(e)) out[day] = e;
  }
  return out;
}

/** "YYYY-MM" for a day key. */
export const monthOfDay = (day: string) => day.slice(0, 7);

/**
 * "YYYY-MM" n months away, over the year boundary — December + 1 is next
 * January, not month 13. Every place that steps a month uses this one
 * function, so the turn of the year is written once and tested once.
 */
export function shiftMonthKey(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = (y * 12 + (m - 1)) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** The month keys a run of days touches, in order — two at a month edge, one otherwise. */
export function monthsCovering(from: string, days: number): string[] {
  const [y, m, d] = from.split('-').map(Number);
  const first = monthOfDay(from);
  const lastDate = new Date(Date.UTC(y, m - 1, d + Math.max(0, days - 1)));
  const last = lastDate.toISOString().slice(0, 7);
  if (last === first) return [first];
  const out = [first];
  let [cy, cm] = first.split('-').map(Number);
  while (`${cy}-${String(cm).padStart(2, '0')}` !== last && out.length < 4) {
    cm += 1; if (cm > 12) { cm = 1; cy += 1; }
    out.push(`${cy}-${String(cm).padStart(2, '0')}`);
  }
  return out;
}

/** Keep only the days of a window; the client asked for 35 days, not a month. */
export function windowOf(sheet: PlanSheet, from: string, days: number): PlanSheet {
  const [y, m, d] = from.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d);
  const end = start + days * 86_400_000;
  const out: PlanSheet = {};
  for (const [day, e] of Object.entries(sheet)) {
    const [yy, mm, dd] = day.split('-').map(Number);
    const t = Date.UTC(yy, mm - 1, dd);
    if (t >= start && t < end) out[day] = e;
  }
  return out;
}

/**
 * What the SHOP sees of a slot — rebuilt field by field, the client-view
 * rule. The topic, the caption, the pillar, the networks, the format and
 * the post it became: what the shop is going to be asked to approve. Not
 * the media link (a folder in the agency's Drive) and not who typed it.
 */
export function entryForShop(e: PlanEntry): {
  day: string; pillar: string; topic: string; detail: string; air: Air[]; format: string; postId: string | null; updatedAt: string | null; client: ClientDecision | null;
} {
  return { day: e.day, pillar: e.pillar, topic: e.topic, detail: e.detail, air: e.air, format: e.format, postId: e.postId, updatedAt: e.updatedAt, client: e.client ?? null };
}

/** "YYYY-MM-DD" + n days in plain calendar arithmetic. */
function shift(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The calendar grid of one month: from the Monday on or before the 1st to
 * the Sunday on or after the last day — whole weeks, so the sheet is a
 * proper month calendar (the shop reads "September", not "the 35 days
 * from this Monday"). 28, 35 or 42 days.
 */
export function monthGrid(month: string): { from: string; days: number; first: string; last: string } {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const lastDate = new Date(Date.UTC(y, m, 0));
  const last = lastDate.toISOString().slice(0, 10);
  const mondayIdx = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = shift(first, -mondayIdx);
  const sundayGap = (7 - ((lastDate.getUTCDay() + 6) % 7) - 1) % 7;
  const to = shift(last, sundayGap);
  const utc = (k: string) => { const [yy, mm, dd] = k.split('-').map(Number); return Date.UTC(yy, mm - 1, dd); };
  const days = Math.round((utc(to) - utc(from)) / 86_400_000) + 1;
  return { from, days, first, last };
}
