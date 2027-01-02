/**
 * rt504 — PLAN THÁNG LÀ NƠI LÀM BÀI.
 *
 * "phần nhân viên làm việc rồi phần plan rồi phần đăng bài hiện tại nhân viên
 * phải làm trên 3 nơi" (CEO, 18/12). The month plan already writes its own
 * subjects (rt501/rt503); this turns each subject into a draft post the day it
 * comes within a week: a caption written from the day's brief and a picture
 * or clip suggested from the salon's own bin. The team then finishes the post
 * in the plan's day panel — caption, picture, send to the salon, schedule —
 * and the work board and the team page only read it.
 *
 * Pure: what to draft, which bin items fit, what the AI is asked, the plain
 * caption when there is no AI. The service does the reading and writing.
 */
import { isBeforeAfter } from './reel-story';
import { occasionOf, occasionText, photoInSeason, photoOccasion } from './design-occasion';
import { nameNote } from './lang-guard';
import { hintOf, topicMatch } from './bin-hint';
import { plain } from './bin-hint';
import { slotFoldersFor, fitOf, slotOfEntry, type FolderDef, type FolderKey } from './plan-folders';
import type { PlanEntry } from './plan-sheet';

/** Days ahead the drafts are written for — not the whole month (AI cost). */
/** rt654: two weeks, by the owner's decision (25/12/2026) — the team sees and approves a fortnight at a time. Was 7. */
export const DRAFT_AHEAD_DAYS = 14;
/** At most this many drafts per salon per sweep run. */
export const DRAFT_PER_RUN = 4;
/** The hour (salon-local) a drafted post is pencilled in for. */
export const DRAFT_HOUR = '10:00';

/** A bin item as the picker needs it. */
export interface BinItem {
  id: string; url: string; posterUrl: string | null; mediaType: string; category: string; subject: string;
  quality: number | null; flags: string[]; faceOk: boolean; createdAt: Date;
}

/** Plan days due a draft: with a subject, no post yet, from today to `ahead` days on. */
export function draftDays(sheet: Record<string, PlanEntry>, today: string, ahead = DRAFT_AHEAD_DAYS): string[] {
  const last = addDays(today, ahead - 1);
  return Object.values(sheet)
    .filter((e) => e.day >= today && e.day <= last && !e.postId && Boolean(e.topic.trim() || e.detail.trim()))
    .map((e) => e.day)
    .sort();
}

/** What the day's subject wants to show, as bin categories (most wanted first). */
export function wantedCategories(e: Pick<PlanEntry, 'pillar' | 'topic' | 'detail'>): string[] {
  const t = `${e.topic} ${e.detail}`.toLowerCase();
  if (/không gian|space|interior|tiệm sạch|phòng|khu vực/.test(t)) return ['interior', 'process', 'result'];
  if (/thợ|đội ngũ|team|chủ tiệm|giới thiệu|kỹ năng|bác sĩ|đầu bếp/.test(t)) return ['team', 'process', 'interior'];
  if (/quy trình|vệ sinh|process|các bước|làm thế nào/.test(t)) return ['process', 'result', 'interior'];
  // rt765: "món" as a word of its own — it also begins "móng", and every nail day a person wrote was sent to the products folder
  if (/(^|[^\p{L}])(món|food|menu|dish(es)?)(?!\p{L})/u.test(t.normalize('NFC'))) return ['food', 'product', 'result'];
  if (e.pillar === 'behind') return ['process', 'team', 'interior'];
  if (e.pillar === 'education') return ['process', 'result', 'product'];
  if (e.pillar === 'promotion') return ['promo', 'result', 'product', 'food'];
  return ['result', 'food', 'product', 'process'];
}

/**
 * rt597: the folder a plan day's picture comes from, and the one that may stand
 * in. A day on the month route follows the route's table (plan-folders); a day
 * the team wrote itself is read from its words as before, and may fall back to
 * anything. Pure.
 */
