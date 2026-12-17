/**
 * rt469 — "KHÁCH GỬI ẢNH MẪU".
 *
 * A client who has a look in mind sends a photo AFTER booking (the booking page
 * itself is not touched: most clients never send one, and every extra box
 * before "Book" loses some of them). The salon decides once, in Settings, what
 * a design costs at each level — "Simple +$5–$10, Medium +$15–$25 …" — and the
 * client sees that range before sending. The tech then charges inside the range
 * the client already saw, so nobody has to message back and forth to confirm.
 *
 * Pure: the defaults per trade, cleaning what an owner saves and what a client
 * sends, and the range a choice adds. The service does the rest.
 */

export const DESIGN_KEY = 'design_photos';
export const MAX_PHOTOS = 3;
export const MAX_LEVELS = 5;
/** Photos are deleted this long after the visit. */
export const KEEP_DAYS = 90;
export const UNSURE = 'unsure';

export interface DesignLevel {
  key: string;
  name: string;
  example: string;
  minCents: number;
  maxCents: number;
  minutes: number;
}

export interface DesignSettings {
  enabled: boolean;
  /** false = the client only sends a photo; no levels, no prices shown. */
  showPrices: boolean;
  levels: DesignLevel[];
}

const L = (key: string, name: string, example: string, min: number, max: number, minutes: number): DesignLevel =>
  ({ key, name, example, minCents: min * 100, maxCents: max * 100, minutes });

/**
 * The trades where a client brings a picture of the look they want. Massage,
 * spa, dental, restaurants… never show "send a design photo": there is no
 * design to send, and the box would only confuse the client. The owner cannot
 * switch it on for those trades either (cleanDesignSettings).
 */
export const DESIGN_TRADES = ['NAIL', 'LASH', 'HAIR'] as const;
export function designAllowed(industry: string | null | undefined): boolean {
  return (DESIGN_TRADES as readonly string[]).includes(String(industry ?? '').toUpperCase());
}

/** What a new salon starts with, by trade. Only nail, lash and hair have it on. */
export function defaultDesignSettings(industry: string | null | undefined): DesignSettings {
  switch (String(industry ?? '').toUpperCase()) {
    case 'NAIL':
      return { enabled: true, showPrices: true, levels: [
        L('simple', 'Simple', 'French, ombre, 1–2 accent nails', 5, 10, 10),
        L('medium', 'Medium', 'Hand-painted, small stones', 15, 25, 20),
        L('full', 'Full art', 'Full set, 3D, charms', 30, 50, 40),
      ] };
    case 'LASH':
      return { enabled: true, showPrices: true, levels: [
        L('natural', 'Natural', 'Classic, light and soft', 0, 15, 0),
        L('hybrid', 'Hybrid', 'Fuller, a little texture', 15, 30, 15),
        L('volume', 'Volume', 'Dense, dramatic, wispy', 30, 50, 30),
      ] };
    case 'HAIR':
      return { enabled: true, showPrices: true, levels: [
        L('style', 'Cut / style', 'The shape in the photo', 0, 20, 0),
        L('color', 'Colour change', 'New colour, highlights', 30, 80, 45),
        L('complex', 'Complex', 'Balayage, colour correction', 80, 150, 90),
      ] };
    default:
      return { enabled: false, showPrices: true, levels: [] };
  }
}

const str = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cents = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(1_000_000, n)) : 0;
};
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

/**
 * What an owner saves, made safe. Missing → the trade's default. A level with
 * no name is dropped; min above max is swapped; keys stay unique.
 */
export function cleanDesignSettings(raw: unknown, industry: string | null | undefined): DesignSettings {
  const def = defaultDesignSettings(industry);
  // Not a design trade: always off, whatever was stored before the trade changed.
  if (!designAllowed(industry)) return { enabled: false, showPrices: true, levels: [] };
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<DesignSettings>;
  const seen = new Set<string>();
  const levels: DesignLevel[] = [];
  for (const x of Array.isArray(r.levels) ? r.levels : def.levels) {
    if (levels.length >= MAX_LEVELS) break;
    const name = str((x as DesignLevel)?.name, 40);
    if (!name) continue;
    let key = slug(str((x as DesignLevel)?.key, 24) || name) || `level-${levels.length + 1}`;
    if (key === UNSURE) key = `${key}-1`;
    while (seen.has(key)) key = `${key}-${levels.length + 1}`;
    seen.add(key);
    let a = cents((x as DesignLevel)?.minCents);
    let b = cents((x as DesignLevel)?.maxCents);
    if (a > b) [a, b] = [b, a];
    const minutes = Math.max(0, Math.min(240, Math.round(Number((x as DesignLevel)?.minutes) || 0)));
    levels.push({ key, name, example: str((x as DesignLevel)?.example, 80), minCents: a, maxCents: b, minutes });
  }
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : def.enabled,
    showPrices: typeof r.showPrices === 'boolean' ? r.showPrices : def.showPrices,
    levels,
  };
}

/** The range a choice adds: a level, or "not sure" = the whole span of the menu, no time. */
export function designRange(s: DesignSettings, level: string | null | undefined): { minCents: number; maxCents: number; minutes: number; name: string } | null {
  if (!s.showPrices || !s.levels.length || !level) return null;
  if (level === UNSURE) {
    return {
      minCents: Math.min(...s.levels.map((l) => l.minCents)),
      maxCents: Math.max(...s.levels.map((l) => l.maxCents)),
      minutes: 0,
      name: 'Not sure',
    };
  }
  const l = s.levels.find((x) => x.key === level);
  return l ? { minCents: l.minCents, maxCents: l.maxCents, minutes: l.minutes, name: l.name } : null;
}

export interface DesignInput { photos: string[]; level: string | null; note: string }

/**
 * What a client sends, made safe. Photos must be files this salon's upload
 * folder holds (`ownPrefix`): a link to anywhere else is dropped, so the page
 * can never be made to show someone else's picture. A level the menu does not
 * have becomes null.
 */
export function cleanDesignInput(raw: unknown, s: DesignSettings, ownPrefix: string): DesignInput {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { photos?: unknown; level?: unknown; note?: unknown };
  const photos = (Array.isArray(r.photos) ? r.photos : [])
    .map((p) => String(p ?? '').trim())
    .filter((p, i, a) => ownPrefix && p.startsWith(ownPrefix) && /^[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/i.test(p.slice(ownPrefix.length)) && a.indexOf(p) === i)
    .slice(0, MAX_PHOTOS);
  const lv = str(r.level, 30);
  const level = lv === UNSURE || s.levels.some((l) => l.key === lv) ? lv : null;
  return { photos, level: s.showPrices ? level : null, note: str(r.note, 300) };
}

/** The storage path of one of our files ("tenant/uuid.jpg"), for deleting it later. */
export function storagePath(url: string, publicBase: string | null): string | null {
  if (!publicBase || !url.startsWith(`${publicBase}/`)) return null;
  const rel = url.slice(publicBase.length + 1);
  return /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.[A-Za-z0-9]{2,5}$/.test(rel) ? rel : null;
}
