/**
 * rt762 — WHICH VIDEO TEMPLATE A POST GETS, BY ITS DAY, ITS SUBJECT AND ITS TRADE.
 *
 * The drawings are in the web library (lib/reel-topic). Here is only the choosing. A post's day comes first (a
 * Christmas reel is the present being unwrapped), then its subject in the plan (three steps for a process, a notebook
 * for tips, A or B for a question with two sides), then templates that say nothing of their own and suit any picture.
 * A template is offered only when the post really has what it shows: steps need the steps, a before and after needs the
 * shop's own "before" picture, "which one?" needs two pictures and a question that is a choice. Trades keep their rules:
 * a clinic gets no coupon and no Black Friday; only hands-on beauty and repair work gets a before and after.
 *
 * rt763 — THE WHOLE LIBRARY, TAKEN IN TURN. Twenty-one more templates stand beside the twenty-six (reel-craft), none
 * taken away. And the CEO asked for the same one to come round less often ("giảm bớt việc lặp lại quá nhiều lần cho 1
 * template"): a subject now has several templates made for it, and among those a post can wear the one its shop has not
 * worn for longest is taken — never worn first, in an order of the shop's own, so two shops of one trade walk through
 * the library differently.
 */
import type { Occasion } from './design-occasion';
import type { SlotKey } from '../growth/content-calendar';
import type { ReelStory } from './reel-story';
import { shopSeed } from './shop-signature';

