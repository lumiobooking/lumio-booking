/**
 * rt720 — HOW MANY PICTURES A POST SHOWS, BY WHAT IT IS ABOUT.
 *
 * Shops want posts of several pictures, and a feed where every post has the
 * same number looks like a machine's (the CEO, 28/12/2026). So each of the
 * plan's fifteen subjects has the numbers that suit it, best first: one large
 * picture for something to read (an offer, a review), four to six where there
 * is much to see (results, the shop, the steps of a service). A post never
 * shows as many as the one next to it on the calendar, and never more than the
 * library can spare.
 *
 * On Facebook every number has a form that cuts no words (see picsFor):
 *   1      the 4:5 cover, shown whole
 *   2      two squares, side by side
 *   3      a tall 1:2 cover with its words in the part both of Facebook's grids show, and two squares
 *   4–6    squares (two above three from five on; from six the last tile says "+1")
 * From four on, one of the pictures is the cover's own photo without words, so
 * four pictures take three photos of the shop, five take four, six take five.
 *
 * All pure.
 */
import type { SlotKey } from './plan-folders';

export type PicCount = 1 | 2 | 3 | 4 | 5 | 6;
export const SLOT_COUNTS: Record<SlotKey | 'other', readonly PicCount[]> = {
  offer: [1, 3], review: [1, 2], book: [1, 2], brand: [3, 1],        // one thing to read or to do
  engage: [2, 4], problem: [2, 4],                                   // this or that
  hero: [3, 1, 4], new: [3, 5, 4],                                   // one star, and what goes with it
  result: [4, 6, 5], process: [4, 5, 3], team: [3, 5, 1], space: [5, 6, 4], // much to see
  tips: [1, 2], home: [1, 2], faq: [1, 2],                           // the caption does the telling
  other: [4, 1, 3, 2],
};
/** Photos left in the library after a post has taken its own, for the days after it. */
export const KEEP_SPARE = 3;

/** How many of the shop's photos a post of `n` pictures takes. */
export function photosFor(n: PicCount): number { return n <= 3 ? n : n - 1; }

/**
 * The number for one post. `have`: unused photos that could be shown; `near`:
 * the numbers of the posts next to it on the calendar, nearest first; `album`:
 * the plan asks for an album, so at least three.
 */
export function pickCount(o: { slot: SlotKey | null; have: number; near?: readonly number[]; album?: boolean }): PicCount {
  const can = (n: PicCount) => (n === 1 ? o.have >= 1 : o.have >= photosFor(n) + KEEP_SPARE);
  const suits = [...SLOT_COUNTS[o.slot ?? 'other'], ...(o.album ? ([4, 5, 3] as const) : [])].filter((n) => (!o.album || n >= 3) && can(n));
  if (!suits.length) return 1;
  const [last, before] = o.near ?? [];
  return suits.find((n) => n !== last && n !== before) ?? suits.find((n) => n !== last) ?? suits[0];
}

/** What the post ends up with, once `got` photos were really found for the number wanted. */
export function countFor(want: PicCount, got: number): PicCount {
  if (got <= 1) return 1;
  if (want <= 3) return Math.min(want, got) as PicCount;
  return got === 2 ? 2 : (Math.min(got + 1, want) as PicCount);
}

/** The number a post shows on Facebook: what was chosen for it, else what its pictures come to (three photos make four). Null: not a photo post the machine laid out. */
export function countOf(spec: unknown, pictures: number): PicCount | null {
  const n = Number((spec as { fb?: unknown } | null)?.fb);
  if (Number.isInteger(n) && n >= 1 && n <= 6 && photosFor(n as PicCount) === pictures) return n as PicCount;
  return pictures === 3 ? 4 : pictures >= 1 && pictures <= 6 ? (pictures as PicCount) : null;
}
