import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturePolicyService } from '../feature-policy/feature-policy.service';
import { AgentKey, Autonomy, DEFAULT_AUTONOMY, clampAutonomy, isAutonomy } from './agents';

/**
 * One question for every module that acts in public: "for this salon, how
 * much may <assistant> do alone?" — null when the salon's AI office is not
 * open, so the caller keeps its old behaviour. Read per tenant, cached for a
 * minute so a sweep over many posts asks the database once per salon.
 */
@Injectable()
export class AiAutonomyService {
  private cache = new Map<string, { at: number; open: boolean; rows: Map<string, { autonomy: string; on: boolean }> }>();
  constructor(private readonly prisma: PrismaService, private readonly policy: FeaturePolicyService) {}

  async levelFor(tenantId: string, key: AgentKey, now = Date.now()): Promise<Autonomy | null> {
    if (!tenantId) return null;
    let c = this.cache.get(tenantId);
    if (!c || now - c.at > 60_000) {
      const p = await this.policy.resolve(tenantId).catch(() => ({} as Record<string, string>));
      const open = p.aiOffice === 'salon';
      const rows = new Map<string, { autonomy: string; on: boolean }>();
      if (open) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list: any[] = await (this.prisma as any).aiAgent.findMany({ where: { tenantId }, select: { key: true, autonomy: true, on: true } }).catch(() => []);
        for (const r of list) rows.set(r.key, { autonomy: r.autonomy, on: r.on !== false });
      }
      c = { at: now, open, rows };
      this.cache.set(tenantId, c);
      if (this.cache.size > 5000) this.cache.clear();
    }
    if (!c.open) return null;
    const r = c.rows.get(key);
    // An assistant the owner switched off does nothing alone.
    if (r && !r.on) return 'ask';
    const lvl = isAutonomy(r?.autonomy) ? (r!.autonomy as Autonomy) : DEFAULT_AUTONOMY;
    return clampAutonomy(key, lvl);
  }

  /**
   * rt514 — the level the owner actually CHOSE for this assistant, or null.
   *
   * levelFor() falls back to DEFAULT_AUTONOMY ('ask') for an assistant nobody
   * has set, which is right for work that is new with the AI office. It was
   * wrong for Google review replies: a salon that opened the office but never
   * touched Vy lost its auto-replies, while the reviews screen still said
   * "posts itself". A module that had its own switch before the office keeps
   * obeying that switch until the owner picks a level here.
   */
  async chosenLevelFor(tenantId: string, key: AgentKey, now = Date.now()): Promise<Autonomy | null> {
    await this.levelFor(tenantId, key, now);
    const c = this.cache.get(tenantId);
    if (!c?.open) return null;
    const r = c.rows.get(key);
    if (!r) return null;
    if (!r.on) return 'ask';
    return isAutonomy(r.autonomy) ? clampAutonomy(key, r.autonomy as Autonomy) : null;
  }

  /** After the owner changes a level, the next sweep must see it. */
  forget(tenantId: string) { this.cache.delete(tenantId); }
}
