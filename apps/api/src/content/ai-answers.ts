/**
 * rt412 — "ĐƯỢC AI GIỚI THIỆU": the salon's own answers, where an AI reads them.
 *
 * When someone asks ChatGPT or Google's AI "a good nail salon near me", the
 * assistant reads the business's own page, its Google profile, Yelp, Bing —
 * and prefers a place whose facts agree everywhere and whose page already
 * answers the question. Lumio's booking page already carries the facts as
 * structured data (name, address, hours, services, prices, rating). What it
 * lacked: questions and answers in plain sentences, and the links that tell a
 * machine "this Yelp page, this Facebook page, this Maps listing are the same
 * business".
 *
 * These are the rules. Nothing here invents: an answer is built from the
 * salon's own facts, a model may only reword inside them, and the owner puts
 * each one live. No superlative, no promise, no price that is not on the menu.
 */

export const AI_ANSWERS_KEY = 'ai_answers';
export const FAQ_MAX = 14;
export const Q_MAX = 140;
export const A_MAX = 420;
/** days between two question-and-answer posts */
export const POST_EVERY_DAYS = 7;

export type FaqStatus = 'draft' | 'live';
export interface Faq { id: string; q: string; a: string; status: FaqStatus; by: 'facts' | 'ai' | 'owner' }
export const PROFILE_KINDS = ['google', 'yelp', 'bing', 'apple', 'facebook', 'instagram'] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];
export type Profiles = Partial<Record<ProfileKind, string>>;
export interface AiAnswers { on: boolean; autoPost: boolean; faqs: Faq[]; profiles: Profiles; posted: string[]; lastPostAt: string | null }
export const EMPTY: AiAnswers = { on: false, autoPost: false, faqs: [], profiles: {}, posted: [], lastPostAt: null };

