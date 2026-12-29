/**
 * rt732 — THE FIRST-VISIT OFFERS IN EACH TRADE'S OWN WORDS.
 *
 * CEO 28/12: "phân tích đúng ngành đúng tệp … nhiều tiệm họ mở nhiều dịch vụ khác
 * nhau". rt729 wrote the offers for nails; a hair salon gives a treatment with a
 * color, a lash studio takes the old lashes off, a massage therapist adds hot
 * stones. The rules (new-client-offers.ts) are the same for all: what differs is
 * which service an offer goes with, and what clients read. Both are here, once,
 * for the booking, the booking page, the chat, the letters and the desk.
 *
 * Pure. The nail words are exactly those of rt729: salons already agreed to them.
 */
/** WASH (rt737) = gội đầu dưỡng sinh, head spa: filed as a spa, read from its menu (common/wash-house.ts). */
export type BeautyKey = 'NAIL' | 'HAIR' | 'LASH' | 'SPA' | 'MASSAGE' | 'WASH';
export const BEAUTY: BeautyKey[] = ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE', 'WASH'];
export const isBeauty = (v: unknown): v is BeautyKey => BEAUTY.includes(v as BeautyKey);
export type Two = { vi: string; en: string };

/** What one visit is made of, for one trade. `sets`: the service its gifts go with · `today`: the one its same-day gift goes with · `pedi` + `hands`: the two halves of its pair. */
export interface Fit { sets: boolean; today: boolean; pedi: boolean; hands: boolean }
/** `not`: lines of another trade that use the same words ("color change" is polish, "full set" is acrylic) · `split`: a line that is `b` is not also `a` ("foot massage" is one thing, not two). */
export interface MatchWords { main: string; today: string; a: string; b: string; not: string; split?: boolean }

export interface TradeKit {
  name: Two;
  /** null = nails: their own reading below, because "Mani & Pedi" and "Gel" need more than one word */
  match: MatchWords | null;
  /** "with a new set" · "with a new set today" */
  main: Two; today: Two;
  pair: Two;
  off: Two; art: Two; birthday: Two;
  try: { title: Two; sub: Two; desc: Two; /** the chair is held a little longer than the minutes said */ minutes: number; about: number; refuse: { name: Two; next: Two } };
  /** `after`: it still holds for {n} days after the first visit; else it is about the first minutes of it */
  redo: { title: Two; sub: Two; desk: string; chat: string; still: Two | null };
  /** a small repair between visits; null = nothing to repair in this trade */
  fix: { title: Two; short: Two; chat: string; icon: string } | null;
}

const COLOR = 'colou?r|highlight|balayage|ombre|\\broots?\\b|retouch|bleach|toner|nhuộm|tẩy tóc|phủ bạc';
const CUT = '\\bcut\\b|haircut|\\btrim\\b|barber|\\bfade\\b|cắt';
const NAILY = 'nail|polish|mani|pedi|\\bgel\\b|acrylic|\\bdip\\b|solar|cuticle|callus|móng|bột|da tay|da chân|sơn gel';
const LASHES = 'full ?set|classic|hybrid|volume|wispy|mega|lash ext|extension|bộ mi|nối mi|uốn mi|lash ?lift';
const BROW = 'brow|chân mày|lông mày';
const FACIAL = 'facial|\\bskin\\b|\\bpeel|microderm|hydra|dermaplan|chăm sóc da|da mặt';
const BODY = 'massage|\\bbody\\b|\\bback\\b|scrub|wrap|hot stone|toàn thân|mát ?xa|gội đầu';
const RUB = 'massage|swedish|deep tissue|hot stone|shiatsu|mát ?xa|bấm huyệt|đá nóng|toàn thân';
const WASHED = 'gội|dưỡng sinh|head ?spa|scalp';
/** a body or foot massage that is not the head wash itself */
const APART = `^(?!.*(?:${WASHED})).*(?:massage|mát ?xa|toàn thân|\\bbody\\b|\\bfoot\\b|bấm huyệt|đá nóng|trị liệu)`;
const FEET = '\\bfoot\\b|\\bfeet\\b|reflexology|\\bhead\\b|scalp|ngâm chân|bấm chân|chân|gội|đầu';

