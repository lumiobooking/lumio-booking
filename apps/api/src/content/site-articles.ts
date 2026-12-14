/**
 * rt413 — "BÀI VIẾT WEBSITE": articles for the salon's own WordPress site.
 *
 * A search engine, and an AI assistant answering "a good nail salon near me",
 * cite a business's own website more than anything else. Most salon sites are
 * one page that never changes. This writes a short, factual article about one
 * of the salon's services on the days the owner chose, with the salon's own
 * photos, and hands it to the Lumio plugin on the salon's WordPress site.
 *
 * These are the rules. An article is made of the salon's facts — the price on
 * the menu, the minutes on the menu, the address, the hours, the booking link.
 * A model may reword the opening; it may not add a price, an offer or a claim.
 * Nothing is published that the owner did not approve, unless the owner chose
 * "Tự đăng".
 */
import { type Facts, answerOk, hoursSentence, money } from './ai-answers';

export const SITE_ARTICLES_KEY = 'site_articles';
export const SITE_STATE_KEY = 'site_articles_site';
/** an article is written this long before its slot, so the owner has time to read it */
export const WRITE_AHEAD_HOURS = 48;
/** slots are planned this far ahead */
export const PLAN_AHEAD_DAYS = 8;
export const TITLE_MAX = 60;
export const META_MAX = 155;
export const HOURS = ['09:00', '12:00', '18:00'] as const;

export type ArticleStatus = 'planned' | 'draft' | 'approved' | 'published' | 'failed' | 'dropped';
export interface ArticleSettings { on: boolean; /** Monday first */ days: boolean[]; hour: string; lang: 'en' | 'vi'; auto: boolean }
export const DEFAULT_SETTINGS: ArticleSettings = { on: false, days: [true, false, true, false, true, false, false], hour: '09:00', lang: 'en', auto: false };
export interface ArticleContent { intro: string; qa: { q: string; a: string }[]; images: { url: string; alt: string }[] }
export interface Article { title: string; slug: string; metaDescription: string; content: ArticleContent }

const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function cleanSettings(raw: unknown, base: ArticleSettings = DEFAULT_SETTINGS): ArticleSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = Array.isArray(r.days) && r.days.length === 7 ? r.days.map((d) => d === true) : base.days;
  const hour = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.hour)) ? String(r.hour) : base.hour;
  return {
    on: typeof r.on === 'boolean' ? r.on : base.on, days, hour,
    lang: r.lang === 'vi' || r.lang === 'en' ? r.lang : base.lang, auto: typeof r.auto === 'boolean' ? r.auto : base.auto,
  };
}

/** Monday-first index of a calendar day. */
export function weekdayOf(dayKey: string): number { return (new Date(`${dayKey}T12:00:00Z`).getUTCDay() + 6) % 7; }
/** The Monday of the week a day is in. */
export function mondayOf(dayKey: string, addDays: (k: string, n: number) => string): string { return addDays(dayKey, -weekdayOf(dayKey)); }

/** The publishing days ahead, as calendar days in the salon's own timezone. */
export function slotDays(s: ArticleSettings, today: string, addDays: (k: string, n: number) => string, ahead = PLAN_AHEAD_DAYS): string[] {
  const out: string[] = [];
  for (let i = 0; i <= ahead; i++) { const k = addDays(today, i); if (s.days[weekdayOf(k)]) out.push(k); }
  return out;
}

/** Which service next: one not written about lately, priced ones first, in menu order. */
export function pickTopic(services: Facts['services'], recent: string[]): string | null {
  const names = [...services.filter((x) => x.priceCents > 0), ...services.filter((x) => !(x.priceCents > 0))].map((x) => x.name);
  if (!names.length) return null;
  const low = recent.map((x) => x.toLowerCase());
  const fresh = names.find((n) => !low.includes(n.toLowerCase()));
  if (fresh) return fresh;
  // every service has had its turn: the one written about longest ago
  return [...names].sort((a, b) => low.lastIndexOf(a.toLowerCase()) - low.lastIndexOf(b.toLowerCase()))[0];
}

export function slugOf(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'article';
}
function cityOf(address: string): string {
  const parts = address.split(',').map((x) => x.trim()).filter(Boolean);
  const raw = parts.length >= 3 ? parts[parts.length - 2] : parts.length === 2 ? parts[1] : '';
  return raw.replace(/\s+[A-Z]{2,3}\s*[\dA-Z ]{3,8}$/, '').replace(/\s+\d{4,5}$/, '').trim();
}
const fit = (cands: string[], max: number) => cands.find((c) => c.length <= max) ?? cands[cands.length - 1].slice(0, max);

/**
 * The article, written from facts alone. Every sentence is one the salon's own
 * rows support; a fact that is missing leaves its paragraph out.
 */