export function wantedFolders(e: Pick<PlanEntry, 'pillar' | 'topic' | 'detail'>, defs: readonly FolderDef[]): { first: FolderKey; alt: FolderKey | null; strict: boolean } {
  const slot = slotOfEntry(e);
  if (slot) return { ...slotFoldersFor(slot, defs), strict: true };
  const keys = wantedCategories(e).map((c) => defs.find((d) => d.cats.includes(c))?.key).filter((k): k is FolderKey => !!k);
  const first = keys[0] ?? 'main';
  return { first, alt: keys.find((k) => k !== first) ?? null, strict: false };
}

/**
 * Pick the bin items for one draft: a clip for a video day, up to three
 * photos for an album, one photo otherwise. Never an item already in another
 * upcoming post, never a face the salon has not cleared, the subject's
 * categories first, then the best-rated, then the newest.
 */
/** rt649: how far back a post counts as "recent" when keeping the same subject from showing twice running. */
export const SAME_SUBJECT_DAYS = 21;
/** The words of a library description that say WHAT is shown (no filler), for telling two pictures of one thing apart from two things. */
export function subjectKey(text: string | null | undefined): Set<string> {
  return new Set(plain(String(text ?? '')).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SUBJECT_FILLER.has(w)));
}
const SUBJECT_FILLER = new Set(['the', 'and', 'with', 'for', 'bo', 'mong', 'nail', 'nails', 'anh', 'hinh', 'clip', 'video', 'cua', 'mot', 'tay', 'photo', 'picture', 'set', 'hand', 'hands']);
/** Two descriptions are of the same thing when most of the shorter one's words are in the other. */
export function sameSubject(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  const small = a.size <= b.size ? a : b; const big = small === a ? b : a;
  if (small.size < 2) return false;
  let hit = 0; for (const w of small) if (big.has(w)) hit += 1;
  return hit / small.size >= 0.75;
}

/** rt690: a photo day takes three pictures only while at least this many unused photos are to hand; below it, one. */
export const PHOTO_SPARE = 6;
/** rt648: a file the shop sent within this many days is "new": between two files that fit a day equally, the new one goes first. */
export const FRESH_DAYS = 14;
/** rt648: a file that went out in a post may be used again only after this many days — and then only when nothing unused fits. */
export const REUSE_AFTER_DAYS = 60;
/** rt648: at most one post made from an already-posted file within this many days either side. */
export const REUSE_GAP_DAYS = 7;
export const isFresh = (a: Pick<BinItem, 'createdAt'>, now: Date = new Date()) => now.getTime() - a.createdAt.getTime() <= FRESH_DAYS * 86_400_000;