export const KITS: Record<BeautyKey, TradeKit> = {
  NAIL: {
    name: { vi: 'Nail', en: 'Nails' }, match: null,
    main: { vi: 'Khi làm bộ mới', en: 'With a new set' }, today: { vi: 'Khi làm bộ mới hôm nay', en: 'With a new set today' }, pair: { vi: 'Làm cả tay và chân', en: 'Hands and feet together' },
    off: { vi: 'Tháo bộ cũ miễn phí', en: 'Free removal of your old set' }, art: { vi: 'Vẽ hai móng miễn phí', en: 'Free art on 2 nails' }, birthday: { vi: 'vẽ hai móng miễn phí', en: 'free nail art on 2 nails' },
    try: { title: { vi: 'Thử một móng miễn phí', en: 'Try one nail free' }, sub: { vi: 'Khoảng 10 phút, còn {n} chỗ. Ưng rồi mới làm cả bộ.', en: 'About 10 minutes, {n} left today. Like it? Then the full set.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 10 phút.', en: 'For new clients, today only. About 10 minutes.' }, minutes: 15, about: 10, refuse: { name: { vi: 'thử móng', en: 'free nail' }, next: { vi: 'Bạn có thể làm tiếp cả bộ tại tiệm.', en: 'You can go on with a full set at the salon.' } } },
    redo: { title: { vi: 'Chưa ưng, tiệm sửa lại miễn phí', en: 'Not happy? We fix it free' }, sub: { vi: 'Trong {n} ngày sau lần đầu', en: 'Within {n} days of your first visit' }, desk: 'Không ưng, sửa lại miễn phí trong {n} ngày', chat: 'A new client who is not happy with the first set: we put it right free within {n} days', still: { vi: 'Bộ móng chưa ưng? Tiệm sửa lại miễn phí', en: 'Not happy with your set? We fix it free' } },
    fix: { title: { vi: 'Gãy một móng, tiệm sửa miễn phí', en: 'One broken nail, fixed free' }, short: { vi: 'gãy một móng sửa miễn phí', en: 'One broken nail fixed free' }, chat: 'one broken nail is fixed free within {n} days after a visit here (nail art and stones not included)', icon: '💅' },
  },
  HAIR: {
    name: { vi: 'Tóc', en: 'Hair' }, match: { main: COLOR, today: CUT, a: CUT, b: COLOR, not: `${NAILY}|lash|brow|mày|\\bmi\\b` },
    main: { vi: 'Khi nhuộm tóc', en: 'With your color' }, today: { vi: 'Khi cắt tóc hôm nay', en: 'With a cut today' }, pair: { vi: 'Cắt và nhuộm cùng lần', en: 'Cut and color together' },
    off: { vi: 'Hấp phục hồi tóc miễn phí', en: 'Free conditioning treatment' }, art: { vi: 'Tạo kiểu miễn phí', en: 'Free styling finish' }, birthday: { vi: 'hấp phục hồi tóc miễn phí', en: 'free conditioning treatment' },
    try: { title: { vi: 'Thử màu trên một lọn tóc', en: 'Try your color on one strand' }, sub: { vi: 'Miễn phí, khoảng 20 phút, còn {n} chỗ. Ưng màu rồi mới nhuộm.', en: 'Free, about 20 minutes, {n} left today. Like it? Then book your color.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 20 phút.', en: 'For new clients, today only. About 20 minutes.' }, minutes: 20, about: 20, refuse: { name: { vi: 'thử màu', en: 'free strand test' }, next: { vi: 'Bạn có thể đặt lịch nhuộm sau khi xem màu.', en: 'You can book your color once you have seen it.' } } },
    redo: { title: { vi: 'Màu chưa đều, tiệm chỉnh lại miễn phí', en: 'Color not even? We correct it free' }, sub: { vi: 'Trong {n} ngày sau lần đầu', en: 'Within {n} days of your first visit' }, desk: 'Màu chưa đều, chỉnh lại miễn phí trong {n} ngày', chat: 'A new client whose color is not even: we correct it free within {n} days (a different shade is not included)', still: { vi: 'Màu tóc chưa đều? Tiệm chỉnh lại miễn phí', en: 'Color not even? We correct it free' } },
    fix: { title: { vi: 'Tỉa mái miễn phí giữa hai lần cắt', en: 'A free bang trim between cuts' }, short: { vi: 'tỉa mái miễn phí', en: 'Bangs trimmed free' }, chat: 'bangs are trimmed free within {n} days after a cut here', icon: '✂️' },
  },
  LASH: {
    name: { vi: 'Mi, chân mày', en: 'Lashes & brows' }, match: { main: LASHES, today: LASHES, a: `lash|${LASHES}|\\bfill|dặm|\\bmi\\b`, b: BROW, not: `${NAILY}|hair|tóc` },
    main: { vi: 'Khi nối bộ mi mới', en: 'With a new lash set' }, today: { vi: 'Khi nối bộ mi mới hôm nay', en: 'With a new lash set today' }, pair: { vi: 'Làm mi và chân mày cùng lần', en: 'Lashes and brows together' },
    off: { vi: 'Tháo mi cũ miễn phí', en: 'Free removal of your old lashes' }, art: { vi: 'Tỉa gọn chân mày miễn phí', en: 'Free brow tidy' }, birthday: { vi: 'tỉa gọn chân mày miễn phí', en: 'free brow tidy' },
    try: { title: { vi: 'Gắn thử vài sợi mi', en: 'Try a few lashes on' }, sub: { vi: 'Miễn phí, khoảng 15 phút, còn {n} chỗ. Soi gương rồi mới quyết định.', en: 'Free, about 15 minutes, {n} left today. See them in the mirror first.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 15 phút.', en: 'For new clients, today only. About 15 minutes.' }, minutes: 15, about: 15, refuse: { name: { vi: 'thử mi', en: 'free lash try-on' }, next: { vi: 'Bạn có thể nối cả bộ tại tiệm.', en: 'You can go on with a full set at the studio.' } } },
    redo: { title: { vi: 'Mi rụng sớm, tiệm gắn lại miễn phí', en: 'Lashes falling early? We refill them free' }, sub: { vi: 'Trong {n} ngày sau lần đầu', en: 'Within {n} days of your first visit' }, desk: 'Mi rụng sớm, gắn lại miễn phí trong {n} ngày', chat: 'A new client whose lashes fall early: we put them back free within {n} days', still: { vi: 'Mi rụng sớm? Tiệm gắn lại miễn phí', en: 'Lashes falling early? We refill them free' } },
    fix: { title: { vi: 'Rụng vài sợi mi, tiệm gắn lại miễn phí', en: 'A few lashes lost? Replaced free' }, short: { vi: 'rụng vài sợi mi gắn lại miễn phí', en: 'A few lost lashes replaced free' }, chat: 'up to five lost lashes are replaced free within {n} days after a visit here', icon: '👁️' },
  },
  SPA: {
    name: { vi: 'Spa', en: 'Spa' }, match: { main: FACIAL, today: FACIAL, a: FACIAL, b: BODY, not: 'nail|polish|mani|pedi|móng|da tay|da chân' },
    main: { vi: 'Khi chăm sóc da', en: 'With a facial' }, today: { vi: 'Khi chăm sóc da hôm nay', en: 'With a facial today' }, pair: { vi: 'Chăm sóc da và massage cùng lần', en: 'Facial and massage together' },
    off: { vi: '10 phút massage đầu miễn phí', en: 'Free 10-minute scalp massage' }, art: { vi: 'Mặt nạ mắt miễn phí', en: 'Free eye mask' }, birthday: { vi: 'mặt nạ mắt miễn phí', en: 'free eye mask' },
    try: { title: { vi: 'Xem da và tư vấn miễn phí', en: 'Free skin consultation' }, sub: { vi: 'Khoảng 10 phút, còn {n} chỗ. Biết da cần gì rồi mới chọn dịch vụ.', en: 'About 10 minutes, {n} left today. Know what suits you, then choose.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 10 phút.', en: 'For new clients, today only. About 10 minutes.' }, minutes: 15, about: 10, refuse: { name: { vi: 'xem da miễn phí', en: 'free skin consultation' }, next: { vi: 'Bạn có thể chọn dịch vụ sau khi nghe tư vấn.', en: 'You can choose a service after it.' } } },
    redo: { title: { vi: 'Chưa hợp trong 15 phút đầu, bạn không phải trả tiền', en: 'Not for you in the first 15 minutes? You don’t pay' }, sub: { vi: 'Dành cho lần đầu đến', en: 'On your first visit' }, desk: 'Chưa hợp trong 15 phút đầu, không tính tiền', chat: 'On a first visit: if it is not for them, a client who says so in the first 15 minutes does not pay', still: null },
    fix: null,
  },
  MASSAGE: {
    name: { vi: 'Massage', en: 'Massage' }, match: { main: RUB, today: RUB, a: RUB, b: FEET, not: 'nail|polish|mani|pedi|móng', split: true },
    main: { vi: 'Khi massage', en: 'With a massage' }, today: { vi: 'Khi massage hôm nay', en: 'With a massage today' }, pair: { vi: 'Massage và chăm sóc chân cùng lần', en: 'Massage and foot care together' },
    off: { vi: 'Đá nóng miễn phí', en: 'Free hot stones' }, art: { vi: 'Thêm 10 phút vai cổ miễn phí', en: '10 extra minutes on neck and shoulders' }, birthday: { vi: 'thêm 10 phút miễn phí', en: '10 extra minutes free' },
    try: { title: { vi: 'Thử 10 phút vai cổ miễn phí', en: 'Try 10 minutes on neck and shoulders' }, sub: { vi: 'Miễn phí, còn {n} chỗ. Thấy hợp rồi mới chọn suất dài.', en: 'Free, {n} left today. Like it? Then a full session.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 10 phút.', en: 'For new clients, today only. About 10 minutes.' }, minutes: 15, about: 10, refuse: { name: { vi: 'thử massage', en: 'free 10-minute try' }, next: { vi: 'Bạn có thể làm tiếp suất dài tại tiệm.', en: 'You can go on with a full session there.' } } },
    redo: { title: { vi: 'Chưa hợp trong 15 phút đầu, bạn không phải trả tiền', en: 'Not for you in the first 15 minutes? You don’t pay' }, sub: { vi: 'Dành cho lần đầu đến', en: 'On your first visit' }, desk: 'Chưa hợp trong 15 phút đầu, không tính tiền', chat: 'On a first visit: if it is not for them, a client who says so in the first 15 minutes does not pay', still: null },
    fix: null,
  },
  WASH: {
    name: { vi: 'Gội dưỡng sinh', en: 'Head spa' }, match: { main: WASHED, today: WASHED, a: WASHED, b: APART, not: 'nail|polish|mani|pedi|móng|nhuộm|uốn|\\bcut\\b|colou?r' },
    main: { vi: 'Khi gội dưỡng sinh', en: 'With a head spa' }, today: { vi: 'Khi gội dưỡng sinh hôm nay', en: 'With a head spa today' }, pair: { vi: 'Gội và massage body cùng lần', en: 'Head spa and body massage together' },
    off: { vi: 'Thêm 10 phút vai gáy miễn phí', en: '10 extra minutes on neck and shoulders' }, art: { vi: 'Chườm nóng vai gáy miễn phí', en: 'Free warm neck compress' }, birthday: { vi: 'thêm 10 phút vai gáy miễn phí', en: '10 extra minutes on neck and shoulders' },
    try: { title: { vi: 'Thử 10 phút vai gáy miễn phí', en: 'Try 10 minutes on neck and shoulders' }, sub: { vi: 'Miễn phí, còn {n} chỗ. Thấy hợp lực tay rồi mới chọn gói.', en: 'Free, {n} left today. Like the touch? Then choose a session.' }, desc: { vi: 'Dành cho khách mới, trong hôm nay. Khoảng 10 phút.', en: 'For new clients, today only. About 10 minutes.' }, minutes: 15, about: 10, refuse: { name: { vi: 'thử 10 phút', en: 'free 10-minute try' }, next: { vi: 'Bạn có thể chọn gói gội tại tiệm.', en: 'You can go on with a full session there.' } } },
    redo: { title: { vi: 'Chưa hợp trong 15 phút đầu, bạn không phải trả tiền', en: 'Not for you in the first 15 minutes? You don’t pay' }, sub: { vi: 'Dành cho lần đầu đến', en: 'On your first visit' }, desk: 'Chưa hợp trong 15 phút đầu, không tính tiền', chat: 'On a first visit: if it is not for them, a client who says so in the first 15 minutes does not pay', still: null },
    fix: null,
  },
};
export const kitOf = (trade: unknown): TradeKit => KITS[isBeauty(trade) ? trade : 'NAIL'];
export const fill = (s: string, n: number | string): string => s.replace('{n}', String(n));

