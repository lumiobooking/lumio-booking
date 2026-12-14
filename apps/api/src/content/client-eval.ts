/**
 * rt421 — "ĐÁNH GIÁ & KẾ HOẠCH": what the agency found when it took the
 * salon on, and what happens next, in the client's own link.
 *
 * "chuyên gia sẽ đưa ra đánh giá và AI phải viết lại văn phong sắp xếp lại
 * bố cục để thuyết phục được khách hàng" — the expert writes rough notes; the
 * model only reorganises and rewrites THEM; the expert edits and publishes.
 *
 * Rules held here, not in the prompt:
 * - a channel verdict or a problem must point at words the expert really
 *   wrote (its `source` is found in the notes) or it is dropped — the model
 *   may not add a finding of its own;
 * - nothing published promises a result (no "cam kết", "đảm bảo", a number
 *   of customers) — the agency answers for what the page says;
 * - prices of other salons are typed by the expert, never guessed.
 */
export const CLIENT_EVAL_KEY = 'client_eval';
export const NOTES_MAX = 4000;

export type Level = 'good' | 'push' | 'missing' | 'review';
export type PlanStatus = 'done' | 'doing' | 'next';
export type PrepStatus = 'have' | 'sending' | 'missing';
export interface Channel { name: string; level: Level; note: string; action: string; source?: string }
export interface Problem { title: string; detail: string; source?: string }
export interface PlanStep { when: string; task: string; effect: string; status: PlanStatus }
export interface Prep { item: string; purpose: string; status: PrepStatus }
export interface PriceRow { service: string; ours: number; low: number; high: number; salons: number }
export interface Eval { summary: string; channels: Channel[]; problems: Problem[]; plan: PlanStep[]; prepare: Prep[]; asks?: string[] }
export interface EvalState { notes: string; draft: Eval | null; published: Eval | null; publishedAt: string | null; publishedBy: string | null; prices: PriceRow[]; priceNote: string }
export const EMPTY_EVAL: EvalState = { notes: '', draft: null, published: null, publishedAt: null, publishedBy: null, prices: [], priceNote: '' };

const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const LEVELS: Level[] = ['good', 'push', 'missing', 'review'];
const PLAN: PlanStatus[] = ['done', 'doing', 'next'];
const PREP: PrepStatus[] = ['have', 'sending', 'missing'];
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;

