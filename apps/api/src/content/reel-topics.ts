/**
 * rt762 — WHICH VIDEO TEMPLATE A POST GETS, BY ITS DAY, ITS SUBJECT AND ITS TRADE.
 *
 * The drawings are in the web library (lib/reel-topic). Here is only the choosing. A post's day comes first (a
 * Christmas reel is the present being unwrapped), then its subject in the plan (three steps for a process, a notebook
 * for tips, A or B for a question with two sides), then templates that say nothing of their own and suit any picture.
 * A template is offered only when the post really has what it shows: steps need the steps, a before and after needs the
 * shop's own "before" picture, "which one?" needs two pictures and a question that is a choice. Trades keep their rules:
 * a clinic gets no coupon and no Black Friday; only hands-on beauty and repair work gets a before and after.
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
];
const BY_KEY = new Map(VIDEO_TEMPLATES.map((t) => [t.key, t]));
export const videoTemplate = (key: unknown): VideoTemplate | null => BY_KEY.get(String(key ?? '')) ?? null;

/** The days each event template is made for: no other day, and no ordinary post, may wear it. */
const DAY_OF: Record<Occasion, string> = { christmas: 'noel', newyear: 'newyear', tet: 'tet', valentine: 'valentine', women: 'flowers', vnwomen: 'flowers', mothers: 'flowers', teachers: 'flowers', easter: 'easter', halloween: 'halloween', thanksgiving: 'thanks', midautumn: 'moon', blackfriday: 'friday', fathers: 'father' };
/** What the plan's subject calls for, best first. */
const FOR_SLOT: Record<SlotKey, readonly string[]> = {
  brand: ['postcards', 'magazine'], space: ['postcards', 'film'], hero: ['list', 'film', 'loupe'], new: ['bigtype', 'list'], tips: ['notebook', 'list'], home: ['notebook', 'list'],
  result: ['before', 'tear', 'loupe', 'film'], team: ['magazine', 'postcards'], review: ['letter'], process: ['steps', 'list'], faq: ['choose', 'notebook'], problem: ['choose', 'notebook'], engage: ['choose', 'notebook'],
  offer: ['coupon', 'bigtype'], book: ['date', 'bigtype'],
};
/** What a bin picture is of, for a post that came from no plan day. */
const FOR_CATEGORY: Record<string, readonly string[]> = { result: ['tear', 'loupe', 'film'], process: ['film', 'loupe'], interior: ['postcards', 'magazine'], team: ['magazine', 'postcards'], product: ['loupe', 'film'], food: ['tear', 'loupe', 'film'] };
/** The plan named no subject: the kind of lines its video tells says it. */
const FOR_STORY: Partial<Record<ReelStory['kind'], readonly string[]>> = { steps: FOR_SLOT.process, tips: FOR_SLOT.tips, ask: FOR_SLOT.faq, pov: FOR_SLOT.space };
/** They name no subject, so any post can wear them. */
const PLAIN = ['tear', 'film', 'loupe', 'bigtype', 'postcards'] as const;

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
  if (key === 'steps' && !(k === 'steps' && lines >= 2)) return 'Bài này không kể từng bước.';
  if (key === 'notebook' && !((k === 'tips' || k === 'ask') && lines >= 2)) return 'Bài này không có các ý để ghi vào sổ.';
  if (key === 'list' && !((k === 'detail' || k === 'steps' || k === 'tips') && lines >= 2)) return 'Bài này không có các mục để đánh dấu.';
  if (key === 'choose' && !isChoice(k === 'ask' ? o.story?.lines[0] : o.headline)) return 'Câu hỏi của bài không phải câu chọn một trong hai.';
  return null;
}

/** The mark a reel's template leaves among what the shop wore lately, beside its edits. */
export const tplMark = (key: string) => `tpl:${key}`;
const markOf = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('tpl:') ? v.slice(4) : null);
/** how many of the shop's last reels a template stays away for */
const REST_MADE = 3; const REST_PLAIN = 5;

/**
 * The template for this reel, or null when it is better cut in the trade's own edit (every other reel without a
 * template of its own is, so a shop's videos do not all come from one box). `worn` = what the shop's reels wore,
 * newest first (an edit's name or `tpl:…`); `tried` = what this very post already wore, none of it offered again, so
 * "design again" always moves on. Pure.
 */
export function videoTemplateFor(o: ReelNeeds & { shopId: string; turn: number; occasion?: Occasion | null; slot?: SlotKey | null; category?: string | null; worn?: readonly string[]; tried?: readonly string[] }): string | null {
  const has: ReelNeeds = { ...o, offer: o.slot === 'offer' };
  const tried = new Set((o.tried ?? []).map(markOf));
  const ok = (k: string) => !videoTemplate(k)?.byHand && whyNot(k, has) === null; const worn = (o.worn ?? []).map(markOf); const fresh = (k: string, n: number) => !tried.has(k) && !worn.slice(0, n).includes(k);
  const day = o.occasion ? DAY_OF[o.occasion] : null; const turn = Math.max(0, Math.floor(o.turn));
  if (day && ok(day) && fresh(day, REST_MADE)) return day;
  if (o.story?.kind === 'ba') return ok('before') && markOf(o.tried?.[0]) !== 'before' ? 'before' : null; // (asked again and again, it takes turns with the plain cut)
  const made = (o.slot ? FOR_SLOT[o.slot] : (o.story ? FOR_STORY[o.story.kind] : undefined) ?? FOR_CATEGORY[String(o.category ?? '')] ?? []).filter(ok);
  // the one made for the subject leads; two shops of one trade do not always open on the same one
  const at = made.length > 1 && !['steps', 'notebook', 'choose', 'coupon', 'date', 'letter'].includes(made[0]) ? shopSeed(o.shopId, `reel|${o.slot ?? o.category}`) % made.length : 0;
  const mine = [...made.slice(at), ...made.slice(0, at)].find((k) => fresh(k, REST_MADE)); if (mine) return mine;
  // a day's own template was just worn: the post still keeps to hand-made ones, in the day's colours
  if (!o.occasion && (shopSeed(o.shopId, 'reel|own') + turn) % 2 === 1) return null;
  const plain = PLAIN.filter(ok); if (!plain.length) return null; const from = (shopSeed(o.shopId, 'reel|plain') + turn * 2) % plain.length;
  return [...plain.slice(from), ...plain.slice(0, from)].find((k) => fresh(k, REST_PLAIN)) ?? null;
}

export interface VideoChoice { key: string; name: string; topic: string; group: 'subject' | 'day'; why: string | null }
/** Every template of this trade with whether this post can wear it: what the staff choose from. An event's template is offered only to a post of that event. Pure. */
export function videoChoices(o: ReelNeeds & { occasion?: Occasion | null }): VideoChoice[] {
  const trade = String(o.trade ?? '').toUpperCase(); const day = o.occasion ? DAY_OF[o.occasion] : null;
  return VIDEO_TEMPLATES.filter((t) => !(t.only && !t.only.includes(trade)) && !t.not?.includes(trade)).map((t) => ({ key: t.key, name: t.name, topic: t.topic, group: t.group, why: t.group === 'day' && t.key !== day ? `Chỉ dùng cho bài ${t.topic}.` : whyNot(t.key, o) }));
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