export const PEDI_WORDS = /pedi|\bfeet\b|\bfoot\b|\btoes?\b|chân/i;
export const SET_WORDS = /full ?set|\bsns\b|gel[- ]?x|acrylic|\bdip\b|\bbiab\b|builder|hard gel|extension|bột|móng úp|đắp|nối móng|bộ móng/i;
export const HAND_WORDS = /mani|\bhands?\b|\bnails?\b|\bgel\b|móng tay|\btay\b|refill|fill\b|sơn gel/i;
/** A line that belongs to another trade: "lash full set" is no nail set, "chân mày" is no foot. */
const NOT_NAIL = /lash|brow|chân mày|\bmi\b|hair|tóc/i;

/** What the visit is made of, from the names and categories on the salon's own menu. */
export function fitOf(lines: { name: string; cat?: string | null }[], trade: unknown = 'NAIL'): Fit {
  const all = lines.map((l) => `${l.name} ${l.cat ?? ''}`); const m = kitOf(trade).match;
  if (m) {
    const re = (src: string) => new RegExp(src, 'i'); const own = all.filter((t) => !re(m.not).test(t)); const b = own.map((t) => re(m.b).test(t));
    return { sets: own.some((t) => re(m.main).test(t)), today: own.some((t) => re(m.today).test(t)), pedi: own.some((t, i) => re(m.a).test(t) && !(m.split && b[i])), hands: b.some(Boolean) };
  }
  const mine = all.filter((t) => !NOT_NAIL.test(t)); const feet = mine.map((t) => PEDI_WORDS.test(t)); const set = mine.map((t, i) => !feet[i] && SET_WORDS.test(t));
  // "Mani & Pedi combo" is both on one line
  const hand = mine.map((t, i) => set[i] || (feet[i] ? /mani|\bhands?\b|\btay\b/i.test(t) : HAND_WORDS.test(t)));
  const sets = set.some(Boolean); return { pedi: feet.some(Boolean), hands: hand.some(Boolean), sets, today: sets };
}
/** What is written behind a key of another trade the salon also does: "off" + HAIR = "offhair". */
export const keyFor = (base: string, trade: string): string => base + trade.toLowerCase();
export function splitKey(key: string): { base: string; trade: BeautyKey | null } {
  const m = /^(off|art|duo|try1|try|redo)(nail|hair|lash|spa|massage|wash)$/.exec(key); return m ? { base: m[1], trade: m[2].toUpperCase() as BeautyKey } : { base: key, trade: null };
}
