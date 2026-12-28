/**
 * rt728 — "KHÁCH HÀNG XÓM". A client who lives or works near the salon joins
 * once with a ZIP / postal code (in countries where people do not know theirs:
 * with one tick) and is a neighbour from then on. Their perks are read from
 * the salon's own setting (settings/nearby-perks.ts); membership is on the
 * client's record. Self-declared: the desk can add or remove it.
 */
import { samePersonOf } from '../common/same-person';
import type { NeighborDeal } from '../customer-account/deals';
import { kitOf } from '../settings/trade-kit';
import { cleanPerks, NEARBY_PERKS_KEY, sameArea, type NearbyPerks } from '../settings/nearby-perks';

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function perksOf(db: any, tenantId: string): Promise<NearbyPerks> {
  const row = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key: NEARBY_PERKS_KEY } }, select: { value: true } });
  return cleanPerks(row?.value);
}
/** Joins every profile this person has at this salon. False = not near, or the salon has no such programme. */
export async function joinNeighbors(db: any, tenantId: string, customerId: string | null | undefined, said: unknown): Promise<boolean> {
  const code = String(said ?? '').trim().slice(0, 12);
  if (!customerId || !code) return false;
  const { hood } = await perksOf(db, tenantId);
  if (!hood.enabled || !(hood.zips.length ? hood.zips.some((z) => sameArea(z, code)) : /^near$/i.test(code))) return false;
  const p = await samePersonOf(db, tenantId, customerId);
  if (!p) return false;
  await db.customer.updateMany({ where: { tenantId, id: { in: p.ids }, neighborAt: null }, data: { neighborAt: new Date(), neighborZip: hood.zips.length ? code.toUpperCase() : null } });
  return true;
}
/** What the client reads about it. Points are only named where the salon runs points. */
export function neighborDeal(p: NearbyPerks, member: boolean, points: boolean, centsPerPoint: number): NeighborDeal | null {
  if (!p.hood.enabled) return null;
  return {
    member, ask: p.hood.zips.length ? 'zip' : 'tick', welcome: points ? p.hood.welcome : 0, worthCents: points ? p.hood.welcome * centsPerPoint : 0,
    double: points && p.hood.double, fixDays: p.fix.enabled && p.fix.only ? p.fix.days : 0, first: p.wait.enabled,
    ...(p.fix.enabled && p.fix.only && p.fix.trade !== 'NAIL' ? { fixWords: kitOf(p.fix.trade).fix!.short } : {}),
  };
}
