/**
 * rt415 — THE 30-KEYWORD PLAN AND THE LONG ARTICLE.
 *
 * The agency's own SEO work for a client (Vườn Tùng Akita) is the model: a
 * plan of 30 target keywords, one long article a day (2,000+ words, H2/H3, a
 * table, FAQ, an opening that answers the question straight away), its own SEO
 * title and description, the client's pictures. rt413 wrote a short article
 * from the price list; this is the real thing, for every salon.
 *
 * A long article cannot be made of the price list alone — it is knowledge
 * about the trade. So the line moves, and is drawn here:
 *   - what the article says ABOUT THE BUSINESS (a price, a phone, a link, an
 *     offer, "best in town") must still be the business's own facts;
 *   - general knowledge is the writer's, but never a medical claim, never a
 *     competitor's name, never a promise;
 *   - the owner reads it before it goes out, unless they chose "Tự đăng".
 */
import { type Facts } from './ai-answers';

export const SEO_PLAN_KEY = 'site_articles_plan';
export const PLAN_SIZE = 30;
export const PLAN_MAX = 60;
export const WORDS_MIN = 1200;
export const WORDS_TARGET = '2,000–2,600';
export const SEO_TITLE_MAX = 65;
export const META_MIN = 120;
export const META_MAX = 160;

export interface PlanItem { id: string; keyword: string; title: string; category: string; status: 'todo' | 'used'; articleId?: string | null }
export interface SeoPlan { items: PlanItem[]; madeAt: string | null; by: 'ai' | 'owner' | null }
export const EMPTY_PLAN: SeoPlan = { items: [], madeAt: null, by: null };

export interface Section { h: string; paras: string[]; list?: string[]; table?: { head: string[]; rows: string[][] }; sub?: { h: string; paras: string[] }[] }
export interface LongContent { intro: string; sections: Section[]; qa: { q: string; a: string }[]; images: { url: string; alt: string; credit?: string }[]; related?: { title: string; url: string }[] }
export interface LongArticle { title: string; seoTitle: string; slug: string; metaDescription: string; keyword: string; category: string; content: LongContent }

const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const idOf = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/** Read a stored or model-written plan: no empty rows, no duplicate keywords, a bounded length. */
export function cleanPlan(raw: unknown): SeoPlan {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const items: PlanItem[] = [];
  for (const x of Array.isArray(r.items) ? r.items : []) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const keyword = one(o.keyword, 80), title = one(o.title, 110);
    const id = idOf(keyword);
    if (!keyword || !title || !id || seen.has(id) || items.length >= PLAN_MAX) continue;
    seen.add(id);
    items.push({ id, keyword, title, category: one(o.category, 40) || 'General', status: o.status === 'used' ? 'used' : 'todo', articleId: typeof o.articleId === 'string' ? o.articleId : null });
  }
  return { items, madeAt: typeof r.madeAt === 'string' ? r.madeAt : null, by: r.by === 'ai' || r.by === 'owner' ? r.by : null };
}

/** The next keyword nobody has written about yet, in the plan's own order. */
export function nextKeyword(p: SeoPlan): PlanItem | null { return p.items.find((i) => i.status === 'todo') ?? null; }

// ------------------------------------------------------------------ rt418: a business that is not a walk-in shop

/**
 * "tiệm này của tôi là agency marketing không phải tiệm local" — and many of
 * the agency's clients take marketing only, with no services in Lumio. Such a
 * business describes itself once (what it does, what it sells, for whom,
 * where), in its owner's own words; the plan and the articles are built from
 * that instead of from a price list. It carries no prices, so an article about
 * it may state none.
 */
