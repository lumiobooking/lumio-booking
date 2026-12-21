/**
 * rt548 — MONEY IN THE GROWTH BOOK, IN THE SHOP'S OWN CURRENCY. A café in
 * Vietnam reads "1.250.000đ", never "$13". Two scales arrive here: what the
 * shop rings up (POS, gift cards, upsells) is stored in the currency's minor
 * unit — cents for dollars, whole đồng for VND (đồng have no sub-unit) — while
 * ad spend from Meta / Google is always × 100 (see meta.connector). Pure.
 */
export function isVnd(marketOrCurrency: string | null | undefined): boolean {
  const k = String(marketOrCurrency ?? '').toUpperCase();
  return k === 'VN' || k === 'VND';
}

/** One amount as the owner reads it. `from: 'ads'` for spend from the ad platforms. */
export function growthMoney(minor: number, marketOrCurrency?: string | null, from: 'pos' | 'ads' = 'pos'): string {
  const n = Number(minor) || 0;
  if (isVnd(marketOrCurrency)) {
    const dong = from === 'ads' ? n / 100 : n;
    return `${Math.round(dong).toLocaleString('vi-VN')}đ`;
  }
  return '$' + Math.round(n / 100).toLocaleString('en-US');
}