export function pickBin(items: BinItem[], e: Pick<PlanEntry, 'pillar' | 'topic' | 'detail' | 'format'> & { day?: string }, taken: Set<string>, defs?: readonly FolderDef[],
  /** rt648: `again` = addresses of files that already went out in a post long enough ago to be used once more (see REUSE_AFTER_DAYS) */
  o: { /** rt738: the shop's country, for which holidays are kept there */ market?: string | null; now?: Date; again?: ReadonlySet<string>; /** rt649: what the shop's posts of the last weeks showed, in the library's own words */ recent?: readonly string[]; /** rt720: how many photos the post is to show (picture-count.ts); not given → as before */ photos?: number; /** rt770: the most files a reel may take (reel-length.ts); not given → three */ reel?: { clips: number; photos: number } } = {}): BinItem[] {
  const now = o.now ?? new Date();
  // rt648 — OLD AND NEW. A file never posted always comes before one that was (a stand-in folder's unused picture
  // before the day's own folder's posted one: the feed must not show the same nails twice while anything else is
  // left); and between two files that fit the day equally, the one the shop sent in the last two weeks goes first,
  // so what the shop has just shot is what its customers see next.
  const again = (a: BinItem) => (o.again?.has(a.url) ? 1 : 0);
  const fresh = (a: BinItem) => (isFresh(a, now) ? 1 : 0);
  // rt649 — NOT THE SAME SET TWICE IN A ROW. Two different photos of one set of nails are not duplicates to the
  // fingerprint, but to a follower they are the same post again. Between files that fit the day equally, one whose
  // subject the shop's recent posts already showed goes after one they did not.
  const seen = (o.recent ?? []).map(subjectKey).filter((k) => k.size >= 2);
  const shownBefore = (a: BinItem) => { const k = subjectKey(a.subject); return k.size >= 2 && seen.some((r) => sameSubject(k, r)) ? 1 : 0; };
  const video = /video|reel|clip/i.test(e.format);
  // rt716/rt719: an album takes three photos; on Facebook they become four squares (the cover, its photo without words, the other two)
  const many = /album|carousel/i.test(e.format) ? 3 : 1;
  const want = wantedCategories(e);
  const rank = (c: string) => { const i = want.indexOf(c); return i < 0 ? want.length : i; };
  // rt594: what was shot FOR this day (its folder or file carries the date) comes first; then what shows the
  // day's own subject (the words of the topic found in what the AI saw, or in the folder's name); then the kind.
  const md = String(e.day ?? '').slice(5);
  const forDay = (a: BinItem) => (md && hintOf(a.flags).day === md ? 1 : 0);
  const fit = (a: BinItem) => topicMatch(e.topic, `${a.subject} ${hintOf(a.flags).label}`);
  // rt597: with the trade's folders known, the day's own folder comes first, its stand-in second. On a route day
  // nothing else is used unless it was shot for that very day — a wrong picture is worse than asking the shop —
  // except that a subject WITH a stand-in may still take any picture as a last resort (it is then marked as one).
  const w = defs ? wantedFolders(e, defs) : null;
  const tier = (a: BinItem) => (!w || !defs ? 0 : forDay(a) ? 0 : { first: 0, alt: 1, other: 2 }[fitOf(a, w, defs)]);
  const allowed = (a: BinItem) => !w || !w.strict || w.alt !== null || tier(a) < 2;
  // rt738 — A HOLIDAY'S PICTURE IS FOR THAT HOLIDAY. A set painted for Christmas is not used once Christmas is over (the
  // caption was told not to say so, and the snowman was still in the picture); on a post that IS for a holiday, a picture
  // of it goes first. What was shot for this very day is always allowed.
  const about = (a: BinItem) => `${a.subject} ${hintOf(a.flags).label}`; const feast = e.day ? occasionOf(e.day, occasionText(e), o.market) : null;
  const seasonal = (a: BinItem) => !e.day || forDay(a) === 1 || photoInSeason(about(a), e.day);
  const dressed = (a: BinItem) => (feast && photoOccasion(about(a)) === feast ? 1 : 0);
  const clean = (a: BinItem) => seasonal(a) && !taken.has(a.url) && (a.faceOk || !a.flags.includes('face')) && !a.flags.includes('other_shop') && !a.flags.includes('blurry');
  // rt642: a "before" picture is never a post's own picture — only the first half of a before/after (below)
  const ok = items.filter((a) => clean(a) && !a.flags.includes('before') && allowed(a));
  const pool = (wantVideo: boolean) => ok.filter((a) => (a.mediaType === 'video') === wantVideo)
    .sort((a, b) => forDay(b) - forDay(a) || again(a) - again(b) || tier(a) - tier(b) || dressed(b) - dressed(a) || fit(b) - fit(a) || shownBefore(a) - shownBefore(b) || fresh(b) - fresh(a) || rank(a.category) - rank(b.category) || (b.quality ?? 0) - (a.quality ?? 0) || b.createdAt.getTime() - a.createdAt.getTime());
  if (video && isBeforeAfter(e)) {
    // rt642: the shop's own "before" picture, then up to two finished ones — stills only, so the order on screen is the order here
    const before = items.filter((a) => clean(a) && a.flags.includes('before') && a.mediaType !== 'video').sort((a, b) => fit(b) - fit(a) || (b.quality ?? 0) - (a.quality ?? 0) || b.createdAt.getTime() - a.createdAt.getTime())[0];
    const after = pool(false).filter((a) => a.category === 'result').slice(0, 2);
    if (before && after.length) return [before, ...after];
  }
  if (video) {
    // a clip from the day's folder (or its stand-in); else photos from there, which the designer turns into a reel; else any clip
    const clips = pool(true); const good = clips.find((c) => tier(c) < 2);
    const most = o.reel ?? { clips: 3, photos: 3 }; const firstStill = pool(false)[0];
    // (more than three only while they are of the same folder's rank and kind as the first: a longer reel stays about one thing)
    const stills = pool(false).filter((p, i) => i < 3 || (tier(p) === tier(firstStill) && p.category === firstStill.category && !again(p))).slice(0, most.photos);
    // rt643: THE FOLDER COMES BEFORE THE KIND OF FILE. Photos from the day's own folder make a truer reel than a clip
    // borrowed from the stand-in folder (the clip is of something else).
    if (good && stills.length && tier(stills[0]) < tier(good)) return stills;
    // rt633: a reel is cut from up to THREE clips of the same subject, not one — one clip cut four ways is the same scene
    // four times, and reads as an amateur's edit (a real post, 27/12/2026, used 1 of the 5 clips waiting in its folder)
    if (good) return [good, ...clips.filter((c) => c !== good && tier(c) < 2 && c.category === good.category)].slice(0, most.clips);
    if (stills.length && tier(stills[0]) < 2) return stills;
    return clips[0] ? [clips[0]] : stills;
  }
  const photos = pool(false);
  // rt643: …and the same the other way. A photo day whose own folder holds only clips used to take a photo from another
  // folder and ask the shop for "one more photo" while clips of exactly that subject sat unused (Lumio Salon, 05/01/2027:
  // "Phân biệt Gel và Acrylic" drew a finished set from Thành phẩm with two process clips waiting). With the folders
  // known, the day's own clips are used and the post is cut as a short video.
  if (w && defs) {
    const own = pool(true).filter((c) => tier(c) === 0);
    if (own.length && (!photos.length || tier(photos[0]) > 0)) return [own[0], ...own.slice(1).filter((c) => c.category === own[0].category)].slice(0, 3);
  }
  // rt690: A PHOTO POST IS THREE PICTURES WHEN THE LIBRARY CAN SPARE THEM. A day that is not an album used to take
  // exactly one photo, so most posts went out as a single picture; three of one subject read as a post someone put
  // together. Not from a thin library though: with fewer than PHOTO_SPARE unused photos to hand, the day keeps to one
  // and the rest are saved for the days after it.
  const unused = photos.filter((a) => !again(a)).length;
  const set = o.photos ?? (many > 1 ? many : unused >= PHOTO_SPARE ? 3 : 1);
  if (set === 1 || !photos.length) return photos.slice(0, 1);
  // an album stays on one subject: the lead, then the others from its folder or of its kind
  const lead = photos[0]; const dir = hintOf(lead.flags).label;
  const same = photos.slice(1).filter((a) => (dir && hintOf(a.flags).label === dir) || a.category === lead.category);
  const own = [lead, ...same].slice(0, set);
  const album = own.length >= Math.min(3, set) ? own : [...own, ...photos.slice(1).filter((a) => !same.includes(a))].slice(0, Math.min(3, set));
  // rt633: never an album of TWO — Facebook shows two pictures as two narrow tiles and cuts each far harder than the
  // three- and four-picture grids (rt627); with only two to hand the post is one picture, and the other is kept for later
  // rt720: two are fine when two were asked for (they go to Facebook as two squares)
  return album.length === 2 && set !== 2 ? album.slice(0, 1) : album;
}

