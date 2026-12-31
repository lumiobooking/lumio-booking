'use client';
/**
 * rt753 — the gift card programme at the desk: the client pays 500.000đ, the card holds 575.000đ. Ticked by default
 * while the programme is on; the person at the desk can leave it out. The server adds it from the salon's own setting.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { formatPrice, toMinorUnits } from '../lib/money';

/** An amount as typed: "500.000" is five hundred thousand đồng, never 500. */
export const typedMinor = (amount: string, currency: string): number => (currency.toUpperCase() === 'VND' ? Number(amount.replace(/\D/g, '')) || 0 : toMinorUnits(amount || '0', currency));

export function useCardExtra(token: string | null, amount: string, currency: string) {
  const [percent, setPercent] = useState(0); const [on, setOn] = useState(true);
  useEffect(() => { if (!token) return; let live = true; apiFetch<{ enabled: boolean; bonusPercent: number }>('/gift-cards/sale', { token, quiet: true }).then((s) => { if (live) setPercent(s?.enabled ? Number(s.bonusPercent) || 0 : 0); }).catch(() => undefined); return () => { live = false; }; }, [token]);
  const paid = Math.max(0, typedMinor(amount, currency)); const use = percent > 0 && on;
  // the same rounding as the server: to a whole dollar, or a thousand đồng
  const worth = use ? paid + Math.round((paid * percent) / 100 / 100) * 100 : paid;
  return { percent, on, setOn, paid, worth, use };
}

export function CardExtra({ x, currency, vi }: { x: ReturnType<typeof useCardExtra>; currency: string; vi: boolean }) {
  if (x.percent <= 0) return null;
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, lineHeight: 1.45, cursor: 'pointer' }}>
      <input type="checkbox" checked={x.on} onChange={(e) => x.setOn(e.target.checked)} style={{ width: 18, height: 18, flex: 'none' }} />
      <span>{vi ? `Tặng thêm ${x.percent}% theo chương trình gift card` : `Add the ${x.percent}% gift card bonus`}{x.paid > 0 && x.on ? (vi ? `: khách trả ${formatPrice(x.paid, currency)}, thẻ có ${formatPrice(x.worth, currency)}` : `: they pay ${formatPrice(x.paid, currency)}, the card holds ${formatPrice(x.worth, currency)}`) : ''}</span>
    </label>
  );
}