export interface VideoTemplate {
  key: string; name: string; topic: string; group: 'subject' | 'day';
  /** how many clips or photos it needs to be itself */
  min: number;
  only?: readonly string[]; not?: readonly string[];
  /** never given by the machine: what it shows cannot be checked without a person looking */
  byHand?: boolean;
}
const BEFORE_TRADES = ['NAIL', 'LASH', 'HAIR', 'SERVICE'] as const; const COLOUR_TRADES = ['NAIL', 'HAIR'] as const; const NO_OFFERS = ['DENTAL'] as const;
/** letters cut from papers are a loud joke: not for a quiet room, nor for a house */
const QUIET = ['SPA', 'MASSAGE', 'REAL_ESTATE'] as const;
export const VIDEO_TEMPLATES: readonly VideoTemplate[] = [
  { key: 'tear', name: 'Xé giấy lộ thành phẩm', topic: 'Kết quả thực tế', group: 'subject', min: 1 },
  { key: 'before', name: 'Kéo màn trước và sau', topic: 'Trước và sau', group: 'subject', min: 2, only: BEFORE_TRADES },
  { key: 'steps', name: 'Từng bước rơi xuống bàn', topic: 'Quy trình làm', group: 'subject', min: 2 },
  { key: 'choose', name: 'Chọn bên nào', topic: 'Hỏi đáp, tương tác', group: 'subject', min: 2 },
  { key: 'loupe', name: 'Kính lúp soi chi tiết', topic: 'Kết quả thực tế', group: 'subject', min: 1 },
  { key: 'palette', name: 'Bảng màu từ tấm hình', topic: 'Màu mới', group: 'subject', min: 1, only: COLOUR_TRADES, byHand: true },
  { key: 'list', name: 'Bút đánh dấu từng mục', topic: 'Dịch vụ gồm những gì', group: 'subject', min: 1 },
  { key: 'magazine', name: 'Tạp chí lật trang', topic: 'Đội ngũ, giới thiệu tiệm', group: 'subject', min: 1 },
  { key: 'notebook', name: 'Sổ tay, mỗi trang một ý', topic: 'Kiến thức và mẹo, hỏi đáp', group: 'subject', min: 1 },
  { key: 'film', name: 'Dải phim chạy, khoanh bút', topic: 'Dịch vụ nổi bật', group: 'subject', min: 2 },
  { key: 'letter', name: 'Lá thư viết tay', topic: 'Khách nói gì', group: 'subject', min: 1 },
  { key: 'postcards', name: 'Bưu thiếp rơi, đóng dấu', topic: 'Giới thiệu tiệm', group: 'subject', min: 2 },
  { key: 'coupon', name: 'Kéo cắt phiếu', topic: 'Ưu đãi', group: 'subject', min: 1, not: NO_OFFERS },
  { key: 'date', name: 'Tờ lịch khoanh ngày', topic: 'Mời đặt lịch', group: 'subject', min: 1 },
  { key: 'bigtype', name: 'Chữ cắt to theo nhịp', topic: 'Dịch vụ mới', group: 'subject', min: 1 },
  { key: 'noel', name: 'Tháo nơ, mở quà', topic: 'Giáng sinh', group: 'day', min: 1 },
  { key: 'newyear', name: 'Pháo giấy bung ảnh', topic: 'Năm mới', group: 'day', min: 1 },
  { key: 'tet', name: 'Mở bao lì xì', topic: 'Tết', group: 'day', min: 1 },
  { key: 'valentine', name: 'Trái tim cắt giấy lớn dần', topic: 'Valentine', group: 'day', min: 1 },
  { key: 'flowers', name: 'Hoa mọc quanh ảnh', topic: 'Ngày của Mẹ, 8/3, 20/10, 20/11', group: 'day', min: 1 },
  { key: 'easter', name: 'Quả trứng nứt đôi', topic: 'Phục sinh', group: 'day', min: 1 },
  { key: 'halloween', name: 'Quả bí khoét, đèn chập chờn', topic: 'Halloween', group: 'day', min: 1 },
  { key: 'thanks', name: 'Gió cuốn lá thu', topic: 'Lễ tạ ơn', group: 'day', min: 1 },
  { key: 'moon', name: 'Hạ đèn lồng, ảnh là vầng trăng', topic: 'Trung thu', group: 'day', min: 1 },
  { key: 'friday', name: 'Chữ đập xuống, nhãn treo', topic: 'Black Friday', group: 'day', min: 1, not: NO_OFFERS },
  { key: 'father', name: 'Mở áo sơ mi giấy', topic: 'Ngày của Cha', group: 'day', min: 1 },
  // rt763: made at the cutting table
  { key: 'desk', name: 'Máy quay chạy trên bàn cắt dán', topic: 'Giới thiệu tiệm, bộ sưu tập', group: 'subject', min: 2 },
  { key: 'jump', name: 'Hình cắt tay nhảy theo nhịp', topic: 'Dịch vụ mới, mẫu mới', group: 'subject', min: 2 },
  { key: 'crayon', name: 'Từng khung tô sáp màu', topic: 'Dịch vụ nổi bật', group: 'subject', min: 1 },
  { key: 'layers', name: 'Xé ba lớp giấy', topic: 'Kết quả thực tế', group: 'subject', min: 1 },
  { key: 'ransom', name: 'Chữ cắt từ báo', topic: 'Hỏi đáp, mời đặt lịch', group: 'subject', min: 2, not: QUIET },
  { key: 'brushes', name: 'Cọ quét lộ hình', topic: 'Kết quả thực tế, màu mới', group: 'subject', min: 1 },
  { key: 'stitch', name: 'Chỉ khâu nối từng bước', topic: 'Quy trình làm', group: 'subject', min: 2 },
  { key: 'popup', name: 'Sách dựng hình', topic: 'Mời đặt lịch, giới thiệu tiệm', group: 'subject', min: 2 },
  { key: 'scrapbook', name: 'Sổ dán lật trang', topic: 'Dịch vụ gồm những gì, mẹo', group: 'subject', min: 2 },
  { key: 'stamps', name: 'Tem thư đóng dấu', topic: 'Nhiều mẫu, nhiều góc tiệm', group: 'subject', min: 3 },
  { key: 'boxnoel', name: 'Hộp giấy đêm Giáng sinh', topic: 'Giáng sinh', group: 'day', min: 1 },
  { key: 'boxyear', name: 'Hộp giấy phố đêm giao thừa', topic: 'Năm mới', group: 'day', min: 1 },
  { key: 'boxtet', name: 'Hộp giấy hoa đào ngày Tết', topic: 'Tết', group: 'day', min: 1 },
  { key: 'boxlove', name: 'Đường hầm trái tim giấy', topic: 'Valentine', group: 'day', min: 1 },
  { key: 'boxflower', name: 'Vườn hoa giấy', topic: 'Ngày của Mẹ, 8/3, 20/10, 20/11', group: 'day', min: 1 },
  { key: 'boxeaster', name: 'Hộp giấy đồng cỏ mùa xuân', topic: 'Phục sinh', group: 'day', min: 1 },
  { key: 'boxspook', name: 'Hộp giấy đêm Halloween', topic: 'Halloween', group: 'day', min: 1, not: NO_OFFERS },
  { key: 'boxthanks', name: 'Hộp giấy mùa thu', topic: 'Lễ tạ ơn', group: 'day', min: 1 },
  { key: 'boxmoon', name: 'Hộp giấy đêm trăng', topic: 'Trung thu', group: 'day', min: 1 },
  { key: 'boxfriday', name: 'Túi giấy, nhãn treo', topic: 'Black Friday', group: 'day', min: 1, not: NO_OFFERS },
  { key: 'boxfather', name: 'Hộp giấy núi và cà vạt', topic: 'Ngày của Cha', group: 'day', min: 1 },
];
const BY_KEY = new Map(VIDEO_TEMPLATES.map((t) => [t.key, t]));
export const videoTemplate = (key: unknown): VideoTemplate | null => BY_KEY.get(String(key ?? '')) ?? null;

