/**
 * rt607 — RECIPES: the layouts that are data, not code (web lib/design-recipe).
 * The browser holds the drawings; here we only say which looks a trade has,
 * how many photos each needs, and which three a post is offered. A trade with
 * no recipes yet keeps its compositions (design-style `composesFor`).
 *
 * The keys must match the web library — a web test reads this list and fails
 * if the two drift apart.
 */
import { freshLooks, shopWardrobe } from './shop-signature';

export interface RecipeRef { key: string; name: string; min: number }

const NAIL: RecipeRef[] = [
  { key: 'taped-polaroid', name: 'Ảnh dán băng keo', min: 1 }, { key: 'mag-cover', name: 'Bìa tạp chí', min: 1 },
  { key: 'arch-deep', name: 'Vòm trên nền đậm', min: 1 }, { key: 'zigzag-band', name: 'Dải màu răng cưa', min: 1 },
  { key: 'film-strip', name: 'Cuộn phim', min: 2 }, { key: 'checker-frame', name: 'Khung ca-rô', min: 1 },
  { key: 'plaid-label', name: 'Nền kẻ sọc, nhãn giấy', min: 1 }, { key: 'duo-overlap', name: 'Hai ảnh chồng nhau', min: 2 },
  { key: 'big-type', name: 'Chữ lớn, ảnh viên thuốc', min: 1 }, { key: 'circle-stamp', name: 'Ảnh tròn, ngôi sao', min: 1 },
  { key: 'side-rail', name: 'Cột tên dọc', min: 1 }, { key: 'note-card', name: 'Thẻ ảnh, ghi chú tay', min: 1 },
  { key: 'triptych', name: 'Ba ảnh dọc', min: 2 }, { key: 'corner-block', name: 'Khối màu xéo góc', min: 1 },
  { key: 'ticket', name: 'Thẻ mời', min: 1 }, { key: 'shade-row', name: 'Hàng màu sơn', min: 1 },
  { key: 'outline-type', name: 'Chữ viền trên ảnh', min: 1 }, { key: 'fanned-cards', name: 'Ba ảnh xoè quạt', min: 2 },
  { key: 'half-arch', name: 'Nửa vòm, chữ cắt dán', min: 1 }, { key: 'thin-frame', name: 'Khung mảnh sang trọng', min: 1 },
];

/** rt610: the looks a nail salon would not wear — for food, cafés, spas, lashes and hair, clinics and services. */
const MORE: RecipeRef[] = [
  { key: 'close-bands', name: 'Dải ảnh cận cảnh', min: 1 }, { key: 'soft-split', name: 'Nửa màu, nửa ảnh', min: 1 },
  { key: 'calm-band', name: 'Dải chữ tĩnh', min: 1 }, { key: 'paper-slip', name: 'Phiếu giấy ghi món', min: 1 },
  { key: 'dark-plate', name: 'Ảnh tròn nền tối', min: 1 }, { key: 'sticker-type', name: 'Chữ dán nổi', min: 1 },
  { key: 'kraft-label', name: 'Nhãn giấy kraft', min: 1 }, { key: 'clean-card', name: 'Thẻ trắng gọn', min: 1 },
];
const BY_KEY = new Map([...NAIL, ...MORE].map((r) => [r.key, r]));
const of = (keys: string): RecipeRef[] => keys.split(' ').map((k) => { const r = BY_KEY.get(k); if (!r) throw new Error(`recipe ${k}`); return r; });

/**
 * Each trade's own wardrobe, in its manner: beauty is close and soft, a spa is
 * still and editorial, food is loud and poster-like, a café is handmade, a
 * clinic or a service is clean. The order is the order the feed walks in, so
 * neighbours are of different manners.
 */
const BEAUTY = of('close-bands mag-cover taped-polaroid arch-deep soft-split circle-stamp side-rail note-card triptych thin-frame half-arch fanned-cards duo-overlap plaid-label ticket outline-type');
const CALM = of('calm-band arch-deep soft-split thin-frame circle-stamp close-bands mag-cover half-arch triptych note-card ticket duo-overlap side-rail');
const FOOD = of('paper-slip zigzag-band dark-plate big-type sticker-type corner-block mag-cover checker-frame outline-type film-strip side-rail duo-overlap fanned-cards taped-polaroid');
const CAFE = of('kraft-label taped-polaroid plaid-label paper-slip checker-frame note-card circle-stamp triptych half-arch ticket duo-overlap zigzag-band dark-plate');
const CLEAN = of('clean-card soft-split calm-band ticket circle-stamp half-arch side-rail big-type corner-block mag-cover duo-overlap thin-frame');

export const RECIPES_BY_TRADE: Record<string, RecipeRef[]> = {
  NAIL, LASH: BEAUTY, HAIR: BEAUTY, SPA: CALM, MASSAGE: CALM,
  RESTAURANT: FOOD, FAST_FOOD: FOOD, CAFE,
  DENTAL: CLEAN, REAL_ESTATE: CLEAN, SERVICE: CLEAN,
};

/**
 * Three looks for a photo post of this trade. The three are taken a third of the list apart, so they differ
 * in manner (not three scrapbook pages), and the start moves with `index`, so
 * a salon's feed walks through the whole library before a look returns.
 * A look that needs more photos than the post has is left out. Pure.
 */
export function recipesFor(tradeKey: string | null | undefined, photos: number, index = 0, shop?: { id: string; looks?: readonly string[] } | null): RecipeRef[] {
  // rt610: a trade we have no wardrobe for wears the clean one, as it wears the service compositions
  const ok = (RECIPES_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? CLEAN).filter((r) => photos >= r.min);
  if (ok.length < 3) return [];
  // rt621: a shop wears its own cut of the trade's looks, in its own order, and not what it wore last
  if (shop?.id) return freshLooks(shopWardrobe(shop.id, ok), index, shop.looks ?? []);
  const n = ok.length; const k = ((index % n) + n) % n; const step = Math.floor(n / 3);
  return [0, 1, 2].map((i) => ok[(k + i * step) % n]);
}