export function templateArticle(f: Facts, topic: string, lang: 'en' | 'vi'): Article | null {
  const svc = f.services.find((x) => x.name.toLowerCase() === topic.toLowerCase());
  if (!svc || !f.salon) return null;
  const vi = lang === 'vi';
  const city = cityOf(f.address);
  const price = svc.priceCents > 0 ? `${svc.priceFrom ? (vi ? 'từ ' : 'from ') : ''}${money(svc.priceCents, f.currency)}` : '';
  const mins = svc.durationMinutes > 0 ? svc.durationMinutes : 0;
  const where = city ? (vi ? ` tại ${city}` : ` in ${city}`) : '';
  const title = vi
    ? fit([`${svc.name}${where}: giá, thời gian và cách đặt lịch`, `${svc.name} tại ${f.salon}: giá và đặt lịch`, `${svc.name} tại ${f.salon}`], TITLE_MAX)
    : fit([`${svc.name}${where}: Price, Duration and Booking`, `${svc.name} at ${f.salon}: Price and Booking`, `${svc.name} at ${f.salon}`], TITLE_MAX);
  const lead = vi
    ? `${svc.name} tại ${f.salon}${where}${price ? ` có giá ${price}` : ''}${mins ? `${price ? ' và' : ''} làm trong khoảng ${mins} phút` : ''}.`
    : `${svc.name} at ${f.salon}${where}${price ? ` is ${price}` : ''}${mins ? `${price ? ' and' : ''} takes about ${mins} minutes` : ''}.`;
  const intro = `${lead} ${vi ? 'Bài này trả lời các câu khách hay hỏi và cách đặt lịch.' : 'Here is what customers ask most, and how to book.'}`;
  const qa: { q: string; a: string }[] = [];
  const add = (q: string, a: string) => { if (a) qa.push({ q: one(q, 140), a: one(a, 420) }); };
  if (price) add(vi ? `${svc.name} tại ${f.salon} giá bao nhiêu?` : `How much is ${svc.name} at ${f.salon}?`, vi ? `${svc.name} có giá ${price}. Bảng giá đầy đủ nằm trên trang đặt lịch.` : `${svc.name} is ${price}. The full menu with prices is on the booking page.`);
  if (mins) add(vi ? `${svc.name} làm mất bao lâu?` : `How long does ${svc.name} take at ${f.salon}?`, vi ? `Khoảng ${mins} phút.` : `About ${mins} minutes.`);
  const hrs = hoursSentence(f.hours);
  if (f.address) add(vi ? `${f.salon} ở đâu và mở cửa lúc nào?` : `Where is ${f.salon} and when is it open?`, vi ? `${f.salon} ở ${f.address}.${hrs ? ` Giờ mở cửa: ${hrs}` : ''}` : `${f.salon} is at ${f.address}.${hrs ? ` Open ${hrs}` : ''}`);
  if (f.bookingUrl) add(vi ? `Đặt lịch ${svc.name} thế nào?` : `How do I book ${svc.name} at ${f.salon}?`, vi ? `Đặt online tại ${f.bookingUrl} bất cứ lúc nào${f.phone ? `, hoặc gọi ${f.phone}` : ''}.` : `Book online at ${f.bookingUrl} at any time${f.phone ? `, or call ${f.phone}` : ''}.`);
  else if (f.phone) add(vi ? `Đặt lịch ${svc.name} thế nào?` : `How do I book ${svc.name} at ${f.salon}?`, vi ? `Gọi ${f.salon} theo số ${f.phone}.` : `Call ${f.salon} at ${f.phone}.`);
  if (f.selfCancel) add(vi ? 'Muốn đổi hoặc huỷ lịch thì sao?' : 'Can I change or cancel my appointment?', vi ? `Anh/chị đổi hoặc huỷ online trước giờ hẹn ${f.cancelNoticeHours ?? 24} tiếng, bằng link trong tin xác nhận.` : `You can cancel or reschedule online up to ${f.cancelNoticeHours ?? 24} hours before, using the link in your confirmation.`);
  if (qa.length < 2) return null; // too little to say honestly
  return { title, slug: slugOf(title), metaDescription: one(`${lead} ${vi ? 'Xem giá, thời gian và đặt lịch online.' : 'See the price, how long it takes and book online.'}`, META_MAX), content: { intro: one(intro, 600), qa, images: [] } };
}

/** Each of the article's sentences stays inside the facts (see ai-answers.answerOk). */
export function articleOk(a: Article, f: Facts): boolean {
  const probe = 'Is this sentence inside the facts?';
  if (!a.title || a.title.length > 90 || !a.content?.qa?.length) return false;
  if (!answerOk(probe, a.title.padEnd(8, ' ').slice(0, 420), f)) return false;
  for (const chunk of (a.content.intro.match(/.{1,400}(\s|$)/g) ?? [])) if (chunk.trim().length >= 8 && !answerOk(probe, chunk.trim(), f)) return false;
  return a.content.qa.every((x) => answerOk(x.q, x.a, f));
}

