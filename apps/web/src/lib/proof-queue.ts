/**
 * rt282 — which booking-page popups one visit gets, in what order. Pure.
 * The words come from the API (public/social-proof.ts: first names, real
 * visits, no times, no counts); the timing lives in ProofPopup.tsx.
 */
import { bt, btf } from './i18n-book';

export interface Proof { visits: { name: string; service: string; staff: string | null }[]; review: { text: string; name: string | null } | null }
export type ProofItem = { kind: 'visit'; title: string; sub: string } | { kind: 'review'; title: string; sub: string };

/** rt283: customers decide in seconds — the first popup comes almost at once. */
export const PROOF_FIRST_MS = 2000;
export const PROOF_SHOW_MS = 4000;
export const PROOF_GAP_MS = 5000;
export const PROOF_MAX = 4;

/** The (at most two) popups for one visit, in a shuffled order. Pure. */
export function proofQueue(p: Proof | null, salonName: string, rand: () => number = Math.random): ProofItem[] {
  if (!p) return [];
  const visits = [...p.visits];
  for (let i = visits.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [visits[i], visits[j]] = [visits[j], visits[i]]; }
  const asVisit = (v: Proof['visits'][number]): ProofItem => ({
    kind: 'visit',
    title: btf('{name} booked {service}', { name: v.name, service: v.service }),
    sub: v.staff ? btf('with {staff} at {salon}', { staff: v.staff, salon: salonName }) : btf('at {salon}', { salon: salonName }),
  });
  // Client, review, client, client — a review only once, never the same name twice.
  const out: ProofItem[] = [];
  const review: ProofItem | null = p.review ? { kind: 'review', title: bt('New 5-star review'), sub: `“${p.review.text}”${p.review.name ? ` — ${p.review.name}` : ''}` } : null;
  let v = 0;
  if (visits[v]) out.push(asVisit(visits[v++]));
  if (review) out.push(review);
  while (out.length < PROOF_MAX && visits[v]) out.push(asVisit(visits[v++]));
  return out.slice(0, PROOF_MAX);
}

