/**
 * rt750 — can the salon reach whoever this booking is for? A guest in a party is reached through whoever booked it. Pure.
 */
export interface ReachRow { id: string; groupId?: string | null; startTime: Date; createdAt?: Date; customer?: { firstName?: string | null; lastName?: string | null; phone?: string | null; email?: string | null } | null; service?: { name?: string | null } | null }
export const reachable = (c: ReachRow['customer']): boolean => String(c?.phone ?? '').replace(/\D/g, '').length >= 7 || /\S+@\S+/.test(String(c?.email ?? ''));
const isGuest = (r: ReachRow): boolean => /^(guest|khách)\s*\d+$/i.test(String(r.customer?.firstName ?? '').trim() + (r.customer?.lastName ? ` ${r.customer.lastName}` : ''));

export function contactOf(row: ReachRow, party: ReachRow[]): 'self' | 'party' | 'none' {
  if (reachable(row.customer)) return 'self';
  return row.groupId && party.some((p) => p.id !== row.id && p.groupId === row.groupId && reachable(p.customer)) ? 'party' : 'none';
}

/** One line per visit nobody can be called about: a party once, under the name of whoever booked it. */
export function unreachable(rows: ReachRow[]): { id: string; name: string; startTime: string; service: string | null }[] {
  const seen = new Set<string>(); const out: ReachRow[] = [];
  for (const r of [...rows].sort((a, b) => +a.startTime - +b.startTime || Number(isGuest(a)) - Number(isGuest(b)))) {
    if (contactOf(r, rows) !== 'none') continue;
    if (r.groupId) { if (seen.has(r.groupId)) continue; seen.add(r.groupId); }
    out.push(r);
  }
  return out.map((r) => ({ id: r.id, name: [r.customer?.firstName, r.customer?.lastName].filter(Boolean).join(' ').trim() || '—', startTime: r.startTime.toISOString(), service: r.service?.name ?? null }));
}
