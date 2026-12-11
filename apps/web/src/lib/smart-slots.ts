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
  /**
   * rt279: free, and right before or after a real booking of a technician
   * who would do it. With "any technician" a time is rarely TAKEN (someone
   * is always free), so the taken flags alone could not see the bookings —
   * every day looked empty and the pick was random. This is what lets the
   * page put visits back to back.
   */
  near?: boolean;
}

/** Morning < 12:00 ≤ afternoon < 17:00 ≤ evening — the same split the page draws. */
function part(minutes: number): 0 | 1 | 2 {
  const h = Math.floor(minutes / 60);
  return h < 12 ? 0 : h < 17 ? 1 : 2;
}

/** A small repeatable random stream from a text seed (FNV-1a → mulberry32). */
function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The indexes (into `grid`) of the times to draw. Taken times are always
 * kept (the page draws them crossed out, as before); free times are trimmed.
 *
 * rt277: every quiet day used to show the SAME six times (Lux, Dec 2026:
 * 9:30, 10:30, 12:00, 1:00, 2:30, 5:00 on every date) — a customer reads
 * "the salon only works those hours". With `seed` (the salon + the date) each
 * day gets its own set and its own count (perDay, or one or two fewer), the
 * same set every time that day is opened, so a refresh does not reshuffle.
 *
 * @param picked minutes of the time the customer already chose, if any
 * @param seed   salon + date, e.g. "lux-nail-spa|2026-12-05"
 */
export function smartVisible(grid: GridTime[], modeIn: unknown, perDayIn: unknown, picked?: number | null, seed?: string): Set<number> {
  const all = new Set(grid.map((_, i) => i));
  const mode = smartMode(modeIn);
  if (mode === 'off' || grid.length === 0) return all;
  const perDay = smartPerDay(perDayIn);

  const freeIdx = grid.map((g, i) => (g.free ? i : -1)).filter((i) => i >= 0);
  if (freeIdx.length <= perDay) return all;
  const takenShare = (grid.length - freeIdx.length) / grid.length;
  if (mode === 'auto' && takenShare >= BUSY_SHARE) return all;

  const rand = seed ? rng(seed) : () => 0;
  // Each day its own count: perDay, perDay-1 or perDay-2 (never under the minimum).
  const target = seed ? Math.max(SMART_MIN_PER_DAY, perDay - Math.floor(rand() * 3)) : perDay;
  // A fixed random rank per free time — the tie-break that makes days differ.
  const rank = new Map(freeIdx.map((i) => [i, rand()]));

  // How far (in grid steps) each free time is from the nearest taken one.
  const takenIdx = grid.map((g, i) => (g.free ? -1 : i)).filter((i) => i >= 0);
  // Anchors: times taken outright, and free times that sit against a booking.
  const nearIdx = grid.map((g, i) => (g.free && g.near ? i : -1)).filter((i) => i >= 0);
  const anchors = [...takenIdx, ...nearIdx];
  const quiet = anchors.length === 0;
  const dist = (i: number) => (anchors.length ? Math.min(...anchors.map((t) => Math.abs(t - i))) : 0);
  const byNear = (a: number, b: number) => dist(a) - dist(b) || (rank.get(a)! - rank.get(b)!) || a - b;

  const chosen = new Set<number>();
  const add = (i: number) => { if (chosen.size < target || chosen.has(i)) chosen.add(i); };
  // Two chosen times side by side (10:00 and 10:30) look staged on an empty day.
  const apart = (i: number) => [...chosen].every((c) => Math.abs(c - i) >= 2);

  // 1. The earliest free time — always on a day with bookings (it sits next to
  //    them or is the soonest), most days on an empty one.
  if (!quiet || !seed || rand() < 0.6) add(freeIdx[0]);
  // 2. One per part of the day: next to a taken time; on an empty day, any.
  for (const p of [0, 1, 2] as const) {
    const inPart = freeIdx.filter((i) => part(grid[i].minutes) === p);
    if (!inPart.length || inPart.some((i) => chosen.has(i))) continue;
    const pool = quiet ? inPart.filter(apart) : inPart;
    const best = [...(pool.length ? pool : inPart)].sort(byNear)[0];
    add(best);
  }
  // 3. The rest.
  //    rt400: each part of the day gets its SHARE of what is shown, by how much
  //    free time it has. Before, every remaining pick went to whatever sat
  //    nearest a taken time, so one booking (or a daily break) after lunch put
  //    2:00, 2:30, 3:00 and 3:30 on the page and left a five-slot morning with
  //    9:30 alone — on every date. A customer read "this salon is shut in the
  //    morning".
  //    One pick at a time, each depending only on the picks before it, so a
  //    bigger limit ("Show more times") only ever ADDS to what was shown.
  const freeIn = [0, 1, 2].map((p) => freeIdx.filter((i) => part(grid[i].minutes) === p).length);
  const inPartChosen = (p: number) => [...chosen].filter((c) => part(grid[c].minutes) === p).length;
  //    a. The times right against a real visit come first — they are what
  //       fills a technician's day — but no part of the day takes more than
  //       its two this way, so the rest of the day is not crowded out.
  const nearTaken = [0, 0, 0];
  for (const i of freeIdx.filter((x) => !quiet && dist(x) === 0).sort((x, y) => (rank.get(x)! - rank.get(y)!) || x - y)) {
    if (chosen.size >= target) break;
    const p = part(grid[i].minutes);
    if (chosen.has(i) || nearTaken[p] >= 2) continue;
    chosen.add(i); nearTaken[p] += 1;
  }
  //    b. Then one at a time: the part of the day furthest behind its share,
  //       and inside it a time that does not sit side by side with one shown.
  while (chosen.size < target) {
    const cands = freeIdx.filter((i) => !chosen.has(i));
    if (!cands.length) break;
    const parts = [0, 1, 2].filter((p) => cands.some((i) => part(grid[i].minutes) === p));
    const p = parts.sort((x, y) => (inPartChosen(x) + 1) / freeIn[x] - (inPartChosen(y) + 1) / freeIn[y] || inPartChosen(x) - inPartChosen(y) || x - y)[0];
    const best = cands.filter((i) => part(grid[i].minutes) === p)
      .sort((x, y) => Number(!apart(x)) - Number(!apart(y)) || byNear(x, y))[0];
    chosen.add(best);
  }

  const out = new Set<number>(takenIdx);
  for (const i of chosen) out.add(i);
  if (picked != null) {
    const p = grid.findIndex((g) => g.minutes === picked);
    if (p >= 0) out.add(p);
  }
  return out;
}
