/**
 * HIỂN THỊ GIỜ THÔNG MINH — which free times the public booking page shows.
 *
 * A quiet salon's page used to offer every start time of the day, all free:
 * a customer reads "nobody books here" (Dec 2026, owners with few bookings).
 * With the rule on, the page offers a handful of REAL free times instead:
 *   - the earliest free time is always among them (the customer who wants
 *     "as soon as possible" still gets it);
 *   - each part of the day that has free time keeps at least one;
 *   - the rest are the free times right next to a time already taken, so
 *     visits sit back to back and the technicians are not left with holes.
 *
 * A busy day is never trimmed:
 *   - 'auto'   — trimmed only while the day is less than half taken
 *                (BUSY_SHARE); a busy salon keeps its full list.
 *   - 'always' — trimmed whenever there are more free times than the limit.
 * Either way, a day with no more free times than the limit shows them all,
 * and the time the customer already picked is never hidden.
 *
 * The page looks exactly the same — same buttons, same layout — only fewer of
 * them. Nothing is invented: every time shown is a time the page already
 * judged free. Hidden times stay bookable by the front desk, by phone and
 * through Google (the availability feed is not touched by this rule).
 *
 * Pure: the page passes the day's grid with each time's free/taken flag.
 */

export type SmartSlotsMode = 'off' | 'auto' | 'always';

export const SMART_DEFAULT_PER_DAY = 6;
export const SMART_MIN_PER_DAY = 3;
export const SMART_MAX_PER_DAY = 12;
/** 'auto' stops trimming once this share of the day's times is taken. */
export const BUSY_SHARE = 0.5;

/** rt274: unset = 'auto' (the API default); only an explicit 'off' turns it off. */
export function smartMode(v: unknown): SmartSlotsMode {
  return v === 'off' || v === 'always' ? v : 'auto';
}

export function smartPerDay(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return SMART_DEFAULT_PER_DAY;
  return Math.min(SMART_MAX_PER_DAY, Math.max(SMART_MIN_PER_DAY, n));
}

export interface GridTime {
  /** Minutes from midnight, salon wall time. */
  minutes: number;
  free: boolean;
}

/** Morning < 12:00 ≤ afternoon < 17:00 ≤ evening — the same split the page draws. */
function part(minutes: number): 0 | 1 | 2 {
  const h = Math.floor(minutes / 60);
  return h < 12 ? 0 : h < 17 ? 1 : 2;
}

/**
 * The indexes (into `grid`) of the times to draw. Taken times are always
 * kept (the page draws them crossed out, as before); free times are trimmed.
 *
 * @param picked minutes of the time the customer already chose, if any
 */
export function smartVisible(grid: GridTime[], modeIn: unknown, perDayIn: unknown, picked?: number | null): Set<number> {
  const all = new Set(grid.map((_, i) => i));
  const mode = smartMode(modeIn);
  if (mode === 'off' || grid.length === 0) return all;
  const perDay = smartPerDay(perDayIn);

  const freeIdx = grid.map((g, i) => (g.free ? i : -1)).filter((i) => i >= 0);
  if (freeIdx.length <= perDay) return all;
  const takenShare = (grid.length - freeIdx.length) / grid.length;
  if (mode === 'auto' && takenShare >= BUSY_SHARE) return all;

  // How far (in grid steps) each free time is from the nearest taken one.
  const takenIdx = grid.map((g, i) => (g.free ? -1 : i)).filter((i) => i >= 0);
  const dist = (i: number) => (takenIdx.length ? Math.min(...takenIdx.map((t) => Math.abs(t - i))) : Infinity);

  const chosen = new Set<number>();
  const add = (i: number) => { if (chosen.size < perDay || chosen.has(i)) chosen.add(i); };

  // 1. The earliest free time.
  add(freeIdx[0]);
  // 2. One per part of the day, the one closest to a taken time (else its earliest).
  for (const p of [0, 1, 2] as const) {
    const inPart = freeIdx.filter((i) => part(grid[i].minutes) === p);
    if (!inPart.length || inPart.some((i) => chosen.has(i))) continue;
    const best = [...inPart].sort((a, b) => dist(a) - dist(b) || a - b)[0];
    add(best);
  }
  // 3. The rest: next to taken times first; on an empty day, spread evenly.
  const rest = freeIdx.filter((i) => !chosen.has(i));
  if (takenIdx.length) {
    rest.sort((a, b) => dist(a) - dist(b) || a - b);
    for (const i of rest) { if (chosen.size >= perDay) break; add(i); }
  } else {
    while (chosen.size < perDay) {
      // The free time farthest from everything already chosen.
      let best = -1, bestGap = -1;
      for (const i of rest) {
        if (chosen.has(i)) continue;
        const gap = Math.min(...[...chosen].map((c) => Math.abs(c - i)));
        if (gap > bestGap) { best = i; bestGap = gap; }
      }
      if (best < 0) break;
      chosen.add(best);
    }
  }

  const out = new Set<number>(takenIdx);
  for (const i of chosen) out.add(i);
  if (picked != null) {
    const p = grid.findIndex((g) => g.minutes === picked);
    if (p >= 0) out.add(p);
  }
  return out;
}
