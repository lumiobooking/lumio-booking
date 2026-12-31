/**
 * rt546 — GIFT CARDS SOLD ONLINE.
 *
 * A salon can let customers buy a gift card on its own page and pay through
 * the salon's online provider (Helcim, Square…), with a holiday bonus
 * ("buy $100, get $115"). Pure helpers; the services own the database.
 *
 * An order is a gift card row created VOID with a PENDING note until the
 * provider confirms the money. VOID cards cannot be redeemed, and pending
 * ones are hidden from the salon's list, so an unpaid order is never money.
 */
import { randomInt } from 'crypto';

export const GIFT_SALE_KEY = 'gift_card_sale';
export const PENDING = 'online-pending:';

export interface GiftSale {
  enabled: boolean;
  /** The amounts a customer may buy, in cents (paid). */
  amounts: number[];
  /** Extra value on top of what is paid, in % (0–50). $100 + 15% = $115 to spend. */
  bonusPercent: number;
  /** One line shown above the amounts. */
  message: string;
}

export const DEFAULT_GIFT_SALE: GiftSale = { enabled: false, amounts: [5000, 10000, 15000], bonusPercent: 0, message: '' };

/** The same shop in Vietnam: whole đồng. */
export const DEFAULT_GIFT_SALE_VND: GiftSale = { ...DEFAULT_GIFT_SALE, amounts: [300_000, 500_000, 1_000_000] };
export const giftSaleOf = (currency: string | null | undefined): GiftSale => (String(currency ?? '').toUpperCase() === 'VND' ? DEFAULT_GIFT_SALE_VND : DEFAULT_GIFT_SALE);

export function cleanSale(raw: unknown, cur: GiftSale = DEFAULT_GIFT_SALE, o: { vnd?: boolean } = {}): GiftSale {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<GiftSale>;
  const amounts = Array.isArray(r.amounts)
    ? [...new Set(r.amounts.map((a) => Math.round(Number(a) || 0)).filter((a) => a >= 500 && a <= (o.vnd ? 20_000_000 : 200_000) && (!o.vnd || a >= 10_000)))].sort((a, b) => a - b).slice(0, 6)
    : cur.amounts;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : cur.enabled,
    amounts: amounts.length ? amounts : cur.amounts,
    bonusPercent: r.bonusPercent === undefined ? cur.bonusPercent : Math.max(0, Math.min(50, Math.round(Number(r.bonusPercent) || 0))),
    message: typeof r.message === 'string' ? r.message.replace(/\s+/g, ' ').trim().slice(0, 160) : cur.message,
  };
}

/** What the card holds for a paid amount: the amount plus the bonus, rounded to whole dollars. */
export function valueFor(paidCents: number, bonusPercent: number): number {
  const extra = Math.round((paidCents * Math.max(0, bonusPercent)) / 100 / 100) * 100;
  return paidCents + extra;
}

/** The pending note: the paid amount and the buyer's email, read back at confirm time. */
export function pendingNote(paidCents: number, buyerEmail: string): string {
  return `${PENDING}${paidCents}:${buyerEmail}`;
}

export function readPending(note: string | null | undefined): { paidCents: number; buyerEmail: string } | null {
  const s = String(note ?? '');
  if (!s.startsWith(PENDING)) return null;
  const [cents, ...rest] = s.slice(PENDING.length).split(':');
  const paidCents = Number(cents);
  return Number.isFinite(paidCents) && paidCents > 0 ? { paidCents, buyerEmail: rest.join(':') } : null;
}

export function giftCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += alphabet[randomInt(alphabet.length)];
  return `GC${s}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export interface GiftOrderInput { amountCents: number; buyerName: string; buyerEmail: string; recipientName: string; recipientContact: string; message: string }

/** The order as typed, checked against the salon's sale. Throws a short reason. */
export function cleanOrder(raw: unknown, sale: GiftSale): GiftOrderInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const amountCents = Math.round(Number(r.amountCents) || 0);
  if (!sale.amounts.includes(amountCents)) throw new Error('Please pick one of the amounts shown.');
  const buyerName = String(r.buyerName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const buyerEmail = String(r.buyerEmail ?? '').trim().toLowerCase().slice(0, 120);
  if (!buyerName) throw new Error('Please enter your name.');
  if (!EMAIL.test(buyerEmail)) throw new Error('Please enter a valid email for your receipt.');
  return {
    amountCents, buyerName, buyerEmail,
    recipientName: String(r.recipientName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
    recipientContact: String(r.recipientContact ?? '').trim().slice(0, 120),
    message: String(r.message ?? '').trim().slice(0, 300),
  };
}