export const BRIEF_KEY = 'site_articles_brief';
export interface Brief { about: string; offers: string[]; audience: string; area: string; reach: 'local' | 'wide'; contactUrl: string | null }
export const EMPTY_BRIEF: Brief = { about: '', offers: [], audience: '', area: '', reach: 'local', contactUrl: null };
export function cleanBrief(raw: unknown): Brief {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const offers = (Array.isArray(r.offers) ? r.offers : String(r.offers ?? '').split(/\n|;/)).map((x) => one(x, 80)).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 25);
  const url = one(r.contactUrl, 200);
  return { about: one(r.about, 600), offers, audience: one(r.audience, 200), area: one(r.area, 120), reach: r.reach === 'wide' ? 'wide' : 'local', contactUrl: /^https:\/\/[^\s"'<>]+\.[a-z]{2,}[^\s"'<>]*$/i.test(url) ? url : null };
}
/** Enough to plan from: a real description and at least one thing the business offers. */
export function briefReady(b: Brief): boolean { return b.about.length >= 30 && b.offers.length >= 1; }

// ------------------------------------------------------------------ rt420: the industry keyword list (the agency's "Tu_khoa_nganh" tab)

/**
 * The agency's own routine (its SOP, 4/12/2026): research 300–500 keywords
 * people really type into Google for the trade, in 8–10 clusters; plan the 30
 * main keywords FROM that list; and give each article 30–80 of its phrases to
 * cover. Lumio has no search-volume source of its own, so the list is pasted
 * in (as the SOP pastes it into the sheet) — never invented by the model and
 * shown as "what customers search".
 */
export const INDUSTRY_KEY = 'site_articles_industry';
export const INDUSTRY_MAX = 800;
export const PHRASES_MIN = 30;
export const PHRASES_MAX = 80;
export interface IndustryKw { cluster: string; keyword: string }
/** Pasted text: one keyword a line, optionally `cluster<TAB|,|;>keyword` (a third column is ignored). A header row is skipped. */
export function cleanIndustry(raw: unknown): IndustryKw[] {
  const rows: { cluster: string; keyword: string }[] = [];
  if (Array.isArray(raw)) for (const x of raw) { const o = (x ?? {}) as Record<string, unknown>; rows.push({ cluster: one(o.cluster, 60), keyword: one(o.keyword, 90) }); }
  else for (const line of String(raw ?? '').split(/\r?\n/)) {
    const cells = line.split(/\t|;|,/).map((c) => one(c.replace(/^"|"$/g, ''), 90));
    if (!cells.some(Boolean)) continue;
    if (cells.length >= 2 && cells[1]) rows.push({ cluster: cells[0].slice(0, 60), keyword: cells[1] }); else rows.push({ cluster: '', keyword: cells[0] });
  }
  const seen = new Set<string>(), out: IndustryKw[] = [];
  for (const r of rows) {
    const keyword = r.keyword.toLowerCase(), k = idOf(keyword);
    if (keyword.length < 3 || !k || seen.has(k) || /^(tu[_ ]?khoa|từ khóa|từ khoá|keyword|cum|cụm)/i.test(keyword) || out.length >= INDUSTRY_MAX) continue;
    seen.add(k);
    out.push({ cluster: r.cluster || 'Chung', keyword });
  }
  return out;
}
export function industryClusters(list: IndustryKw[]): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const x of list) m.set(x.cluster, (m.get(x.cluster) ?? 0) + 1);
  return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}