export interface Facts {
  salon: string; food: boolean; address: string; phone: string; bookingUrl: string | null;
  currency: string;
  services: { name: string; priceCents: number; priceFrom?: boolean; durationMinutes: number }[];
  /** Sunday first; closed days carry closed: true */
  hours: { day: number; closed: boolean; open: string; close: string }[];
  selfCancel: boolean; cancelNoticeHours: number | null;
  rating: number | null; ratingCount: number | null;
  googleConnected: boolean;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function money(cents: number, currency: string): string {
  const n = cents / 100;
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return /^(USD|CAD|AUD)$/i.test(currency || 'USD') ? `$${s}` : `${s} ${currency}`;
}
function clock(hm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  if (!m) return hm;
  const h = Number(m[1]), ap = h >= 12 ? 'pm' : 'am', h12 = h % 12 || 12;
  return `${h12}${m[2] === '00' ? '' : `:${m[2]}`} ${ap}`;
}
/** "Monday to Friday 9 am to 7 pm; Saturday 9 am to 6 pm; closed Sunday." */
export function hoursSentence(hours: Facts['hours']): string {
  const rows = [1, 2, 3, 4, 5, 6, 0].map((d) => hours.find((h) => h.day === d)).filter(Boolean) as Facts['hours'];
  if (!rows.length) return '';
  const groups: { from: number; to: number; text: string }[] = [];
  for (const h of rows) {
    const text = h.closed ? 'closed' : `${clock(h.open)} to ${clock(h.close)}`;
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.to = h.day; else groups.push({ from: h.day, to: h.day, text });
  }
  const open = groups.filter((g) => g.text !== 'closed').map((g) => `${g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]} to ${DAYS[g.to]}`} ${g.text}`);
  const shut = rows.filter((h) => h.closed).map((h) => DAYS[h.day]);
  if (!open.length) return '';
  return `${open.join('; ')}${shut.length ? `; closed ${shut.join(' and ')}` : ''}.`;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'q';

/**
 * Questions a customer (or an assistant answering one) actually asks, answered
 * ONLY from the salon's own facts. A fact that is missing produces no question.
 */
export function factFaqs(f: Facts): Faq[] {
  const out: Faq[] = [];
  const add = (key: string, q: string, a: string) => { if (a) out.push({ id: `f-${slug(key)}`, q: one(q, Q_MAX), a: one(a, A_MAX), status: 'draft', by: 'facts' }); };
  const name = f.salon;
  if (!name) return out;
  if (f.address) add('where', `Where is ${name} located?`, `${name} is at ${f.address}.`);
  const hrs = hoursSentence(f.hours);
  if (hrs) add('hours', `What are ${name}'s opening hours?`, `${name} is open ${hrs}`);
  if (f.bookingUrl) {
    add('book', f.food ? `How do I reserve a table at ${name}?` : `How do I book an appointment at ${name}?`,
      `${f.food ? 'Reserve' : 'Book'} online at ${f.bookingUrl} at any time${f.phone ? `, or call ${f.phone}` : ''}. You choose the ${f.food ? 'day, time and party size' : 'service, day and time'} and get a confirmation.`);
  } else if (f.phone) add('book', `How do I book at ${name}?`, `Call ${name} at ${f.phone}.`);
  const priced = f.services.filter((s) => s.priceCents > 0);
  if (!f.food && priced.length) {
    const list = priced.slice(0, 6).map((s) => `${s.name} ${s.priceFrom ? 'from ' : ''}${money(s.priceCents, f.currency)}`).join(', ');
    add('prices', `How much do services cost at ${name}?`, `Current prices at ${name}: ${list}. The full menu with prices is on the booking page.`);
    for (const s of priced.slice(0, 3)) {
      add(`svc-${s.name}`, `How much is ${s.name.toLowerCase()} at ${name}${s.durationMinutes > 0 ? ' and how long does it take' : ''}?`,
        `${s.name} at ${name} is ${s.priceFrom ? 'from ' : ''}${money(s.priceCents, f.currency)}${s.durationMinutes > 0 ? ` and takes about ${s.durationMinutes} minutes` : ''}.`);
    }
  }
  if (!f.food && f.services.length) add('services', `What services does ${name} offer?`, `${name} offers ${f.services.slice(0, 10).map((s) => s.name).join(', ')}.`);
  if (!f.food) {
    add('cancel', `What is the cancellation policy at ${name}?`, f.selfCancel
      ? `You can cancel or reschedule online up to ${f.cancelNoticeHours ?? 24} hours before your appointment, using the link in your confirmation.`
      : f.phone ? `To cancel or change an appointment, call ${name} at ${f.phone}.` : '');
  }
  return out.slice(0, FAQ_MAX);
}

/** Words that promise or rank: an answer never carries them. */
const BOAST = /(?<![\p{L}])(best|#\s?1|number one|top[- ]rated|guarantee[ds]?|cheapest|lowest price|award[- ]winning|world[- ]class|100\s?%|no\.\s?1|tốt nhất|số 1|rẻ nhất|cam kết|bảo đảm)(?![\p{L}])/iu;

/**
 * Is this answer made only of the salon's facts? Every money amount in it must
 * be a price on the menu, every web address the booking link, every phone the
 * salon's own; no boast; the right length.
 */
export function answerOk(q: string, a: string, f: Facts): boolean {
  const Q = one(q, Q_MAX + 1), A = one(a, A_MAX + 1);
  if (Q.length < 8 || Q.length > Q_MAX || A.length < 8 || A.length > A_MAX) return false;
  if (BOAST.test(Q) || BOAST.test(A)) return false;
  const prices = new Set(f.services.filter((s) => s.priceCents > 0).map((s) => s.priceCents));
  for (const m of A.matchAll(/\$\s?(\d+(?:[.,]\d{1,2})?)/g)) if (!prices.has(Math.round(Number(m[1].replace(',', '.')) * 100))) return false;
  if (/\d+\s?%/.test(A) || /(?<![\p{L}])(off|discount|free|giảm|miễn phí|tặng)(?![\p{L}])/iu.test(A)) return false;
  const urls = A.match(/https?:\/\/[^\s)]+/gi) ?? [];
  for (const u of urls) if (!f.bookingUrl || u.replace(/[.,]$/, '') !== f.bookingUrl) return false;
  const digits = (s: string) => s.replace(/\D/g, '');
  for (const m of A.matchAll(/\+?\d[\d\s().-]{8,}\d/g)) if (!f.phone || !digits(f.phone).endsWith(digits(m[0]).slice(-10))) return false;
  return true;
}

const HOSTS: Record<ProfileKind, RegExp> = {
  google: /^(www\.)?(google\.[a-z.]+|g\.page|maps\.app\.goo\.gl|goo\.gl|g\.co)$/i,
  yelp: /^(www\.|m\.)?yelp\.(com|ca|com\.au)$/i,
  bing: /^(www\.)?bing\.com$/i,
  apple: /^maps\.apple\.com$/i,
  facebook: /^(www\.|m\.)?facebook\.com$/i,
  instagram: /^(www\.)?instagram\.com$/i,
};
/** The salon's own profile on that site, or '' — never a link to somewhere else dressed as one. */
export function cleanProfile(kind: ProfileKind, raw: unknown): string {
  let s = one(raw, 400);
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password || !HOSTS[kind].test(u.hostname)) return '';
  if (u.pathname.length < 2) return ''; // the site's front page is nobody's profile
  return u.toString();
}

