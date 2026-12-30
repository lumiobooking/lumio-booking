/**
 * rt367 — DESIGN BY TRADE, AND BY WHAT IS IN THE PICTURE.
 *
 * A nail set, a spa room, a bowl of phở and a house for sale do not want the
 * same cover or the same cut. Each trade gets its own house style — type,
 * layouts, pace, transitions, music mood, call to action, colours when the
 * salon has none — and each picture is laid out around what the AI saw in it:
 * where the subject is (the words go where it is not), whether the space for
 * the words is light or dark, and what kind of shot it is. Pure; tested.
 */

export type Look = 'clean' | 'bold' | 'dark';
export type Layout = 'card' | 'scrim' | 'band' | 'editorial';
export type Place = 'top' | 'bottom';
export type TypeFace = 'modern' | 'editorial' | 'friendly' | 'clinical';
export type Transition = 'fade' | 'slide' | 'zoom';
export type Mood = 'soft' | 'calm' | 'warm' | 'upbeat' | 'elegant';
/** rt368: the trend pack's touches (see TREND_PACK). */
export type Fx = 'sparkle' | 'grain' | 'scribble';

/**
 * The trend pack the designs follow — refreshed each season so nothing looks
 * like last year's template. Winter 2026/27: kinetic word-by-word type,
 * frosted-glass panels, oversized type-led openers, film grain and editorial
 * grids, rhinestone sparkle for beauty, hand-drawn marks, loops that replay
 * seamlessly; music in today's short-video styles (lo-fi house, UK garage,
 * slowed dreamy keys, ambient).
 */
export const TREND_PACK = '2026-w';

export type Shot = 'closeup' | 'wide' | 'person' | 'flatlay' | 'before_after' | 'process' | 'ambience' | 'other';
export const SHOTS: readonly Shot[] = ['closeup', 'wide', 'person', 'flatlay', 'before_after', 'process', 'ambience', 'other'];

/** What the AI saw of the picture's composition: subject centre (0–1), tone of the free space, kind of shot. */
export interface Framing { fx: number; fy: number; tone: 'light' | 'dark'; shot: Shot }

export interface IndustryStyle {
  key: string;
  /** cover layouts this trade wears well, in order of preference */
  layouts: Layout[];
  type: TypeFace;
  /** seconds a photo holds in a photo reel; longest stretch of one clip when several are cut together */
  photoHold: number; clipMax: number;
  transition: Transition;
  /** how far the slow camera move goes: gentle trades barely drift */
  motion: number;
  mood: Mood;
  /** used only when the salon set no colour of its own */
  accent: string;
  cta: { vi: string; en: string; fr: string };
  /** which kinds of picture lead a post, best first (the AI's categories) */
  leadOrder: string[];
  /** rt368: finishing touches of the current trend pack — rhinestone glints, film grain, a hand-drawn stroke */
  fx: Fx[];
  /** for the AI that reads pictures and writes the words: what this trade calls good */
  brief: string;
  label: string;
}

const BEAUTY_LEAD = ['result', 'process', 'interior', 'team', 'product', 'promo', 'other', 'food'];
const FOOD_LEAD = ['food', 'interior', 'process', 'team', 'product', 'promo', 'other', 'result'];