const tokens = (t: string) => idOf(t).split('-').filter((w) => w.length > 2);
/** The phrases an article should cover: its own cluster first, then others sharing a word with its keyword. */
export function pickPhrases(list: IndustryKw[], item: { keyword: string; category: string }, max = PHRASES_MAX): string[] {
  const own = idOf(item.keyword), cat = idOf(item.category), kw = new Set(tokens(item.keyword));
  const score = (x: IndustryKw) => (idOf(x.cluster) === cat ? 2 : 0) + tokens(x.keyword).filter((w) => kw.has(w)).length;
  return list.filter((x) => idOf(x.keyword) !== own).map((x) => ({ x, s: score(x) })).filter((y) => y.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map((y) => y.x.keyword);
}
/** How many of those phrases the finished article really contains (every word of the phrase is in its text). */
export function coveredPhrases(c: LongContent, phrases: string[]): number {
  const text = new Set(tokens([c.intro, ...c.sections.flatMap((s) => [s.h, ...s.paras, ...(s.list ?? []), ...(s.sub ?? []).flatMap((x) => [x.h, ...x.paras])]), ...c.qa.flatMap((x) => [x.q, x.a])].join(' ')));
  return phrases.filter((p) => { const t = tokens(p); return t.length > 0 && t.every((w) => text.has(w)); }).length;
}

export const PLAN_SYSTEM = `You are an SEO strategist planning a month of articles for ONE business's own website.
You are given the business's facts. Return ${PLAN_SIZE} target keywords its customers actually search, each with an article title, grouped in 5 to 7 topic categories.
Rules:
- If "Reach" is local: about a third service + location keywords (e.g. "gel manicure <city>"), a third care / how-to / comparison questions, a third buying-decision topics (how to choose, what to expect, how long it lasts, how to prepare).
- If "Reach" is wide (the business serves customers in many places or online): do NOT build keywords around one city or "near me". Use the audience and the industry instead: a third service + audience keywords (e.g. "marketing for nail salons"), a third how-to / problem-solving questions that audience asks, a third buying-decision topics (cost factors, how to choose a provider, what to expect, mistakes to avoid).
- If an "Industry keywords" list is given, those are searches real customers make: choose the main keywords FROM that list (or the closest natural variant), spread across its clusters, and use the cluster names as the categories.
- Only topics about what the business actually offers (the services / offers listed). No competitor names. No prices in titles. No "best", "#1", "cheapest". No medical topics (infections, diseases, treatments).
- Each keyword 2–6 words, lower case. Each title under 65 characters, specific, no clickbait.
- Language: the one named in the input.
Answer with JSON only: {"items":[{"keyword":"…","title":"…","category":"…"}]}`;

const briefLines = (b?: Brief | null): string[] => (!b ? [] : [
  b.about ? `About the business (owner's words): ${b.about}` : '', b.offers.length ? `What it offers: ${b.offers.join('; ')}` : '',
  b.audience ? `Its customers: ${b.audience}` : '', b.area ? `Where it serves: ${b.area}` : '',
  `Reach: ${b.reach === 'wide' ? 'wide — customers in many places or online, not a walk-in shop' : 'local — customers around its address'}`,
]);

export function planPrompt(f: Facts, lang: 'en' | 'vi', city: string, brief?: Brief | null, industry: IndustryKw[] = [], avoid: string[] = []): string {
  const described = !!brief && briefReady(brief);
  return [
    `Language: ${lang === 'vi' ? 'Vietnamese' : 'English'}`, `Business: ${f.salon}`, described ? '' : `Kind: ${f.food ? 'restaurant' : 'beauty / personal care salon'}`,
    ...(described ? briefLines(brief) : ['Reach: local — customers around its address']),
    city && (!described || brief!.reach === 'local') ? `City / area: ${city}` : '', f.address && (!described || brief!.reach === 'local') ? `Address: ${f.address}` : '',
    f.services.length ? `Services listed: ${f.services.slice(0, 40).map((s) => s.name).join('; ')}` : '',
    industry.length ? `Industry keywords (cluster: keywords):\n${industryClusters(industry).slice(0, 14).map((c) => `${c.name}: ${industry.filter((x) => x.cluster === c.name).slice(0, 40).map((x) => x.keyword).join('; ')}`).join('\n')}` : '',
    avoid.length ? `Already written, do not repeat: ${avoid.slice(0, 80).join('; ')}` : '',
  ].filter(Boolean).join('\n');
}

export const LONG_SYSTEM = `You write ONE long, genuinely useful article for a business's own website, to rank in search and to be quoted by AI assistants.
Structure (JSON, nothing else):
{"seoTitle":"≤65 chars, contains the keyword","meta":"140–160 chars, contains the keyword, says what the reader gets","imageQuery":"2–4 English words for a stock photo of the topic",
 "intro":"2–3 sentences that answer the search question directly, then say what the article covers",
 "sections":[{"h":"H2 heading","paras":["paragraph","paragraph"],"list":["optional bullet"],"table":{"head":["col","col"],"rows":[["cell","cell"]]},"sub":[{"h":"H3 heading","paras":["paragraph"]}]}],
 "faq":[{"q":"question","a":"2–3 sentence answer"}]}
Requirements:
- ${WORDS_TARGET} words in total. 6–9 H2 sections; use H3 subsections where they help; at least ONE table (a comparison or a schedule) and at least two bulleted lists; 5–7 FAQ pairs.
- Write like a knowledgeable practitioner: concrete steps, numbers of minutes/days/weeks where they are common knowledge, what to expect, mistakes to avoid. No filler, no "in today's world", no repeating the keyword unnaturally.
- ABOUT THE BUSINESS use ONLY the facts given: its name, address, hours, link, phone, what it says about itself, what it offers, and the listed services with their listed prices and durations. Mention the business naturally 3–5 times and, once near the end, invite the reader to book or get in touch with the link given (if there is one). If no price is listed, state no price at all. If "Reach" is wide, do not write as if readers live near the business. NEVER state any other price or price range, any offer, discount, gift, award, ranking ("best", "#1"), guarantee, staff name, or anything about the business that is not in the facts.
- If "Secondary phrases" are given, they are real searches around this topic: answer them naturally inside the sections and the FAQ where they fit. Do not list them, do not force one that does not belong.
- NEVER: medical claims or advice about infections, diseases or treatments; competitor or brand names; anything defamatory; made-up statistics or studies.
- Plain text inside the JSON strings: no markdown, no HTML, no links except the booking link written out once.
- Language: the one named in the input.`;

export function longPrompt(f: Facts, item: { keyword: string; title: string; category: string }, lang: 'en' | 'vi', hours: string, price: (c: number) => string, brief?: Brief | null, contact = false, phrases: string[] = []): string {
  return [
    `Language: ${lang === 'vi' ? 'Vietnamese' : 'English'}`, `Target keyword: ${item.keyword}`, `Article title (H1): ${item.title}`, `Category: ${item.category}`,
    '', 'BUSINESS FACTS (the only things you may say about the business):',
    `Name: ${f.salon}`, f.address ? `Address: ${f.address}` : '', f.phone ? `Phone: ${f.phone}` : '', f.bookingUrl ? `${contact ? 'Contact link' : 'Booking link'}: ${f.bookingUrl}` : '', hours ? `Hours: ${hours}` : '',
    ...(brief && briefReady(brief) ? briefLines(brief) : []),
    phrases.length ? `\nSecondary phrases to cover where they fit: ${phrases.join('; ')}` : '',
    f.services.length ? `Services (name, price, minutes): ${f.services.slice(0, 30).map((s) => `${s.name}${s.priceCents > 0 ? `, ${price(s.priceCents)}` : ''}${s.durationMinutes > 0 ? `, ${s.durationMinutes} min` : ''}`).join(' | ')}` : '',
  ].filter((x) => x !== undefined).join('\n');
}

export function wordCount(c: LongContent): number {
  const all = [c.intro, ...c.sections.flatMap((s) => [s.h, ...s.paras, ...(s.list ?? []), ...(s.table ? [...s.table.head, ...s.table.rows.flat()] : []), ...(s.sub ?? []).flatMap((x) => [x.h, ...x.paras])]), ...c.qa.flatMap((x) => [x.q, x.a])].join(' ');
  return all.split(/\s+/).filter(Boolean).length;
}

/** Turn what the model returned into a clean article, or null when it is not an article at all. */
export function cleanLong(raw: unknown, item: { keyword: string; title: string; category: string }): { article: LongArticle; imageQuery: string } | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null;
  if (!r) return null;
  const strs = (v: unknown, max: number, n: number) => (Array.isArray(v) ? v : []).map((x) => one(x, max)).filter(Boolean).slice(0, n);
  const sections: Section[] = [];
  for (const x of Array.isArray(r.sections) ? r.sections.slice(0, 12) : []) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const h = one(o.h, 120), paras = strs(o.paras, 1600, 8);
    if (!h || !paras.length) continue;
    const t = (o.table && typeof o.table === 'object' ? o.table : null) as Record<string, unknown> | null;
    const head = t ? strs(t.head, 60, 5) : [];
    const rows = t && Array.isArray(t.rows) ? t.rows.slice(0, 12).map((row) => strs(row, 160, head.length)).filter((row) => row.length === head.length) : [];
    const sub = (Array.isArray(o.sub) ? o.sub.slice(0, 5) : []).map((y) => { const q = (y ?? {}) as Record<string, unknown>; return { h: one(q.h, 120), paras: strs(q.paras, 1600, 5) }; }).filter((y) => y.h && y.paras.length);
    const list = strs(o.list, 300, 10);
    sections.push({ h, paras, ...(list.length ? { list } : {}), ...(head.length >= 2 && rows.length ? { table: { head, rows } } : {}), ...(sub.length ? { sub } : {}) });
  }
  const qa = (Array.isArray(r.faq) ? r.faq.slice(0, 8) : []).map((x) => { const o = (x ?? {}) as Record<string, unknown>; return { q: one(o.q, 160), a: one(o.a, 600) }; }).filter((x) => x.q && x.a);
  const intro = one(r.intro, 900);
  if (!intro || sections.length < 3) return null;
  let meta = one(r.meta, 220);
  if (meta.length > META_MAX) meta = `${meta.slice(0, META_MAX - 1).replace(/\s+\S*$/, '')}.`;
  const seoTitle = one(r.seoTitle, 90).length <= SEO_TITLE_MAX && one(r.seoTitle, 90) ? one(r.seoTitle, 90) : item.title.slice(0, SEO_TITLE_MAX);
  return {
    article: { title: item.title, seoTitle, slug: idOf(item.keyword) || idOf(item.title), metaDescription: meta, keyword: item.keyword, category: item.category, content: { intro, sections, qa, images: [] } },
    imageQuery: one(r.imageQuery, 60).replace(/[^a-zA-Z0-9 ]/g, ''),
  };
}