export interface Check { ok: boolean; label: string }
/** What the owner is shown beside the article: counted, not asserted. */
export function articleChecks(a: Article, f: Facts): Check[] {
  const imgs = a.content.images ?? [];
  const text = `${a.content.intro} ${a.content.qa.map((x) => x.a).join(' ')}`;
  return [
    { ok: a.title.length > 0 && a.title.length <= TITLE_MAX, label: `Tiêu đề ${a.title.length} ký tự (nên dưới ${TITLE_MAX})` },
    { ok: a.metaDescription.length >= 50 && a.metaDescription.length <= META_MAX, label: `Mô tả cho Google ${a.metaDescription.length} ký tự (nên 50–${META_MAX})` },
    { ok: articleOk(a, f), label: 'Giá, thời gian, link và số điện thoại khớp thông tin của tiệm; không có ưu đãi hay lời hứa' },
    { ok: a.content.qa.length >= 2, label: `Có ${a.content.qa.length} câu hỏi đáp` },
    { ok: imgs.length >= 1 && imgs.every((i) => i.alt.trim().length > 0), label: imgs.length ? `${imgs.length} ảnh của tiệm, có chú thích` : 'Chưa có ảnh của tiệm cho bài này' },
    { ok: !!f.bookingUrl && text.includes(f.bookingUrl), label: f.bookingUrl ? 'Có link đặt lịch' : 'Tiệm chưa có link đặt lịch' },
    { ok: !!f.address && text.includes(f.address), label: f.address ? 'Có địa chỉ tiệm' : 'Tiệm chưa có địa chỉ' },
  ];
}

const esc = (s: string) => s.normalize('NFC').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = (u: string) => (/^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');

/** The post body the plugin inserts: plain, escaped HTML — paragraphs, headings, the salon's photos, a booking link. */
export function renderHtml(a: Article, f: Facts, lang: 'en' | 'vi'): string {
  const out: string[] = [];
  const imgs = (a.content.images ?? []).filter((i) => safeUrl(i.url));
  out.push(`<p>${esc(a.content.intro)}</p>`);
  a.content.qa.forEach((x, i) => {
    out.push(`<h2>${esc(x.q)}</h2><p>${esc(x.a)}</p>`);
    const img = imgs[i + 1];
    if (img) out.push(`<figure><img src="${esc(img.url)}" alt="${esc(img.alt)}" loading="lazy" /></figure>`);
  });
  const book = f.bookingUrl ? safeUrl(f.bookingUrl) : '';
  if (book) out.push(`<p><a href="${esc(book)}"><strong>${lang === 'vi' ? 'Đặt lịch online' : 'Book an appointment online'}</strong></a></p>`);
  return out.join('\n');
}

/** Photos for an article: the salon's own ready photos, ones whose subject names the service first. */
export function pickImages(assets: { url: string; subject?: string | null; category?: string | null; quality?: number | null; flags?: string[] | null; faceOk?: boolean }[], topic: string, salon: string, city: string, max = 3): { url: string; alt: string }[] {
  const words = topic.toLowerCase().split(/[^a-z0-9à-ỹ]+/i).filter((w) => w.length > 2);
  const usable = assets.filter((a) => safeUrl(String(a.url)) && (!(a.flags ?? []).includes('face') || a.faceOk));
  const score = (a: (typeof usable)[number]) => words.filter((w) => `${a.subject ?? ''} ${a.category ?? ''}`.toLowerCase().includes(w)).length * 10 + (a.quality ?? 0);
  return [...usable].sort((a, b) => score(b) - score(a)).slice(0, max).map((a) => ({
    url: String(a.url), alt: one(`${a.subject && String(a.subject).trim() ? String(a.subject).trim() : topic} at ${salon}${city ? `, ${city}` : ''}`, 125),
  }));
}
export { cityOf as articleCity };

/** The owner's edit, cleaned. Lengths only — whether it stays inside the facts is articleOk's job. */
export function cleanEdit(raw: unknown, cur: Article): Article {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const qaIn = Array.isArray(r.qa) ? r.qa : cur.content.qa;
  const qa = qaIn.map((x) => { const o = (x ?? {}) as Record<string, unknown>; return { q: one(o.q, 140), a: one(o.a, 420) }; }).filter((x) => x.q && x.a).slice(0, 8);
  const title = one(r.title ?? cur.title, 90);
  return { title, slug: cur.slug || slugOf(title), metaDescription: one(r.metaDescription ?? cur.metaDescription, 200), content: { intro: one(r.intro ?? cur.content.intro, 600), qa, images: cur.content.images } };
}

export const WRITER_SYSTEM = `You write the opening paragraph of a short article for a local business's own website.
You are given the business's facts and the plain opening. Rewrite the opening in 2 or 3 natural sentences for a customer searching for this service nearby.
Use ONLY the facts given. Keep every number exactly as given. Do not add a price, an offer, a discount, a claim, an award, how long results last, what the service includes, or anything not in the facts. No superlatives (best, top, #1), no promises.
Answer with JSON only: {"intro":"…"}`;
