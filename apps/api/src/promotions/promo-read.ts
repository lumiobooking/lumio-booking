import { salonYmd } from '../settings/promo-window';
import { PROMO_RUNS_KEY, readStore, type PromoStore } from './promo-run';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** One salon's promotions, by ITS id. Unreadable → none: a promotion never stops a booking or a sale. */
export async function loadPromos(prisma: unknown, tenantId: string): Promise<PromoStore> {
  try {
    const row = await (prisma as any).setting.findUnique({ where: { tenantId_key: { tenantId, key: PROMO_RUNS_KEY } }, select: { value: true } });
    return readStore(row?.value ?? null);
  } catch { return { code: null, runs: [] }; }
}
/** The salon's calendar day at an instant. */
export async function salonDay(prisma: unknown, tenantId: string, at: Date): Promise<string> {
  const t = await (prisma as any).tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
  return salonYmd(at, t?.timezone ?? null);
}
