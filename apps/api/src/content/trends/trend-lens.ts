/**
 * rt396 — A RESTAURANT'S OWN EYES ON THE TREND FEED.
 *
 * "Restaurant" is one trade and a thousand kitchens. The shared RESTAURANT
 * scope searched "restaurant food", "street food" and "viral food recipe" for
 * every restaurant in a market, so a tuna-and-seafood house in Quy Nhơn was
 * offered a Chinese noodle stall, a Pakistani burger stand and a paneer recipe
 * as samples to copy. They are all "food"; none is anything this kitchen
 * could film, and a client shown them stops trusting the list.
 *
 * A lens is what THIS place serves, written once from its name, its
 * description and its menu: what to search for, the words a title must carry,
 * and one line the judge reads before it keeps anything. It changes the trend
 * feed only — the restaurant playbook, the planner and the captions are
 * untouched. A tenant's lens is its own setting and its own snapshot scope
 * (LENS-<tenantId>:<market>); no other tenant reads either.
 */
import { createHash } from 'crypto';
import type { TradeQueries } from './trend-feed';

export const TREND_LENS_KEY = 'trend_lens';

/** The trades too wide for one shared feed. */
const LENS_TRADES = new Set(['RESTAURANT', 'FAST_FOOD']);
export function wantsTrendLens(industry: string | null | undefined): boolean {
  return LENS_TRADES.has(String(industry ?? '').toUpperCase());
}

export interface TrendLens {
  /** What this place serves, in a few words ("tuna and seafood restaurant"). */
  focus: { vi: string; en: string };
  /** YouTube searches, ≤5, each naming the cuisine or a signature dish. */
  youtube: string[];
  /** Words a title must carry, ≤16: the dishes and the cuisine, both languages. */
  mustMatch: string[];
  /** Instagram hashtags without '#', ≤6. */
  hashtags: string[];
  /** Hash of what it was written from; a changed menu or description rewrites it. */
  generatedFrom: string;
  generatedAt: string;
}
/** Stored instead of a lens when the model could not write one, so the sweep does not ask every hour. */
export interface TrendLensMiss { missAt: string; generatedFrom: string }

export function lensFingerprint(name: string, whatWeDo: string, menu: string[]): string {
  const text = [name, whatWeDo, ...menu.slice(0, 30)].map((x) => String(x ?? '').trim().toLowerCase()).join('|');
  return createHash('sha1').update(text).digest('hex').slice(0, 16);
}

const words = (v: unknown, max: number, len: number): string[] => {
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const s = typeof x === 'string' ? x.replace(/^#/, '').replace(/\s+/g, ' ').trim().slice(0, len) : '';
    if (s.length >= 2 && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= max) break;
  }
  return out;
};

/** Words that say "food" and nothing else. A lens made of these is the shared feed again. */
const TOO_WIDE = new Set(['food', 'foods', 'restaurant', 'restaurants', 'recipe', 'recipes', 'cooking', 'cook', 'eat', 'eating', 'dish', 'dishes', 'menu', 'kitchen', 'chef', 'delicious', 'yummy', 'street food', 'món ăn', 'nhà hàng', 'đồ ăn', 'ẩm thực', 'ngon', 'quán ăn']);

export function cleanTrendLens(raw: unknown): TrendLens | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const f = (r.focus ?? {}) as Record<string, unknown>;
  const en = typeof f.en === 'string' ? f.en.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const vi = typeof f.vi === 'string' ? f.vi.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const youtube = words(r.youtube, 5, 60);
  const mustMatch = words(r.mustMatch, 16, 30).filter((w) => !TOO_WIDE.has(w.toLowerCase()));
  // Too little to search or to check with is no lens at all: the shared feed stands.
  if (!(en || vi) || youtube.length < 2 || mustMatch.length < 3) return null;
  return {
    focus: { vi: vi || en, en: en || vi },
    youtube, mustMatch,
    hashtags: words(r.hashtags, 6, 30).map((h) => h.replace(/[^\p{L}\p{N}_]/gu, '')).filter((h) => h.length >= 3),
    generatedFrom: typeof r.generatedFrom === 'string' ? r.generatedFrom.slice(0, 32) : '',
    generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt.slice(0, 40) : '',
  };
}
export function lensMissOf(raw: unknown): TrendLensMiss | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  return typeof r.missAt === 'string' ? { missAt: r.missAt, generatedFrom: typeof r.generatedFrom === 'string' ? r.generatedFrom : '' } : null;
}
/** A miss is retried after a week, or at once when the menu or description changed. */
export function mayTryLens(miss: TrendLensMiss | null, fp: string, now: Date): boolean {
  if (!miss) return true;
  if (miss.generatedFrom !== fp) return true;
  const at = Date.parse(miss.missAt);
  return !Number.isFinite(at) || now.getTime() - at > 7 * 24 * 3_600_000;
}

