/**
 * "LISA BOOKED ACRYLIC FULL SET" — the booking page's small popup (rt282).
 *
 * Built for QUIET salons. A count ("38 bookings this week") or a time ("3
 * hours ago") works against a salon with a handful of visits, so the popup
 * says neither: it names one real client by FIRST NAME and what they had,
 * taken from the salon's last ten real visits (online, phone, desk, walk-in),
 * shown in random order by the page. It never says "just" — the visit may be
 * from last week, and "Lisa booked Acrylic Full set" is true either way.
 *
 * Privacy: first name only, never a surname, phone or email. A name that is
 * not a name (a number, "Walk-in", "Guest", an email) is dropped, and one
 * person appears once. A review is quoted only when it is 5★, has words, is
 * under a year old; the reviewer is named by first name too.
 *
 * Pure. The caller reads ONE salon's rows (tenant from the slug).
 */

export interface VisitRow { at: Date; name: string | null; service: string | null; staff: string | null }
export interface ReviewRow { stars: number; text: string | null; name: string | null; at: Date | null }
export interface ProofVisit { name: string; service: string; staff: string | null }
export interface ProofReview { text: string; name: string | null }

export const PROOF_VISITS = 10;
const NOT_A_NAME = new Set([
  'walk', 'walkin', 'walk-in', 'guest', 'client', 'customer', 'khach', 'khách', 'test', 'unknown', 'na', 'n/a', 'none', 'no', 'name',
  'mr', 'mrs', 'ms', 'miss', 'anh', 'chi', 'chị', 'em', 'co', 'cô', 'chu', 'chú', 'ba', 'bà', 'ong', 'ông',
]);

/** "LISA  nguyen" → "Lisa"; anything that is not a plain first name → null. */
export function firstNameOf(raw: string | null | undefined): string | null {
  const s = String(raw ?? '').trim();
  if (!s || /@|\d/.test(s)) return null;
  const words = s.split(/\s+/).filter(Boolean);
  // Vietnamese courtesy titles come first ("Chị Lan"); skip them.
  const word = words.find((w) => !NOT_A_NAME.has(w.toLowerCase().replace(/[.,]/g, ''))) ?? '';
  const w = word.replace(/[.,]+$/, '');
  if (!/^[\p{L}][\p{L}'’-]{1,19}$/u.test(w)) return null;
  if (NOT_A_NAME.has(w.toLowerCase())) return null;
  return w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase();
}

/** Up to ten recent real visits, one per person, newest first. */
export function pickVisits(rows: VisitRow[], max = PROOF_VISITS): ProofVisit[] {
  const out: ProofVisit[] = [];
  const seen = new Set<string>();
  for (const r of [...rows].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const name = firstNameOf(r.name);
    const service = String(r.service ?? '').replace(/\s+/g, ' ').trim();
    if (!name || !service || service.length > 60) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, service, staff: firstNameOf(r.staff) });
    if (out.length >= max) break;
  }
  return out;
}

export const REVIEW_MAX_AGE_MS = 365 * 86_400_000;
export const REVIEW_MAX_CHARS = 110;

/** One line of a review: whitespace folded, cut at a word. */
function oneLine(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim();
  if (text.length > REVIEW_MAX_CHARS) {
    const cut = text.slice(0, REVIEW_MAX_CHARS);
    text = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[,.;:!?\s]+$/, '')}…`;
  }
  return text;
}

export const PROOF_REVIEWS = 5;

/**
 * rt285: up to five 5★ reviews with words, under a year old, newest first —
 * a quiet salon has few named visits, its good reviews keep the popup going.
 */
export function pickReviews(rows: ReviewRow[], now: number, max = PROOF_REVIEWS): ProofReview[] {
  return rows
    .filter((r) => r.stars === 5 && (r.text ?? '').trim().length >= 12 && r.at && now - r.at.getTime() <= REVIEW_MAX_AGE_MS)
    .sort((a, b) => b.at!.getTime() - a.at!.getTime())
    .slice(0, max)
    .map((r) => ({ text: oneLine(r.text!), name: firstNameOf(r.name) }));
}

/** The newest one (kept for older pages). */
export function pickReview(rows: ReviewRow[], now: number): ProofReview | null {
  return pickReviews(rows, now, 1)[0] ?? null;
}

/** rt286: a real past client known only by name (imported history, a visit on file). */
export interface ClientRow { name: string | null; visits: number; lastAt: Date | null }
export interface ProofClient { name: string; returning: boolean }

/**
 * Fill the popup up to ten different people. A salon new to Lumio (Lux: one
 * named visit since June) has its real clients in the customer list it brought
 * over from the old system; those are named as "visited", never with a service
 * or a date we do not know. Names already used by a visit are skipped.
 */
export function pickClients(rows: ClientRow[], taken: string[], max = PROOF_VISITS): ProofClient[] {
  const seen = new Set(taken);
  const out: ProofClient[] = [];
  const room = Math.max(0, max - taken.length);
  for (const r of [...rows].sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0) || b.visits - a.visits)) {
    if (out.length >= room) break;
    const name = firstNameOf(r.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, returning: r.visits >= 2 });
  }
  return out;
}