export const INDUSTRY_STYLES: Record<string, IndustryStyle> = {
  NAIL: {
    key: 'NAIL', label: 'tiệm nail', layouts: ['card', 'editorial', 'scrim'], type: 'modern',
    fx: ['sparkle', 'scribble'],
    photoHold: 2.2, clipMax: 4, transition: 'fade', motion: 0.06, mood: 'soft', accent: '#C2577A',
    cta: { vi: 'Đặt lịch làm móng', en: 'Book your nails', fr: 'Réservez vos ongles' }, leadOrder: BEAUTY_LEAD,
    brief: 'Nail salon. Good content: sharp close-ups of finished nails (shape, colour, nail art, chrome, gems), hands posed against a clean background, the technician painting detail. Words never cover the nails.',
  },
  LASH: {
    key: 'LASH', label: 'tiệm mi, chân mày', layouts: ['editorial', 'card', 'scrim'], type: 'editorial',
    fx: ['sparkle', 'grain'],
    photoHold: 2.6, clipMax: 4, transition: 'fade', motion: 0.04, mood: 'elegant', accent: '#8A6A5C',
    cta: { vi: 'Đặt lịch nối mi', en: 'Book your lashes', fr: 'Réservez vos cils' }, leadOrder: BEAUTY_LEAD,
    brief: 'Lash and brow studio. Good content: eye close-ups showing lash mapping and volume, brow shape, before/after. Clean, soft, premium. Words never cover the eyes.',
  },
  HAIR: {
    key: 'HAIR', label: 'tiệm tóc', layouts: ['scrim', 'band', 'card'], type: 'modern',
    fx: ['scribble'],
    photoHold: 2.0, clipMax: 4, transition: 'slide', motion: 0.07, mood: 'upbeat', accent: '#3B5BDB',
    cta: { vi: 'Đặt lịch làm tóc', en: 'Book your cut', fr: 'Réservez votre coupe' }, leadOrder: BEAUTY_LEAD,
    brief: 'Hair salon. Good content: finished cuts and colour from the side or back, movement and shine, before/after, the stylist at work. Words never cover the face or hair.',
  },
  SPA: {
    key: 'SPA', label: 'spa', layouts: ['editorial', 'scrim', 'card'], type: 'editorial',
    fx: ['grain'],
    photoHold: 3.0, clipMax: 5, transition: 'fade', motion: 0.03, mood: 'calm', accent: '#5E7D6E',
    cta: { vi: 'Đặt lịch thư giãn', en: 'Book your treatment', fr: 'Réservez votre soin' }, leadOrder: ['interior', 'process', 'result', 'product', 'team', 'promo', 'other', 'food'],
    brief: 'Spa. Good content: calm rooms, soft light, treatments in progress, products, natural textures. Slow, quiet, premium — never loud.',
  },
  MASSAGE: {
    key: 'MASSAGE', label: 'tiệm massage', layouts: ['editorial', 'scrim', 'card'], type: 'editorial',
    fx: ['grain'],
    photoHold: 3.0, clipMax: 5, transition: 'fade', motion: 0.03, mood: 'calm', accent: '#6B5B4B',
    cta: { vi: 'Đặt lịch massage', en: 'Book a massage', fr: 'Réservez un massage' }, leadOrder: ['interior', 'process', 'result', 'product', 'team', 'promo', 'other', 'food'],
    brief: 'Massage studio. Good content: treatment rooms, hands at work, stones, oils, towels, relaxed atmosphere. Calm and tasteful — never suggestive.',
  },
  DENTAL: {
    key: 'DENTAL', label: 'nha khoa, phòng khám', layouts: ['card', 'band', 'scrim'], type: 'clinical',
    fx: [],
    photoHold: 2.6, clipMax: 5, transition: 'slide', motion: 0.03, mood: 'soft', accent: '#1C7ED6',
    cta: { vi: 'Đặt hẹn khám', en: 'Book a visit', fr: 'Prenez rendez-vous' }, leadOrder: ['team', 'interior', 'result', 'process', 'product', 'promo', 'other', 'food'],
    brief: 'Dental clinic. Good content: the team, clean modern rooms and equipment, smiles, explained treatments. Trustworthy, clean, calm — nothing graphic, no medical promises.',
  },
  RESTAURANT: {
    key: 'RESTAURANT', label: 'nhà hàng', layouts: ['scrim', 'band', 'editorial'], type: 'editorial',
    fx: ['grain'],
    photoHold: 1.9, clipMax: 3.5, transition: 'zoom', motion: 0.08, mood: 'warm', accent: '#C0392B',
    cta: { vi: 'Đặt bàn ngay', en: 'Reserve a table', fr: 'Réservez une table' }, leadOrder: FOOD_LEAD,
    brief: 'Restaurant. Good content: the dish as hero (steam, sauce, texture, close and appetising), plating, the dining room, the chef at work. Warm light. Words never cover the food.',
  },
  FAST_FOOD: {
    key: 'FAST_FOOD', label: 'quán ăn', layouts: ['band', 'scrim', 'card'], type: 'friendly',
    fx: ['scribble'],
    photoHold: 1.6, clipMax: 3, transition: 'zoom', motion: 0.09, mood: 'upbeat', accent: '#E8590C',
    cta: { vi: 'Đặt món ngay', en: 'Order now', fr: 'Commandez' }, leadOrder: FOOD_LEAD,
    brief: 'Eatery / takeaway. Good content: the food big and close, bold and fast, combos, the counter. Energetic. Words never cover the food.',
  },
  CAFE: {
    key: 'CAFE', label: 'quán cà phê', layouts: ['editorial', 'card', 'scrim'], type: 'friendly',
    fx: ['grain', 'scribble'],
    photoHold: 2.4, clipMax: 4, transition: 'fade', motion: 0.05, mood: 'warm', accent: '#8D5B3E',
    cta: { vi: 'Ghé quán nhé', en: 'Visit us today', fr: 'Passez nous voir' }, leadOrder: FOOD_LEAD,
    brief: 'Café. Good content: drinks and pastries close up, latte art, cosy corners, the barista. Warm and relaxed. Words never cover the drink.',
  },
  REAL_ESTATE: {
    key: 'REAL_ESTATE', label: 'bất động sản', layouts: ['band', 'editorial', 'scrim'], type: 'clinical',
    fx: ['grain'],
    photoHold: 3.0, clipMax: 5, transition: 'slide', motion: 0.05, mood: 'elegant', accent: '#1F3A5F',
    cta: { vi: 'Đặt lịch xem nhà', en: 'Book a viewing', fr: 'Réservez une visite' }, leadOrder: ['interior', 'other', 'team', 'promo', 'product', 'result', 'process', 'food'],
    brief: 'Real estate. Good content: wide, straight, bright rooms and façades, views, key features. Calm, premium, accurate — no invented prices or claims.',
  },
  SERVICE: {
    key: 'SERVICE', label: 'doanh nghiệp dịch vụ', layouts: ['card', 'scrim', 'band'], type: 'modern',
    fx: ['scribble'],
    photoHold: 2.4, clipMax: 4, transition: 'fade', motion: 0.05, mood: 'soft', accent: '#5B3FD9',
    cta: { vi: 'Đặt lịch ngay', en: 'Book now', fr: 'Réservez' }, leadOrder: BEAUTY_LEAD,
    brief: 'Local service business. Good content: the result of the work, the team, the place. Clean and clear.',
  },
};

