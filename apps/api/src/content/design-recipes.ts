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
import { TOPIC_AIRY, TOPIC_TALL, handLooks, topicRefs } from './design-topics';

/** min: how many DIFFERENT photos the drawing shows. rt766: a look with two windows is not offered to a post of one photo — it would show the same picture twice (a test counts the windows). */
export interface RecipeRef { key: string; name: string; min: number }

const NAIL: RecipeRef[] = [
  { key: 'taped-polaroid', name: 'Ảnh dán băng keo', min: 1 }, { key: 'mag-cover', name: 'Bìa tạp chí', min: 1 },
  { key: 'arch-deep', name: 'Vòm trên nền đậm', min: 1 }, { key: 'zigzag-band', name: 'Dải màu răng cưa', min: 1 },
  { key: 'film-strip', name: 'Cuộn phim', min: 3 }, { key: 'checker-frame', name: 'Khung ca-rô', min: 1 },
  { key: 'plaid-label', name: 'Nền kẻ sọc, nhãn giấy', min: 1 }, { key: 'duo-overlap', name: 'Hai ảnh chồng nhau', min: 2 },
  { key: 'big-type', name: 'Chữ lớn, ảnh viên thuốc', min: 1 }, { key: 'circle-stamp', name: 'Ảnh tròn, ngôi sao', min: 1 },
  { key: 'side-rail', name: 'Cột tên dọc', min: 1 }, { key: 'note-card', name: 'Thẻ ảnh, ghi chú tay', min: 1 },
  { key: 'triptych', name: 'Ba ảnh dọc', min: 3 }, { key: 'corner-block', name: 'Khối màu xéo góc', min: 1 },
  { key: 'ticket', name: 'Thẻ mời', min: 1 }, { key: 'shade-row', name: 'Hàng màu sơn', min: 1 },
  { key: 'outline-type', name: 'Chữ viền trên ảnh', min: 1 }, { key: 'fanned-cards', name: 'Ba ảnh xoè quạt', min: 3 },
  { key: 'half-arch', name: 'Nửa vòm, chữ cắt dán', min: 1 }, { key: 'thin-frame', name: 'Khung mảnh sang trọng', min: 1 },
];

/** rt610: the looks a nail salon would not wear — for food, cafés, spas, lashes and hair, clinics and services. */
const MORE: RecipeRef[] = [
  { key: 'close-bands', name: 'Dải ảnh cận cảnh', min: 2 }, { key: 'soft-split', name: 'Nửa màu, nửa ảnh', min: 1 },
  { key: 'calm-band', name: 'Dải chữ tĩnh', min: 1 }, { key: 'paper-slip', name: 'Phiếu giấy ghi món', min: 1 },
  { key: 'dark-plate', name: 'Ảnh tròn nền tối', min: 1 }, { key: 'sticker-type', name: 'Chữ dán nổi', min: 1 },
  { key: 'kraft-label', name: 'Nhãn giấy kraft', min: 1 }, { key: 'clean-card', name: 'Thẻ trắng gọn', min: 1 },
];
/**
 * rt691: twenty looks made by hand (paper, tape, scissors, a pen, a stamp) — web lib/design-recipes-craft.
 * Every trade wears them beside its own; a few do not suit every trade and are left out there.
 */
