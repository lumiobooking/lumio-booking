/**
 * rt357 — the content autopilot, as rules.
 *
 * THE DEAL WITH THE SALON
 *
 *   1. The shop does one thing: pour photos and clips into the bin, and say
 *      which ones may show a customer's face.
 *   2. The machine does the rest: reads each item (what it shows, how good it
 *      is), sorts it, and lays out two weeks of posts.
 *   3. Before anything is scheduled the machine marks its own work: a blurry
 *      photo, a clip too long for Reels, a picture already posted, a caption
 *      carrying a wrong phone number or link — each is dropped or redone.
 *   4. The owner says yes once a week ("Duyệt hết"), or hands it over
 *      entirely ("Tự làm hết"). Nothing goes out unapproved in between.
 *
 * Everything here is pure so the rules are tested directly (autopilot.spec.ts).
 * The service fetches and writes; this file decides.
 */

import { stripFlags } from './no-flags';
import { recipesFor } from './design-recipes';
import { ANY } from './design-topics';
import { inLanguage } from './lang-guard';
import { reelDressFor, reelFormatFor, reelSeed } from './reel-formats';
import { shopAccent, shopSig, type ShopSig, nextBoardTurn } from './shop-signature';
import { TREND_PACK, accentFor, styleFor, cleanFraming, composesFor, layoutFor, leadRank, lookFor, placeFor, type Framing, type IndustryStyle, type Layout, type Mood, type Place, type Transition, type TypeFace } from './design-style';
import { addDaysToKey, wallTimeToUtcTz, weekdayTz, dayKeyTz } from '../common/salon-time';

// ------------------------------------------------------------------ settings

export const AUTOPILOT_KEY = 'content_autopilot';
/** off: nothing planned · review: owner approves each week · auto: goes out on its own. */
export const MODES = ['off', 'review', 'auto'] as const;
export type Mode = (typeof MODES)[number];

export const LANGS = ['auto', 'vi', 'en', 'fr'] as const;
export type Lang = (typeof LANGS)[number];

export interface AutopilotSettings {
  mode: Mode;
  /** Caption language. 'auto' reads it off the salon (captionLanguage). */
  language: Lang;
  /** Posts a week, 3..7. Modest on purpose: a pace the bin can feed. */
  perWeek: number;
  /** Where posts go. Instagram only when the Page has one linked. */
  channels: ('facebook' | 'instagram')[];
  /** Local times the posts go out at, alternated. */
  times: string[];
  /** rt364: also take items from the salon's existing Lumio resources (library, AI video uploads, shop-sent). */
  useExisting: boolean;
  /** rt364: the salon's shared Google Drive folder id ('' = none). */
  driveFolder: string;
  /** rt365: put Lumio's own generated background music under reels. */
  music: boolean;
  /**
   * rt636: keep the clips' OWN sound in a reel. Off for every shop — a clip shot in a shop carries the radio, the dryer
   * and other people's talk, so a reel is the picture with Lumio's music. On only for a project built around someone
   * speaking (a personal channel): then what they say is kept whole, with subtitles.
   */
  voice: boolean;
}

export const DEFAULT_SETTINGS: AutopilotSettings = { mode: 'off', language: 'auto', useExisting: true, driveFolder: '', music: true, voice: false, perWeek: 3, channels: ['facebook', 'instagram'], times: ['11:30', '18:30'] };

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function cleanSettings(raw: unknown, base: AutopilotSettings = DEFAULT_SETTINGS): AutopilotSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const mode = (MODES as readonly string[]).includes(String(r.mode)) ? (r.mode as Mode) : base.mode;
  const n = Math.round(Number(r.perWeek));
  const perWeek = Number.isFinite(n) ? Math.min(7, Math.max(3, n)) : base.perWeek;
  const ch = Array.isArray(r.channels) ? r.channels.filter((c): c is 'facebook' | 'instagram' => c === 'facebook' || c === 'instagram') : base.channels;
  const times = Array.isArray(r.times) ? r.times.map(String).filter((t) => HM.test(t)).slice(0, 3) : base.times;
  const language = (LANGS as readonly string[]).includes(String(r.language)) ? (r.language as Lang) : base.language;
  const useExisting = typeof r.useExisting === 'boolean' ? r.useExisting : base.useExisting;
  const driveFolder = 'driveFolder' in r ? (driveFolderId(String(r.driveFolder ?? '')) ?? '') : base.driveFolder;
  const music = typeof r.music === 'boolean' ? r.music : base.music;
  const voice = typeof r.voice === 'boolean' ? r.voice : base.voice === true;
  return { mode, language, useExisting, driveFolder, music, voice, perWeek, channels: ch.length ? [...new Set(ch)] : ['facebook'], times: times.length ? times : base.times };
}

/** May this shop's content be in Vietnamese at all? Only in Vietnam (or when the market is not known yet). Pure. */
export function vietnameseAllowed(market: string | null | undefined): boolean {
  const m = String(market ?? '').toUpperCase();
  return !m || m === 'VN';
}

/**
 * The language a caption is written in. The owner's pick wins; on 'auto':
 * Vietnam → Vietnamese; a Quebec salon (province QC, or a French name such as
 * "Ongles …", "… Beauté") → French; everywhere else English.
 */
export function captionLanguage(pick: Lang, t: { market?: string | null; region?: string | null; name?: string | null }): 'vi' | 'en' | 'fr' {
  const market = String(t.market ?? '').toUpperCase();
  // rt620 (owner's rule, 24/12/2026): the MARKET decides, never the shop's name and
  // never a hand pick — a shop in the US, Canada or Australia posts in English (French
  // in Québec) even when its name is Vietnamese, so 'vi' is only for a shop in Vietnam.
  if (pick !== 'auto' && (pick !== 'vi' || vietnameseAllowed(market))) return pick;
  if (market === 'VN') return 'vi';
  if (market === 'CA') {
    if (String(t.region ?? '').toUpperCase() === 'QC') return 'fr';
    if (/\bongles?\b|beaut[ée]\b|\b(salon|institut|soins?) de\b|\bpour\b|\bchez\b/i.test(String(t.name ?? ''))) return 'fr';
  }
  return 'en';
}