/** The days each event template is made for: no other day, and no ordinary post, may wear it. */
const DAY_OF: Record<Occasion, readonly string[]> = { christmas: ['noel', 'boxnoel'], newyear: ['newyear', 'boxyear'], tet: ['tet', 'boxtet'], valentine: ['valentine', 'boxlove'], women: ['flowers', 'boxflower'], vnwomen: ['flowers', 'boxflower'], mothers: ['flowers', 'boxflower'], teachers: ['flowers', 'boxflower'], easter: ['easter', 'boxeaster'], halloween: ['halloween', 'boxspook'], thanksgiving: ['thanks', 'boxthanks'], midautumn: ['moon', 'boxmoon'], blackfriday: ['friday', 'boxfriday'], fathers: ['father', 'boxfather'] };
/** What the plan's subject calls for. Each of them fits; which one a post gets is the shop's turn. */
const FOR_SLOT: Record<SlotKey, readonly string[]> = {
  brand: ['postcards', 'magazine', 'desk', 'popup', 'stamps'], space: ['postcards', 'film', 'desk', 'stamps', 'popup'], hero: ['list', 'film', 'loupe', 'scrapbook', 'crayon', 'brushes', 'layers'], new: ['bigtype', 'list', 'jump', 'scrapbook', 'brushes', 'crayon'],
  tips: ['notebook', 'list', 'scrapbook'], home: ['notebook', 'list', 'scrapbook'], result: ['before', 'tear', 'loupe', 'film', 'layers', 'brushes', 'crayon', 'jump'], team: ['magazine', 'postcards', 'desk', 'popup'], review: ['letter', 'magazine', 'popup'],
  process: ['steps', 'stitch', 'list', 'scrapbook'], faq: ['choose', 'ransom', 'notebook'], problem: ['choose', 'ransom', 'notebook'], engage: ['choose', 'ransom', 'notebook'], offer: ['coupon', 'bigtype', 'jump', 'popup'], book: ['date', 'bigtype', 'popup', 'jump', 'ransom'],
};
/** A post with several lines to tell: a template that writes them comes before one that would leave them out. */
const TELLS: readonly string[] = ['steps', 'stitch', 'list', 'scrapbook', 'notebook', 'choose', 'ransom'];
/** What a bin picture is of, for a post that came from no plan day. */
const FOR_CATEGORY: Record<string, readonly string[]> = { result: ['tear', 'loupe', 'film', 'layers', 'brushes', 'crayon', 'jump'], process: ['film', 'loupe', 'crayon', 'stamps'], interior: ['postcards', 'magazine', 'desk', 'popup', 'stamps'], team: ['magazine', 'postcards', 'desk', 'popup'], product: ['loupe', 'film', 'layers', 'crayon', 'stamps'], food: ['tear', 'loupe', 'film', 'layers', 'jump', 'crayon', 'brushes'] };
/** The plan named no subject: the kind of lines its video tells says it. */
const FOR_STORY: Partial<Record<ReelStory['kind'], readonly string[]>> = { steps: FOR_SLOT.process, tips: FOR_SLOT.tips, ask: FOR_SLOT.faq, pov: FOR_SLOT.space };
/** They name no subject, so any post can wear them. */
const PLAIN = ['tear', 'film', 'loupe', 'bigtype', 'postcards', 'desk', 'jump', 'crayon', 'layers', 'brushes', 'popup', 'stamps'] as const;

/** Is this question a choice between things ("gel or powder?", "nâu hay nude?")? Pure. */
export function isChoice(text: unknown): boolean {
  const t = String(text ?? '').normalize('NFC').toLowerCase(); if (!/[?？]\s*$/.test(t.trim())) return false;
  return /\b(or|which|ou|quel(le)?s?|versus|vs)\b/.test(t) || /(^|\s)(hay(?! không| chưa| ho)|hoặc|chọn|bên nào|kiểu nào|màu nào|món nào|cái nào|loại nào|mẫu nào)(?=\s|[?,]|$)/.test(t);
}