const CRAFT: RecipeRef[] = [
  { key: 'craft-taped-print', name: 'Ảnh in dán băng dính', min: 1 }, { key: 'craft-instant-stack', name: 'Ba ảnh lấy liền xếp chồng', min: 3 },
  { key: 'craft-torn-edge', name: 'Mép giấy xé', min: 1 }, { key: 'craft-shade-dabs', name: 'Vệt màu bên ảnh', min: 1 },
  { key: 'craft-brush-swipe', name: 'Vệt cọ làm nền chữ', min: 1 }, { key: 'craft-appointment', name: 'Thẻ hẹn viết tay', min: 1 },
  { key: 'craft-sticky-notes', name: 'Giấy nhớ dán quanh ảnh', min: 1 }, { key: 'craft-film-ring', name: 'Dải phim khoanh bút đỏ', min: 3 },
  { key: 'craft-cut-letters', name: 'Chữ cắt dán từ báo', min: 1 }, { key: 'craft-rubber-stamp', name: 'Con dấu và thẻ giấy', min: 1 },
  { key: 'craft-notebook', name: 'Trang sổ tay ghi chú', min: 1 }, { key: 'craft-riso', name: 'In hai màu, in lệch khuôn', min: 1 },
  { key: 'craft-this-or-that', name: 'Chọn một trong hai', min: 2 }, { key: 'craft-pinned-note', name: 'Mảnh giấy ghim trên ảnh', min: 1 },
  { key: 'craft-typed-letter', name: 'Lá thư đánh máy kẹp ảnh', min: 1 }, { key: 'craft-paper-ticket', name: 'Vé giấy có lỗ bấm', min: 1 },
  { key: 'craft-paper-cut', name: 'Giấy màu cắt kéo', min: 1 }, { key: 'craft-specimen', name: 'Ảnh gắn góc, nhãn giấy', min: 1 },
  { key: 'craft-calendar', name: 'Tờ lịch xé', min: 1 }, { key: 'craft-washi-grid', name: 'Lưới ảnh dán băng washi', min: 4 },
];
/**
 * rt692: a designer's collection for each manner — six looks a print designer makes FOR that trade
 * (web lib/design-recipes-pro): editorial for beauty, quiet luxury for calm, menu-and-poster for food,
 * indie print for a café, clear-and-trusted for a clinic or a service.
 */
const P = (key: string, name: string, min = 1): RecipeRef => ({ key, name, min });
const PRO: Record<'BEAUTY' | 'CALM' | 'FOOD' | 'CAFE' | 'CLEAN', RecipeRef[]> = {
  BEAUTY: [P('pro-gallery-mat', 'Khung tranh phòng trưng bày'), P('pro-poster-rule', 'Áp phích kẻ dòng'), P('pro-pill-column', 'Ảnh viên thuốc, cột chữ'), P('pro-block-overlap', 'Khối màu đè lên ảnh'), P('pro-twin-crop', 'Hai khung cận, thẻ chữ', 2), P('pro-caption-rail', 'Ảnh lớn, dải chú thích')],
  CALM: [P('pro-moon', 'Vầng trăng'), P('pro-triple-arch', 'Ba ô cửa vòm', 3), P('pro-horizon', 'Đường chân trời'), P('pro-inset-frame', 'Khung mảnh lồng trong ảnh'), P('pro-quiet-column', 'Cột ảnh tĩnh'), P('pro-pebbles', 'Đá cuội')],
  FOOD: [P('pro-menu-board', 'Bảng thực đơn nền tối'), P('pro-big-plate', 'Đĩa lớn tràn lề'), P('pro-heat-split', 'Nửa màu đậm, nửa ảnh'), P('pro-window-grid', 'Một lớn, hai nhỏ', 3), P('pro-round-badge', 'Huy hiệu tròn trên ảnh'), P('pro-chalkboard', 'Bảng phấn quán ăn')],
  CAFE: [P('pro-two-ink-arch', 'Vòm in hai màu mực'), P('pro-menu-card', 'Thẻ thực đơn viền đôi'), P('pro-postcard', 'Bưu thiếp viết tay'), P('pro-shelf', 'Hai ô vòm trên kệ', 2), P('pro-morning-paper', 'Trang báo buổi sáng'), P('pro-cup-rings', 'Vệt đáy ly trên giấy')],
  CLEAN: [P('pro-top-bar', 'Thanh màu trên, nút tròn'), P('pro-side-panel', 'Nền màu nhạt, ảnh bo góc'), P('pro-bottom-card', 'Thẻ trắng dưới ảnh'), P('pro-two-circles', 'Hai hình tròn'), P('pro-fine-grid', 'Nền kẻ ô mảnh'), P('pro-accent-frame', 'Khung màu thương hiệu')],
};
/**
 * Spread a trade's designer looks evenly through its list, the first of them second in line — so a shop
 * meets one every few posts and the trade's own first look stays first. Pure.
 */
export function withPro(list: readonly RecipeRef[], pro: readonly RecipeRef[]): RecipeRef[] {
  const step = Math.max(2, Math.floor(list.length / Math.max(1, pro.length))); const out: RecipeRef[] = []; let next = 0;
  list.forEach((r, i) => { out.push(r); if (i % step === 0 && next < pro.length) { out.push(pro[next]); next += 1; } });
  return [...out, ...pro.slice(next)];
}
const BY_KEY = new Map([...NAIL, ...MORE, ...CRAFT, ...Object.values(PRO).flat()].map((r) => [r.key, r]));
/**
 * A trade's own looks with the hand-made ones woven between them — one of its own, one made by hand — so the
 * feed never shows two scrapbook pages running, and the trade's first look stays its first. `start` turns the
 * hand-made list so two trades do not meet them in the same order; `skip` leaves out what does not suit. Pure.
 */
