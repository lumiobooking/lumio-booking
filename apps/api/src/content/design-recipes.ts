/**
 * rt607 — RECIPES: the layouts that are data, not code (web lib/design-recipe).
 * The browser holds the drawings; here we only say which looks a trade has,
 * how many photos each needs, and which three a post is offered. A trade with
 * no recipes yet keeps its compositions (design-style `composesFor`).
 *
 * The keys must match the web library — a web test reads this list and fails
 * if the two drift apart.
 */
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

export const RECIPES_BY_TRADE: Record<string, RecipeRef[]> = { NAIL };

/**
 * Three looks for a photo post of this trade, or none when the trade has no
 * recipes yet. The three are taken a third of the list apart, so they differ
 * in manner (not three scrapbook pages), and the start moves with `index`, so
 * a salon's feed walks through the whole library before a look returns.
 * A look that needs more photos than the post has is left out. Pure.
 */
export function recipesFor(tradeKey: string | null | undefined, photos: number, index = 0): RecipeRef[] {
  const ok = (RECIPES_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? []).filter((r) => photos >= r.min);
  if (ok.length < 3) return [];
  const n = ok.length; const k = ((index % n) + n) % n; const step = Math.floor(n / 3);
  return [0, 1, 2].map((i) => ok[(k + i * step) % n]);
}
