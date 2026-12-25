/**
 * rt670 — "TIỆM ĐÃ GỬI GÌ": what came into a shop's library lately, by day.
 *
 * The library page said what each box holds and what the plan lacks, but not the plain thing a team member is asked
 * every morning: did the shop send anything, when, how many, and how many of those can be used. Counted from the
 * library's own rows (every file is a row, however it arrived), by the SHOP's own day. Pure.
 */
import { dayKeyTz } from '../common/salon-time';

export interface ReceivedRow { createdAt: Date | string; mediaType?: string | null; status?: string | null }
export interface ReceivedDay { day: string; photos: number; clips: number; usable: number; held: number; reading: number }
export interface Received { windowDays: number; last: ReceivedDay | null; days: ReceivedDay[]; total: Omit<ReceivedDay, 'day'> }

export const RECEIVED_DAYS = 14;

export function receivedByDay(rows: ReceivedRow[], tz: string, now: Date, windowDays = RECEIVED_DAYS): Received {
  const from = now.getTime() - windowDays * 86400000;
  const by = new Map<string, ReceivedDay>();
  for (const r of rows) {
    const at = r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt);
    const t = at.getTime();
    if (!Number.isFinite(t) || t < from || t > now.getTime()) continue;
    const day = dayKeyTz(at, tz);
    const d = by.get(day) ?? { day, photos: 0, clips: 0, usable: 0, held: 0, reading: 0 };
    if (r.mediaType === 'video') d.clips += 1; else d.photos += 1;
    // ready = in a box, may be picked; used = already on a post (it WAS usable); rejected = held or thrown out; new = still being read
    if (r.status === 'ready' || r.status === 'used') d.usable += 1;
    else if (r.status === 'rejected') d.held += 1;
    else d.reading += 1;
    by.set(day, d);
  }
  const days = [...by.values()].sort((a, b) => b.day.localeCompare(a.day));
  const total = days.reduce((s, d) => ({ photos: s.photos + d.photos, clips: s.clips + d.clips, usable: s.usable + d.usable, held: s.held + d.held, reading: s.reading + d.reading }), { photos: 0, clips: 0, usable: 0, held: 0, reading: 0 });
  return { windowDays, last: days[0] ?? null, days: days.slice(0, 7), total };
}