export function withCraft(own: readonly RecipeRef[], start: number, skip: readonly string[] = []): RecipeRef[] {
  const craft = CRAFT.filter((r) => !skip.includes(r.key)); const n = craft.length;
  const turned = craft.map((_, i) => craft[(i + start) % n]); const out: RecipeRef[] = [];
  for (let i = 0; i < Math.max(own.length, n); i += 1) { if (own[i]) out.push(own[i]); if (turned[i]) out.push(turned[i]); }
  return out;
}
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

// rt691: paint dabs are a salon's; cut-out letters and a two-ink print are too loud for a clinic or a service
const NOT_FOOD = ['craft-shade-dabs']; const NOT_CLEAN = ['craft-shade-dabs', 'craft-riso', 'craft-cut-letters'];
const NAIL_ALL = withPro(withCraft(NAIL, 0), PRO.BEAUTY); const BEAUTY_ALL = withPro(withCraft(BEAUTY, 3), PRO.BEAUTY); const CALM_ALL = withPro(withCraft(CALM, 7, ['craft-cut-letters']), PRO.CALM);
const FOOD_ALL = withPro(withCraft(FOOD, 11, NOT_FOOD), PRO.FOOD); const CAFE_ALL = withPro(withCraft(CAFE, 5, NOT_FOOD), PRO.CAFE); const CLEAN_ALL = withPro(withCraft(CLEAN, 9, NOT_CLEAN), PRO.CLEAN);
export const RECIPES_BY_TRADE: Record<string, RecipeRef[]> = {
  NAIL: NAIL_ALL, LASH: BEAUTY_ALL, HAIR: BEAUTY_ALL, SPA: CALM_ALL, MASSAGE: CALM_ALL,
  RESTAURANT: FOOD_ALL, FAST_FOOD: FOOD_ALL, CAFE: CAFE_ALL,
  DENTAL: CLEAN_ALL, REAL_ESTATE: CLEAN_ALL, SERVICE: CLEAN_ALL,
};

const NEEDS = new Map<string, number>([...[...BY_KEY.values()], ...Object.keys(RECIPES_BY_TRADE).flatMap((t) => topicRefs(t))].map((r) => [r.key, r.min]));

/**
 * rt721: looks whose photo (or big headline) covers less than 45% of the page (35% for one built of two). Alone at 4:5 they are calm pages with
 * room to breathe; as one small tile among several the picture is lost in the middle. So they are offered only to a
 * post of ONE picture. The list is measured, not chosen: a test compares it with the drawings (look-fill.ts).
 */
export const AIRY = new Set([...'arch-deep craft-shade-dabs craft-appointment craft-sticky-notes craft-film-ring craft-notebook craft-typed-letter craft-paper-cut craft-specimen craft-calendar pro-gallery-mat pro-poster-rule pro-pill-column pro-block-overlap pro-moon pro-triple-arch pro-quiet-column pro-pebbles pro-two-ink-arch pro-menu-card pro-postcard pro-shelf pro-morning-paper pro-cup-rings pro-top-bar pro-side-panel pro-two-circles pro-fine-grid pro-accent-frame'.split(' '), ...TOPIC_AIRY]);
/** rt721: looks with a photo that fills the tall cover of a three-picture post (web lib `fillsLead`). */
export const TALL = new Set([...'mag-cover zigzag-band side-rail note-card corner-block ticket outline-type thin-frame soft-split calm-band paper-slip sticker-type craft-torn-edge craft-brush-swipe craft-pinned-note craft-paper-ticket pro-caption-rail pro-horizon pro-inset-frame pro-heat-split pro-round-badge pro-bottom-card'.split(' '), ...TOPIC_TALL]);
/** rt721: looks whose card stands over the middle of the photo, so the nails or the dish cannot be seen: offered to no post (measured too: `subjectHidden`). */
export const HIDES = new Set(['craft-pinned-note']);
/**
 * rt766: looks the machine no longer chooses by itself — a thin or bookish headline on pale paper, or a small picture in a
 * page of empty space. The CEO turned that manner down twice (rt741, rt762), and it still came out one turn in three. They
 * stay in the library for a person to pick, and a post already wearing one keeps it unless the machine may draw it again
 * (hand-restyle). The list is read off the drawings by a test: headline face, or AIRY.
 */