/** rt738: a trade this table does not know is a general business, not a nail salon ("Book your nails" on somebody else's post). No trade at all is still the platform's first one. */
export function styleFor(industry: string | null | undefined): IndustryStyle {
  const k = String(industry ?? '').toUpperCase();
  return INDUSTRY_STYLES[k] ?? (!k || k === 'SALON' || k.startsWith('NAIL') ? INDUSTRY_STYLES.NAIL : INDUSTRY_STYLES.SERVICE);
}

const clamp01 = (n: unknown, d = 0.5) => { const x = Number(n); return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d; };

/** The AI's composition reading, made safe. Anything missing reads as "subject in the middle". */
export function cleanFraming(v: unknown): Framing | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const focus = Array.isArray(o.focus) ? o.focus : [o.fx, o.fy];
  const shot = (SHOTS as readonly string[]).includes(String(o.shot)) ? (o.shot as Shot) : 'other';
  return { fx: clamp01(focus[0]), fy: clamp01(focus[1]), tone: o.tone === 'dark' ? 'dark' : 'light', shot };
}

/**
 * Where the words go: away from the subject. A subject in the lower part of
 * the frame sends them up; otherwise they sit at the bottom, where people
 * expect them. Pure.
 */
export function placeFor(f: Framing | null): Place {
  if (!f) return 'bottom';
  return f.fy >= 0.58 ? 'top' : 'bottom';
}

/**
 * Which layout this post wears: the trade's own, rotated across posts for
 * variety, but a busy close-up keeps to a layout that sits on a panel or a
 * scrim (never loose type over detail), and a before/after keeps a band so
 * both halves stay visible. Pure.
 */
export function layoutFor(style: IndustryStyle, f: Framing | null, index: number): Layout {
  const pick = style.layouts[index % style.layouts.length];
  if (f?.shot === 'before_after') return style.layouts.includes('band') ? 'band' : 'card';
  if (pick === 'editorial' && f && (f.shot === 'closeup' || f.shot === 'flatlay') && f.tone === 'dark') return 'scrim';
  return pick;
}

/** The look the older drawing code knows, matched to the layout and the light behind the words. Pure. */
export function lookFor(layout: Layout, f: Framing | null): Look {
  if (layout === 'band') return 'bold';
  if (layout === 'scrim') return 'dark';
  if (layout === 'editorial') return f?.tone === 'dark' ? 'dark' : 'clean';
  return 'clean';
}

/**
 * Which picture leads a post: the trade's own order of what matters (the dish
 * for a restaurant, the finished set for a nail salon, the room for a spa),
 * then quality. Pure; does not reorder anything else.
 */
export function leadRank(style: IndustryStyle, category: string | null | undefined): number {
  const i = style.leadOrder.indexOf(String(category ?? 'other'));
  return i < 0 ? style.leadOrder.length : i;
}

/** The colour the design uses: the salon's own, else the trade's. */
export function accentFor(style: IndustryStyle, salonAccent: string | null | undefined): string {
  return /^#[0-9a-f]{6}$/i.test(String(salonAccent ?? '')) ? String(salonAccent) : style.accent;
}