/** rt653: a "before" and an "after" are paired only when the shop sent them within this long of each other. */
export const PAIR_HOURS = 24;
/**
 * rt653 — THE SHOP'S OWN BEFORE AND AFTER, for the "Vấn đề và giải pháp" album. A picture the shop marked as taken
 * BEFORE the service, and the finished picture sent closest to it in time — the nearest thing the library has to
 * "the same visit". No finished picture within PAIR_HOURS of the before → no pair: two pictures of two customers
 * put side by side as one before/after would be a lie, so the day is then drafted the ordinary way. Never a clip,
 * never a file already in a post, a face the shop has not cleared, another shop's name, or a blurry picture. Pure.
 */
export function pickBeforeAfter(items: BinItem[], taken: ReadonlySet<string>, again: ReadonlySet<string> = new Set()): [BinItem, BinItem] | null {
  const usable = (a: BinItem) => a.mediaType !== 'video' && !taken.has(a.url) && !again.has(a.url) && (a.faceOk || !a.flags.includes('face')) && !a.flags.includes('other_shop') && !a.flags.includes('blurry');
  const befores = items.filter((a) => usable(a) && a.flags.includes('before'));
  const afters = items.filter((a) => usable(a) && !a.flags.includes('before') && a.category === 'result');
  let best: [BinItem, BinItem] | null = null; let gap = PAIR_HOURS * 3_600_000;
  for (const b of befores) for (const a of afters) {
    const d = Math.abs(a.createdAt.getTime() - b.createdAt.getTime());
    if (d <= gap) { gap = d; best = [b, a]; }
  }
  return best;
}

