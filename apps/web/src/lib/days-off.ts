/**
 * rt302 — days off as ranges. The salon still stores one ISO date per day
 * closed (what booking, voice and reviews already read); the screen lets the
 * owner pick "from … to …" and shows back-to-back days as one range.
 */
export const MAX_RANGE_DAYS = 92;

const addDay = (iso: string, n = 1) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Every day from `from` to `to` (inclusive). Empty when the range is wrong or too long. */
export function expandRange(from: string, to?: string): string[] {
  const end = to && isIso(to) ? to : from;
  if (!isIso(from) || end < from) return [];
  const out: string[] = [];
  for (let d = from; d <= end && out.length <= MAX_RANGE_DAYS; d = addDay(d)) out.push(d);
  return out.length > MAX_RANGE_DAYS ? [] : out;
}

/** Back-to-back days grouped: [{ from, to, days }]. */
export function groupRanges(days: string[]): { from: string; to: string; days: string[] }[] {
  const sorted = [...new Set(days.filter(isIso))].sort();
  const out: { from: string; to: string; days: string[] }[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    if (last && addDay(last.to) === d) { last.to = d; last.days.push(d); } else out.push({ from: d, to: d, days: [d] });
  }
  return out;
}

/** "24/12/2026" or "24/12 – 02/01/2027" (vi); "Dec 24, 2026" style kept short in en. */
export function rangeLabel(r: { from: string; to: string; days: string[] }, vi: boolean): string {
  const f = (iso: string, year: boolean) => {
    const [y, m, d] = iso.split('-');
    return vi ? `${d}/${m}${year ? `/${y}` : ''}` : `${m}/${d}${year ? `/${y}` : ''}`;
  };
  if (r.from === r.to) return f(r.from, true);
  const sameYear = r.from.slice(0, 4) === r.to.slice(0, 4);
  return `${f(r.from, !sameYear)} – ${f(r.to, true)} (${r.days.length} ${vi ? 'ngày' : 'days'})`;
}