/** Read the stored value back, whatever shape it is in. */
export function cleanState(raw: unknown): AiAnswers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const faqs: Faq[] = [];
  for (const x of Array.isArray(r.faqs) ? r.faqs : []) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const q = one(o.q, Q_MAX), a = one(o.a, A_MAX);
    const id = one(o.id, 60) || `o-${slug(q)}`;
    if (!q || !a || seen.has(id) || faqs.length >= FAQ_MAX) continue;
    seen.add(id);
    faqs.push({ id, q, a, status: o.status === 'live' ? 'live' : 'draft', by: o.by === 'ai' || o.by === 'owner' ? o.by : 'facts' });
  }
  const profiles: Profiles = {};
  const p = (r.profiles && typeof r.profiles === 'object' ? r.profiles : {}) as Record<string, unknown>;
  for (const k of PROFILE_KINDS) { const v = cleanProfile(k, p[k]); if (v) profiles[k] = v; }
  return {
    on: r.on === true, autoPost: r.autoPost === true, faqs, profiles,
    posted: (Array.isArray(r.posted) ? r.posted : []).map((x) => one(x, 60)).filter(Boolean).slice(-60),
    lastPostAt: typeof r.lastPostAt === 'string' && !Number.isNaN(Date.parse(r.lastPostAt)) ? r.lastPostAt : null,
  };
}

/**
 * Lay fresh fact-built answers over what is stored: an answer the owner wrote
 * or edited is kept; a fact answer follows the facts (a price change reaches
 * the page) and keeps its live/draft state; a fact that vanished takes its
 * answer with it.
 */
export function mergeFaqs(stored: Faq[], fresh: Faq[]): Faq[] {
  const freshById = new Map(fresh.map((x) => [x.id, x]));
  const out: Faq[] = [];
  for (const s of stored) {
    if (s.by !== 'facts') { out.push(s); continue; }
    const f = freshById.get(s.id);
    if (f) { out.push({ ...f, status: s.status }); freshById.delete(s.id); }
  }
  for (const f of fresh) if (freshById.has(f.id)) out.push(f);
  return out.slice(0, FAQ_MAX);
}

export interface ReadyItem { key: string; ok: boolean; label: string; fix: string }
/** What an assistant needs to find, and whether this salon has it. */
export function readiness(f: Facts, s: AiAnswers): { score: number; items: ReadyItem[] } {
  const live = s.faqs.filter((x) => x.status === 'live').length;
  const items: ReadyItem[] = [
    { key: 'address', ok: !!f.address, label: 'Địa chỉ tiệm', fix: 'Điền địa chỉ ở Cài đặt › Thông tin tiệm.' },
    { key: 'phone', ok: !!f.phone, label: 'Số điện thoại', fix: 'Điền số điện thoại ở Cài đặt › Thông tin tiệm.' },
    { key: 'hours', ok: f.hours.some((h) => !h.closed), label: 'Giờ mở cửa', fix: 'Đặt giờ mở cửa ở Cài đặt › Giờ làm việc.' },
    { key: 'menu', ok: f.food || f.services.filter((x) => x.priceCents > 0).length >= 3, label: 'Dịch vụ có giá', fix: 'Cần ít nhất 3 dịch vụ có giá trên trang đặt lịch.' },
    { key: 'booking', ok: !!f.bookingUrl, label: 'Link đặt lịch', fix: 'Chọn link đặt lịch ở Tự động đăng bài › Link đặt lịch của tiệm.' },
    { key: 'google', ok: f.googleConnected, label: 'Hồ sơ Google của tiệm đã nối', fix: 'Nối Google ở Đánh giá Google.' },
    { key: 'rating', ok: (f.rating ?? 0) >= 4.2 && (f.ratingCount ?? 0) >= 20, label: 'Đánh giá Google từ 4,2 sao và 20 lượt trở lên', fix: 'Xin thêm đánh giá từ khách vừa làm xong.' },
    { key: 'faq', ok: s.on && live >= 5, label: 'Ít nhất 5 câu hỏi đáp đang hiện trên trang tiệm', fix: 'Bật mục này và đăng các câu trả lời bên dưới.' },
    { key: 'yelp', ok: !!s.profiles.yelp, label: 'Trang Yelp của tiệm', fix: 'Dán link trang Yelp của tiệm. ChatGPT đọc Yelp nhiều.' },
    { key: 'bing', ok: !!s.profiles.bing, label: 'Hồ sơ Bing Places', fix: 'Tạo hồ sơ ở bingplaces.com (nhập được từ Google), rồi dán link.' },
    { key: 'social', ok: !!s.profiles.facebook || !!s.profiles.instagram, label: 'Trang Facebook hoặc Instagram', fix: 'Dán link trang Facebook hoặc Instagram của tiệm.' },
  ];
  return { score: Math.round((items.filter((i) => i.ok).length / items.length) * 100), items };
}

