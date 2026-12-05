/**
 * rt305 — selling takes supplies out of the Kho vật tư by itself.
 *
 * A dish carries `stockLinks`: what one serving uses ([{ supplyItemId, qty }],
 * e.g. 1 bottle of "bia ken cao"). When a bill is paid, every dish on it takes
 * qty × servings out of stock, logged as a USE movement tied to the bill
 * (`ref = "order:<id>"`). A voided or deleted bill puts exactly that back,
 * once. Stock never goes below 0 (what was really taken is what is logged and
 * what comes back). Supplies that drop to their warning level are returned so
 * the caller can tell the owner.
 *
 * Every read and write is scoped by tenantId; a link to another salon's supply
 * is ignored (and refused when saving the dish).
 */
export interface StockLink { supplyItemId: string; qty: number }

type Db = {
  supplyItem: {
    findMany(args: unknown): Promise<{ id: string; name: string; unit: string; stockQty: number; lowStockThreshold: number; isActive: boolean }[]>;
    updateMany(args: unknown): Promise<{ count: number }>;
  };
  supplyMovement: {
    findMany(args: unknown): Promise<{ supplyItemId: string; delta: number; reason: string }[]>;
    create(args: unknown): Promise<unknown>;
  };
};

export const MAX_LINKS = 6;

/** What a dish may store: up to 6 supplies, whole quantities 1–1000, one row per supply. */
export function cleanStockLinks(raw: unknown): StockLink[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, number>();
  for (const r of raw) {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const id = typeof o.supplyItemId === 'string' ? o.supplyItemId.trim() : '';
    const q = Math.round(Number(o.qty));
    if (!id || id.length > 64 || !Number.isFinite(q) || q < 1) continue;
    out.set(id, Math.min(1000, (out.get(id) ?? 0) + q));
    if (out.size >= MAX_LINKS) break;
  }
  return [...out].map(([supplyItemId, qty]) => ({ supplyItemId, qty }));
}

/** How much of each supply a bill uses: dishes × their links, summed per supply. */
export function usageOf(lines: { quantity: number; links: unknown }[]): Map<string, number> {
  const need = new Map<string, number>();
  for (const l of lines) {
    const n = Math.max(0, Math.round(l.quantity || 0));
    if (!n) continue;
    for (const k of cleanStockLinks(l.links)) need.set(k.supplyItemId, (need.get(k.supplyItemId) ?? 0) + k.qty * n);
  }
  return need;
}

export interface LowStock { id: string; name: string; unit: string; stockQty: number; lowStockThreshold: number }

/**
 * Take a paid bill's supplies out of stock. Returns the supplies that have just
 * reached their warning level (were above it before this bill).
 */
export async function consumeForSale(db: Db, tenantId: string, userId: string | null, lines: { quantity: number; links: unknown }[], ref: string, note: string): Promise<LowStock[]> {
  const need = usageOf(lines);
  if (!need.size) return [];
  const items = await db.supplyItem.findMany({ where: { tenantId, id: { in: [...need.keys()] } } });
  const low: LowStock[] = [];
  for (const it of items) {
    const want = need.get(it.id) ?? 0;
    const before = it.stockQty;
    const taken = Math.min(want, Math.max(0, before));
    const next = before - taken;
    if (taken > 0) {
      // Only this salon's row, and only from the quantity we read (no double take on a retry race).
      const r = await db.supplyItem.updateMany({ where: { id: it.id, tenantId, stockQty: before }, data: { stockQty: next } });
      if (!r.count) continue;
    }
    await db.supplyMovement.create({
      data: {
        tenantId, supplyItemId: it.id, delta: -taken, reason: 'USE', ref, createdById: userId,
        note: (taken < want ? `${note} · thiếu ${want - taken} (kho ghi không đủ)` : note).slice(0, 300),
      },
    });
    if (it.isActive && before > it.lowStockThreshold && next <= it.lowStockThreshold) {
      low.push({ id: it.id, name: it.name, unit: it.unit, stockQty: next, lowStockThreshold: it.lowStockThreshold });
    }
  }
  return low;
}

/** A voided or deleted bill: put back what its sale took, once. */
export async function restoreForRef(db: Db, tenantId: string, ref: string, userId: string | null, note: string): Promise<number> {
  const moves = await db.supplyMovement.findMany({ where: { tenantId, ref } });
  if (!moves.length || moves.some((m) => m.reason === 'ADJUST')) return 0;
  const back = new Map<string, number>();
  for (const m of moves) if (m.reason === 'USE' && m.delta < 0) back.set(m.supplyItemId, (back.get(m.supplyItemId) ?? 0) - m.delta);
  let n = 0;
  for (const [id, q] of back) {
    const r = await db.supplyItem.updateMany({ where: { id, tenantId }, data: { stockQty: { increment: q } } });
    if (!r.count) continue;
    await db.supplyMovement.create({ data: { tenantId, supplyItemId: id, delta: q, reason: 'ADJUST', ref, createdById: userId, note: note.slice(0, 300) } });
    n += 1;
  }
  return n;
}
