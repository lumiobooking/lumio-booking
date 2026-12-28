/**
 * rt727 — WHY SOMEBODY NEARBY STAYS WITH THIS SALON: a broken nail is fixed
 * free for some days after the visit, booking the next visit early earns
 * points, and a freed time goes to the people already waiting for one.
 * One setting per salon, all of it off until the salon says yes. Pure.
 */
import { isBeauty, kitOf, type BeautyKey } from './trade-kit';

export const NEARBY_PERKS_KEY = 'nearby_perks';
export interface NearbyPerks {
  /**
   * rt728: "khách hàng xóm" — people who live or work in these postal codes join once. No codes = one tick
   * (Vietnam). `welcome`: points after the first visit since joining; `double`: twice the points on every bill.
   */
  hood: { enabled: boolean; zips: string[]; welcome: number; double: boolean };
  /** one nail, free, for `days` after a completed visit; `only`: for neighbours */
  fix: { enabled: boolean; days: number; only: boolean; /** rt732: whose small repair it is: a nail, the bangs, a few lashes (trade-kit) */ trade: BeautyKey };
  /** the next visit booked before leaving, or within PREBOOK_HOURS: `points`, credited once that visit is done */
  prebook: { enabled: boolean; points: number };
  /** a cancelled time is offered to the waiting list by itself */
  wait: { enabled: boolean };
}
export const PREBOOK_HOURS = 48;
/** The client is told a day, not an hour: the whole of that day counts. */
const GRACE_HOURS = 24;
/** The visit booked ahead is a next visit, not a second service on the same trip. */
export const PREBOOK_MIN_GAP_DAYS = 3;
const H = 3_600_000;

/** What a person types for an area code, as one shape: "77002-1234" → "77002", "k1a 0b1" → "K1A0B1". */
export const zipKey = (v: unknown): string => { const x = String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^\d{9}$/.test(x) ? x.slice(0, 5) : x.slice(0, 8); };
/** Canada: the first three characters are the area. Elsewhere the whole code. */
export function sameArea(a: unknown, b: unknown): boolean {
  const x = zipKey(a); const y = zipKey(b); if (x.length < 3 || y.length < 3) return false;
  return /^[A-Z]\d[A-Z]/.test(x) && /^[A-Z]\d[A-Z]/.test(y) ? x.slice(0, 3) === y.slice(0, 3) : x === y;
}
export function cleanZips(v: unknown): string[] {
  const xs = (Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/)).map((x) => zipKey(String(x))).filter((x) => /^(\d{4,5}|[A-Z]\d[A-Z](\d[A-Z]\d)?)$/.test(x));
  return [...new Set(xs)].slice(0, 30);
}

export function cleanPerks(raw: unknown): NearbyPerks {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const n = (v: unknown, lo: number, hi: number, or: number) => { const x = Math.round(Number(v)); return v !== null && v !== undefined && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or; };
  const hood = o.hood?.enabled === true; const trade = isBeauty(o.fix?.trade) ? (o.fix.trade as BeautyKey) : 'NAIL';
  return {
    hood: { enabled: hood, zips: cleanZips(o.hood?.zips), welcome: n(o.hood?.welcome, 0, 100_000, 0), double: hood && o.hood?.double === true },
    // for neighbours only, and nobody can be one: not offered at all
    fix: { enabled: o.fix?.enabled === true && (o.fix?.only !== true || hood) && !!kitOf(trade).fix, days: n(o.fix?.days, 3, 30, 14), only: o.fix?.only === true, trade },
    prebook: { enabled: o.prebook?.enabled === true && n(o.prebook?.points, 0, 100_000, 0) > 0, points: n(o.prebook?.points, 0, 100_000, 0) },
    wait: { enabled: o.wait?.enabled === true },
  };
}
/** Was this visit booked early: during the one before it, or within PREBOOK_HOURS of its end? */
export function bookedAhead(next: { createdAt: Date; startTime: Date }, prev: { startTime: Date; endTime: Date } | null): boolean {
  if (!prev) return false;
  const made = next.createdAt.getTime();
  return made >= prev.startTime.getTime() && made <= prev.endTime.getTime() + (PREBOOK_HOURS + GRACE_HOURS) * H && next.startTime.getTime() - prev.startTime.getTime() >= PREBOOK_MIN_GAP_DAYS * 24 * H;
}
/** How long each promise still holds after a visit; null = over, or not given here. */
export function perksAfter(p: NearbyPerks, visitEnd: Date | null, now: Date): { fixUntil: Date | null; bookBy: Date | null } {
  if (!visitEnd) return { fixUntil: null, bookBy: null };
  const fix = new Date(visitEnd.getTime() + p.fix.days * 24 * H); const by = new Date(visitEnd.getTime() + PREBOOK_HOURS * H);
  return { fixUntil: p.fix.enabled && fix > now ? fix : null, bookBy: p.prebook.enabled && by.getTime() > now.getTime() + H ? by : null };
}
