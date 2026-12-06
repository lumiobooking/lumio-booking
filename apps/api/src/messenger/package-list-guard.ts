/**
 * rt319 — A LIST OF PACKAGES IS NAMES AND PRICES, NOTHING ELSE.
 *
 * Golden run 06/12/2026, "Show me all your packages" (Lumio Agency, English):
 * every price right, but the features shuffled between packages — Social
 * Care "with TikTok and Shorts" (it has neither), Boost "adds AI Messenger
 * and free Booking". Four packages and a dozen features in one breath is
 * where a model mixes them up, and a customer who buys on a feature that is
 * not in the package is a refund and a bad review.
 *
 * So when a sales reply lists three or more packages as "▸" lines, each line
 * keeps the name and its price and loses the rest; the reply ends with an
 * offer to explain ONE package (that one is answered from the documents,
 * where nothing is being juggled). Pure, salon-agnostic.
 */

/** The first price in a line, with its "/month" if any. Same shapes as ./price-grounding. */
const PRICE = /(?:(?:US|AU|A|C|CA|NZ|S|HK)?\$\s?\d[\d.,]*\s?[kK]?|\d[\d.,]*\s?(?:USD|AUD|CAD|NZD|SGD|EUR|GBP)\b|\d[\d.,]*\s?(?:k|K|tr|triệu|nghìn|ngàn)?\s?(?:đ|₫|vnd|vnđ)(?![\p{L}\d])|\d[\d.,]*\s?(?:k|tr|triệu)(?![\p{L}\d]))(?:\s?\/\s?(?:month|mo|tháng|th|year|năm|năm)\b\.?)?/iu;

export const LIST_MIN_ITEMS = 3;

export function namesAndPricesOnly(text: string, lang: string | null | undefined): string {
  const raw = String(text ?? '').trim();
  const parts = raw.split('▸');
  if (parts.length - 1 < LIST_MIN_ITEMS) return raw;
  const intro = parts[0].trim();
  const items = parts.slice(1).map((p) => p.trim());
  // rt320: only a list of PRICED items is a package list. The points of ONE
  // package ("▸ Facebook & Instagram ▸ 10 posts ▸ Google Maps") have no price
  // and are exactly what the customer asked for — they stay as written.
  if (items.filter((it) => PRICE.test(it)).length < LIST_MIN_ITEMS) return raw;
  const lines: string[] = [];
  let tail = '';
  items.forEach((item, i) => {
    const m = PRICE.exec(item);
    if (!m) { lines.push(`▸ ${item.split(/[,.;\n]/)[0].trim()}`); return; }
    const end = m.index + m[0].length;
    lines.push(`▸ ${item.slice(0, end).replace(/[\s,:–—-]+$/u, '').trim()}`);
    if (i === items.length - 1) tail = item.slice(end);
  });
  // A question the model asked after the list is kept when it can be found cleanly.
  const q = /(?:^|[.!?\n]\s*)([^.!?\n]{3,220}\?)\s*$/u.exec(tail)?.[1]?.trim() ?? '';
  const cleanQ = q && !/^(and|with|plus|adds|gồm|có|và|kèm)\b/i.test(q) && q.split(/\s+/).length <= 30 ? q : '';
  const ask = lang === 'vi'
    ? 'Anh/chị muốn em nói kỹ quyền lợi của gói nào ạ?'
    : 'Which one would you like me to explain in detail?';
  return [intro, lines.join('\n'), cleanQ || ask].filter(Boolean).join('\n');
}