const BOAST = /(?<![\p{L}])(the best|best in|#\s?1|number one|top[- ]rated|guarantee[ds]?|cheapest|lowest prices?|award[- ]winning|world[- ]class|tốt nhất|số 1|rẻ nhất|cam kết|bảo đảm 100)(?![\p{L}])/iu;
const OFFER = /(\d+\s?% ?(off|giảm)|(?<![\p{L}])(discount|coupon|promo code|voucher|free (gift|service|manicure|pedicure|design|trial|consultation|upgrade)|giảm giá|khuyến mãi|ưu đãi|miễn phí|tặng kèm)(?![\p{L}]))/iu;
const MEDICAL = /(?<![\p{L}])(cures?|treats? (a |an |the )?(infection|fungus|disease)|antibiotic|prescription|diagnos\w+|chữa khỏi|trị nấm|điều trị (nấm|nhiễm|bệnh)|kháng sinh)(?![\p{L}])/iu;

export interface Problem { where: string; why: string }
/**
 * What must not be in an article that goes out under a business's name.
 * Prices, phones and links are the business's own; no boast, offer or medical
 * claim anywhere. Returns the problems found (empty = fit to show the owner).
 */
export function longProblems(a: LongArticle, f: Facts): Problem[] {
  const out: Problem[] = [];
  const prices = new Set(f.services.filter((s) => s.priceCents > 0).map((s) => s.priceCents));
  const digits = (s: string) => s.replace(/\D/g, '');
  const check = (where: string, text: string) => {
    if (!text) return;
    for (const m of text.matchAll(/\$\s?(\d+(?:[.,]\d{1,2})?)/g)) if (!prices.has(Math.round(Number(m[1].replace(',', '.')) * 100))) { out.push({ where, why: `giá ${m[0]} không có trên bảng giá của tiệm` }); break; }
    // other currencies (350.000 đ, 350000 VND): the digits must be a price on the menu too
    for (const m of text.matchAll(/(\d[\d.,]{2,})\s?(?:VND|vnđ|đồng|đ|₫)(?![\p{L}])/giu)) if (!prices.has(Number(m[1].replace(/\D/g, '')) * 100)) { out.push({ where, why: `giá ${m[0]} không có trên bảng giá của tiệm` }); break; }
    if (BOAST.test(text)) out.push({ where, why: 'có lời tự khen hoặc cam kết' });
    if (OFFER.test(text)) out.push({ where, why: 'có ưu đãi hoặc giảm giá' });
    if (MEDICAL.test(text)) out.push({ where, why: 'có nội dung y tế' });
    for (const u of text.match(/https?:\/\/[^\s)]+/gi) ?? []) if (!f.bookingUrl || u.replace(/[.,]$/, '') !== f.bookingUrl) { out.push({ where, why: `link ${u.slice(0, 50)} không phải link đặt lịch của tiệm` }); break; }
    for (const m of text.matchAll(/\+?\d[\d\s().-]{8,}\d/g)) if (!f.phone || !digits(f.phone).endsWith(digits(m[0]).slice(-10))) { out.push({ where, why: 'có số điện thoại không phải của tiệm' }); break; }
  };
  check('Tiêu đề', `${a.title} ${a.seoTitle}`);
  check('Mô tả', a.metaDescription);
  check('Mở bài', a.content.intro);
  for (const s of a.content.sections) check(s.h, [s.h, ...s.paras, ...(s.list ?? []), ...(s.table ? [...s.table.head, ...s.table.rows.flat()] : []), ...(s.sub ?? []).flatMap((x) => [x.h, ...x.paras])].join(' '));
  for (const x of a.content.qa) check(x.q, `${x.q} ${x.a}`);
  return out.slice(0, 8);
}

