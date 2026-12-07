import { dayKeyTz, hourTz } from '../common/salon-time';

/**
 * The 8 a.m. brief as one push (rt335). Pure: when it is due and what it
 * says, tested in brief-push.spec.ts.
 */

/** Today's key when the salon's clock is between 8:00 and 11:00 and today's brief has not gone; else null. */
export function briefDue(now: Date, tz: string, lastDay: string | null): string | null {
  const h = hourTz(now, tz);
  if (h < 8 || h >= 11) return null;
  const today = dayKeyTz(now, tz);
  return lastDay === today ? null : today;
}

interface BriefLike {
  salon: string;
  industry: 'salon' | 'restaurant';
  today: { appointments: number };
  yesterdayNumbers: { revenueCents: number; currency: string; newCustomers: number };
  waiting: { total: number };
  lowStockCount: number;
}

function money(cents: number, currency: string): string {
  try {
    const zero = currency === 'VND';
    return new Intl.NumberFormat(zero ? 'vi-VN' : 'en-US', { style: 'currency', currency, maximumFractionDigits: zero ? 0 : 2 })
      .format(zero ? Math.round(cents / 100) : cents / 100);
  } catch {
    return `${Math.round(cents / 100)} ${currency}`;
  }
}

/** Title and one line; only numbers the brief actually holds, nothing padded. */
export function briefPush(b: BriefLike, vi = true): { title: string; body: string } {
  const R = b.industry === 'restaurant';
  const parts: string[] = [];
  parts.push(vi ? `Hôm nay ${b.today.appointments} ${R ? 'bàn đặt' : 'lịch hẹn'}` : `${b.today.appointments} ${R ? 'reservations' : 'bookings'} today`);
  if (b.waiting.total > 0) parts.push(vi ? `${b.waiting.total} việc chờ duyệt` : `${b.waiting.total} to approve`);
  parts.push(vi ? `Hôm qua ${money(b.yesterdayNumbers.revenueCents, b.yesterdayNumbers.currency)}` : `Yesterday ${money(b.yesterdayNumbers.revenueCents, b.yesterdayNumbers.currency)}`);
  if (b.yesterdayNumbers.newCustomers > 0) parts.push(vi ? `${b.yesterdayNumbers.newCustomers} khách mới` : `${b.yesterdayNumbers.newCustomers} new clients`);
  if (b.lowStockCount > 0) parts.push(vi ? `${b.lowStockCount} món sắp hết` : `${b.lowStockCount} running low`);
  return {
    title: vi ? `☀️ Bản tin 8h${b.salon ? ` · ${b.salon}` : ''}` : `☀️ 8 a.m. brief${b.salon ? ` · ${b.salon}` : ''}`,
    body: parts.join(' · '),
  };
}