/** rt738: what a shop sells, in one line: its own sentence about itself, then up to twelve names from its menu. '' when it has neither. Pure. */
export function sellsLine(whatWeDo: unknown, menu: readonly string[]): string {
  const own = String(whatWeDo ?? '').replace(/\s+/g, ' ').trim().slice(0, 220).replace(/[.\s]+$/, '');
  const names = [...new Set(menu.map((n) => n.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 12);
  return [own, names.length ? `menu includes ${names.join(', ')}` : ''].filter(Boolean).join('; ').slice(0, 700);
}

/** The ask for the caption, from the day's brief. */
export function draftAsk(o: { shop: string; city: string; trade: string; /** rt738: what THIS shop sells, from its own profile and menu */ sells?: string; lang: 'vi' | 'en' | 'fr'; topic: string; brief: string; month: string; hasMedia: string; /** rt709: the day it goes out, e.g. "Thursday, January 7, 2027" */ date?: string }): string {
  return [
    `Business: ${o.shop}${o.city ? ` in ${o.city}` : ''} — ${o.trade}.`,
    o.sells ? `What this business really offers: ${o.sells}. Do not mention a service or product outside this list as if the business had it.` : '',
    "Use this trade's own vocabulary; never words that belong to another trade.",
    `This post's subject: ${o.topic}.`,
    o.brief ? `The agency's brief for it (what the post must show and why):\n${o.brief.slice(0, 1200)}` : '',
    `Posting month: ${o.month}. ${o.hasMedia}`,
    // rt701: a year is only ever the posting year (a New Year post once greeted the wrong one)
    // rt709: a January 7 post sold Christmas sets, because the photos on hand were Christmas ones
    o.date ? `It goes out on ${o.date}. Never present a holiday or season that is already over by that day as current or coming: if the pictures show one (Christmas nails in January), speak of the colours, shapes and technique instead and do not name the holiday.` : '',
    `If the caption or the headline names a year, it is the year in the posting month above — never any other year.`,
    `Write the caption in ${o.lang === 'vi' ? 'Vietnamese' : o.lang === 'fr' ? 'Canadian French (Quebec)' : 'English'} — the language of the business's customers, even though the brief above is in Vietnamese. Translate the subject's idea, do not copy Vietnamese words: a hook line, then 2–4 short sentences that give the reader the value the brief asks for, then one line inviting them to book online.`,
    // rt679: the caption arrives laid out, so every channel can keep its shape
    'Lay the caption out with ONE blank line between its parts: (1) the hook alone on the first line, at most 9 words, specific to this subject (never a generic greeting); (2) the middle, 2 to 4 sentences in all, in paragraphs of at most two sentences each, every sentence giving the reader something concrete from the brief; (3) one last line with a single clear invitation. Never one long paragraph, and no sentence longer than 22 words.',
    nameNote(o.lang),
    'One or two emoji at most, never a country flag. NO hashtags, NO phone numbers, NO links, NO prices, NO discount figures, NO opening hours — the post footer adds contact details. Never invent facts, awards or numbers.',
    // rt589: the words printed on the designed picture come first, so the caption and the picture match.
    `First line: a headline for the picture, at most 5 words, in the same language as the caption, no emoji, no hashtags, no numbers. Then one blank line, then the caption.`,
  ].filter(Boolean).join('\n');
}

/**
 * rt589 — what the machine designs for a plan day, from the bin items picked
 * for it: one clip → a reel cut from it; photos for a video day → a photo reel
 * (slideshow, even from a single one); photos otherwise → a designed cover (an album keeps its other
 * photos as slides). Nothing picked → nothing to design. Pure.
 */
export function designKindFor(format: string, picked: Pick<BinItem, 'id' | 'mediaType'>[]): { kind: 'video' | 'slideshow' | 'photo' | 'carousel'; assetIds: string[] } | null {
  if (!picked.length) return null;
  const clips = picked.filter((a) => a.mediaType === 'video');
  const photos = picked.filter((a) => a.mediaType !== 'video');
  const video = /video|reel|clip/i.test(format);
  if (clips.length) return { kind: 'video', assetIds: clips.slice(0, 4).map((a) => a.id) };
  // rt710: a video day with one photo is still a video — one source is cut four ways, as one clip is
  if (video && photos.length >= 1) return { kind: 'slideshow', assetIds: photos.slice(0, 5).map((a) => a.id) };
  return { kind: photos.length > 1 ? 'carousel' : 'photo', assetIds: photos.map((a) => a.id) };
}

/** The caption when no AI is reachable: true, plain, finished by a person. */
export function fallbackDraft(topic: string, lang: 'vi' | 'en' | 'fr'): string {
  const t = topic.trim();
  return lang === 'vi'
    ? `${t}\n\n(Bản nháp — viết tiếp theo phần "Cần thể hiện" của ngày này.)\n\nĐặt lịch online ngay hôm nay nhé!`
    : lang === 'fr' ? `${t}\n\n(Brouillon — à compléter selon le brief du jour.)\n\nRéservez en ligne dès aujourd'hui!`
    : `${t}\n\n(Draft — finish it from this day's brief.)\n\nBook online today!`;
}

/** The brief block the plan stores in `detail`, without the measurement lines a caption has no use for. */
export function briefOf(detail: string): string {
  return detail.split('\n').filter((l) => !/^Đo bằng:/i.test(l.trim())).join('\n').trim();
}

/** Plan networks → publish channels. Plan 'google' is the Business Profile. */
export function channelsOf(air: string[], fallback: string[] = ['facebook', 'instagram']): ('facebook' | 'instagram' | 'google' | 'tiktok')[] {
  const ok = air.filter((a): a is 'facebook' | 'instagram' | 'google' | 'tiktok' => ['facebook', 'instagram', 'google', 'tiktok'].includes(a));
  return ok.length ? ok : fallback as ('facebook' | 'instagram')[];
}

/** Where a drafted day stands, in the words the plan cell and the panel use. */
export type DraftStep = 'none' | 'writing' | 'design' | 'review' | 'scheduled' | 'posted' | 'failed';
export function stepOf(p: { status: string; stage?: string | null; approvedAt?: Date | string | null; reviewRequestedAt?: Date | string | null } | null): DraftStep {
  if (!p || p.status === 'cancelled') return 'none';
  if (p.status === 'posted') return 'posted';
  if (p.status === 'failed') return 'failed';
  if (p.status === 'scheduled') return p.reviewRequestedAt && !p.approvedAt ? 'review' : 'scheduled';
  return p.stage === 'design' ? 'design' : 'writing';
}
export const STEP_LABEL: Record<DraftStep, string> = {
  none: 'Chưa có bài', writing: 'Đang viết', design: 'Đang làm ảnh', review: 'Chờ khách duyệt', scheduled: 'Đã lên lịch', posted: 'Đã đăng', failed: 'Đăng lỗi',
};

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ rt595: approve a whole week at once

/** The seven days (Monday first) of the week `day` falls in. Pure. */
export function weekOf(day: string): string[] {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return [];
  const back = (d.getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setUTCDate(d.getUTCDate() - back + i); return x.toISOString().slice(0, 10); });
}

export type WeekState = 'ready' | 'designing' | 'incomplete' | 'scheduled' | 'posted' | 'no_draft' | 'past';

/**
 * Where one plan day stands for the week's single approval. Only a finished
 * draft is 'ready': it has words and a picture, the machine is done drawing,
 * and its day has not passed. Everything else says why not, so nothing
 * half-made is ever locked onto the calendar. Pure.
 */
export function weekStateOf(
  day: string, today: string,
  p: { status: string; message?: string | null; media?: unknown; designState?: string | null } | null,
): { state: WeekState; why: string } {
  if (!p || p.status === 'cancelled') return { state: 'no_draft', why: 'Chưa có bài nháp' };
  if (p.status === 'posted') return { state: 'posted', why: 'Đã đăng' };
  if (p.status === 'scheduled') return { state: 'scheduled', why: 'Đã lên lịch' };
  if (day < today) return { state: 'past', why: 'Ngày đã qua' };
  if (p.designState === 'todo') return { state: 'designing', why: 'Máy đang dựng thiết kế' };
  if (!String(p.message ?? '').trim()) return { state: 'incomplete', why: 'Chưa có nội dung' };
  if (!(Array.isArray(p.media) && p.media.length)) return { state: 'incomplete', why: 'Chưa có ảnh hoặc clip' };
  return { state: 'ready', why: '' };
}

// ------------------------------------------------------------------ rt681: a post asked for on the day

/**
 * rt681 — "LÀM BÀI TRONG NGÀY". The team asks the machine for a post on any day from today on: a day with no plan row
 * gets one written from the subject and the sentence the staff typed, and from there it is an ordinary plan day (the
 * same picker, caption, design, review and approval). Pure helpers; the service does the reading and writing.
 */
export const STAFF_ASK = 'Ý chính của nhân viên (bài phải xoay quanh ý này):';
/** How many times a shop's posts may be asked of the machine in 24 hours — each is one caption call. */
export const REQUESTS_PER_DAY = 12;

/** The day's brief with the staff's sentence set (replacing an earlier one). An empty sentence changes nothing. Pure. */
export function withStaffAsk(detail: string, ask: string): string {
  const a = ask.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!a) return detail;
  const kept = String(detail ?? '').split('\n').filter((l) => !l.trim().startsWith(STAFF_ASK));
  return [...kept, `${STAFF_ASK} ${a}`].join('\n').trim();
}

