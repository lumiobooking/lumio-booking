/**
 * rt755 — rolling something out to every shop, and knowing it really happened.
 *
 * Two things go to each shop: the owner sends photos and videos (media), the owner takes up the programs (programs).
 * A Lumio employee calls and writes down what was said. That alone never closes a shop: only the OWNER does, on a link,
 * with a code sent to the owner's own number or email. So a report nobody can back up stays visible as exactly that.
 *
 * Everything is read from the ledger (rollout_events); nothing here stores a state. Pure: no database, no clock.
 */
import { createHash } from 'crypto';

export const ROLLOUT_TZ = 'Asia/Ho_Chi_Minh'; // the team works from Vietnam: "today" is theirs
export const TARGET_KEY = 'rollout_target';
export const TARGET_START = 8;
/** The link asks about a call for this long; after that the team calls again. */
export const ASK_DAYS = 30;
/** Waiting on the owner longer than this is shown to the boss. */
export const STALE_DAYS = 2;
/** Codes are Lumio's money: how often one shop may be sent one. */
export const CODE_GAP_MS = 45_000;
export const CODES_HOUR = 4;
export const CODES_DAY = 8;
export const NOTE_MAX = 600;

export type Step = 'none' | 'talk' | 'wait' | 'done';
export type Item = 'media' | 'programs';
export const ITEMS: readonly Item[] = ['media', 'programs'];
export const STEPS: readonly Step[] = ['none', 'talk', 'wait', 'done'];

export interface Ev {
  id: string; tenantId: string; kind: string; result?: string | null; media?: string | null; programs?: string | null;
  note?: string | null; dueOn?: string | null; refId?: string | null; data?: unknown; userId?: string | null; byName?: string | null; createdAt: Date;
}

export interface ShopRead {
  media: Step; programs: Step; all: Step;
  /** the last call that stands (an owner's "nobody called me" takes its call away) */
  last: Ev | null;
  /** the call the owner is asked to confirm, and what it asks */
  ask: Ev | null; asks: Item[];
  /** since when the shop waits on the owner */
  since: Date | null;
  opened: Date | null;
  /** the owner said nobody called; stays until a Super Admin has dealt with it */
  denied: { at: Date; contact: Ev | null } | null;
  /** what the owner wants said differently, not answered by a new call yet */
  change: { at: Date; note: string } | null;
  confirmed: Partial<Record<Item, Date>>;
}

const itemsOf = (e: Ev): Item[] => { const v = (e.data as { items?: unknown } | null)?.items; return Array.isArray(v) ? ITEMS.filter((i) => v.includes(i)) : []; };
const lower = (a: Step, b: Step): Step => STEPS[Math.min(STEPS.indexOf(a), STEPS.indexOf(b))];
/** Calls an owner has denied. */
export const voided = (events: readonly Ev[]): Set<string> => new Set(events.filter((e) => e.kind === 'denied' && e.refId).map((e) => e.refId!));

