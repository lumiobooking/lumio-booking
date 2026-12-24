/**
 * rt618 — which way of EDITING a reel each trade wears (the editing itself is
 * in web lib/reel-format). Beauty opens on a hook and ends on the reveal;
 * food cuts fast on the beat; a spa is slow and editorial; a clinic or a
 * service explains cleanly. Each trade has more than one, turned from reel to
 * reel so a feed is not one edit repeated. The keys must match the web's
 * formats — a web test reads this list.
 */
export type ReelFormat = 'reveal' | 'beats' | 'editorial' | 'explain';
export const REEL_FORMATS: readonly ReelFormat[] = ['reveal', 'beats', 'editorial', 'explain'];

export const REELS_BY_TRADE: Record<string, ReelFormat[]> = {
  NAIL: ['reveal', 'editorial', 'beats'], LASH: ['reveal', 'editorial'], HAIR: ['reveal', 'beats', 'editorial'],
  SPA: ['editorial', 'reveal'], MASSAGE: ['editorial', 'reveal'],
  RESTAURANT: ['beats', 'reveal', 'editorial'], FAST_FOOD: ['beats', 'reveal'], CAFE: ['beats', 'editorial', 'reveal'],
  DENTAL: ['explain', 'editorial'], REAL_ESTATE: ['editorial', 'explain'], SERVICE: ['explain', 'reveal'],
};

/** The format of this trade's `index`-th reel; a trade we do not know edits as a service does. Pure. */
export function reelFormatFor(tradeKey: string | null | undefined, index = 0): ReelFormat {
  const list = REELS_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? REELS_BY_TRADE.SERVICE;
  return list[((Math.floor(index) % list.length) + list.length) % list.length];
}
