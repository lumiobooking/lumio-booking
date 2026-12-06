/**
 * rt318 — OWNER'S NOTES THAT STOP TOO MUCH.
 *
 * The platform report showed the two busiest salons with the AI on had a
 * quarter of their instruction checks ending in "blocked" — and the owner
 * could only see a count ("stopped 41 wrong"), never WHAT was stopped. A note
 * written too broadly ("never talk about price") quietly blocks good answers
 * and sends the conversation to a person.
 *
 * Now each instruction keeps the newest draft it stopped (short), and one
 * that blocks often for how much it is used is marked for the owner to look
 * at. Pure, salon-agnostic: the numbers are that salon's own instruction's.
 */

/** Longest draft kept. */
export const BLOCKED_SAMPLE_MAX = 400;
/** Checked at least this often before a rate means anything. */
export const BLOCKS_OFTEN_MIN_USED = 10;
/** Share of its checks that ended blocked. */
export const BLOCKS_OFTEN_RATE = 0.3;

export function blockedSample(draft: string | null | undefined): string | null {
  const t = String(draft ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > BLOCKED_SAMPLE_MAX ? `${t.slice(0, BLOCKED_SAMPLE_MAX - 1)}…` : t;
}

export function blocksOften(used: number, blocked: number): boolean {
  if (!(used >= BLOCKS_OFTEN_MIN_USED) || !(blocked > 0)) return false;
  return blocked / used >= BLOCKS_OFTEN_RATE;
}
