/**
 * rt291 — where the booking-page popup sits on a phone: 10 px above the top of
 * the checkout bar (the bar, or the fixed box that holds it with the
 * "Just me / Me + friends" row). Null when there is no bar on screen — the
 * caller then uses a safe default.
 */
type El = { getBoundingClientRect(): { top: number }; parentElement: El | null };
type Doc = { querySelector(sel: string): El | null; defaultView?: { getComputedStyle(e: El): { position: string } } | null };

export const PROOF_GAP_ABOVE_BAR = 10;

export function barLift(doc: Doc, viewportH: number): number | null {
  const bar = doc.querySelector('.lumio-bar');
  if (!bar) return null;
  // The highest fixed box around the bar is what the eye sees as "the bar".
  let top = bar.getBoundingClientRect().top;
  const view = doc.defaultView;
  for (let el = bar.parentElement; el && view; el = el.parentElement) {
    try { if (view.getComputedStyle(el).position === 'fixed') top = Math.min(top, el.getBoundingClientRect().top); } catch { break; }
  }
  if (!(top > 0) || top >= viewportH) return null; // bar off screen: not pinned
  return Math.round(viewportH - top + PROOF_GAP_ABOVE_BAR);
}
