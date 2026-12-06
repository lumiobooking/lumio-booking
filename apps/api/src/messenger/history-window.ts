/**
 * rt321b — LONG CONVERSATIONS ARE SUMMARISED IN BATCHES, NOT EVERY MESSAGE.
 *
 * The short-term window is 20 turns. Once a conversation passed 20, every new
 * message (the customer's AND the AI's) pushed ONE turn out — and each pushed
 * turn started a model call to fold it into the customer's long-term memory.
 * Live, 06/12/2026: 654 of those calls against 1,045 chat replies in one day,
 * two per exchange, each re-sending the whole profile, and two of them racing
 * on the same thread whenever a customer typed in bursts.
 *
 * Now the window may grow to 20 + 6 and is then cut back to 20 in one go: one
 * summary call for six turns. Nothing is lost — the AI reads up to 26 recent
 * turns instead of 20, and everything older is in the memory as before. Pure.
 */
export const WINDOW_TURNS = 20;
export const DISTILL_BATCH = 6;

export function trimWindow<T>(full: T[], keep = WINDOW_TURNS, batch = DISTILL_BATCH): { next: T[]; dropped: T[] } {
  if (full.length <= keep + batch) return { next: full, dropped: [] };
  return { next: full.slice(-keep), dropped: full.slice(0, full.length - keep) };
}