/**
 * rt518 — THIS SALON'S OWN STYLE on top of its trade's.
 *
 * The salon's samples (videos, designed posts, links — ../ai-video/av.brain,
 * kept in that salon's own settings row) are read into a few knobs; they win
 * over the trade's defaults for the automatic posts. Nothing here is shared
 * between salons: the knobs come from one tenant's row, and the trade table
 * stays as it is for everyone else.
 */
export interface HouseKnobs {
  layout?: Layout; type?: TypeFace; transition?: Transition; pace?: 'slow' | 'medium' | 'fast';
  mood?: Mood; accent?: string; fx?: Fx[]; voice?: string;
  /** rt688: the composition this shop's samples and hints ask for first */
  compose?: string;
}
const PACE: Record<'slow' | 'medium' | 'fast', { photoHold: number; clipMax: number; motion: number }> = {
  slow: { photoHold: 3.0, clipMax: 5, motion: 0.03 },
  medium: { photoHold: 2.3, clipMax: 4, motion: 0.05 },
  fast: { photoHold: 1.6, clipMax: 2.8, motion: 0.08 },
};
export function withHouseStyle(style: IndustryStyle, k: HouseKnobs | null | undefined): IndustryStyle & { voice?: string } {
  if (!k || !Object.keys(k).length) return style;
  return {
    ...style,
    layouts: k.layout ? [k.layout, ...style.layouts.filter((l) => l !== k.layout)] : style.layouts,
    type: k.type ?? style.type,
    transition: k.transition ?? style.transition,
    mood: k.mood ?? style.mood,
    accent: k.accent && /^#[0-9a-f]{6}$/i.test(k.accent) ? k.accent : style.accent,
    fx: k.fx ? [...k.fx] : style.fx,
    ...(k.pace ? PACE[k.pace] : {}),
    ...(k.voice ? { voice: k.voice } : {}),
  };
}

/**
 * rt592 — COMPOSITIONS: a photo post is laid out in its trade's own manner,
 * not one frame for every trade. The browser draws them (web
 * lib/design-compose); here we only say which ones a trade wears and in what
 * order. 'poster' and 'grid' suit any trade.
 */
export type Compose = 'poster' | 'grid' | 'ticket' | 'label' | 'swatch' | 'ritual' | 'smile' | 'tag';
export const COMPOSE_NAMES: Record<Compose, string> = {
  poster: 'Poster chữ lớn', grid: 'Ghép ảnh + dải màu', ticket: 'Phiếu gọi món', label: 'Nhãn ly', swatch: 'Bảng màu móng',
  ritual: 'Ảnh cắt lệch', smile: 'Chữ cong nụ cười', tag: 'Thẻ treo',
};
const COMPOSE_BY_TRADE: Record<string, Compose[]> = {
  NAIL: ['swatch', 'grid', 'poster'], LASH: ['swatch', 'poster', 'grid'], HAIR: ['swatch', 'poster', 'grid'],
  SPA: ['ritual', 'tag', 'poster'], MASSAGE: ['ritual', 'poster', 'tag'],
  DENTAL: ['smile', 'poster', 'grid'],
  RESTAURANT: ['ticket', 'poster', 'grid'], FAST_FOOD: ['poster', 'ticket', 'grid'], CAFE: ['label', 'tag', 'poster'],
  REAL_ESTATE: ['poster', 'grid', 'ritual'], SERVICE: ['poster', 'grid', 'smile'],
};
/** The fewest photos a composition needs. */
const COMPOSE_MIN: Partial<Record<Compose, number>> = { grid: 2 };

/**
 * Up to three compositions for a photo post of this trade — the trade's own
 * first, turned by `index` so a salon's feed does not repeat one layout —
 * leaving out any that needs more photos than the post has. Pure.
 */
export function composesFor(tradeKey: string | null | undefined, photos: number, index = 0): Compose[] {
  const list = COMPOSE_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? COMPOSE_BY_TRADE.SERVICE;
  const ok = list.filter((c) => photos >= (COMPOSE_MIN[c] ?? 1));
  if (!ok.length) return [];
  const k = ((index % ok.length) + ok.length) % ok.length;
  return [...ok.slice(k), ...ok.slice(0, k)].slice(0, 3);
}

/**
 * rt688 — the shop's own taste goes first: when its samples or a hint name a composition this post can wear (enough
 * photos for it), that one leads the options; the trade's follow. No taste named → the trade's list as it was. Pure.
 */
export function composesWith(list: Compose[], want: string | null | undefined, photos: number): Compose[] {
  const w = String(want ?? '') as Compose;
  if (!(w in COMPOSE_NAMES) || photos < (COMPOSE_MIN[w] ?? 1) || !list.length) return list;
  return [w, ...list.filter((c) => c !== w)].slice(0, 3);
}