/** The plan row for a day the plan did not have: the subject's own head line (so the library box is the subject's) and the staff's sentence. Pure. */
export function adhocEntry(slot: { topic: string; goal: string } | null, brief: string): { topic: string; detail: string } | null {
  const b = brief.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!slot && !b) return null;
  const head = slot ? `Chủ đề: ${slot.topic} · Mục tiêu: ${slot.goal}` : '';
  return { topic: (b || slot!.topic).slice(0, 200), detail: withStaffAsk(head, b) || head };
}

export interface DayRequest {
  slot: string | null; brief: string; assetIds: string[]; message: string; time: string | null;
  media: { url: string; kind: 'image' | 'video'; poster?: string }[];
}

/** What the request form may send; anything else is dropped. Pure. */
export function cleanDayRequest(raw: unknown): DayRequest {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const https = /^https:\/\//i;
  const ids = Array.isArray(o.assetIds) ? o.assetIds.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)) : [];
  const media = (Array.isArray(o.media) ? o.media : [])
    .map((m) => (m && typeof m === 'object' ? m : {}) as Record<string, unknown>)
    .filter((m) => typeof m.url === 'string' && https.test(m.url))
    .slice(0, 10)
    .map((m) => ({ url: String(m.url), kind: m.kind === 'video' ? 'video' as const : 'image' as const, ...(m.kind === 'video' && typeof m.poster === 'string' && https.test(m.poster) ? { poster: m.poster } : {}) }));
  return {
    slot: typeof o.slot === 'string' && /^[a-z]{2,12}$/.test(o.slot) ? o.slot : null,
    brief: typeof o.brief === 'string' ? o.brief.replace(/\s+/g, ' ').trim().slice(0, 400) : '',
    assetIds: [...new Set(ids)].slice(0, 10),
    media,
    message: typeof o.message === 'string' ? o.message.trim().slice(0, 5000) : '',
    time: typeof o.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? o.time : null,
  };
}