export function cleanEval(raw: unknown): Eval | null {
  const r = obj(raw);
  const summary = one(r.summary, 700);
  const channels = arr(r.channels).map((x) => { const o = obj(x); return { name: one(o.name, 40), level: LEVELS.includes(o.level as Level) ? (o.level as Level) : 'review', note: one(o.note, 240), action: one(o.action, 200), ...(one(o.source, 200) ? { source: one(o.source, 200) } : {}) }; }).filter((c) => c.name).slice(0, 10);
  const problems = arr(r.problems).map((x) => { const o = obj(x); return { title: one(o.title, 120), detail: one(o.detail, 320), ...(one(o.source, 200) ? { source: one(o.source, 200) } : {}) }; }).filter((p) => p.title).slice(0, 6);
  const plan = arr(r.plan).map((x) => { const o = obj(x); return { when: one(o.when, 30), task: one(o.task, 160), effect: one(o.effect, 200), status: PLAN.includes(o.status as PlanStatus) ? (o.status as PlanStatus) : 'next' }; }).filter((p) => p.task).slice(0, 16);
  const prepare = arr(r.prepare).map((x) => { const o = obj(x); return { item: one(o.item, 120), purpose: one(o.purpose, 200), status: PREP.includes(o.status as PrepStatus) ? (o.status as PrepStatus) : 'missing' }; }).filter((p) => p.item).slice(0, 12);
  const asks = arr(r.asks).map((x) => one(x, 200)).filter(Boolean).slice(0, 5);
  if (!summary && !channels.length && !problems.length && !plan.length && !prepare.length) return null;
  return { summary, channels, problems, plan, prepare, ...(asks.length ? { asks } : {}) };
}
export function cleanPrices(raw: unknown): PriceRow[] {
  const n = (v: unknown) => { const x = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')) * 100) / 100; return Number.isFinite(x) && x > 0 && x < 100000 ? x : 0; };
  return arr(raw).map((x) => { const o = obj(x); const low = n(o.low), high = n(o.high); return { service: one(o.service, 60), ours: n(o.ours), low: Math.min(low, high) || low || high, high: Math.max(low, high), salons: Math.max(0, Math.min(99, Math.round(Number(o.salons) || 0))) }; })
    .filter((p) => p.service && p.ours > 0 && p.low > 0 && p.high >= p.low).slice(0, 8);
}
export function cleanState(raw: unknown): EvalState {
  const r = obj(raw);
  return {
    notes: String(r.notes ?? '').replace(/\r/g, '').trim().slice(0, NOTES_MAX), draft: cleanEval(r.draft), published: cleanEval(r.published),
    publishedAt: typeof r.publishedAt === 'string' && !Number.isNaN(Date.parse(r.publishedAt)) ? r.publishedAt : null, publishedBy: one(r.publishedBy, 80) || null,
    prices: cleanPrices(r.prices), priceNote: one(r.priceNote, 240),
  };
}

// ------------------------------------------------------------------ the model may only rewrite what the expert wrote

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Is this quote really in the expert's notes? (accents, case and punctuation aside; at least three words) */
export function quoted(source: string | undefined, notes: string): boolean {
  const q = fold(source ?? '');
  return q.split(' ').length >= 3 && fold(notes).includes(q);
}
/** Keep only findings that point at the expert's own words. Plan and preparation lines are proposals the expert approves by publishing. */
export function grounded(e: Eval, notes: string): Eval {
  return { ...e, channels: e.channels.filter((c) => quoted(c.source, notes)), problems: e.problems.filter((p) => quoted(p.source, notes)) };
}

const PROMISE = /(?<![\p{L}])(cam kết|bảo đảm|đảm bảo|chắc chắn (sẽ )?(tăng|có|đạt|ra)|guarantee[ds]?|sẽ tăng \d|tăng gấp|x\d+ (doanh thu|khách)|top ?1|số 1|\d+\s?% (khách|doanh thu|doanh số)|\d+ khách (mới )?(mỗi|một) (ngày|tuần|tháng))(?![\p{L}])/iu;
/** Why a text may not be shown to the client under the agency's name. Empty = fine. */
export function evalProblems(e: Eval): string[] {
  const out: string[] = [];
  const check = (where: string, text: string) => { const m = PROMISE.exec(text); if (m) out.push(`${where}: có lời hứa kết quả ("${m[0]}")`); };
  check('Nhận định chung', e.summary);
  e.channels.forEach((c) => check(c.name, `${c.note} ${c.action}`));
  e.problems.forEach((p) => check('Vấn đề', `${p.title} ${p.detail}`));
  e.plan.forEach((p) => check('Kế hoạch', `${p.task} ${p.effect}`));
  e.prepare.forEach((p) => check('Cần chuẩn bị', `${p.item} ${p.purpose}`));
  return out.slice(0, 5);
}
/** What the client's link shows: the published text without the expert's quotes or the model's questions. */
export function publicEval(s: EvalState): { eval: Eval; prices: PriceRow[]; priceNote: string; updatedAt: string | null } | null {
  if (!s.published) return null;
  const e = s.published;
  return {
    eval: { summary: e.summary, channels: e.channels.map(({ source: _s, ...c }) => c), problems: e.problems.map(({ source: _s, ...p }) => p), plan: e.plan, prepare: e.prepare },
    prices: s.prices, priceNote: s.priceNote, updatedAt: s.publishedAt,
  };
}

export const EVAL_SYSTEM = `You are an editor at a marketing agency. An expert has written rough notes after assessing a client's business (a salon or a restaurant). Rewrite and ORGANISE those notes into a short assessment the business owner will read. The owner is not technical.
You may not add findings. Every channel verdict and every problem must come from the notes, and must carry "source": a short phrase copied EXACTLY, word for word, from the notes (at least three consecutive words).
Return JSON only:
{"summary":"3–4 plain sentences: what is already good, what to do first, why it matters to getting customers",
 "channels":[{"name":"Google Maps | Facebook | TikTok | Instagram | Website | Dịch vụ và giá | …","level":"good|push|missing|review","note":"one sentence: the state today","action":"one sentence: what the agency will do","source":"exact phrase from the notes"}],
 "problems":[{"title":"the problem in one short sentence","detail":"one sentence: what it costs the business","source":"exact phrase from the notes"}],
 "plan":[{"when":"Tuần 1 | Tuần 2–3 | Tháng 2","task":"a concrete piece of work","effect":"what it does for the business, in the owner's words","status":"next"}],
 "prepare":[{"item":"something the business must provide","purpose":"what it is for","status":"missing"}],
 "asks":["a question to the expert where the notes are too thin to write a section (max 3)"]}
Rules:
- level: good = the notes say it is fine; push = exists but needs work; missing = the notes say it must be built; review = the notes raise it without a verdict (e.g. pricing to be compared).
- "plan" and "prepare" are proposals derived from the notes for the expert to approve: 4–7 plan steps in a sensible order, 2–5 things to prepare. Only for channels and problems named in the notes.
- Never promise a result: no "cam kết", "đảm bảo", no numbers of customers or percentages of growth. Say what the work does, not what it will earn.
- Never state another business's price, a rating, a follower count or any number that is not in the notes or the facts given.
- Plain, warm, direct Vietnamese (or the language of the notes). Short sentences. No jargon without saying what it does. No emoji.`;

export function evalPrompt(notes: string, facts: { name: string; kind: string; services: string[]; rating: number | null; ratingCount: number | null; hasSite: boolean }): string {
  return [
    `Business: ${facts.name} (${facts.kind})`,
    facts.services.length ? `Services on its price list: ${facts.services.slice(0, 20).join('; ')}` : '',
    facts.rating ? `Google rating known to Lumio: ${facts.rating} (${facts.ratingCount ?? 0} reviews)` : '',
    `Website connected to Lumio: ${facts.hasSite ? 'yes' : 'no'}`,
    '', 'EXPERT NOTES (the only source of findings):', notes,
  ].filter((x) => x !== '').join('\n');
}