/** What the public page may show: live answers and the profile links, only while the salon has this on. */
export function publicAnswers(s: AiAnswers): { faqs: { q: string; a: string }[]; sameAs: string[] } {
  if (!s.on) return { faqs: [], sameAs: [] };
  return { faqs: s.faqs.filter((x) => x.status === 'live').map((x) => ({ q: x.q, a: x.a })), sameAs: PROFILE_KINDS.map((k) => s.profiles[k]).filter(Boolean) as string[] };
}

/** The next live answer to post: one not posted yet, else the one posted longest ago. Null when a post is not due. */
export function nextToPost(s: AiAnswers, now: Date): Faq | null {
  if (!s.on || !s.autoPost) return null;
  if (s.lastPostAt && now.getTime() - Date.parse(s.lastPostAt) < POST_EVERY_DAYS * 86_400_000) return null;
  const live = s.faqs.filter((x) => x.status === 'live');
  if (!live.length) return null;
  return live.find((x) => !s.posted.includes(x.id)) ?? live.find((x) => x.id === s.posted.find((id) => live.some((l) => l.id === id))) ?? live[0];
}

export function postText(faq: Faq, bookingUrl: string | null): string {
  const tail = bookingUrl && !faq.a.includes(bookingUrl) ? `\n\nBook online: ${bookingUrl}` : '';
  return `${faq.q}\n\n${faq.a}${tail}`;
}

export const ANSWERS_SYSTEM = `You write short question-and-answer pairs for a local business's own web page, so customers and AI assistants can find accurate answers.
You are given the business's facts. Use ONLY those facts. Never invent a price, an offer, a claim, an award, a staff name, parking, payment methods or anything not listed.
No superlatives (best, top, #1), no promises, no discounts. Plain English, one or two sentences per answer, the business name in each question.
Write up to 5 pairs that are NOT already in the "Already answered" list and that real customers ask about the services listed (for example what a listed service includes is NOT a fact you have — do not describe services; ask about booking, timing, prices, location, hours only).
Answer with JSON only: {"faqs":[{"q":"…","a":"…"}]}. If nothing new can be answered from the facts, return {"faqs":[]}.`;

export function answersPrompt(f: Facts, have: Faq[]): string {
  return [
    `Business: ${f.salon}`, `Kind: ${f.food ? 'restaurant' : 'salon'}`,
    f.address ? `Address: ${f.address}` : '', f.phone ? `Phone: ${f.phone}` : '', f.bookingUrl ? `Booking link: ${f.bookingUrl}` : '',
    hoursSentence(f.hours) ? `Hours: ${hoursSentence(f.hours)}` : '',
    f.services.length ? `Services: ${f.services.slice(0, 20).map((s) => `${s.name}${s.priceCents > 0 ? ` ${money(s.priceCents, f.currency)}` : ''}${s.durationMinutes > 0 ? ` ${s.durationMinutes} min` : ''}`).join('; ')}` : '',
    `Already answered: ${have.map((x) => x.q).join(' | ') || 'none'}`,
  ].filter(Boolean).join('\n');
}