export interface Check { ok: boolean; label: string }
export function longChecks(a: LongArticle, f: Facts): Check[] {
  const words = wordCount(a.content);
  const imgs = a.content.images;
  const tables = a.content.sections.filter((s) => s.table).length;
  const text = `${a.content.intro} ${a.content.sections.flatMap((s) => s.paras).join(' ')}`.toLowerCase();
  const problems = longProblems(a, f);
  return [
    { ok: words >= WORDS_MIN, label: `${words.toLocaleString('en-US')} từ (mục tiêu ${WORDS_TARGET})` },
    { ok: a.seoTitle.length > 0 && a.seoTitle.length <= SEO_TITLE_MAX, label: `Tiêu đề SEO ${a.seoTitle.length} ký tự (tối đa ${SEO_TITLE_MAX})` },
    { ok: a.metaDescription.length >= META_MIN && a.metaDescription.length <= META_MAX, label: `Mô tả ${a.metaDescription.length} ký tự (nên ${META_MIN}–${META_MAX})` },
    { ok: a.content.sections.length >= 5, label: `${a.content.sections.length} mục H2, ${a.content.sections.reduce((n, s) => n + (s.sub?.length ?? 0), 0)} mục H3, ${tables} bảng` },
    { ok: a.content.qa.length >= 4, label: `${a.content.qa.length} câu hỏi đáp (FAQ)` },
    { ok: a.keyword.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w)), label: `Từ khoá chính "${a.keyword}" có trong bài` },
    { ok: imgs.length >= 1, label: imgs.length ? `${imgs.length} ảnh${imgs.some((i) => i.credit) ? ' (có ảnh từ kho ảnh miễn phí)' : ' của tiệm'}, có chú thích` : 'Chưa có ảnh' },
    { ok: problems.length === 0, label: problems.length ? `Cần sửa: ${problems.map((p) => `${p.where}: ${p.why}`).join('; ')}` : 'Giá, link, số điện thoại là của tiệm; không có ưu đãi, lời tự khen hay nội dung y tế' },
  ];
}

