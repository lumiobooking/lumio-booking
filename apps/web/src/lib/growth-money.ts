/**
 * rt548 — the growth book writes money in the shop's own currency. The book
 * shows one shop at a time, so the page sets the market once when it loads
 * the view. POS amounts are the currency's minor unit (cents, or whole đồng);
 * ad spend is always × 100. Pure apart from that one setting.
 */
let market: string | null = null;
export function setGrowthMarket(m: string | null | undefined): void { market = m ? String(m).toUpperCase() : null; }
export function growthVnd(): boolean { return market === 'VN' || market === 'VND'; }
export function gMoney(c: number | null | undefined, from: 'pos' | 'ads' = 'pos'): string {
  if (c === null || c === undefined) return '—';
  if (growthVnd()) return `${Math.round(from === 'ads' ? c / 100 : c).toLocaleString('vi-VN')}đ`;
  return '$' + Math.round(c / 100).toLocaleString('en-US');
}