export interface ReelNeeds { trade: string | null | undefined; sources: number; headline?: string; story?: ReelStory | null; /** the post carries an offer */ offer?: boolean }
/** Why this post cannot wear this template, or null when it can. Written for the staff. Pure. */
export function whyNot(key: string, o: ReelNeeds): string | null {
  const t = videoTemplate(key); if (!t) return 'Không có mẫu này.'; const trade = String(o.trade ?? '').toUpperCase(); const k = o.story?.kind; const lines = o.story?.lines.length ?? 0;
  if ((t.only && !t.only.includes(trade)) || t.not?.includes(trade)) return 'Mẫu này không dùng cho ngành của tiệm.';
  if (o.sources < t.min) return `Cần ít nhất ${t.min} ảnh hoặc clip.`;
  // a coupon on a post that offers nothing would promise a deal the shop never made
  if (key === 'coupon' && !o.offer) return 'Chỉ dùng cho bài ưu đãi.';
  if (key === 'before' && k !== 'ba') return 'Bài này chưa có ảnh chụp trước khi làm.';
  if (key !== 'before' && k === 'ba') return 'Bài trước và sau dùng mẫu kéo màn.';
  if ((key === 'steps' || key === 'stitch') && !(k === 'steps' && lines >= 2)) return 'Bài này không kể từng bước.';
  if (key === 'notebook' && !((k === 'tips' || k === 'ask') && lines >= 2)) return 'Bài này không có các ý để ghi vào sổ.';
  if ((key === 'list' || key === 'scrapbook') && !((k === 'detail' || k === 'steps' || k === 'tips') && lines >= 2)) return 'Bài này không có các mục để đánh dấu.';
  const title = k === 'ask' ? o.story?.lines[0] : o.headline;
  if (key === 'choose' && !isChoice(title)) return 'Câu hỏi của bài không phải câu chọn một trong hai.';
  // its letters are cut one by one: a long line would be too small to read on a phone. A question that is answered is for the notebook
  if (key === 'ransom' && !(String(title ?? '').trim().length >= 4 && String(title ?? '').trim().length <= 28)) return 'Tiêu đề dài quá 28 ký tự nên chữ cắt sẽ nhỏ.';
  if (key === 'ransom' && lines >= 2 && !isChoice(title)) return 'Bài có nhiều ý, mẫu này chỉ hiện tiêu đề.';
  return null;
}

/** The mark a reel's template leaves among what the shop wore lately, beside its edits. */
export const tplMark = (key: string) => `tpl:${key}`;
const markOf = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('tpl:') ? v.slice(4) : null);
/** how many of the shop's last reels a template stays away for, whatever else there is */
const REST = 3;
/** how far back a shop's reels are read: far enough for the whole library to have had its turn */
export const WORN_BACK = 48;