/** What a restaurant's customers never came for, whatever the cuisine. */
export const RESTAURANT_NOISE = /\b(street ?food|food stall|food cart|hawker|live ?stream(?:ing)?|mukbang|asmr|eating show|eating challenge|food challenge|food tour|food vlog|what i eat|factory|mass production|how it'?s made|home ?made|homemade|at home|easy recipe|quick recipe|recipe|meal prep|grocery|lunch ?box|tiffin|village cooking|wedding food|biggest|largest|cheapest|world record|\$\d+ vs)\b/i;

export function lensQueries(lens: TrendLens, base: TradeQueries): TradeQueries {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    ...base,
    // whole words only, as in a trade profile: "cá" must not match inside another word
    mustMatch: new RegExp(`(?<![\\p{L}\\p{N}])(?:${lens.mustMatch.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'iu'),
    exclude: base.exclude ? new RegExp(`${base.exclude.source}|${RESTAURANT_NOISE.source}`, 'i') : RESTAURANT_NOISE,
    // three searches a day per restaurant: each one is 100 units of the shared YouTube quota
    youtube: lens.youtube.slice(0, 3),
    hashtags: lens.hashtags.length ? lens.hashtags : base.hashtags,
  };
}

export function lensScope(tenantId: string, market: string | null | undefined): string {
  const mk = ['US', 'CA', 'AU', 'VN'].includes(String(market ?? '').toUpperCase()) ? String(market).toUpperCase() : 'US';
  return `LENS-${tenantId}:${mk}`;
}
export function lensTenantOf(scope: string): string | null {
  const m = /^LENS-([^:]+):/.exec(scope);
  return m ? m[1] : null;
}

/** The line the judge reads for a place with a lens. */
export function lensWho(tradeLabel: string, lens: TrendLens): string {
  return `${tradeLabel}: ${lens.focus.en}${lens.focus.vi && lens.focus.vi !== lens.focus.en ? ` (${lens.focus.vi})` : ''}. It is a sit-down place with its own kitchen and menu.`;
}
/** What the judge is told for any food business, lens or not. */
export const RESTAURANT_JUDGE_NOTE = 'This is a restaurant. Keep only what THIS kitchen could film: its own kind of dishes being prepared, plated or served, its dining room and service, its guests. Drop other cuisines and dishes it does not serve, street-food stalls and vendors, live streams, factory or mass production, home-cooking recipes, food tours and travel vlogs, eating shows, celebrity or influencer content.\n';

export function lensPrompt(a: { tenantName: string; whatWeDo: string; menu: string[]; categories: string[]; market: string; city: string }): { system: string; user: string } {
  const system = 'You set up the trend search for ONE restaurant\'s social media. Reply with ONE JSON object only, no prose.';
  const user = `Restaurant: ${a.tenantName}\n`
    + (a.city ? `City: ${a.city}\n` : '')
    + `Market: ${a.market}\n`
    + (a.whatWeDo ? `Its own description: ${a.whatWeDo.slice(0, 600)}\n` : '')
    + (a.categories.length ? `Menu sections: ${a.categories.slice(0, 15).join(', ')}\n` : '')
    + (a.menu.length ? `Dishes: ${a.menu.slice(0, 40).join(', ')}\n` : '')
    + '\nWrite what to search so the results are short videos this kitchen could copy — the same cuisine and the same kind of dishes, filmed in a restaurant.\n'
    + 'Return {"focus":{"en":"what it serves in 3-8 words","vi":"..."},"youtube":[3-5 searches, each naming the cuisine or a signature dish plus "restaurant", "chef" or "plating" — never "street food", "recipe" or "food" alone],"mustMatch":[8-16 single words or short phrases a relevant title would contain: the signature ingredients and dishes, in English and in the local language — never general words like food, restaurant, recipe, cooking, delicious],"hashtags":[3-6 Instagram hashtags without #, specific to this cuisine]}.\n'
    + 'If you cannot tell what this place serves, return {"focus":null}.';
  return { system, user };
}
