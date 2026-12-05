/**
 * rt305 — a dish's "Trừ kho": which supplies one serving takes from the Kho
 * vật tư when the bill is paid. Mirrors api supplies/stock-links.ts.
 */
export interface StockLink { supplyItemId: string; qty: number }
export interface SupplyLite { id: string; name: string; unit: string; stockQty: number; lowStock?: boolean; isActive?: boolean }

export function cleanLinks(raw: unknown): StockLink[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, number>();
  for (const r of raw) {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const id = typeof o.supplyItemId === 'string' ? o.supplyItemId : '';
    const q = Math.round(Number(o.qty));
    if (!id || !Number.isFinite(q) || q < 1) continue;
    out.set(id, Math.min(1000, (out.get(id) ?? 0) + q));
    if (out.size >= 6) break;
  }
  return [...out].map(([supplyItemId, qty]) => ({ supplyItemId, qty }));
}

/** The button's words: "Trừ kho" / "Trừ kho · 1 chai bia ken cao" / "… +1". */
export function linkLabel(raw: unknown, supplies: SupplyLite[], vi: boolean): { on: boolean; text: string } {
  const links = cleanLinks(raw).filter((l) => supplies.some((s) => s.id === l.supplyItemId));
  const base = vi ? 'Trừ kho' : 'Stock';
  if (!links.length) return { on: false, text: base };
  const s = supplies.find((x) => x.id === links[0].supplyItemId)!;
  return { on: true, text: `${base} · ${links[0].qty} ${s.unit} ${s.name}${links.length > 1 ? ` +${links.length - 1}` : ''}` };
}
