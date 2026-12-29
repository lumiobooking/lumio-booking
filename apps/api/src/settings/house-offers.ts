/**
 * rt732 — OFFERS THE STAFF HONOUR BY HAND: a taste before ordering, a price in
 * writing before treatment, a free look at a home's value. Nothing is taken off by
 * the system: it says the same sentence on the booking page and in the chat, for as
 * long as the salon runs it, and the counter keeps the word.
 *
 * One setting per tenant, empty until the owner agreed and the team switched a line
 * on. The words are stored as agreed, in the clients' language. Pure.
 */
export const HOUSE_KEY = 'house_offers';
export const HOUSE_KEYS = ['htaste', 'hswap', 'hstart', 'hfour', 'hpick', 'hkids', 'hlunch', 'hteam', 'hnext', 'hearly', 'hmorning', 'hstudy', 'htwo', 'hflight', 'hhappy', 'hfamily', 'hurgent', 'hquote', 'hfirst', 'hsecond', 'hcalm', 'hcover', 'hbenefit', 'hschool', 'hphoto', 'htalk', 'hwork', 'hright', 'hnear', 'hvalue', 'hbuyer', 'hlist', 'htour', 'hopen', 'hsell'] as const;
export interface HouseOffer { title: string; sub: string; /** a dated one: only between these days */ from: string | null; to: string | null }
export type HouseOffers = Record<string, HouseOffer>;
const DAY = /^\d{4}-\d{2}-\d{2}$/; const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); const day = (v: unknown) => (typeof v === 'string' && DAY.test(v) ? v : null);
export function cleanHouse(raw: unknown): HouseOffers {
  const out: HouseOffers = {}; if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, Record<string, unknown> | null>).slice(0, 40)) { const title = text(v?.title, 90).replace('Hàng xóm được mời', 'Cư dân khu vực được mời'); if (/^h[a-z]{2,14}$/.test(k) && title) out[k] = { title, sub: text(v?.sub, 200), from: day(v?.from), to: day(v?.to) }; }
  return out;
}
/** What clients may read today. No keys, no dates: only the words. */
export const housePublic = (h: HouseOffers, today: string): { title: string; sub: string }[] => Object.values(h).filter((x) => (!x.from || x.from <= today) && (!x.to || x.to >= today)).map(({ title, sub }) => ({ title, sub }));
/** The same for the assistant that answers messages and calls. */
export const houseLines = (h: HouseOffers, today: string): string[] => { const xs = housePublic(h, today); return xs.length ? [...xs.map((x) => `- ${x.title}${x.sub ? `: ${x.sub}` : ''}`), '- The staff give these in person: tell the customer to mention it when they arrive. Do not promise anything beyond the words above'] : []; };
