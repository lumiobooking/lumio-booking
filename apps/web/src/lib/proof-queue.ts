/**
 * rt282 — which booking-page popups one visit gets, in what order. Pure.
 * The words come from the API (public/social-proof.ts: first names, real
 * visits, no times, no counts); the timing lives in ProofPopup.tsx.
 */
import { bt, btf } from './i18n-book';

export interface Proof { visits: { name: string; service: string; staff: string | null }[]; review: { text: string; name: string | null } | null;
  /** rt285: up to five 5★ reviews (newer API); `review` is the first of them. */
  reviews?: { text: string; name: string | null }[];
  /** rt286: real past clients known by name only (fill up to ten people). */
  clients?: { name: string; returning: boolean }[] }
export type ProofItem = { kind: 'visit'; title: string; sub: string } | { kind: 'review'; title: string; sub: string };

/**
 * rt284: the popups ROTATE for as long as the customer is choosing (steps
 * 1–3): first after 2 s, each shown 4 s, 3 s apart, round and round through
 * every real client (up to 10) with the review every few — a cap of 2 or 4
 * meant a quiet salon with two names showed two popups and then nothing.
 * ✕ stops them for the visit.
 */
export const PROOF_FIRST_MS = 2000;
export const PROOF_SHOW_MS = 4000;
/** rt285: 2 s between popups (owner's call). */
export const PROOF_GAP_MS = 2000;
/**
 * rt287: bookings first — a review only after every 4 clients (one per round
 * when there are fewer), and a different review each time it comes round.
 */
export const REVIEW_EVERY = 4;

/** One round of popups, shuffled per visit; the page plays it in a loop. Pure. */
export function proofQueue(p: Proof | null, salonName: string, rand: () => number = Math.random): ProofItem[] {
  if (!p) return [];
  const visits = [...p.visits];
  for (let i = visits.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [visits[i], visits[j]] = [visits[j], visits[i]]; }
  const asVisit = (v: Proof['visits'][number]): ProofItem => ({
    kind: 'visit',
    title: btf('{name} booked {service}', { name: v.name, service: v.service }),
    sub: v.staff ? btf('with {staff} at {salon}', { staff: v.staff, salon: salonName }) : btf('at {salon}', { salon: salonName }),
  });
  // rt286: past clients known by name only, after the visits.
  const people: ProofItem[] = [
    ...visits.map(asVisit),
    ...(p.clients ?? []).map((c): ProofItem => ({
      kind: 'visit',
      title: c.returning ? btf('{name} is a returning client', { name: c.name }) : btf('{name} visited {salon}', { name: c.name, salon: salonName }),
      sub: c.returning ? btf('at {salon}', { salon: salonName }) : bt('Book your visit today'),
    })),
  ];
  const revs = proofReviews(p);
  // client ×4, review, client ×4, review … — with fewer than 4 clients, ONE
  // review per round. Which review is shown rotates (ProofPopup).
  const out: ProofItem[] = [];
  people.forEach((item, i) => {
    out.push(item);
    if (revs.length && (i + 1) % REVIEW_EVERY === 0) out.push(revs[0]);
  });
  if (revs.length && (people.length === 0 || people.length % REVIEW_EVERY !== 0) && !out.some((x) => x.kind === 'review')) out.push(revs[0]);
  return out;
}

/** Every 5★ review line, in order; the page shows the next one each time a review slot comes. */
export function proofReviews(p: Proof | null): ProofItem[] {
  if (!p) return [];
  return (p.reviews && p.reviews.length ? p.reviews : p.review ? [p.review] : [])
    .map((r): ProofItem => ({ kind: 'review', title: bt('New 5-star review'), sub: `“${r.text}”${r.name ? ` — ${r.name}` : ''}` }));
}