// ------------------------------------------------------------------ the bin

export const CATEGORIES = ['result', 'process', 'interior', 'team', 'product', 'promo', 'food', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  result: 'Kết quả làm xong',
  process: 'Đang làm',
  interior: 'Không gian tiệm',
  team: 'Thợ, nhân viên',
  product: 'Sản phẩm',
  promo: 'Ảnh khuyến mãi',
  food: 'Món ăn',
  other: 'Khác',
};

export interface Asset {
  /** rt367: where the subject sits, how light the free space is, what kind of shot */
  framing?: Framing | null;
  id: string;
  mediaType: 'photo' | 'video';
  width: number | null;
  height: number | null;
  durationSec: number | null;
  phash: string | null;
  sharpness: number | null;
  category: string;
  subject: string;
  quality: number | null;
  flags: string[];
  faceOk: boolean;
  status: string;
  createdAt: Date;
}

/** Reels on Facebook and Instagram take up to 90 seconds. */
export const VIDEO_MAX_SEC = 90;
export const VIDEO_MIN_SEC = 3;
export const PHOTO_MIN_SIDE = 600;
export const QUALITY_MIN = 5;
/** rt765: a clip is judged on ONE still out of a moving picture, so only a hopeless one is turned away for its looks */
export const CLIP_QUALITY_MIN = 3;
/** rt765: how the item was read — files turned away by an older reading are looked at once more */
export const READ_MARK = 'v2';
/** rt765: a person on the team said "use it": only a duplicate, its length and a customer's face still count */
export const KEPT = 'kept';
/** Browser Laplacian variance below this on a phone photo reads as soft/shaky. */
export const SHARPNESS_MIN = 60;
/** Two perceptual hashes this close are the same picture (re-saved, cropped a little). */
export const PHASH_SAME = 6;

export function hamming(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b || a.length !== b.length || !/^[0-9a-f]+$/i.test(a + b)) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i += 1) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

export interface Verdict {
  /** ready: may be planned · rejected: never (reason says why) · wait: needs the salon (faces) */
  status: 'ready' | 'rejected' | 'wait';
  reason: string | null;
}

/**
 * The gate on one item, after it was read. `others` are the salon's other
 * items (any status) — a picture already in the bin, or already posted, is a
 * duplicate however it was re-saved.
 */
export function judgeAsset(a: Asset, others: Pick<Asset, 'id' | 'phash' | 'status' | 'createdAt'>[]): Verdict {
  const kept = a.flags.includes(KEPT); const clip = a.mediaType === 'video';
  if (!kept && a.flags.includes('other_shop')) return { status: 'rejected', reason: 'Có tên hoặc logo của tiệm khác.' };
  // rt374: a logo, business card or contact sheet is not a post — it says nothing the page header does not.
  if (!kept && a.flags.includes('logo_only')) return { status: 'rejected', reason: 'Ảnh chỉ có logo / thông tin liên hệ — không hợp làm bài đăng.' };
  if (a.mediaType === 'video') {
    const d = a.durationSec ?? 0;
    if (d > VIDEO_MAX_SEC) return { status: 'rejected', reason: `Video dài ${Math.round(d)} giây — Reels nhận tối đa ${VIDEO_MAX_SEC} giây.` };
    if (d > 0 && d < VIDEO_MIN_SEC) return { status: 'rejected', reason: 'Video ngắn quá (dưới 3 giây).' };
  } else {
    const side = Math.min(a.width ?? 0, a.height ?? 0);
    if (side && side < PHOTO_MIN_SIDE) return { status: 'rejected', reason: `Ảnh nhỏ quá (${side}px) — đăng lên sẽ vỡ.` };
    if (!kept && a.sharpness !== null && a.sharpness < SHARPNESS_MIN) return { status: 'rejected', reason: 'Ảnh bị mờ hoặc rung tay.' };
  }
  if (!kept && !clip && a.flags.includes('blurry')) return { status: 'rejected', reason: 'Ảnh/clip bị mờ.' };
  if (!kept && a.quality !== null && a.quality < (clip ? CLIP_QUALITY_MIN : QUALITY_MIN)) return { status: 'rejected', reason: `Chất lượng thấp (${a.quality}/10) — tối, lệch hoặc khó nhìn.` };
  const twin = others.find((o) => o.id !== a.id && hamming(o.phash, a.phash) <= PHASH_SAME
    && (o.status === 'used' || o.createdAt.getTime() < a.createdAt.getTime() || (o.createdAt.getTime() === a.createdAt.getTime() && o.id < a.id)));
  if (twin) return { status: 'rejected', reason: twin.status === 'used' ? 'Trùng ảnh đã đăng.' : 'Trùng ảnh đã có trong kho.' };
  if (a.flags.includes('face') && !a.faceOk) return { status: 'wait', reason: 'Có mặt khách — chờ tiệm cho phép đăng.' };
  return { status: 'ready', reason: null };
}

/** What the read of one item said, made safe. Anything unknown is dropped, never guessed. */
export interface Reading { category: Category; subject: string; quality: number | null; flags: string[]; framing: Framing | null }

