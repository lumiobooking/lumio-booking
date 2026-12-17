/**
 * rt465 — ONE person at ONE salon. A client who booked once with "(512)
 * 886-8189" and once with "+15128868189", or with the same email, has two
 * profiles but one wallet. Every place that reads or spends points or gift
 * cards uses this, so the counter, the client's phone and the client record
 * always show the same numbers. Always inside one tenant.
 */
import { samePhone } from '../customers/record-alerts';

type Db = {
  customer: {
    findFirst: (a: unknown) => Promise<{ id: string; email: string | null; phone: string | null } | null>;
    findMany: (a: unknown) => Promise<{ id: string; email?: string | null; phone?: string | null; loyaltyPoints?: number }[]>;
  };
};

export async function samePersonOf(db: Db, tenantId: string, customerId: string) {
  const c = await db.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true, email: true, phone: true } });
  if (!c) return null;
  const ids = new Set<string>([c.id]);
  const contacts = new Set<string>();
  if (c.email) {
    contacts.add(c.email.trim().toLowerCase());
    (await db.customer.findMany({ where: { tenantId, email: { equals: c.email, mode: 'insensitive' } }, select: { id: true } })).forEach((x) => ids.add(x.id));
  }
  const digits = (c.phone ?? '').replace(/\D/g, '');
  if (digits.length >= 7) {
    contacts.add(c.phone!);
    const rows = await db.customer.findMany({ where: { tenantId, phone: { endsWith: digits.slice(-4) } }, select: { id: true, phone: true }, take: 200 });
    rows.filter((r) => samePhone(c.phone!, r.phone)).forEach((r) => ids.add(r.id));
  }
  // The other profiles' contacts too (a gift card may be made out to either).
  const all = await db.customer.findMany({ where: { tenantId, id: { in: [...ids] } }, select: { id: true, email: true, phone: true, loyaltyPoints: true } });
  for (const r of all) { if (r.email) contacts.add(r.email.trim().toLowerCase()); if (r.phone) contacts.add(r.phone); }
  return { main: c.id, ids: [...ids], contacts: [...contacts], points: all.reduce((a, r) => a + Number(r.loyaltyPoints || 0), 0), byId: all };
}

/** Spend `points` from one person's profiles: the chosen profile first, then the others. */
export function splitSpend(main: string, rows: { id: string; loyaltyPoints?: number }[], points: number): { id: string; take: number }[] {
  const order = [...rows].sort((a, b) => (a.id === main ? -1 : b.id === main ? 1 : Number(b.loyaltyPoints || 0) - Number(a.loyaltyPoints || 0)));
  const out: { id: string; take: number }[] = [];
  let left = points;
  for (const r of order) {
    if (left <= 0) break;
    const take = Math.min(left, Math.max(0, Number(r.loyaltyPoints || 0)));
    if (take > 0) { out.push({ id: r.id, take }); left -= take; }
  }
  return left > 0 ? [] : out;
}
