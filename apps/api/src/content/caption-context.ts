/**
 * rt679 — what ONE shop's posts are tagged with: its name, its city, its market and its trade. Read for a single
 * tenant id that the caller has already resolved (a login, or the review link's token) and for nothing else; a read
 * that fails gives null and the post is then shown and sent as it was stored.
 */
import type { CaptionContext } from './channel-caption';

type Db = { tenant: { findUnique: (a: unknown) => Promise<unknown> }; setting: { findFirst: (a: unknown) => Promise<unknown> } };

export async function captionContextFor(prisma: unknown, tenantId: string): Promise<CaptionContext | null> {
  const db = prisma as Db;
  try {
    const [t, profile] = await Promise.all([
      db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, city: true, market: true, businessType: true } }) as Promise<{ name?: string; city?: string | null; market?: string | null; businessType?: string | null } | null>,
      Promise.resolve().then(() => db.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } })).catch(() => null) as Promise<{ value?: { trade?: string } } | null>,
    ]);
    if (!t?.name) return null;
    // the declared trade wins over the enum default, as it does for the post kit
    return { industry: profile?.value?.trade || t.businessType || 'SALON', market: t.market ?? null, shop: { name: t.name, city: t.city ?? null } };
  } catch { return null; }
}