const GENERIC = new Set(['nail', 'nails', 'spa', 'salon', 'beauty', 'lounge', 'studio', 'bar', 'and', 'the', 'hair', 'lash', 'lashes', 'massage', 'restaurant', 'cafe', 'coffee', 'tiem', 'quan', 'nha', 'hang', 'west', 'east', 'north', 'south', 'llc', 'inc']);
const nameWords = (s: string) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
/** names on bottles, lamps, phones and bags: what every salon has on its table, not another salon */
const BRANDS = /\b(opi|dnd|cnd|shellac|gelish|essie|orly|kiara ?sky|nugenesis|igel|apres|aprés|valentino|daisy|dc|sns|lechat|cre8tion|notpolish|nitro|chisel|wave ?gel|morgan ?taylor|sally|zoya|ibd|young ?nails|vetro|presto|mia ?secret|makartt|beetles|modelones|sundream|sunuv|iphone|apple|samsung|dyson|redken|l'?oreal|wella|olaplex|starbucks|coca.?cola|visa|mastercard)\b/i;
/**
 * rt765 — IS THE NAME READ IN THE PICTURE REALLY ANOTHER SHOP'S? Pedi N Nails West sent fifteen clips of its own room and
 * its own table (01/01/2027) and six were turned away as "another shop's": the reading saw a polish label, a phone, the
 * shop's own wall. Only a name that was read, that is not a product's and shares no word of its own with this shop's. Pure.
 */
export function anotherShop(read: unknown, shop: string): boolean {
  const name = String(read ?? '').replace(/\s+/g, ' ').trim(); if (name.length < 3 || name.length > 80 || /^(none|no|null|n\/a|unknown|không( có)?|khong( co)?)\b/i.test(name) || BRANDS.test(name)) return false;
  const own = nameWords(shop); const its = nameWords(name); if (!its.length) return false;
  const mine = new Set(own); if (its.every((w) => mine.has(w) || GENERIC.has(w))) return false;
  return !its.some((w) => w.length >= 3 && !GENERIC.has(w) && own.some((o) => o === w || (w.length >= 5 && o.startsWith(w)) || (o.length >= 5 && w.startsWith(o))));
}

export function parseAssetReading(text: string, /** rt765 */ o: { video?: boolean; shop?: string } = {}): Reading | null {
  const m = String(text ?? '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: Record<string, unknown>;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const category = (CATEGORIES as readonly string[]).includes(String(j.category)) ? (j.category as Category) : 'other';
  const q = Math.round(Number(j.quality));
  const quality = Number.isFinite(q) && q >= 1 && q <= 10 ? q : null;
  let flags = Array.isArray(j.flags) ? [...new Set(j.flags.map(String).filter((f) => ['face', 'other_shop', 'text', 'blurry', 'logo_only', 'before'].includes(f)))] : [];
  // rt765: another shop is a NAME that was read, not a feeling about a logo
  if ('other_name' in j) { flags = flags.filter((f) => f !== 'other_shop'); if (anotherShop(j.other_name, o.shop ?? '')) flags.push('other_shop'); }
  // a picture of finished nails is not "only a logo" because a watermark lies on it; one still of a moving hand is not a blurred clip; 9 out of 10 is not blurred
  if (['result', 'process', 'team', 'food', 'interior', 'product'].includes(category)) flags = flags.filter((f) => f !== 'logo_only');
  if (o.video || (quality !== null && quality >= 7)) flags = flags.filter((f) => f !== 'blurry');
  return {
    category,
    subject: String(j.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
    quality,
    flags,
    framing: j.focus !== undefined || j.tone !== undefined || j.shot !== undefined ? cleanFraming(j) : null,
  };
}

// ------------------------------------------------------------------ the plan

/** Which weekdays (0 = Sunday) carry a post, by posts a week. Busy days for booking intent first. */
export const DAYS_BY_COUNT: Record<number, number[]> = {
  3: [2, 4, 6],
  4: [1, 3, 5, 6],
  5: [1, 2, 4, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [0, 1, 2, 3, 4, 5, 6],
};

export interface Slot { day: string; time: string; at: Date }

/** The Monday (YYYY-MM-DD, salon time) of the week holding `at`. */
export function mondayOf(at: Date, tz: string): string {
  const wd = weekdayTz(at, tz); // 0 = Sunday
  return addDaysToKey(dayKeyTz(at, tz), wd === 0 ? -6 : 1 - wd);
}

/** The slots of the week starting Monday `monday`, in the future only (with an hour's room). */
export function weekSlots(monday: string, s: AutopilotSettings, tz: string, now: Date): Slot[] {
  const days = DAYS_BY_COUNT[s.perWeek] ?? DAYS_BY_COUNT[3];
  const out: Slot[] = [];
  days.forEach((wd, i) => {
    const day = addDaysToKey(monday, wd === 0 ? 6 : wd - 1);
    const time = s.times[i % s.times.length];
    const at = wallTimeToUtcTz(day, time, tz);
    if (at.getTime() > now.getTime() + 60 * 60 * 1000) out.push({ day, time, at });
  });
  return out;
}

/** slideshow (rt364): a reel cut from 3–5 photos, when the bin has no clips for a reel slot. */
export interface PlannedPost { slot: Slot; assetIds: string[]; kind: 'video' | 'photo' | 'carousel' | 'slideshow'; category: string; subjects: string[] }
export interface PlanResult { posts: PlannedPost[]; /** slots left empty for lack of material */ short: number }

/**
 * Fill slots from the ready items. Rules, in order:
 *  - one clip in about every three posts when the bin has clips (Reels reach);
 *  - a photo post is a carousel of 2–3 when the same kind of picture has
 *    company, else a single photo;
 *  - never the same kind twice in a row when another kind is available;
 *  - best first, then oldest first (use pictures before they go stale);
 *  - an item is used once.
 */
export function planSlots(slots: Slot[], ready: Asset[], prevCategory: string | null = null, style?: IndustryStyle): PlanResult {
  // rt367: within the good pictures (7+), the kind the trade leads with comes first —
  // the dish for a restaurant, the finished set for a nail salon, the room for a spa.
  const tier = (a: Asset) => ((a.quality ?? 0) >= 7 ? 1 : 0);
  const rank = (a: Asset) => (style ? leadRank(style, a.category) : 0);
  // rt642: a picture of the state BEFORE the service is never a post on its own — only the first half of a before/after
  const pool = [...ready].filter((a) => a.status === 'ready' && !a.flags.includes('before'))
    .sort((a, b) => tier(b) - tier(a) || rank(a) - rank(b) || (b.quality ?? 0) - (a.quality ?? 0) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const posts: PlannedPost[] = [];
  let last = prevCategory;
  let short = 0;
  slots.forEach((slot, i) => {
    const free = pool.filter((a) => !used.has(a.id));
    if (!free.length) { short += 1; return; }
    const wantVideo = i % 3 === 1;
    const vids = free.filter((a) => a.mediaType === 'video');
    const photos = free.filter((a) => a.mediaType === 'photo');
    const pickFrom = (list: Asset[]) => list.find((a) => a.category !== last) ?? list[0];
    let lead: Asset | undefined;
    if (wantVideo && vids.length) lead = pickFrom(vids);
    else if (photos.length) lead = pickFrom(photos);
    else lead = pickFrom(vids);
    if (!lead) { short += 1; return; }
    const ids = [lead.id];
    // rt364: a reel slot with no clips becomes a photo reel of 3–5 pictures (same kind first).
    const slideshow = wantVideo && !vids.length && lead.mediaType === 'photo' && photos.length >= 3;
    if (lead.mediaType === 'photo') {
      const cap = slideshow ? 5 : 3;
      const others = photos.filter((p) => p.id !== lead!.id);
      const order = slideshow ? [...others.filter((p) => p.category === lead!.category), ...others.filter((p) => p.category !== lead!.category)] : others.filter((p) => p.category === lead!.category);
      for (const p of order) {
        if (ids.length >= cap) break;
        ids.push(p.id);
      }
    } else {
      // rt361: a reel cut from up to three clips — same kind first, then any.
      const rest = vids.filter((v) => v.id !== lead!.id);
      for (const v of [...rest.filter((v) => v.category === lead!.category), ...rest.filter((v) => v.category !== lead!.category)]) {
        if (ids.length >= 3) break;
        ids.push(v.id);
      }
    }
    if (lead.mediaType === 'photo' && !slideshow && ids.length === 2) ids.pop(); // rt633: never an album of two (Facebook cuts two-picture grids hardest)
    ids.forEach((id) => used.add(id));
    const items = ids.map((id) => pool.find((a) => a.id === id)!);
    posts.push({
      slot,
      assetIds: ids,
      kind: lead.mediaType === 'video' ? 'video' : slideshow && ids.length >= 3 ? 'slideshow' : ids.length > 1 ? 'carousel' : 'photo',
      category: lead.category,
      subjects: items.map((a) => a.subject).filter(Boolean),
    });
    last = lead.category;
  });
  return { posts, short };
}

// ------------------------------------------------------------------ the caption gate

export interface CaptionFacts { phoneKeys: string[]; bookingUrl: string | null; foreignFindings: number }

function words(s: string): Set<string> {
  return new Set(String(s).toLowerCase().normalize('NFC').replace(/https?:\/\/\S+/g, ' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
}

/** Share of words two captions have in common (Jaccard). */
export function similarity(a: string, b: string): number {
  const A = words(a); const B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both += 1;
  return both / (A.size + B.size - both);
}

export const SAME_CAPTION = 0.6;

/**
 * The machine marking its own caption. `findings` come from post-kit's
 * checkPost (another salon's phone, link, handle); `recent` are the salon's
 * last captions. Returns the reasons it fails — empty means it passes.
 */
export function captionProblems(text: string, findings: number, recent: string[]): string[] {
  const t = String(text ?? '').trim();
  const out: string[] = [];
  if (t.length < 40) out.push('Chú thích ngắn quá.');
  if (t.length > 700) out.push('Chú thích dài quá.');
  if (/[[\]{}]|<[^>]+>|lorem|TODO|\bxxx\b/i.test(t)) out.push('Chú thích còn chỗ trống chưa điền.');
  if (findings > 0) out.push('Chú thích có số điện thoại, link hoặc tên không phải của tiệm.');
  if ((t.match(/#/g) ?? []).length > 0) out.push('Hashtag để phần chân bài tự thêm.');
  if (recent.some((r) => similarity(r, t) >= SAME_CAPTION)) out.push('Trùng ý với bài gần đây.');
  return out;
}

/** When the model cannot write a passing caption, a plain one that is always true. */
export function fallbackCaption(salon: string, category: string, subjects: string[], lang: 'vi' | 'en' | 'fr' | boolean): string {
  const l = lang === true ? 'vi' : lang === false ? 'en' : lang;
  const what = subjects[0] ? subjects[0] : '';
  const tail = what ? ` — ${what}` : '';
  if (l === 'vi') {
    const lead: Record<string, string> = {
      result: 'Thành quả mới ra lò tại', process: 'Một buổi làm việc tại', interior: 'Góc thư giãn của', team: 'Đội ngũ của',
      product: 'Sản phẩm đang có tại', promo: 'Ưu đãi đang có tại', food: 'Món ngon hôm nay tại', other: 'Hôm nay tại',
    };
    return `${lead[category] ?? lead.other} ${salon}${tail}. Đặt lịch online chỉ mất 1 phút, hẹn gặp bạn tại tiệm!`;
  }
  if (l === 'fr') {
    const lead: Record<string, string> = {
      result: 'Tout frais sorti de chez', process: 'En coulisses chez', interior: 'Votre coin détente :', team: "L'équipe de",
      product: 'Maintenant en boutique chez', promo: 'Cette semaine chez', food: 'Au menu aujourd\'hui chez', other: "Aujourd'hui chez",
    };
    return `${lead[category] ?? lead.other} ${salon}${tail}. Réservez en ligne en moins d'une minute — à bientôt !`;
  }
  const lead: Record<string, string> = {
    result: 'Fresh results at', process: 'Behind the scenes at', interior: 'Your spot to unwind:', team: 'Meet the team at',
    product: 'Now in store at', promo: 'This week at', food: 'On the table today at', other: 'Today at',
  };
  return `${lead[category] ?? lead.other} ${salon}${tail}. Book online in under a minute — see you soon!`;
}

// ------------------------------------------------------------------ design (rt361)

export type Look = 'clean' | 'bold' | 'dark';
const LOOKS: Look[] = ['clean', 'dark', 'bold'];

export interface DesignSpec {
  /** rt621: the shop's own hand — the lettering of its headlines and the paper its designs sit on */
  sig?: ShopSig;
  /** rt600: the language the words on the design are in — the shop's market decides (captionLanguage) */
  lang?: 'vi' | 'en' | 'fr';
  /** photo: a 4:5 cover over the first photo · reel: a 9:16 cut of up to three clips */
  kind: 'photo' | 'reel';
  headline: string;
  sub: string;
  look: Look;
  accent: string;
  salon: string;
  /** shown on the end card / cover, e.g. lumiobooking.com/book/vy-vy-nails */
  link: string;
  assetIds: string[];
  /** rt365: background music under a reel (Lumio's own, generated — no licence to clear) */
  music?: boolean;
  /** rt636: keep the clips' own sound (a personal-channel project); absent = the clips are muted */
  voice?: boolean;
  /** rt638: the seed this reel's cut is varied from (absent on older reels = the format's first cut) */
  vary?: number;
  /** rt592: the trade's own composition for a photo post (web lib/design-compose); absent → the house style */
  compose?: string;
  /** rt367: the trade's house style and this picture's composition (absent on older posts) */
  industry?: string;
  layout?: Layout;
  place?: Place;
  type?: TypeFace;
  transition?: Transition;
  mood?: Mood;
  photoHold?: number;
  clipMax?: number;
  motion?: number;
  /** subject centre of the lead picture, 0–1 */
  focus?: [number, number];
  /** rt368: the trend pack this was designed to, and its finishing touches */
  trend?: string;
  fx?: string[];
}

/** A short headline when the model gave none that passes. Never a claim, never a price. */
const RESULT_HEADLINE: Record<string, [string, string, string]> = {
  LASH: ['Mi mới tuần này', 'Fresh lashes this week', 'Nouveaux cils de la semaine'],
  HAIR: ['Kiểu tóc mới tuần này', 'Fresh cut this week', 'Nouvelle coupe de la semaine'],
  SPA: ['Thư giãn trọn vẹn', 'Pure relaxation', 'Détente absolue'],
  MASSAGE: ['Thư giãn trọn vẹn', 'Pure relaxation', 'Détente absolue'],
  DENTAL: ['Nụ cười rạng rỡ', 'A brighter smile', 'Un sourire éclatant'],
  RESTAURANT: ['Món ngon hôm nay', 'On the table today', "Au menu aujourd'hui"],
  FAST_FOOD: ['Món ngon hôm nay', 'Fresh and hot today', "Au menu aujourd'hui"],
  CAFE: ['Ly ngon hôm nay', 'Freshly made today', 'Fait maison aujourd\'hui'],
  REAL_ESTATE: ['Căn nhà nổi bật', 'Featured home', 'Bien à la une'],
  SERVICE: ['Thành quả mới', 'Fresh results', 'Nouveauté de la semaine'],
};

export function fallbackHeadline(category: string, lang: 'vi' | 'en' | 'fr', industry?: string): string {
  const own = category === 'result' && industry ? RESULT_HEADLINE[industry.toUpperCase()] : undefined;
  if (own) return lang === 'vi' ? own[0] : lang === 'fr' ? own[2] : own[1];
  const t: Record<string, [string, string, string]> = {
    result: ['Móng mới tuần này', 'Fresh set this week', 'Nouveauté de la semaine'],
    process: ['Tỉ mỉ từng chi tiết', 'Every detail, by hand', 'Chaque détail compte'],
    interior: ['Mời bạn ghé thăm', 'Come see us', 'Venez nous voir'],
    team: ['Gặp gỡ đội ngũ', 'Meet the team', "Rencontrez l'équipe"],
    product: ['Đang có sẵn', 'Now in store', 'En boutique'],
    promo: ['Có gì tuần này', 'On this week', 'Cette semaine'],
    food: ['Món ngon hôm nay', 'On the table today', "Au menu aujourd'hui"],
    other: ['Hẹn gặp bạn', 'See you soon', 'À bientôt'],
  };
  const row = t[category] ?? t.other;
  return lang === 'vi' ? row[0] : lang === 'fr' ? row[2] : row[1];
}

/**
 * The model answers "headline, blank line, caption". Split it; a headline that
 * is too long, carries a number, a hashtag or a link is dropped (fallback used).
 */
export function splitHeadline(text: string): { headline: string | null; caption: string } {
  const t = String(text ?? '').replace(/\r/g, '').trim();
  const m = t.match(/^([^\n]{2,60})\n\s*\n([\s\S]+)$/);
  if (!m) return { headline: null, caption: t };
  const h = m[1].replace(/^["“*#\s]+|["”*\s]+$/g, '').replace(/^(headline|tiêu đề|titre)\s*:\s*/i, '').trim();
  const ok = h.length >= 2 && h.length <= 40 && !/[#@\d]|https?:|www\./i.test(h);
  return { headline: ok ? h : null, caption: m[2].trim() };
}

export function designSpecFor(
  p: { kind: 'video' | 'photo' | 'carousel' | 'slideshow'; assetIds: string[] }, index: number,
  o: { headline: string; lang: 'vi' | 'en' | 'fr'; accent: string; salon: string; link: string; music?: boolean; voice?: boolean; style?: IndustryStyle; framing?: Framing | null;
    /** rt621: whose post this is, and what that shop wore lately — its own hand, and nothing twice in a row */
    shop?: { id: string; looks?: readonly string[]; reels?: readonly string[]; /** rt699: the turns of the shop's recent board reels */ boards?: readonly number[] } | null },
): DesignSpec {
  const base: DesignSpec = {
    kind: p.kind === 'video' || p.kind === 'slideshow' ? 'reel' : 'photo',
    // rt614: the last door — whatever reached here, the words drawn on the picture are in the post's language
    headline: inLanguage(stripFlags(o.headline), o.lang, fallbackHeadline('other', o.lang, o.style?.key), o.salon), sub: o.lang === 'vi' ? 'Đặt lịch online' : o.lang === 'fr' ? 'Réservez en ligne' : 'Book online', look: LOOKS[index % LOOKS.length],
    accent: /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : '#5B3FD9',
    salon: o.salon, link: o.link, assetIds: p.assetIds.slice(0, p.kind === 'slideshow' ? 5 : p.kind === 'video' ? 3 : 6), music: o.music !== false, ...(o.voice === true ? { voice: true } : {}),
    // rt600: the language of the shop's customers (its market), so every word the designer adds itself is in it too
    lang: o.lang,
  };
  if (!o.style) return base;
  // rt367: the trade's house style, laid out around what is in the lead picture.
  const st = o.style; const f = o.framing ?? null;
  const layout = layoutFor(st, f, index);
  return {
    ...base,
    sub: st.cta[o.lang], look: lookFor(layout, f),
    // rt621: the shop's brand colour, else the colour read from its own samples, else a colour of its own from its trade's range
    accent: o.shop?.id && !/^#[0-9a-f]{6}$/i.test(o.accent) && st.accent === styleFor(st.key).accent ? shopAccent(o.shop.id, st.key) : accentFor(st, o.accent),
    ...(o.shop?.id ? { sig: shopSig(o.shop.id) } : {}),
    industry: st.key, layout, place: placeFor(f), type: st.type, transition: st.transition, mood: st.mood,
    photoHold: st.photoHold, clipMax: st.clipMax, motion: st.motion, trend: TREND_PACK, fx: [...st.fx],
    ...(f ? { focus: [Math.round(f.fx * 100) / 100, Math.round(f.fy * 100) / 100] as [number, number] } : {}),
    // rt592: a photo post wears its trade's own composition, turned from post to post
    ...(base.kind === 'photo' ? { compose: composesFor(st.key, base.assetIds.length, index)[0] } : {}),
    // rt611: and three of its trade's recipes to be drawn, so the second look can pick the best — the same as a plan post
    ...(base.kind === 'photo' ? recipeOptions(st.key, base.assetIds.length, index, o.shop) : {}),
    // rt618: a reel is EDITED in its trade's format (hook, changing screen, reveal, end card), turned from reel to reel
    ...(base.kind === 'reel' ? reelPart(st.key, index, o.shop, base.assetIds.length) : {}),
  };
}

/** rt611: a photo post's three recipe looks, each beside the composition that stands in where a recipe cannot be drawn. Pure. */
export function recipeOptions(tradeKey: string, photos: number, index: number, shop?: { id: string; looks?: readonly string[] } | null): { options?: { compose: string; recipe: string; name: string }[]; rendered?: string[] } {
  const recs = recipesFor(tradeKey, photos, index, shop, undefined, ANY);
  if (!recs.length) return {};
  const fall = composesFor(tradeKey, photos, index)[0] ?? 'poster';
  return { options: recs.map((r) => ({ compose: fall, recipe: r.key, name: r.name })), rendered: [] };
}

/**
 * rt593 — a photo post planned BEFORE the compositions existed still waits in
 * the drawing queue with the old spec. When it is handed to the renderer it
 * gets its trade's composition too, so nothing new is drawn in last season's
 * frame. A spec that already has one, has options to pick from, or was given
 * a designer's template is left exactly as it is. `seed` turns the layouts
 * (the post's id). Pure; the stored row is not changed.
 */
export function withCompose<T extends Record<string, unknown>>(spec: T, seed: string): T & { compose?: string } {
  if (spec.kind !== 'photo' || spec.compose || spec.template || (Array.isArray(spec.options) && spec.options.length) || !spec.industry) return spec;
  const n = Array.isArray(spec.assetIds) ? spec.assetIds.length : 1;
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const pick = composesFor(String(spec.industry), n, h)[0];
  return pick ? { ...spec, compose: pick } : spec;
}

/** The booking link as it is printed on a picture: no scheme, no trailing slash. */
export function printedLink(url: string | null | undefined): string {
  return String(url ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
}

// ------------------------------------------------------------------ Lumio's spot check

/** A salon's first two weeks of autopilot are checked in full; after that, a sample. */
export const QA_NEW_DAYS = 14;

/**
 * Which of `n` freshly planned posts Lumio's specialist looks at. A salon new
 * to the autopilot: every one. Otherwise one per planning run, at random —
 * enough to catch a drift, cheap enough to keep doing. `rnd` in [0, 1).
 */
export function qaPicks(n: number, isNew: boolean, rnd: number): boolean[] {
  if (n <= 0) return [];
  if (isNew) return new Array(n).fill(true);
  const at = Math.min(n - 1, Math.floor(Math.max(0, rnd) * n));
  return Array.from({ length: n }, (_, i) => i === at);
}

/** The weekly heads-up to the owner, in their language. null when nothing waits. */
export function weekReadyPush(waiting: number, lang: 'vi' | 'en' | 'fr'): { title: string; body: string } | null {
  if (waiting <= 0) return null;
  if (lang === 'vi') return { title: 'Lịch đăng bài tuần mới', body: `${waiting} bài Lumio đã lên lịch đang chờ anh/chị duyệt. Bấm "Duyệt hết" hoặc bỏ bài không ưng.` };
  if (lang === 'fr') return { title: 'Nouvelles publications à approuver', body: `${waiting} publication(s) prévue(s) par Lumio attendent votre accord.` };
  return { title: 'New posts to approve', body: `${waiting} post(s) Lumio planned are waiting for your OK. Tap "Approve all" or drop any you don't like.` };
}

// ------------------------------------------------------------------ keeping the host from filling (rt362)

/** Files of a used item are kept this long after its post went out (or was dropped). */
export const KEEP_DAYS = 30;
/** Items the bin holds at once, not yet used: beyond this the salon is asked to wait. */
export const BIN_MAX = 300;
/** Items read by the model per salon per day — a ceiling on what one salon can spend. */
export const READS_PER_DAY = 200;

export interface PurgeAsset { id: string; status: string; createdAt: Date; usedAt: Date | null; purgedAt: Date | null; postId: string | null; source?: string }

/** Is the file a copy Lumio made for the autopilot (and so may delete)? Library, footage and shop-sent files belong elsewhere. */
export function ownsFile(source: string | null | undefined): boolean {
  return !source || source === 'bin' || source === 'drive' || source === 'free';
}
export interface PurgePost { id: string; status: string; postedAt: Date | null; updatedAt: Date }

/**
 * Which bin items' files may be deleted now:
 *  - an item whose post went out more than KEEP_DAYS ago (the post's own media
 *    are cleared by the publish retention; this clears the originals and
 *    stills the post no longer carries);
 *  - an item dropped by the gate more than KEEP_DAYS ago (`drop: true` — the
 *    row goes too: nobody will ask for it again).
 * A used item whose post is still scheduled is never touched.
 */
export function purgePlan(assets: PurgeAsset[], posts: PurgePost[], now: Date): { id: string; drop: boolean }[] {
  const cut = now.getTime() - KEEP_DAYS * 24 * 3600 * 1000;
  const byId = new Map(posts.map((p) => [p.id, p]));
  const out: { id: string; drop: boolean }[] = [];
  for (const a of assets) {
    if (a.purgedAt) continue;
    // rt364: never another part of Lumio's files.
    if (!ownsFile(a.source)) continue;
    if (a.status === 'rejected') {
      // A Drive item keeps its row (so it is not imported again); only our copy goes.
      if (a.createdAt.getTime() < cut) out.push({ id: a.id, drop: (a.source ?? 'bin') === 'bin' });
      continue;
    }
    // rt764: a free picture follows its post: gone once the post went out long ago, or when the post it was brought for is no more.
    // The row stays, so this shop is never given the same picture again.
    if (a.status === 'free') {
      const q = a.postId ? byId.get(a.postId) : undefined; const out2 = q?.status === 'posted' ? q.postedAt : null;
      if ((out2 && out2.getTime() < cut) || ((!q || q.status === 'cancelled') && a.createdAt.getTime() < now.getTime() - 7 * 24 * 3600 * 1000)) out.push({ id: a.id, drop: false });
      continue;
    }
    if (a.status !== 'used' || !a.postId) continue;
    const p = byId.get(a.postId);
    if (!p) continue;
    const done = p.status === 'posted' ? p.postedAt : null;
    if (done && done.getTime() < cut) out.push({ id: a.id, drop: false });
  }
  return out;
}

/**
 * rt650 — RETIRING WHAT THE PLAN'S POSTS HAVE SHOWN. A post made from the month plan leaves its library files as
 * "ready" (rt648 keeps them from being picked again by reading the posts), so they were never cleared from the host
 * and counted against the shop's limit of waiting files for ever. A file whose LAST appearance was in a post that
 * went out more than SHOWN_KEEP_DAYS ago, and that no post still to come carries, is retired: it becomes "used" by
 * that post, and the ordinary purge then removes the file and keeps the row (so the same picture sent again is still
 * turned away as a duplicate). 120 days: long enough to be used once more after the 60-day rest (rt648).
 * Pure: says which, changes nothing.
 */
export const SHOWN_KEEP_DAYS = 120;
export interface ShownPost { id: string; status: string; at: Date | null; assetIds: string[]; urls: string[] }
export function retirePlan(assets: { id: string; url: string }[], posts: ShownPost[], now: Date, keepDays = SHOWN_KEEP_DAYS): { id: string; postId: string; at: Date }[] {
  const cut = now.getTime() - keepDays * 24 * 3600 * 1000;
  const out: { id: string; postId: string; at: Date }[] = [];
  for (const a of assets) {
    const mine = posts.filter((p) => p.status !== 'cancelled' && (p.assetIds.includes(a.id) || p.urls.includes(a.url)));
    if (!mine.length) continue;
    // still to go out, on its way, or with no date we can trust: the file is needed
    if (mine.some((p) => p.status !== 'posted' || !p.at)) continue;
    const last = mine.reduce((x, p) => ((p.at as Date).getTime() > (x.at as Date).getTime() ? p : x));
    if ((last.at as Date).getTime() < cut) out.push({ id: a.id, postId: last.id, at: last.at as Date });
  }
  return out;
}

// ------------------------------------------------------------------ the salon's existing resources (rt364)

export interface Candidate { source: 'library' | 'footage' | 'shop_sent' | 'drive'; sourceRef: string; url: string; mediaType: 'photo' | 'video'; faceOk: boolean; durationSec: number | null }

const VIDEO_EXT = /\.(mp4|mov|m4v|webm)(\?|$)/i;
export function mediaTypeOf(url: string, mime?: string | null): 'photo' | 'video' | null {
  if (mime && /^video\//i.test(mime)) return 'video';
  if (mime && /^image\//i.test(mime)) return 'photo';
  if (VIDEO_EXT.test(url)) return 'video';
  if (/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return 'photo';
  return null;
}

/**
 * What is new to bring into the bin: not already there (by source id or by
 * address — an item imported once, used, removed or purged is never brought
 * back), https only, at most `limit` a run.
 */
export function newCandidates(all: Candidate[], known: { source: string; sourceRef: string | null; url: string }[], limit = 40): Candidate[] {
  const refs = new Set(known.filter((k) => k.sourceRef).map((k) => `${k.source}:${k.sourceRef}`));
  const urls = new Set(known.map((k) => k.url));
  const out: Candidate[] = [];
  for (const c of all) {
    if (out.length >= limit) break;
    if (!/^https:\/\//i.test(c.url) || refs.has(`${c.source}:${c.sourceRef}`) || urls.has(c.url)) continue;
    refs.add(`${c.source}:${c.sourceRef}`); urls.add(c.url);
    out.push(c);
  }
  return out;
}

/** The folder id from what the owner pasted: a Drive folder link, or the id itself. */
export function driveFolderId(input: string): string | null {
  const t = String(input ?? '').trim();
  const m = t.match(/\/folders\/([A-Za-z0-9_-]{10,})/) || t.match(/[?&]id=([A-Za-z0-9_-]{10,})/) || t.match(/^([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ subtitles (rt365)

/** A spoken word with its time in the clip, in ms. */
export interface CaptionWord { t: string; s: number; e: number }

/**
 * The words worth putting on screen: real words (not "uh", "ờ"), with
 * sensible times, at most 400. Empty when nothing was said.
 */
export function captionWords(words: { text: string; startMs: number; endMs: number; conf?: number }[]): CaptionWord[] {
  const filler = /^(uh+|um+|hmm+|ờ+|à+|ừ+|ư+|ơ+|ah+|eh+|mm+)[.,!?]*$/i;
  return (words ?? [])
    .filter((w) => w && w.text && !filler.test(w.text.trim()) && w.endMs > w.startMs && (w.conf ?? 1) >= 0.4)
    .slice(0, 400)
    .map((w) => ({ t: w.text.trim(), s: Math.round(w.startMs), e: Math.round(w.endMs) }));
}

// ------------------------------------------------------------------ publishing

/** May an autopilot post go out? Only once approved — by the owner, or by "Tự làm hết". */
export function autopilotMayPublish(post: { autopilot?: boolean | null; approvedAt?: Date | string | null }): boolean {
  return !post.autopilot || !!post.approvedAt;
}

/** The weeks (Mondays) the autopilot keeps filled: this one and the next. */
export function weeksAhead(now: Date, tz: string): string[] {
  const m = mondayOf(now, tz);
  return [m, addDaysToKey(m, 7)];
}

// ------------------------------------------------------------------ rt373: what to do with each Drive file

/** The biggest Drive clip the design step will stream from the salon's Drive. */
export const DRIVE_REF_MAX = 400_000_000;
const COPY_VIDEO_MAX = 60_000_000;

/**
 * How a file on the salon's Drive comes into the bin. Phones shoot HEIC
 * photos and 4K clips, so neither may be turned away:
 *  - an HEIC (or a photo over 20 MB) comes in as the JPEG Google renders of it;
 *  - a clip up to 60 MB is copied to Lumio's media host;
 *  - a bigger clip (up to 400 MB) stays on Drive and is streamed when designed;
 *  - only clips over 90 s, or files with nothing we can read, are turned away.
 * Pure.
 */
export function driveImportPlan(f: { video: boolean; size: number; durationSec: number | null; mimeType: string; hasThumb: boolean }):
  { take: 'copy' | 'jpeg' | 'ref' } | { take: 'reject'; reason: string } {
  if (f.video) {
    if ((f.durationSec ?? 0) > 90) return { take: 'reject', reason: 'Video trên Drive dài hơn 90 giây — cắt ngắn (dưới 90 giây) rồi để lại vào thư mục.' };
    if (f.size > DRIVE_REF_MAX) return { take: 'reject', reason: 'Video trên Drive lớn hơn 400 MB — quay ở 1080p hoặc cắt ngắn lại.' };
    return { take: f.size > COPY_VIDEO_MAX ? 'ref' : 'copy' };
  }
  const heic = /heic|heif/i.test(f.mimeType);
  if (heic || f.size > 20_000_000) {
    return f.hasThumb ? { take: 'jpeg' } : { take: 'reject', reason: 'Google chưa tạo được bản xem của ảnh HEIC này — mở ảnh một lần trên Google Drive rồi bấm Lấy ngay lại.' };
  }
  return { take: 'copy' };
}

/** rt618/rt699: how a reel is edited — its trade's format in turn, its seed and dress, and for a board the shop's next turn through its scenes. Pure. */
function reelPart(tradeKey: string, index: number, shop: { id: string; reels?: readonly string[]; boards?: readonly number[] } | null | undefined, sources: number): { reel: string; vary: number; dress: string; boardTurn?: number } {
  const reel = reelFormatFor(tradeKey, index, shop, sources);
  return { reel, vary: reelSeed(shop?.id, index), dress: reelDressFor(tradeKey), ...(reel === 'board' ? { boardTurn: nextBoardTurn(shop?.boards) } : {}) };
}
