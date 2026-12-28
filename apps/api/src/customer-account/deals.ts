/**
 * rt725 — "ƯU ĐÃI" in the client's own account: how many visits they have made,
 * what the next reward is, and what the salon is running that day.
 *
 * Read from the very settings the booking applies (settings.constants
 * visitRulesOf, promo windows), so nothing is shown here that the desk would
 * not give. Pure: the service counts the visits the way a booking counts them.
 */
import { inPromoWindow, type PromoWindow } from '../settings/promo-window';
import { visitRulesOf } from '../settings/settings.constants';
import type { Two } from '../settings/trade-kit';

type Win<T> = (T & PromoWindow & { enabled?: boolean; appliesTo?: string }) | null | undefined;
/** What a neighbour of the salon gets, and whether this client is one. `ask`: how they join. */
export interface NeighborDeal { member: boolean; ask: 'zip' | 'tick'; welcome: number; worthCents: number; double: boolean; fixDays: number; first: boolean; /** the repair in the words of a trade other than nails */ fixWords?: Two }
export interface DealsInput {
  today: string;
  /** visits already made here, counted as a booking counts them */
  made: number;
  visits: Win<{ percent?: number; rules?: { visit?: number; percent?: number }[]; gift?: string }>;
  weekday: Win<{ rules?: { day: number; categoryId: string | null; percent: number }[] }>;
  group: Win<{ tiers?: { minSize: number; percent: number }[] }>;
  /** the dated promotion running today (promo-run) */
  promo: { kind: 'gift' | 'percent' | 'card'; gift: string; percent: number; categoryName: string | null; endDate: string } | null;
  birthday: string | null;
  /** rt728 */
  neighbor?: NeighborDeal | null;
  /** rt727: a nail fixed free (`until` for a client just in), points for booking ahead (`by`) */
  fix?: { days: number; until: string | null; words?: Two } | null; ahead?: { points: number; worthCents: number; by: string | null } | null;
  /** rt729: what is left of "tặng lại", and a first set put right free (`until` only after that first visit) */
  gain?: { cents: number; left: number; min: number; until: string } | null; redo?: { days: number; until: string | null; words?: Two } | null;
}
export type Deal =
  | { kind: 'first'; gift: string }
  | { kind: 'event'; gift: string; what: string | null; until: string }
  | { kind: 'eventCard'; percent: number; until: string }
  | { kind: 'weekday'; days: number[]; percent: number; online: boolean }
  | { kind: 'group'; tiers: { minSize: number; percent: number }[] }
  | { kind: 'birthday'; gift: string }
  | { kind: 'fix'; days: number; until: string | null; words?: Two }
  | { kind: 'ahead'; points: number; worthCents: number; by: string | null }
  | { kind: 'gain'; cents: number; left: number; min: number; until: string }
  | { kind: 'redo'; days: number; until: string | null; words?: Two };
export interface Deals { visits: { made: number; tiers: { visit: number; percent: number }[]; next: { visit: number; percent: number; left: number } | null } | null; neighbor?: NeighborDeal | null; now: Deal[] }

export function dealsFor(x: DealsInput): Deals {
  const live = <T,>(w: Win<T>): w is T & PromoWindow & { enabled?: boolean; appliesTo?: string } => !!w && w.enabled === true && inPromoWindow(w, x.today);
  const now: Deal[] = []; let visits: Deals['visits'] = null;
  if (live(x.visits)) {
    const tiers = visitRulesOf(x.visits).filter((r) => r.visit >= 1 && r.percent > 0).sort((a, b) => a.visit - b.visit);
    const next = tiers.find((r) => r.visit > x.made) ?? null;
    if (tiers.length) visits = { made: x.made, tiers, next: next ? { ...next, left: next.visit - x.made - 1 } : null };
    const gift = String(x.visits.gift ?? '').trim();
    if (gift && x.made === 0) now.push({ kind: 'first', gift });
  }
  if (x.gain) now.push({ kind: 'gain', ...x.gain });
  if (x.redo) now.push({ kind: 'redo', ...x.redo });
  if (x.ahead) now.push({ kind: 'ahead', ...x.ahead });
  if (x.fix) now.push({ kind: 'fix', ...x.fix });
  if (x.promo?.kind === 'gift' && x.promo.gift) now.push({ kind: 'event', gift: x.promo.gift, what: x.promo.categoryName, until: x.promo.endDate });
  if (x.promo?.kind === 'card') now.push({ kind: 'eventCard', percent: x.promo.percent, until: x.promo.endDate });
  if (live(x.weekday)) {
    // one line for each percent, whole-menu rules only: a rule for one category is read on the booking page, beside its services
    const by = new Map<number, number[]>();
    for (const r of x.weekday.rules ?? []) if (!r.categoryId && r.percent > 0) by.set(r.percent, [...(by.get(r.percent) ?? []), r.day]);
    for (const [percent, days] of by) now.push({ kind: 'weekday', percent, days: [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), online: x.weekday.appliesTo === 'online' });
  }
  if (live(x.group) && x.group.tiers?.length) now.push({ kind: 'group', tiers: [...x.group.tiers].sort((a, b) => a.minSize - b.minSize) });
  if (x.birthday?.trim()) now.push({ kind: 'birthday', gift: x.birthday.trim() });
  return { visits, now, ...(x.neighbor ? { neighbor: x.neighbor } : {}) };
}