/** Least worn first: what this shop never wore (in an order of the shop's own), then what it wore longest ago. Pure. */
export function inTurn(list: readonly string[], shopId: string, worn: readonly (string | null)[]): string[] {
  const last = (k: string) => { const i = worn.indexOf(k); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  return [...new Set(list)].map((k) => ({ k, at: last(k), own: shopSeed(shopId, `reel|${k}`) })).sort((a, b) => b.at - a.at || a.own - b.own || (a.k < b.k ? -1 : 1)).map((v) => v.k);
}

/**
 * The template for this reel, or null when it is better cut in the trade's own edit (one in four of those without a
 * subject of their own, so a shop's videos do not all come from one box). `worn` = what the shop's reels wore, newest
 * first (an edit's name or `tpl:…`); `tried` = what this very post already wore, none of it offered again, so
 * "design again" always moves on. Pure.
 */
export function videoTemplateFor(o: ReelNeeds & { shopId: string; turn: number; occasion?: Occasion | null; slot?: SlotKey | null; category?: string | null; worn?: readonly string[]; tried?: readonly string[] }): string | null {
  const has: ReelNeeds = { ...o, offer: o.slot === 'offer' };
  const tried = new Set((o.tried ?? []).map(markOf)); const worn = (o.worn ?? []).map(markOf); const near = worn.slice(0, REST);
  const ok = (k: string) => !videoTemplate(k)?.byHand && whyNot(k, has) === null; const fresh = (k: string) => !tried.has(k) && !near.includes(k);
  const next = (list: readonly string[]) => inTurn(list.filter(ok), o.shopId, worn).find(fresh) ?? null;
  const turn = Math.max(0, Math.floor(o.turn)); const day = o.occasion ? next(DAY_OF[o.occasion]) : null; if (day) return day;
  if (o.story?.kind === 'ba') return ok('before') && markOf(o.tried?.[0]) !== 'before' ? 'before' : null; // (asked again and again, it takes turns with the plain cut)
  const made = (o.slot ? FOR_SLOT[o.slot] : (o.story ? FOR_STORY[o.story.kind] : undefined) ?? FOR_CATEGORY[String(o.category ?? '')] ?? []).filter(ok);
  // steps, tips and answers are the post itself: not left out while a template that writes them is free (details only add to a picture)
  const telling = o.story && o.story.kind !== 'detail' && o.story.lines.length >= 2 ? next(made.filter((k) => TELLS.includes(k))) : null; if (telling) return telling;
  // an offer, an invitation and a customer's words have one template made for just that: it leads until the shop has just worn it
  const lead = made.find((k) => k === 'coupon' || k === 'date' || k === 'letter'); if (lead && fresh(lead) && worn.indexOf(lead) < 0) return lead;
  const mine = next(made); if (mine) return mine;
  // a day's own two were just worn: the post still keeps to hand-made ones, in the day's colours
  if (!o.occasion && (shopSeed(o.shopId, 'reel|own') + turn) % 4 === 3) return null;
  return next(PLAIN);
}

export interface VideoChoice { key: string; name: string; topic: string; group: 'subject' | 'day'; why: string | null; /** how many of the shop's lately made reels wear it */ used: number }
/** Every template of this trade with whether this post can wear it: what the staff choose from, the least worn by this shop first. An event's template is offered only to a post of that event. Pure. */
export function videoChoices(o: ReelNeeds & { occasion?: Occasion | null; worn?: readonly string[] }): VideoChoice[] {
  const trade = String(o.trade ?? '').toUpperCase(); const day: readonly string[] = o.occasion ? DAY_OF[o.occasion] : []; const worn = (o.worn ?? []).map(markOf);
  const all = VIDEO_TEMPLATES.filter((t) => !(t.only && !t.only.includes(trade)) && !t.not?.includes(trade)).map((t) => ({ key: t.key, name: t.name, topic: t.topic, group: t.group, why: t.group === 'day' && !day.includes(t.key) ? `Chỉ dùng cho bài ${t.topic}.` : whyNot(t.key, o), used: worn.filter((k) => k === t.key).length }));
  return all.map((c, i) => ({ c, i })).sort((a, b) => Number(b.c.group === 'day' && !b.c.why) - Number(a.c.group === 'day' && !a.c.why) || a.c.used - b.c.used || a.i - b.i).map((v) => v.c);
}

/** What this shop's own reels wore, newest first, as far back as the library is long. Its rows only; up to a week after `until`, so a draft being made sees its neighbours on both sides. */
export async function wornMarks(db: { scheduledPost: { findMany: (q: never) => Promise<unknown> } }, tenantId: string, until?: Date): Promise<string[]> {
  const rows = await Promise.resolve().then(() => db.scheduledPost.findMany({
    where: { tenantId, status: { not: 'cancelled' }, designSpec: { path: ['kind'], equals: 'reel' }, ...(until ? { scheduledAt: { lte: new Date(until.getTime() + 7 * 86_400_000) } } : {}) },
    orderBy: { scheduledAt: 'desc' }, take: WORN_BACK, select: { designSpec: true },
  } as never)).catch(() => []) as { designSpec?: unknown }[];
  return (Array.isArray(rows) ? rows : []).map((r) => woreMark(r.designSpec)).filter((m): m is string => !!m);
}

/** What a reel wore until now, as a mark: its template when it was drawn in one, else its edit. Pure. */
export function woreMark(spec: unknown): string | null {
  const s = spec as { kind?: unknown; tpl?: unknown; reel?: unknown; cut?: unknown } | null; if (!s || typeof s !== 'object' || s.kind !== 'reel') return null;
  // the page that drew it says what it really did; before it is drawn, what was asked for counts
  if (typeof s.cut === 'string' && s.cut.startsWith('tpl:')) return videoTemplate(s.cut.slice(4)) ? s.cut : null;
  if (videoTemplate(s.tpl) && (s.cut === undefined || s.cut === null)) return tplMark(String(s.tpl));
  const e = typeof s.cut === 'string' && s.cut !== 'plain' && s.cut !== 'spoken' ? s.cut : s.reel; return typeof e === 'string' ? e : null;
}
/** What this post already wore, newest first, the one just taken off added: kept on its design, eight at most. Pure. */
export function triedNow(spec: unknown): string[] {
  const old = (spec as { tried?: unknown } | null)?.tried; const m = woreMark(spec);
  return [...(m ? [m] : []), ...(Array.isArray(old) ? old.filter((v): v is string => typeof v === 'string' && /^(tpl:)?[a-z]{3,12}$/.test(v)) : [])].slice(0, 8);
}
/** The template's name on the screen, with what it is made for. Pure. */
export function videoTemplateName(key: unknown): string | null { const t = videoTemplate(key); return t ? `${t.name} (${t.topic})` : null; }