export const QUIET = new Set([...'mag-cover arch-deep checker-frame plaid-label circle-stamp side-rail triptych ticket shade-row fanned-cards thin-frame close-bands soft-split calm-band kraft-label craft-instant-stack craft-torn-edge craft-shade-dabs craft-appointment craft-sticky-notes craft-film-ring craft-notebook craft-typed-letter craft-paper-cut craft-specimen craft-calendar pro-gallery-mat pro-poster-rule pro-pill-column pro-block-overlap pro-twin-crop pro-caption-rail pro-moon pro-triple-arch pro-horizon pro-inset-frame pro-quiet-column pro-pebbles pro-two-ink-arch pro-menu-card pro-postcard pro-shelf pro-morning-paper pro-cup-rings pro-top-bar pro-side-panel pro-two-circles pro-fine-grid pro-accent-frame'.split(' ')]);
/** May the machine choose this look by itself for a post of this many photos? Looks it does not know (learned ones) are judged by their layers. Pure. */
/** rt767: words written straight across the middle of the photo, where the product is. Staff may still choose it. */
export const ACROSS = new Set(['outline-type']);
export function autoLook(key: string, photos: number): boolean { const n = NEEDS.get(key); return !QUIET.has(key) && !ACROSS.has(key) && (n === undefined || photos >= n); }

/** Does this look hold up in a post of this many pictures? Pure. */
export function suitsCount(key: string, pictures: number): boolean { return !HIDES.has(key) && (pictures === 3 ? TALL.has(key) : pictures < 2 || !AIRY.has(key)); }

/**
 * Three looks for a photo post of this trade. The three are taken a third of the list apart, so they differ
 * in manner (not three scrapbook pages), and the start moves with `index`, so
 * a salon's feed walks through the whole library before a look returns.
 * A look that needs more photos than the post has is left out, and so is one that would look small or be cut in a
 * post of this many `pictures` (rt721; when none is given, three photos go to Facebook as four squares). Pure.
 */
export function recipesFor(tradeKey: string | null | undefined, photos: number, index = 0, shop?: { id: string; looks?: readonly string[] } | null, pictures: number = photos === 3 ? 4 : photos, /** rt740: what the post is for (design-topics purposeOf) */ purpose: string | null = null): RecipeRef[] {
  // rt767: with a purpose the older library is worn one turn in three, so it walks one step each time it is worn — stepping by
  // three through a wardrobe of nine would meet the same three starts for ever
  const general = generalLooks(tradeKey, photos, purpose ? Math.floor(index / 3) : index, shop, pictures, !!purpose);
  if (!purpose) return general;
  // rt743: every post is made by hand (the CEO, 30/12/2026) — two sheets for its day or subject and a plain one; one turn in three
  // the last is a look of the trade's older library, so a feed is not all of one manner
  const made = handLooks(tradeKey, purpose, { suits: (k) => suitsCount(k, pictures), photos, turn: index, shop });
  return (((Math.floor(index) % 3) + 3) % 3 === 2 ? [...made.slice(0, 2), ...general, ...made.slice(2)] : [...made, ...general]).slice(0, 3);
}
function generalLooks(tradeKey: string | null | undefined, photos: number, index: number, shop: { id: string; looks?: readonly string[] } | null | undefined, pictures: number, auto = false): RecipeRef[] {
  // rt610: a trade we have no wardrobe for wears the clean one, as it wears the service compositions
  const ok = (RECIPES_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? CLEAN_ALL).filter((r) => photos >= r.min && suitsCount(r.key, pictures) && (!auto || autoLook(r.key, photos)));
  if (ok.length < 3) return [];
  // rt621: a shop wears its own cut of the trade's looks, in its own order, and not what it wore last
  if (shop?.id) return freshLooks(shopWardrobe(shop.id, ok), index, shop.looks ?? []);
  const n = ok.length; const k = ((index % n) + n) % n; const step = Math.floor(n / 3);
  return [0, 1, 2].map((i) => ok[(k + i * step) % n]);
}
