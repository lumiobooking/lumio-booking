/**
 * rt407 — WHICH BOOKING LINK, IF ANY, MAY GO OUT FOR THIS SALON.
 *
 * "Có rất nhiều khách hàng làm marketing bên tôi nhưng không dùng hệ thống
 * booking của tôi, nên cần có chế độ bật tắt để không gắn nhầm link booking."
 *
 * One setting per salon, read by everything that prints, checks or points at a
 * booking link (designed posts, Google buttons, ad plans, the booking-button
 * check):
 *   lumio — the salon's Lumio booking page;
 *   own   — a link the salon gave (another booking system, its own site);
 *   off   — no booking link anywhere;
 *   auto  — (nothing chosen yet) the Lumio page ONLY when the salon can really
 *           be booked on Lumio (it has a service switched on); otherwise off.
 * So a marketing-only client that never set up booking gets no Lumio link by
 * default, and one choice turns it off for good.
 */
import { publicWebBase } from './public-url.util';

export const BOOKING_LINK_KEY = 'booking_link';
export type BookingLinkMode = 'auto' | 'lumio' | 'own' | 'off';
export interface BookingLinkSetting { mode: BookingLinkMode; url: string }
export interface BookingLink { url: string | null; source: 'lumio' | 'own' | 'off'; mode: BookingLinkMode; lumioUrl: string | null; canBookOnLumio: boolean }

const HTTPS = /^https:\/\/[^\s<>"']{4,300}$/i;

/** A plain https address on a real host name: no other scheme smuggled in, no login part. */
function realLink(url: string): boolean {
  if (!HTTPS.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname);
  } catch { return false; }
}

export function cleanBookingLink(raw: unknown): BookingLinkSetting {
  const o = (raw ?? {}) as { mode?: unknown; url?: unknown };
  const mode = (['auto', 'lumio', 'own', 'off'] as const).includes(o.mode as BookingLinkMode) ? (o.mode as BookingLinkMode) : 'auto';
  let url = String(o.url ?? '').trim();
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  url = url.replace(/^http:\/\//i, 'https://');
  return { mode, url: realLink(url) ? url : '' };
}

/** Problems with a choice, in words. Empty = can be saved. */
export function bookingLinkProblems(s: BookingLinkSetting, rawUrl: unknown): string[] {
  if (s.mode === 'own' && !s.url) return [String(rawUrl ?? '').trim() ? 'Link đặt lịch riêng không hợp lệ. Dán đầy đủ, ví dụ https://tiem.com/book.' : 'Chọn "link riêng" thì phải dán link đặt lịch của tiệm.'];
  return [];
}

export function resolveBookingLink(setting: BookingLinkSetting, lumioUrl: string | null, canBookOnLumio: boolean): BookingLink {
  const base = { mode: setting.mode, lumioUrl, canBookOnLumio };
  if (setting.mode === 'off') return { ...base, url: null, source: 'off' };
  if (setting.mode === 'own') return setting.url ? { ...base, url: setting.url, source: 'own' } : { ...base, url: null, source: 'off' };
  if (setting.mode === 'lumio') return lumioUrl ? { ...base, url: lumioUrl, source: 'lumio' } : { ...base, url: null, source: 'off' };
  return lumioUrl && canBookOnLumio ? { ...base, url: lumioUrl, source: 'lumio' } : { ...base, url: null, source: 'off' };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
/** The link for ONE salon. Every read is fenced by that salon's id. */
export async function bookingLinkFor(prisma: Db, tenantId: string): Promise<BookingLink> {
  // Each read stands alone: one that fails (or a store that lacks the table) reads as "nothing".
  const safe = async <T>(fn: () => Promise<T>, none: T): Promise<T> => { try { return await fn(); } catch { return none; } };
  const [t, row, services] = await Promise.all([
    safe<{ slug?: string | null } | null>(() => prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } }), null),
    safe<{ value?: unknown } | null>(() => prisma.setting.findFirst({ where: { tenantId, key: BOOKING_LINK_KEY }, select: { value: true } }), null),
    safe<number>(() => prisma.service.count({ where: { tenantId, isActive: true } }), 0),
  ]);
  const lumioUrl = t?.slug ? `${publicWebBase()}/book/${t.slug}` : null;
  return resolveBookingLink(cleanBookingLink(row?.value), lumioUrl, Number(services) > 0);
}
