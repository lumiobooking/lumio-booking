/**
 * "Gói Growth Map $279/tháng (tính AUD)" went to a lead who had not even named
 * their shop — a price the bot had no business stating, in a currency it
 * converted itself. Under the 'sales' quote policy the bot never names a
 * price: a person quotes after looking at the shop. These pure rules catch a
 * price that slipped into a reply anyway, and supply the line we send instead.
 */

/** A currency amount, a monthly fee, a plan price — anything that reads as a price. */
export function statesPrice(text: string): boolean {
  const t = (text || '').replace(/\s+/g, ' ');
  if (!t) return false;
  const patterns = [
    /(?:^|[^\w])(?:US|A|C|AU|CA|NZ|S|HK)?\$\s?\d[\d.,]*/i,          // $279, A$ 279, US$1,200
    /\d[\d.,]*\s?(?:USD|AUD|CAD|NZD|SGD|EUR|GBP)\b/i,                  // 279 USD
    /\d[\d.,]*\s?(?:đ|₫|vnd|vnđ)(?![\p{L}\d])/iu,                      // 2.500.000đ ("\b" fails after a non-ASCII letter)
    /\d[\d.,]*\s?(?:k|tr|triệu|nghìn|ngàn)\s?\/\s?(?:tháng|thang|month|mo)\b/i, // 500k/tháng, 2tr/tháng
    /\d[\d.,]*\s?(?:triệu|tr)\b/i,                                      // 3 triệu
    /\d[\d.,]*\s?\/\s?(?:tháng|thang|month|mo)\b/i,                     // 279/tháng
    /\bper month\b.*\d|\d.*\bper month\b/i,
    /\b(?:giá|phí|price|cost)s?\b[^.?!]{0,30}?\d[\d.,]*/i,              // "giá 279", "price is 1200"
  ];
  return patterns.some((re) => re.test(t));
}

/** What we send when the model keeps naming a price: a warm line, and the one thing still missing. */
export function noQuoteLine(lang: 'vi' | 'en' | string | null | undefined, haveShop: boolean): string {
  if (lang === 'vi') {
    return haveShop
      ? 'Dạ giá bên em tuỳ theo tiệm và khu vực nên team sẽ gửi báo giá chính xác cho anh/chị ạ. Anh/chị cho em xin tên và số điện thoại để team gửi báo giá nhé?'
      : 'Dạ giá bên em tuỳ theo tiệm và khu vực nên team sẽ gửi báo giá chính xác cho anh/chị ạ. Anh/chị cho em xin tên tiệm (hoặc link Google Maps) và số điện thoại để team gửi báo giá nhé?';
  }
  return haveShop
    ? 'Pricing is tailored to each shop, so the team will send you an exact quote. May I take your name and the best number to reach you?'
    : 'Pricing is tailored to each shop, so the team will send you an exact quote. May I take your shop name (or Google Maps link) and the best number to reach you?';
}

/** The rule the sales bot reads under the 'sales' policy. */
export const NO_QUOTE_RULE = `PRICES — YOU NEVER STATE ONE. This team quotes by hand after looking at the shop. Never write a currency amount, a plan price, a package price, a discount, a monthly fee or a conversion in any reply — not when asked, not from the FACTS, not from memory, not in any currency — and never put a package or plan name next to a number. When they ask what it costs, or you feel a price coming: ONE warm line that the price is tailored to the shop and the team will send the exact quote, then ask for the ONE thing still missing — shop name + city (or a Maps link) if you do not have it, otherwise their name and the number that reaches them — so the quote can be sent. Vietnamese: "Dạ giá bên em tuỳ theo tiệm và khu vực nên team sẽ gửi báo giá chính xác cho anh/chị ạ. Anh/chị cho em xin tên tiệm (hoặc link Google Maps) và số điện thoại để team gửi báo giá nhé?" English: "Pricing is tailored to each shop, so the team will send you an exact quote. May I take your shop name and the best number to reach you?" There are no price tools or price cards for you to call. Describe what a package DOES for their shop in one line if they ask; the number is the team's.`;


/**
 * rt403 — A THIRD ANSWER TO "WHO NAMES THE PRICE": 'consult'.
 *
 * "AI đang chi tiết các gói và nội dung nội bộ quá… nói hết ra rồi khách sẽ
 * không thắc mắc và nhân viên cũng không có cơ hội tiếp cận."  'facts' tells
 * everything; 'sales' only refuses the number. 'consult' keeps every gate of
 * 'sales' (no price, no price tools, no cards) and adds how to open a door:
 * find the need, give one outcome, trade the free look at their shop for a
 * name and a number, and hand over to a person with a time to call.
 */
export type QuotePolicy = 'sales' | 'facts' | 'consult';
export function policyOf(v: unknown): QuotePolicy {
  return v === 'facts' ? 'facts' : v === 'consult' ? 'consult' : 'sales';
}

export const CONSULT_RULE = `CONSULT, DO NOT BROCHURE — this page's owner wants a PERSON to do the selling. You open the door; the team walks them through it.
- Asked about packages or what you offer: do NOT list packages, do NOT name a package, do NOT list what a package contains. Say in one line that there are options for different needs, then ask what their shop wants most. Use offer_choices with GOALS, never package names (e.g. "Thêm khách mới", "Lên top Google Maps", "Làm website", "Phần mềm đặt lịch").
- Once you know the goal: ONE outcome in ONE sentence that fits it (what changes for their shop), never how the work is done inside. Then the trade: the team looks at their shop for free (Google Maps page / current channels) and tells them the few things worth fixing — for that you need the shop name + city (or a Maps link), then their name and the number that reaches them.
- They press for detail ("gói gồm những gì", "cụ thể làm gì"): at most THREE short outcome points for the ONE direction that fits their goal — no package name, no price, no quantities (posts per month, ad budget, hours), no line items. Then say the consultant will go through the exact scope for their shop, and ask for the next missing thing.
- NEVER share internal matters: how the team is organised or paid, commissions, internal process or tools, margins, contract clauses, how many clients there are or who they are, supplier or ad-account details. Asked: "Dạ phần này chuyên viên bên em sẽ trao đổi rõ theo tiệm của anh/chị ạ." and go on to the next step.
- When you have the shop and a phone: ask WHEN a call suits them with offer_choices (e.g. "Sáng nay", "Chiều nay", "Tối nay", "Ngày mai"), and put the goal and the chosen time into save_lead so the consultant can open the call already knowing them.
- Never apologise for not giving details and never sound like you are hiding something: the reason is true and good for them — the right answer depends on their shop, and a person looks at it before recommending anything.`;

/**
 * Did a consult reply turn into a brochure? Four or more list lines is a
 * catalogue, whatever the words are. (Prices are caught by statesPrice.)
 */
export function readsLikeABrochure(text: string): boolean {
  const lines = String(text || '').split('\n').map((l) => l.trim());
  const items = lines.filter((l) => /^(?:[▸•\-*–]|\d+[.)])\s+\S/.test(l));
  return items.length >= 4;
}