/**
 * rt426 — Vietnamese tone marks written by the model sometimes come as separate combining marks
 * ("yê" + "◌́" instead of "yế"), which many fonts draw apart ("yế´u"). Every text is put in the composed form.
 */
export function nfc<T>(x: T): T {
  if (typeof x === 'string') return x.normalize('NFC') as unknown as T;
  if (Array.isArray(x)) return x.map((v) => nfc(v)) as unknown as T;
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) o[k] = nfc(v);
    return o as T;
  }
  return x;
}
const esc = (s: string) => s.normalize('NFC').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = (u: string) => (/^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
/** The booking link inside a paragraph becomes a real link; everything else stays escaped text. */
function para(text: string, bookingUrl: string | null): string {
  const e = esc(text);
  const b = bookingUrl ? safeUrl(bookingUrl) : '';
  return b && e.includes(esc(b)) ? e.replace(esc(b), `<a href="${esc(b)}">${esc(b)}</a>`) : e;
}

/** The post body: headings, paragraphs, lists, a table, pictures with captions, FAQ, related articles, the booking link. */
export function renderLong(a: LongArticle, f: Facts, lang: 'en' | 'vi', contact = false): string {
  const out: string[] = [];
  const imgs = a.content.images.filter((i) => safeUrl(i.url));
  const fig = (i: (typeof imgs)[number]) => `<figure><img src="${esc(i.url)}" alt="${esc(i.alt)}" loading="lazy" />${i.credit ? `<figcaption>${esc(i.credit)}</figcaption>` : ''}</figure>`;
  out.push(`<p>${para(a.content.intro, f.bookingUrl)}</p>`);
  a.content.sections.forEach((s, n) => {
    out.push(`<h2>${esc(s.h)}</h2>`);
    for (const p of s.paras) out.push(`<p>${para(p, f.bookingUrl)}</p>`);
    if (s.list?.length) out.push(`<ul>${s.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
    if (s.table) out.push(`<table><thead><tr>${s.table.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${s.table.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    for (const x of s.sub ?? []) { out.push(`<h3>${esc(x.h)}</h3>`); for (const p of x.paras) out.push(`<p>${para(p, f.bookingUrl)}</p>`); }
    // one picture after every third section; the first picture is the post's featured image
    const img = n % 3 === 1 ? imgs[1 + Math.floor(n / 3)] : undefined;
    if (img) out.push(fig(img));
  });
  if (a.content.qa.length) {
    out.push(`<h2>${lang === 'vi' ? 'Câu hỏi thường gặp' : 'Frequently asked questions'}</h2>`);
    for (const x of a.content.qa) out.push(`<h3>${esc(x.q)}</h3><p>${para(x.a, f.bookingUrl)}</p>`);
  }
  const rel = (a.content.related ?? []).filter((r) => safeUrl(r.url)).slice(0, 5);
  if (rel.length) out.push(`<h2>${lang === 'vi' ? 'Bài liên quan' : 'Related articles'}</h2><ul>${rel.map((r) => `<li><a href="${esc(r.url)}">${esc(r.title)}</a></li>`).join('')}</ul>`);
  const book = f.bookingUrl ? safeUrl(f.bookingUrl) : '';
  if (book) out.push(`<p><a href="${esc(book)}"><strong>${contact ? (lang === 'vi' ? `Liên hệ ${esc(f.salon)}` : `Contact ${esc(f.salon)}`) : lang === 'vi' ? `Đặt lịch online tại ${esc(f.salon)}` : `Book online at ${esc(f.salon)}`}</strong></a></p>`);
  return out.join('\n');
}

/** A stock photo is illustration, and says so: the photographer and the source in the caption. */
export function stockImage(p: { src?: { large?: string; large2x?: string }; alt?: string; photographer?: string }, keyword: string): { url: string; alt: string; credit: string } | null {
  const url = safeUrl(String(p?.src?.large ?? p?.src?.large2x ?? ''));
  if (!url || !/^https:\/\/images\.pexels\.com\//.test(url)) return null;
  return { url, alt: one(p.alt || keyword, 125), credit: `Photo: ${one(p.photographer || 'Pexels', 60)} / Pexels` };
}