/** Where one shop stands. `events` are that shop's own, in any order. */
export function readShop(events: readonly Ev[], now = new Date()): ShopRead {
  const list = [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const gone = voided(list); const calls = list.filter((e) => e.kind === 'contact' && !gone.has(e.id)); const talks = calls.filter((e) => e.result === 'talk');
  const confirmed: ShopRead['confirmed'] = {};
  for (const e of list) if (e.kind === 'confirm') for (const i of itemsOf(e)) confirmed[i] = e.createdAt;
  const newest = talks[talks.length - 1] ?? null;
  const change = [...list].reverse().find((e) => e.kind === 'change') ?? null;
  const open = change && (!newest || change.createdAt > newest.createdAt) ? change : null;
  const saidOf = (i: Item): Ev | null => [...talks].reverse().find((e) => (i === 'media' ? e.media : e.programs)) ?? null;
  const step = (i: Item): Step => {
    if (confirmed[i]) return 'done';
    const said = saidOf(i); if (!said) return 'none';
    const yes = i === 'media' ? said.media === 'send' : said.programs === 'run';
    // not after the owner asked for other words, and not for ever
    return yes && !(change && change.createdAt > said.createdAt) && now.getTime() - said.createdAt.getTime() <= ASK_DAYS * 86_400_000 ? 'wait' : 'talk';
  };
  const media = step('media'); const programs = step('programs');
  const asks = ITEMS.filter((i) => (i === 'media' ? media : programs) === 'wait');
  const ask = asks.map((i) => saidOf(i)!).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
  const no = [...list].reverse().find((e) => e.kind === 'denied') ?? null;
  const settled = no && list.some((e) => (e.kind === 'settled' || e.kind === 'assigned') && e.createdAt > no.createdAt);
  return {
    media, programs, all: lower(media, programs), last: calls[calls.length - 1] ?? null, ask, asks,
    since: ask?.createdAt ?? null,
    opened: ask ? list.find((e) => e.kind === 'opened' && e.refId === ask.id)?.createdAt ?? null : null,
    denied: no && !settled ? { at: no.createdAt, contact: list.find((e) => e.id === no.refId) ?? null } : null,
    change: open ? { at: open.createdAt, note: String(open.note ?? '') } : null, confirmed,
  };
}

export interface DayCount { contacted: number; missed: number; confirmed: number; denied: number }
/** What one employee did between two moments: shops, not clicks. A denied call is not a shop reached. */
export function dayOf(events: readonly Ev[], userId: string, from: Date, to: Date): DayCount {
  const gone = voided(events); const inDay = (e: Ev) => e.createdAt >= from && e.createdAt < to; const byId = new Map(events.map((e) => [e.id, e]));
  const mine = events.filter((e) => e.kind === 'contact' && e.userId === userId && inDay(e));
  const talked = new Set(mine.filter((e) => e.result === 'talk' && !gone.has(e.id)).map((e) => e.tenantId));
  const tried = new Set(mine.filter((e) => e.result !== 'talk').map((e) => e.tenantId));
  const of = (kind: string) => new Set(events.filter((e) => e.kind === kind && inDay(e) && byId.get(String(e.refId))?.userId === userId).map((e) => e.tenantId)).size;
  return { contacted: talked.size, missed: [...tried].filter((t) => !talked.has(t)).length, confirmed: of('confirm'), denied: of('denied') };
}

/** The unassigned shops shared out evenly: to the shop's own team when it has one, to whoever has the fewest. */
export function spread(shops: { id: string; team: string }[], staff: { id: string; team: string; has: number }[]): Map<string, string> {
  const load = new Map(staff.map((s) => [s.id, s.has])); const out = new Map<string, string>();
  for (const s of shops) {
    const own = s.team ? staff.filter((x) => x.team === s.team) : []; const from = own.length ? own : staff; if (!from.length) break;
    const pick = [...from].sort((a, b) => load.get(a.id)! - load.get(b.id)! || a.id.localeCompare(b.id))[0];
    out.set(s.id, pick.id); load.set(pick.id, load.get(pick.id)! + 1);
  }
  return out;
}

export interface CallForm { result: 'talk' | 'noanswer' | 'later'; media: 'send' | 'help' | null; programs: 'run' | 'edit' | null; note: string; dueOn: string | null }
const one = <T extends string>(v: unknown, of: readonly T[]): T | null => (of as readonly string[]).includes(String(v)) ? (v as T) : null;
export const cleanNote = (v: unknown): string => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, NOTE_MAX);
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

/** A call as the employee wrote it down, or the sentence saying what is missing. */
export function cleanCall(raw: unknown, today: string): { form: CallForm } | { error: string } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; const result = one(o.result, ['talk', 'noanswer', 'later'] as const);
  if (!result) return { error: 'Chọn kết quả cuộc gọi.' };
  const talk = result === 'talk'; const media = talk ? one(o.media, ['send', 'help'] as const) : null; const programs = talk ? one(o.programs, ['run', 'edit'] as const) : null; const note = cleanNote(o.note);
  const dueOn = isDay(o.dueOn) ? o.dueOn : null;
  if (o.dueOn && !dueOn) return { error: 'Ngày hẹn chưa đúng.' };
  if (dueOn && dueOn < today) return { error: 'Ngày hẹn đã qua.' };
  if (talk && !media && !programs && !note) return { error: 'Ghi lại khách nói gì, hoặc chọn một trong hai phần.' };
  if (media === 'send' && !dueOn) return { error: 'Chọn ngày khách hẹn gửi hình.' };
  if (result === 'later' && !dueOn) return { error: 'Chọn ngày hẹn gọi lại.' };
  return { form: { result, media, programs, note, dueOn } };
}

export interface Pick { key: string; title: string; terms: string }
/** What the owner is reading. A yes counts only for exactly this. */
export function revOf(ask: Ev, asks: readonly Item[], picks: readonly Pick[]): string {
  return createHash('sha256').update(JSON.stringify([ask.id, asks, asks.includes('programs') ? picks.map((p) => [p.key, p.terms]) : []])).digest('hex').slice(0, 20);
}

/** One plain segment (160 letters): no accents, so it stays one. */
export const codeText = (code: string): string => `Lumio: ma xac nhan cua tiem la ${code}, dung trong 10 phut. Chi nhap khi noi dung da dung. Khong dua ma nay cho ai, ke ca nhan vien Lumio.`;

export const tail = (phone: unknown): string => String(phone ?? '').replace(/\D/g, '').slice(-9);
export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
