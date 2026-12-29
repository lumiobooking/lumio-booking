/**
 * What is coming up, for THIS salon, where it actually stands.
 *
 * The list this replaces was nine hardcoded dates shown to every salon on the
 * platform. That is wrong in two directions at once. A salon in Garden Grove
 * and a salon in Boston do not share a school calendar, a prom season, or a
 * customer base — and one of the hardcoded dates was simply incorrect: Tết was
 * written as 17 February of next year, which is right for 2026 and wrong for
 * every year after it. Lunar dates cannot be guessed from a formula, so they
 * come from a table of real dates here.
 *
 * Three rules this file keeps:
 *
 *   1. Anything computable is computed. US federal holidays follow nth-weekday
 *      rules, Easter follows the Gregorian computus. Nothing drifts.
 *   2. Anything not computable comes from a dated table, and the table ends.
 *      When it runs out the event stops appearing rather than silently
 *      extrapolating a wrong date.
 *   3. Anything approximate says so. School start weeks vary by district, not
 *      just by state, so those carry `precision: 'approximate'` and the UI
 *      shows a week rather than a day.
 *
 * And when the salon has no address on file, this returns only the events that
 * are true everywhere in its market, with `regionKnown: false` — so the screen
 * can ask for the address instead of pretending to know the neighbourhood.
 */

import { bi, viOf, type Txt } from './i18n';
import { noteFor } from './shoot-sheets';

export type Market = 'US' | 'CA' | 'AU' | 'VN';
export type Precision = 'exact' | 'approximate';
export type Scope = 'national' | 'regional' | 'cultural';

export interface RegionInput {
  market?: string | null;
  city?: string | null;
  /** State/province code. Case-insensitive; stored uppercase. */
  region?: string | null;
}

export interface DatedEvent {
  /**
   * The name and the note are both printed on the Calendar and Today tabs, so
   * both carry two languages. A name that is the same word in both — Halloween,
   * Mardi Gras, Cinco de Mayo — stays a plain string, which `Txt` allows.
   */
  name: Txt;
  /** ISO date (UTC midnight) the event lands on, or the window's first day. */
  date: string;
  daysAway: number;
  /** For a window ('mùa prom'), how many days it runs. 0 for a single day. */
  spanDays: number;
  note: Txt;
  scope: Scope;
  precision: Precision;
  /** Shown when precision is approximate, so nobody treats it as a fact. */
  caveat?: Txt;
}

// ---- 1. Date arithmetic ----------------------------------------------------

const DAY = 86_400_000;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const iso = (ts: number) => new Date(ts).toISOString().slice(0, 10);

/** The nth given weekday of a month. n = 1..5, weekday 0 = Sunday. */
export function nthWeekday(year: number, month: number, weekday: number, n: number): number {
  const first = new Date(utc(year, month, 1)).getUTCDay();
  const offset = (weekday - first + 7) % 7;
  return utc(year, month, 1 + offset + (n - 1) * 7);
}

/** The last given weekday of a month — Memorial Day's rule. */
export function lastWeekday(year: number, month: number, weekday: number): number {
  const lastDay = new Date(utc(year, month + 1, 0)).getUTCDate();
  const last = new Date(utc(year, month, lastDay)).getUTCDay();
  return utc(year, month, lastDay - ((last - weekday + 7) % 7));
}

/**
 * Easter Sunday, Gregorian. Meeus/Jones/Butcher — exact, not an approximation,
 * and worth having because the whole spring salon season hangs off it: palm
 * Sunday photos, Easter brunch, and the pastel manicure that goes with both.
 */
export function easter(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

/**
 * Lunar New Year, from a table of real dates.
 *
 * There is no closed formula for this — it is the second new moon after the
 * winter solstice, computed against a lunisolar calendar. The old code tried a
 * fixed 17 February, which was only ever right for one year.
 *
 * Vietnamese Tết is reckoned at UTC+7 and Chinese New Year at UTC+8, so the two
 * occasionally fall a day apart (1985 and 2007 did). Through this table's range
 * they agree. When the table runs out the event disappears rather than
 * inventing a date — a missing event is a small problem, a confidently wrong
 * one that sends a salon's Tết campaign out eleven days late is not.
 */
const LUNAR_NEW_YEAR: Record<number, [number, number]> = {
  2026: [2, 17], 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3],
  2031: [1, 23], 2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8],
};

export function lunarNewYear(year: number): number | null {
  const md = LUNAR_NEW_YEAR[year];
  return md ? utc(year, md[0], md[1]) : null;
}

/**
 * Giỗ Tổ Hùng Vương — the 10th day of the 3rd lunar month, a Vietnamese public
 * holiday, from real dates rather than arithmetic.
 *
 * It is tempting to count 68 days from Tết and be done: two lunar months plus
 * nine days. That is right in most years and wrong by a day whenever a month
 * runs 29 instead of 30, and wrong by a MONTH in a year with an intercalary
 * month before the third. Same rule as the table above, for the same reason.
 *
 * The table is deliberately short — it holds only the years that could be
 * checked against a published calendar. When it runs out the day stops
 * appearing, which is the honest failure.
 */
const HUNG_KINGS: Record<number, [number, number]> = {
  2026: [4, 26], 2027: [4, 16], 2028: [4, 4],
};

export function hungKings(year: number): number | null {
  const md = HUNG_KINGS[year];
  return md ? utc(year, md[0], md[1]) : null;
}

/** The Monday on or before 24 May — Victoria Day's rule, and only its rule. */
export function mondayBefore(year: number, month: number, day: number): number {
  const t = utc(year, month, day);
  const dow = new Date(t).getUTCDay();
  return t - ((dow + 6) % 7) * DAY;
}

// ---- 2. Where the salon is -------------------------------------------------

export interface ResolvedRegion {
  market: Market;
  city: string | null;
  region: string | null;
  /** True only when we know the state — everything regional depends on it. */
  regionKnown: boolean;
  label: string;
}

const US_STATES = new Set(['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC']);

export function resolveRegion(input: RegionInput): ResolvedRegion {
  const market: Market = input.market === 'VN' ? 'VN' : input.market === 'CA' ? 'CA' : input.market === 'AU' ? 'AU' : 'US';
  const city = input.city?.trim() || null;
  const raw = input.region?.trim().toUpperCase() || null;
  // A US salon whose "state" is not a real state code is treated as unknown.
  // Half-right geography is worse than none: it produces a confident calendar
  // for a place that does not exist.
  const region = raw && (market !== 'US' || US_STATES.has(raw)) ? raw : null;
  const label = city && region ? `${city}, ${region}` : city || region || 'chưa rõ khu vực';
  return { market, city, region, regionKnown: Boolean(region), label };
}

/**
 * The state a US ZIP code belongs to.
 *
 * The first three digits of a ZIP are a sectional centre, and sectional centres
 * do not straddle state lines — so this is a lookup, not a guess. It matters
 * because a shop that filled in nothing but a ZIP (or whose address parses down
 * to "…TX 78028" with no readable city) still knows what state it trades in,
 * and every regional calendar runs on the state rather than the city.
 *
 * Unmapped ranges — military APO/FPO, Puerto Rico, Guam — return null instead of
 * being forced into the nearest state.
 */
const ZIP3_STATE: [number, number, string][] = [
  [5, 5, 'NY'], [10, 27, 'MA'], [28, 29, 'RI'], [30, 38, 'NH'], [39, 49, 'ME'],
  [50, 59, 'VT'], [60, 69, 'CT'], [70, 89, 'NJ'],
  [100, 149, 'NY'], [150, 196, 'PA'], [197, 199, 'DE'], [200, 200, 'DC'],
  [201, 201, 'VA'], [202, 205, 'DC'], [206, 219, 'MD'], [220, 246, 'VA'],
  [247, 268, 'WV'], [270, 289, 'NC'], [290, 299, 'SC'],
  [300, 319, 'GA'], [320, 349, 'FL'], [350, 369, 'AL'], [370, 385, 'TN'],
  [386, 397, 'MS'], [398, 399, 'GA'],
  [400, 427, 'KY'], [430, 459, 'OH'], [460, 479, 'IN'], [480, 499, 'MI'],
  [500, 528, 'IA'], [530, 549, 'WI'], [550, 567, 'MN'], [570, 577, 'SD'],
  [580, 588, 'ND'], [590, 599, 'MT'],
  [600, 629, 'IL'], [630, 658, 'MO'], [660, 679, 'KS'], [680, 693, 'NE'],
  [700, 714, 'LA'], [716, 729, 'AR'], [730, 749, 'OK'], [750, 799, 'TX'],
  [800, 816, 'CO'], [820, 831, 'WY'], [832, 838, 'ID'], [840, 847, 'UT'],
  [850, 865, 'AZ'], [870, 884, 'NM'], [885, 885, 'TX'], [889, 898, 'NV'],
  [900, 961, 'CA'], [967, 968, 'HI'], [970, 979, 'OR'], [980, 994, 'WA'],
  [995, 999, 'AK'],
];

export function stateFromZip(zip: string | null | undefined): string | null {
  const m = /\b(\d{5})\b/.exec(String(zip ?? ''));
  if (!m) return null;
  const p = Number(m[1].slice(0, 3));
  for (const [lo, hi, st] of ZIP3_STATE) if (p >= lo && p <= hi) return st;
  return null;
}

/** Full state names, because people type "Texas" far more often than "TX". */
const STATE_BY_NAME: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS',
  missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
  wyoming: 'WY', 'washington dc': 'DC', 'district of columbia': 'DC',
};

// Longest first, so "west virginia" is matched before "virginia".
const STATE_NAME_RE = new RegExp(
  `(^|[,\\s])(${Object.keys(STATE_BY_NAME).sort((a, b) => b.length - a.length).join('|')})`
  + '(\\s*,?\\s*\\d{5}(?:-\\d{4})?)?\\s*$', 'i',
);

/**
 * Country names people put at the end of an address.
 *
 * "1234 Main St, Kerrville, TX 78028, USA" is how an address gets typed by
 * someone being thorough, and it used to parse to nothing at all: every pattern
 * below anchors on the end of the string, and "USA" was sitting there. Losing a
 * shop's whole calendar to the word "USA" is not strictness, it is a bug.
 */
const COUNTRY_TAIL = /(?:,\s*|\s+)(?:u\.?s\.?a\.?|united states(?: of america)?|hoa kỳ|hoa ky|việt nam|viet ?nam)\.?\s*$|,\s*(?:us|mỹ|my|canada)\.?\s*$/i;

/**
 * Pull city and state out of the free-text address salons already filled in.
 *
 * Most salons on the platform typed a full address into settings years ago, so
 * asking a hundred owners to re-enter their own city would be a poor way to
 * spend their evening. This reads what is already there.
 *
 * It is strict about WHERE a state may appear, and forgiving about HOW it is
 * written. A parser that returns a state whenever it sees two capital letters
 * will happily decide that "IN" in "NAILS IN THE CITY" is Indiana, and then
 * confidently serve that salon Indiana's school calendar — so a state is only
 * accepted at the end of the address, next to a ZIP, or as the final
 * comma-separated part. But within those positions it now accepts "Texas" as
 * readily as "TX", and ignores a trailing "USA", because refusing an address
 * over its spelling is the same failure as refusing it over its content.
 */
export function parseAddress(address: string | null | undefined, market: Market = 'US'): {
  city: string | null; region: string | null; postalCode: string | null;
} {
  const none = { city: null, region: null, postalCode: null };
  let raw = (address ?? '').trim();
  if (!raw) return none;
  // Australia: "12 John St, Cabramatta NSW 2166" — a state code and a four-digit
  // postcode. The suburb before the state is what the calendar runs on.
  if (market === 'AU') {
    const au = /(?:^|,)\s*([A-Za-z][A-Za-z .'\-]{1,40}?)[,\s]+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+(\d{4})\s*(?:,?\s*Australia)?\s*$/i.exec(raw);
    if (au) return { city: au[1].trim(), region: au[2].toUpperCase(), postalCode: au[3] };
    const auFlat = /\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+(\d{4})\s*(?:,?\s*Australia)?\s*$/i.exec(raw);
    if (auFlat) return { city: null, region: auFlat[1].toUpperCase(), postalCode: auFlat[2] };
    return none;
  }
  if (market !== 'US') return none;

  // Normalise before matching: drop the country, spell the state as a code, and
  // pull a comma out from between the state and its ZIP.
  for (let i = 0; i < 2 && COUNTRY_TAIL.test(raw); i += 1) raw = raw.replace(COUNTRY_TAIL, '').trim();
  raw = raw.replace(STATE_NAME_RE, (_m, lead: string, name: string, zip?: string) =>
    `${lead}${STATE_BY_NAME[name.toLowerCase()]}${zip ?? ''}`);
  raw = raw.replace(/,\s*(\d{5}(?:-\d{4})?)\s*$/, ' $1').trim();

  // "…, Garden Grove, CA 92840" / "… Garden Grove CA 92840-1234"
  const withZip = /(?:^|,)\s*([A-Za-z][A-Za-z .'\-]{1,40}?)[,\s]+([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?\s*$/.exec(raw);
  if (withZip) {
    const st = withZip[2].toUpperCase();
    if (US_STATES.has(st)) {
      return { city: withZip[1].trim(), region: st, postalCode: withZip[3] };
    }
  }

  // "45 Beacon Street Boston MA 02108" — no commas at all. The ZIP makes the
  // state safe to read, but the city is not safely recoverable: taking the word
  // before the state turns "San Jose" into "Jose" and "Fort Worth" into
  // "Worth". The state is what the calendar actually runs on, so take that and
  // leave the city null rather than print a mangled name back at the owner.
  const flat = /\b([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?\s*$/.exec(raw);
  if (flat) {
    const st = flat[1].toUpperCase();
    if (US_STATES.has(st)) return { city: null, region: st, postalCode: flat[2] };
  }

  // "…, Garden Grove, CA" — no ZIP, so the state must be the final part.
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1].toUpperCase();
    if (/^[A-Z]{2}$/.test(last) && US_STATES.has(last)) {
      return { city: parts[parts.length - 2] || null, region: last, postalCode: null };
    }
  }

  // No state anywhere — but a ZIP is still a location. Hand it back so the
  // caller can look the state up from it instead of filing the shop as
  // placeless over a missing two-letter code.
  const bareZip = /\b(\d{5})(?:-\d{4})?\s*$/.exec(raw);
  if (bareZip) return { city: null, region: null, postalCode: bareZip[1] };
  return none;
}

// ---- 3. School calendar, by state and honestly ------------------------------

/**
 * Roughly when school goes back, by state.
 *
 * This is genuinely a range, not a date. Districts inside one state can differ
 * by three weeks, and a few states legislate a start after Labor Day while
 * their neighbours start in the first week of August. So every entry here is a
 * WINDOW, carries `precision: 'approximate'`, and tells the reader to check the
 * local district. The salon still gets the useful part — "start posting about
 * back-to-school around now" — without being handed a fake date.
 *
 * Value is the day of August the window opens; 90 means "after Labor Day".
 */
const BACK_TO_SCHOOL_AUG: Record<string, number> = {
  AZ: 5, GA: 5, TN: 5, MS: 5, AL: 6, MO: 12, IN: 10, KY: 10, NC: 22, SC: 15,
  TX: 12, FL: 12, LA: 12, OK: 12, KS: 13, NV: 12, UT: 20, CO: 15, ID: 17,
  CA: 15, AR: 15, WV: 18, NM: 13, HI: 5, ND: 22, SD: 20, NE: 15, IA: 23,
  OH: 20, IL: 18, MI: 90, WI: 25, MN: 90, PA: 25, MD: 25, DE: 90, OR: 30,
  WA: 30, MT: 25, WY: 25, AK: 18, VA: 90, DC: 25,
  NY: 90, NJ: 90, CT: 90, MA: 90, RI: 90, NH: 90, VT: 90, ME: 90,
};

/**
 * Holidays that exist in some states and not others.
 *
 * This is the sharpest answer to "mỗi khu vực có ngày lễ khác nhau". A salon in
 * Louisiana loses a week to Mardi Gras; one in Utah closes for Pioneer Day; one
 * in Massachusetts has a Monday marathon holiday that empties the town. None of
 * those exist for the salon two states over, and a national calendar shows all
 * of them to everyone or none of them to anyone.
 *
 * Only days that change what a local business does are listed. Observances that
 * pass without anyone leaving the house are noise on this screen, and days with
 * contested histories are left out because a salon does not need this product
 * picking that fight for it.
 *
 * `at` receives the year and returns a UTC timestamp, so moveable feasts stay
 * correct forever instead of drifting.
 */
const STATE_HOLIDAYS: Record<string, { name: Txt; at: (y: number) => number; note: Txt }[]> = {
  // Every name in this table is a US proper noun that a Vietnamese screen also
  // prints in English, so the names stay plain strings; the notes are the
  // product's own sentences and carry both languages.
  LA: [{
    name: 'Mardi Gras',
    // Always 47 days before Easter — the whole city stops, and nails are part
    // of the costume. Computed, so it never needs updating.
    at: (y) => easter(y) - 47 * DAY,
    note: bi(
      'Cả vùng nghỉ và ăn mừng — móng theo màu tím/vàng/xanh lá, đặt kín từ tuần trước',
      'The whole area takes the day off to celebrate — purple, gold and green nails, booked solid the week before',
    ),
  }],
  MA: [{ name: "Patriots' Day", at: (y) => nthWeekday(y, 4, 1, 3), note: bi('Ngày marathon Boston — phố đông, nhưng lịch hẹn buổi sáng thường vắng', 'Boston Marathon day — the streets are packed, but morning appointments usually go empty') }],
  ME: [{ name: "Patriots' Day", at: (y) => nthWeekday(y, 4, 1, 3), note: bi('Ngày nghỉ của bang — nhiều gia đình rảnh cả ngày', 'State holiday — plenty of families have the whole day free') }],
  UT: [{ name: 'Pioneer Day', at: (y) => utc(y, 7, 24), note: bi('Ngày lễ lớn nhất của bang ngoài Quốc khánh — tiệc, diễu hành, chụp ảnh nhiều', "The state's biggest day after the Fourth — parties, parades, lots of photos") }],
  HI: [
    { name: 'King Kamehameha Day', at: (y) => utc(y, 6, 11), note: bi('Ngày nghỉ toàn bang, lễ hội và diễu hành', 'Statewide holiday, festivals and parades') },
    { name: 'Statehood Day', at: (y) => nthWeekday(y, 8, 5, 3), note: bi('Ngày nghỉ của bang, cuối tuần dài', 'State holiday, long weekend') },
  ],
  AK: [{ name: "Seward's Day", at: (y) => lastWeekday(y, 3, 1), note: bi('Ngày nghỉ của bang — thứ 2 dài, khách rảnh', 'State holiday — a long Monday, customers have time') }],
  NV: [{ name: 'Nevada Day', at: (y) => lastWeekday(y, 10, 5), note: bi('Ngày nghỉ toàn bang, thứ 6 dài trước Halloween', 'Statewide holiday, a long Friday right before Halloween') }],
  RI: [{ name: 'Victory Day', at: (y) => nthWeekday(y, 8, 1, 2), note: bi('Ngày nghỉ riêng của Rhode Island — cuối tuần dài giữa tháng 8', "Rhode Island's own holiday — a long weekend in the middle of August") }],
  VT: [{ name: 'Town Meeting Day', at: (y) => nthWeekday(y, 3, 2, 1), note: bi('Ngày nghỉ của bang, trường đóng cửa', 'State holiday, schools are closed') }],
  CA: [{ name: 'César Chávez Day', at: (y) => utc(y, 3, 31), note: bi('Ngày nghỉ của bang California — trường và cơ quan đóng cửa', 'California state holiday — schools and offices are closed') }],
  IL: [{ name: 'Casimir Pulaski Day', at: (y) => nthWeekday(y, 3, 1, 1), note: bi('Trường ở Chicago nghỉ — mẹ và con gái rảnh cùng lúc', 'Chicago schools are off — moms and daughters are free at the same time') }],
  TX: [{ name: 'Texas Independence Day', at: (y) => utc(y, 3, 2), note: bi('Ngày của bang — nội dung bám niềm tự hào địa phương chạy rất tốt ở đây', "The state's own day — content that leans on local pride does very well here") }],
};

/** Prom lands earlier in the South, later in the Northeast. */
const PROM_LATE = new Set(['NY','NJ','CT','MA','RI','NH','VT','ME','PA','MI','MN','WI','WA','OR','IL','OH','MD','DE','DC']);

// ---- 4. The calendar --------------------------------------------------------

interface Seed {
  name: Txt;
  ts: number;
  note: Txt;
  scope: Scope;
  precision?: Precision;
  spanDays?: number;
  caveat?: Txt;
}

function usSeeds(y: number, r: ResolvedRegion): Seed[] {
  // The English side of a holiday name is the name Americans actually use, not
  // a translation of the Vietnamese: 'Lễ Tạ ơn' is Thanksgiving, not "Thank
  // You Day". Names that are already English on both screens stay plain.
  const S: Seed[] = [
    { name: bi('Năm mới', "New Year's Day"), ts: utc(y, 1, 1), note: bi('Móng lấp lánh, tiệc tùng, làm mới bản thân — khách đặt từ 26-30/12', 'Glitter nails, parties, a fresh start — customers book from 26-30 December'), scope: 'national' },
    { name: bi('Valentine', "Valentine's Day"), ts: utc(y, 2, 14), note: bi('Tông hồng đỏ, nail art trái tim, khách đi đôi. Bán gift card cho nam giới mua tặng', 'Pinks and reds, heart nail art, couples come in together. Sell gift cards to the men buying a present'), scope: 'national' },
    { name: bi('Ngày của Mẹ', "Mother's Day"), ts: nthWeekday(y, 5, 0, 2), note: bi('Cao điểm gift card. Mẹ và con gái đi cùng — đẩy gói đôi', 'Peak gift card week. Moms and daughters come in together — push the two-person package'), scope: 'national' },
    { name: bi('Ngày của Cha', "Father's Day"), ts: nthWeekday(y, 6, 0, 3), note: bi('Nhỏ hơn nhiều, nhưng là dịp bán pedicure cho nam', 'Much smaller, but it is the day men will book a pedicure'), scope: 'national' },
    { name: bi('Quốc khánh Mỹ 4/7', 'Fourth of July'), ts: utc(y, 7, 4), note: bi('Đỏ trắng xanh, đi biển, pedicure trước kỳ nghỉ', 'Red, white and blue, beach trips, pedicures before the holiday'), scope: 'national' },
    { name: bi('Lễ Lao động', 'Labor Day'), ts: nthWeekday(y, 9, 1, 1), note: bi('Cuối kỳ nghỉ hè — tuần bận, và là mốc tựu trường của nhiều bang', 'End of summer break — a busy week, and the school start date in a lot of states'), scope: 'national' },
    { name: 'Halloween', ts: utc(y, 10, 31), note: bi('Nail art chủ đề, màu tối — nội dung dễ lan nhất trong năm', 'Themed nail art, dark colors — the easiest content of the year to get shared'), scope: 'national' },
    { name: bi('Lễ Tạ ơn', 'Thanksgiving'), ts: nthWeekday(y, 11, 4, 4), note: bi('Tông ấm, gia đình tụ họp và chụp ảnh. Tuần trước đó rất bận', 'Warm tones, families get together and take photos. The week before is packed'), scope: 'national' },
    { name: 'Black Friday', ts: nthWeekday(y, 11, 4, 4) + DAY, note: bi('Ngày bán gift card mạnh nhất năm — chuẩn bị nội dung từ đầu tháng 11', 'The biggest gift card day of the year — have the posts ready by the first week of November'), scope: 'national' },
    { name: bi('Giáng sinh', 'Christmas'), ts: utc(y, 12, 25), note: bi('Mùa cao điểm nhất năm — mở đặt lịch sớm, gift card, thợ làm thêm giờ', 'The busiest stretch of the year — open the book early, sell gift cards, plan overtime for the techs'), scope: 'national' },
    { name: bi('Phục sinh', 'Easter'), ts: easter(y), note: bi('Tông pastel, ảnh gia đình, brunch — mùa xuân bắt đầu ở đây', 'Pastels, family photos, brunch — spring starts here'), scope: 'national' },
    // The federal days the first version left out. Every one of them is a paid
    // Monday off for the customers, which for a salon is the whole point: an
    // empty Monday is the day to run the offer, not the day to be surprised.
    { name: bi('Ngày Martin Luther King', 'Martin Luther King Jr. Day'), ts: nthWeekday(y, 1, 1, 3), note: bi('Nghỉ liên bang — thứ 2 rảnh, học sinh nghỉ học. Ngày tốt để chạy ưu đãi đầu năm', 'A federal Monday off with the schools closed — a good day to run the first offer of the year'), scope: 'national' },
    { name: bi("Ngày Tổng thống", "Presidents' Day"), ts: nthWeekday(y, 2, 1, 3), note: bi('Nghỉ liên bang, cuối tuần dài giữa mùa thấp điểm — đẩy gói đôi', 'A federal long weekend in the quiet season — push the two-person package'), scope: 'national' },
    { name: bi('Lễ Thánh Patrick 17/3', "St. Patrick's Day"), ts: utc(y, 3, 17), note: bi('Móng xanh lá, cỏ bốn lá — nail art dễ lan, và là dịp đi chơi tối', 'Green nails and shamrocks — easy nail art to get shared, and a night out'), scope: 'national' },
    { name: bi('Lễ Chiến sĩ trận vong', 'Memorial Day'), ts: lastWeekday(y, 5, 1), note: bi('Cuối tuần dài mở màn mùa hè — pedicure trước khi đi biển, tuần trước đó rất bận', 'The long weekend that opens summer — pedicures before the beach, and the week before is packed'), scope: 'national' },
    { name: bi('Juneteenth 19/6', 'Juneteenth'), ts: utc(y, 6, 19), note: bi('Nghỉ liên bang từ 2021 — tụ họp, chụp ảnh, nhiều nơi có diễu hành', 'A federal holiday since 2021 — gatherings, photos, parades in a lot of places'), scope: 'national' },
    { name: bi('Ngày Cựu chiến binh 11/11', 'Veterans Day'), ts: utc(y, 11, 11), note: bi('Nghỉ liên bang, nhiều tiệm giảm giá cho cựu binh — nói rõ trên bài đăng', 'A federal holiday; a lot of shops offer a veterans discount — say so in the post'), scope: 'national' },
  ];

  const lny = lunarNewYear(y);
  if (lny !== null) {
    S.push({
      // 'Tết' is the word an American customer of a Vietnamese salon uses too,
      // so the English side keeps it and glosses it rather than dropping it.
      name: bi('Tết Nguyên đán', 'Lunar New Year (Tết)'),
      ts: lny,
      note: bi(
        'Móng đỏ, vàng, cầu may. Nhiều tiệm đóng cửa vài ngày — báo khách trước 2 tuần',
        'Red and gold nails, for luck. A lot of shops close for a few days — tell customers two weeks ahead',
      ),
      scope: 'cultural',
      caveat: bi(
        'Chỉ đẩy mạnh nếu tiệm có tệp khách Việt/Hoa — nếu không thì bỏ qua',
        'Only push this if the shop has Vietnamese or Chinese customers — otherwise skip it',
      ),
    });
  }

  // The Super Bowl has been the second Sunday of February since 2022. It is not
  // a holiday, but for a local business it behaves like one: the town is home,
  // the party is on Sunday, and the appointments are on Friday and Saturday.
  S.push({
    name: 'Super Bowl',
    ts: nthWeekday(y, 2, 0, 2),
    scope: 'national',
    note: bi(
      'Cả nước ở nhà xem — thứ 6 và thứ 7 trước đó là hai ngày bận, chủ nhật thì vắng',
      'The whole country is home watching — the Friday and Saturday before are busy, Sunday is dead',
    ),
  });

  if (r.regionKnown) {
    const st = r.region as string;
    for (const h of STATE_HOLIDAYS[st] ?? []) {
      S.push({ name: h.name, ts: h.at(y), scope: 'regional', note: h.note });
    }
    const aug = BACK_TO_SCHOOL_AUG[st];
    if (aug !== undefined) {
      const ts = aug === 90 ? nthWeekday(y, 9, 1, 1) + DAY : utc(y, 8, aug);
      S.push({
        name: bi('Tựu trường', 'Back to school'),
        ts,
        spanDays: 10,
        precision: 'approximate',
        scope: 'regional',
        // The state code sits inside the sentence, so the sentence is written
        // out whole in each language rather than glued together from pieces.
        note: aug === 90
          ? bi(
            `Học sinh ${st} phần lớn vào học sau Lễ Lao động — mẹ và con gái làm móng cuối tuần trước đó`,
            `Most ${st} schools go back after Labor Day — moms and daughters come in the weekend before`,
          )
          : bi(
            `Học sinh ${st} thường vào học quanh giữa tháng 8 — mẹ và con gái làm móng tuần trước đó`,
            `${st} schools usually go back around the middle of August — moms and daughters come in the week before`,
          ),
        caveat: bi(
          'Ngày thật khác nhau theo học khu — kiểm tra lịch học khu của tiệm rồi chỉnh lại',
          'The real date differs by district — check your local school district calendar and adjust',
        ),
      });
    }
    const promLate = PROM_LATE.has(st);
    S.push({
      name: bi('Mùa prom', 'Prom season'),
      ts: promLate ? utc(y, 5, 1) : utc(y, 4, 10),
      spanDays: 30,
      precision: 'approximate',
      scope: 'regional',
      note: promLate
        ? bi(
          'Prom ở vùng này rơi vào tháng 5 — học sinh đặt theo nhóm, móng cầu kỳ, giá cao',
          'Prom around here lands in May — students book as a group, detailed sets, higher ticket',
        )
        : bi(
          'Prom ở vùng này rơi vào tháng 4 — học sinh đặt theo nhóm, móng cầu kỳ, giá cao',
          'Prom around here lands in April — students book as a group, detailed sets, higher ticket',
        ),
      caveat: bi(
        'Ngày prom do từng trường đặt — hỏi khách học sinh xem trường các em prom hôm nào',
        'Each school picks its own prom date — ask the students who come in when theirs is',
      ),
    });
    S.push({
      name: bi('Mùa tốt nghiệp', 'Graduation season'),
      ts: utc(y, 5, 20),
      spanDays: 25,
      precision: 'approximate',
      scope: 'regional',
      note: bi(
        'Lễ tốt nghiệp và tiệc gia đình — chụp ảnh nhiều, khách muốn móng bền 2 tuần',
        'Ceremonies and family parties — plenty of photos, customers want a set that lasts two weeks',
      ),
      caveat: bi('Tuần lễ tốt nghiệp khác nhau theo trường', 'Graduation week is different at every school'),
    });
    if (['CA','TX','AZ','NM','NV','IL','CO','FL'].includes(st)) {
      S.push({
        name: 'Cinco de Mayo',
        ts: utc(y, 5, 5),
        scope: 'cultural',
        note: bi(
          'Dịp lễ lớn với cộng đồng gốc Mexico ở bang này — màu rực, tiệc cuối tuần',
          'A big day for the Mexican-American community in this state — bright colors, weekend parties',
        ),
        caveat: bi(
          'Chỉ dùng nếu tiệm thật sự có tệp khách này',
          'Only use this if the shop really does have those customers',
        ),
      });
    }
  }
  return S;
}

/**
 * Canada, which until now was handed the American calendar.
 *
 * That was the sharpest version of the bug this file was rewritten for: a shop
 * in Toronto was told about the Fourth of July, given Thanksgiving on the
 * fourth Thursday of November — six weeks after the Canadian one — and never
 * told about Canada Day at all. Two of those are wrong dates and the third is
 * a missing national holiday, all three shown with the same confidence as a
 * fact.
 *
 * Dates checked against the federal list for 2026: Victoria Day 18 May, Civic
 * Holiday 3 Aug, Labour Day 7 Sep, Truth and Reconciliation 30 Sep,
 * Thanksgiving 12 Oct.
 */
const CA_FEB_HOLIDAY: Record<string, Txt> = {
  AB: bi('Family Day', 'Family Day'),
  BC: bi('Family Day', 'Family Day'),
  ON: bi('Family Day', 'Family Day'),
  SK: bi('Family Day', 'Family Day'),
  NB: bi('Family Day', 'Family Day'),
  MB: bi('Louis Riel Day', 'Louis Riel Day'),
  PE: bi('Islander Day', 'Islander Day'),
  NS: bi('Heritage Day', 'Nova Scotia Heritage Day'),
};

function caSeeds(y: number, r: ResolvedRegion): Seed[] {
  const S: Seed[] = [
    { name: bi('Năm mới', "New Year's Day"), ts: utc(y, 1, 1), note: bi('Móng lấp lánh, tiệc tùng — khách đặt từ 26-30/12', 'Glitter nails and parties — customers book from 26-30 December'), scope: 'national' },
    { name: bi('Valentine', "Valentine's Day"), ts: utc(y, 2, 14), note: bi('Tông hồng đỏ, nail art trái tim, khách đi đôi', 'Pinks and reds, heart nail art, couples come in together'), scope: 'national' },
    { name: bi('Thứ Sáu Tuần Thánh', 'Good Friday'), ts: easter(y) - 2 * DAY, note: bi('Nghỉ toàn quốc — cuối tuần dài bốn ngày ở phần lớn các tỉnh', 'A national day off — a four-day weekend in most provinces'), scope: 'national' },
    { name: bi('Phục sinh', 'Easter'), ts: easter(y), note: bi('Tông pastel, ảnh gia đình, brunch', 'Pastels, family photos, brunch'), scope: 'national' },
    { name: bi('Ngày của Mẹ', "Mother's Day"), ts: nthWeekday(y, 5, 0, 2), note: bi('Cao điểm gift card. Mẹ và con gái đi cùng — đẩy gói đôi', 'Peak gift card week. Moms and daughters come in together — push the two-person package'), scope: 'national' },
    { name: bi('Ngày Victoria', 'Victoria Day'), ts: mondayBefore(y, 5, 24), note: bi('Cuối tuần dài mở màn mùa hè ở Canada — pedicure trước kỳ nghỉ', 'The long weekend that opens the Canadian summer — pedicures before the trip'), scope: 'national' },
    { name: bi('Ngày của Cha', "Father's Day"), ts: nthWeekday(y, 6, 0, 3), note: bi('Nhỏ hơn nhiều, nhưng là dịp bán pedicure cho nam', 'Much smaller, but it is the day men will book a pedicure'), scope: 'national' },
    { name: bi('Quốc khánh Canada 1/7', 'Canada Day'), ts: utc(y, 7, 1), note: bi('Đỏ trắng, diễu hành, đi chơi — làm móng trước ngày 1/7', 'Red and white, parades, days out — nails get done before 1 July'), scope: 'national' },
    { name: bi('Ngày nghỉ tháng 8', 'Civic Holiday'), ts: nthWeekday(y, 8, 1, 1), note: bi('Thứ 2 nghỉ giữa hè — cuối tuần dài, khách đi xa', 'A midsummer Monday off — a long weekend and customers travel'), scope: 'national' },
    { name: bi('Lễ Lao động', 'Labour Day'), ts: nthWeekday(y, 9, 1, 1), note: bi('Cuối kỳ nghỉ hè và mốc tựu trường — tuần bận', 'End of the summer break and the school start date — a busy week'), scope: 'national' },
    { name: bi('Ngày Sự thật và Hoà giải 30/9', 'National Day for Truth and Reconciliation'), ts: utc(y, 9, 30), note: bi('Ngày tưởng niệm — giữ nội dung trang trọng, không chạy khuyến mãi', 'A day of remembrance — keep the posts respectful and do not run a promotion'), scope: 'national' },
    { name: bi('Lễ Tạ ơn Canada', 'Thanksgiving (Canada)'), ts: nthWeekday(y, 10, 1, 2), note: bi('Thứ 2 tuần thứ hai của tháng 10 — sớm hơn Lễ Tạ ơn Mỹ sáu tuần. Gia đình tụ họp và chụp ảnh', 'The second Monday of October — six weeks earlier than the American one. Families gather and take photos'), scope: 'national' },
    { name: 'Halloween', ts: utc(y, 10, 31), note: bi('Nail art chủ đề, màu tối — nội dung dễ lan nhất trong năm', 'Themed nail art, dark colors — the easiest content of the year to get shared'), scope: 'national' },
    { name: bi('Ngày Tưởng niệm 11/11', 'Remembrance Day'), ts: utc(y, 11, 11), note: bi('Buổi sáng là lễ tưởng niệm — không đăng bài bán hàng trước 12 giờ trưa', 'The morning is a memorial — nothing promotional before noon'), scope: 'national' },
    { name: 'Black Friday', ts: nthWeekday(y, 11, 4, 4) + DAY, note: bi('Ngày bán gift card mạnh nhất năm — chuẩn bị nội dung từ đầu tháng 11', 'The biggest gift card day of the year — have the posts ready by the first week of November'), scope: 'national' },
    { name: bi('Giáng sinh', 'Christmas'), ts: utc(y, 12, 25), note: bi('Mùa cao điểm nhất năm — mở đặt lịch sớm, gift card, thợ làm thêm giờ', 'The busiest stretch of the year — open the book early, sell gift cards, plan overtime'), scope: 'national' },
    { name: bi('Boxing Day 26/12', 'Boxing Day'), ts: utc(y, 12, 26), note: bi('Ngày mua sắm lớn — bán gift card và gói trả trước cho tháng 1', 'A big shopping day — sell gift cards and prepaid packages for January'), scope: 'national' },
  ];

  if (r.regionKnown) {
    const pr = r.region as string;
    const feb = CA_FEB_HOLIDAY[pr];
    if (feb) {
      S.push({
        name: feb,
        ts: nthWeekday(y, 2, 1, 3),
        scope: 'regional',
        note: bi('Thứ 2 nghỉ của tỉnh — cuối tuần dài giữa mùa thấp điểm', 'The province’s Monday off — a long weekend in the quiet season'),
      });
    }
    if (pr === 'QC') {
      S.push({
        name: bi('Quốc khánh Québec 24/6', 'Fête nationale du Québec'),
        ts: utc(y, 6, 24),
        scope: 'regional',
        note: bi('Ngày lễ lớn nhất của Québec — nghỉ toàn tỉnh, tiệc ngoài trời', 'Québec’s biggest holiday — the whole province is off and the parties are outdoors'),
      });
    }
  }
  return S;
}

/**
 * Australia's own year. Seasons are upside down — Christmas is midsummer,
 * the school year starts in late January — and the family days fall on
 * different dates: Mother's Day matches North America, Father's Day does not
 * (first Sunday of September). State codes: NSW, VIC, QLD, WA, SA, TAS, ACT, NT.
 */
function auSeeds(y: number, r: ResolvedRegion): Seed[] {
  const S: Seed[] = [
    { name: bi('Năm mới', "New Year's Day"), ts: utc(y, 1, 1), note: bi('Giữa hè — móng chân, màu sáng, khách đi biển. Đặt lịch từ 26-30/12', 'Midsummer — pedicures, bright colours, beach days. Customers book from 26-30 December'), scope: 'national' },
    { name: bi('Ngày Úc 26/1', 'Australia Day'), ts: utc(y, 1, 26), note: bi('Nghỉ toàn quốc, cuối tuần dài — tuần trước bận, đúng ngày vắng', 'A national day off and long weekend — busy the week before, quiet on the day'), scope: 'national' },
    { name: bi('Valentine', "Valentine's Day"), ts: utc(y, 2, 14), note: bi('Tông hồng đỏ, nail art trái tim, khách đi đôi', 'Pinks and reds, heart nail art, couples come in together'), scope: 'national' },
    { name: bi('Thứ Sáu Tuần Thánh', 'Good Friday'), ts: easter(y) - 2 * DAY, note: bi('Cuối tuần dài bốn ngày — hầu hết tiệm đóng cửa, khách dồn vào thứ Tư, thứ Năm', 'A four-day weekend — most shops close, so bookings pile into Wednesday and Thursday'), scope: 'national' },
    { name: bi('Phục sinh', 'Easter'), ts: easter(y), note: bi('Tông pastel, ảnh gia đình, mùa thu bắt đầu', 'Pastels, family photos, the start of autumn'), scope: 'national' },
    { name: bi('ANZAC Day 25/4', 'ANZAC Day'), ts: utc(y, 4, 25), note: bi('Ngày tưởng niệm — nhiều bang cấm mở cửa buổi sáng; không đăng khuyến mãi trước 1 giờ chiều', 'A day of remembrance — several states bar trading in the morning; nothing promotional before 1 pm'), scope: 'national' },
    { name: bi('Ngày của Mẹ', "Mother's Day"), ts: nthWeekday(y, 5, 0, 2), note: bi('Cao điểm gift card. Mẹ và con gái đi cùng — đẩy gói đôi', 'Peak gift card week. Mums and daughters come in together — push the two-person package'), scope: 'national' },
    { name: bi("Sinh nhật Nhà vua", "King's Birthday"), ts: nthWeekday(y, 6, 1, 2), note: bi('Cuối tuần dài tháng 6 ở hầu hết các bang (QLD tháng 10, WA cuối tháng 9)', 'The June long weekend in most states (October in QLD, late September in WA)'), scope: 'national' },
    { name: bi('Cuối năm tài chính 30/6', 'End of financial year'), ts: utc(y, 6, 30), note: bi('Mùa "EOFY sale" — gói trả trước, gift card cho doanh nghiệp', 'EOFY sale season — prepaid packages and gift cards bought by businesses'), scope: 'national' },
    { name: bi('Ngày của Cha', "Father's Day"), ts: nthWeekday(y, 9, 0, 1), note: bi('Chủ nhật đầu tháng 9 — không phải tháng 6 như Mỹ. Pedicure cho nam, gift card', 'The first Sunday of September — not June as in the US. Men’s pedicures and gift cards'), scope: 'national' },
    { name: bi('Melbourne Cup', 'Melbourne Cup'), ts: nthWeekday(y, 11, 2, 1), note: bi('Thứ Ba đầu tháng 11 — cả nước ăn mặc đẹp đi tiệc, đặt lịch dồn vào thứ Hai và sáng thứ Ba', 'The first Tuesday of November — the whole country dresses up; bookings pile into Monday and Tuesday morning'), scope: 'national' },
    { name: 'Black Friday', ts: nthWeekday(y, 11, 4, 4) + DAY, note: bi('Đã thành mùa mua sắm lớn ở Úc — bán gift card Giáng sinh', 'Now a major shopping weekend in Australia — sell Christmas gift cards'), scope: 'national' },
    { name: bi('Giáng sinh', 'Christmas'), ts: utc(y, 12, 25), note: bi('Cao điểm nhất năm và giữa mùa hè — tiệc công ty từ đầu tháng 12, mở đặt lịch sớm', 'The busiest stretch of the year, in high summer — office parties from early December; open the book early'), scope: 'national' },
    { name: bi('Boxing Day 26/12', 'Boxing Day'), ts: utc(y, 12, 26), note: bi('Ngày mua sắm lớn nhất năm — gift card, gói tháng 1', 'The biggest shopping day of the year — gift cards and January packages'), scope: 'national' },
    { name: bi('Mùa tựu trường', 'Back to school'), ts: utc(y, 1, 27), spanDays: 7, note: bi('Cuối tháng 1 — mẹ rảnh tay trở lại, tuần đầu tháng 2 đông', 'Late January — mums get their days back; the first week of February fills up'), scope: 'national' },
  ];
  if (r.regionKnown) {
    const st = r.region as string;
    if (st === 'VIC') {
      S.push({ name: bi('Ngày Melbourne Cup (nghỉ VIC)', 'Melbourne Cup public holiday'), ts: nthWeekday(y, 11, 2, 1), scope: 'regional', note: bi('Nghỉ lễ toàn bang — tiệm đóng hoặc mở nửa ngày', 'A state public holiday — shops close or open a half day') });
      S.push({ name: bi('Thứ Sáu trước AFL Grand Final', 'AFL Grand Final Friday'), ts: lastWeekday(y, 9, 5), scope: 'regional', note: bi('Nghỉ lễ VIC — cuối tuần dài, khách đi xem bóng', 'A Victorian holiday — long weekend, everyone is at the footy') });
    }
    if (st === 'QLD') {
      S.push({ name: bi('Ngày Lao động QLD', 'Labour Day (QLD)'), ts: nthWeekday(y, 5, 1, 1), scope: 'regional', note: bi('Thứ Hai đầu tháng 5 — cuối tuần dài', 'The first Monday of May — a long weekend') });
      S.push({ name: bi('Ekka (Brisbane)', 'Ekka show holiday'), ts: nthWeekday(y, 8, 3, 2), scope: 'regional', note: bi('Thứ Tư nghỉ giữa tháng 8 ở Brisbane', 'The Wednesday off in mid-August in Brisbane') });
    }
    if (st === 'WA') {
      S.push({ name: bi('Ngày Tây Úc', 'Western Australia Day'), ts: nthWeekday(y, 6, 1, 1), scope: 'regional', note: bi('Thứ Hai đầu tháng 6 — cuối tuần dài của WA', 'The first Monday of June — WA’s long weekend') });
    }
    if (st === 'NSW' || st === 'ACT' || st === 'SA' || st === 'TAS' || st === 'NT') {
      S.push({ name: bi('Ngày Lao động (bang)', 'Labour Day (state)'), ts: st === 'NSW' || st === 'ACT' || st === 'SA' ? nthWeekday(y, 10, 1, 1) : st === 'TAS' ? nthWeekday(y, 3, 1, 2) : nthWeekday(y, 5, 1, 1), scope: 'regional', note: bi('Thứ Hai nghỉ của bang — cuối tuần dài', 'The state’s Monday off — a long weekend') });
    }
  }
  return S;
}

function vnSeeds(y: number): Seed[] {
  // A Vietnamese public holiday has a settled English name in the English-language
  // press — 'Quốc khánh 2/9' is National Day — and the date is kept in the name
  // on both sides because that is how both languages refer to these days.
  const S: Seed[] = [
    { name: bi('Tết Dương lịch', "New Year's Day"), ts: utc(y, 1, 1), note: bi('Làm móng đón năm mới, khách trẻ đi chơi', 'Nails for the new year, younger customers heading out'), scope: 'national' },
    { name: bi('Quốc tế Phụ nữ 8/3', "International Women's Day (8 Mar)"), ts: utc(y, 3, 8), note: bi('Cao điểm — nam giới mua voucher tặng, tiệm nên bán gói đôi mẹ-con', 'Peak day — men buy vouchers as gifts, so sell the mother-and-daughter package'), scope: 'national' },
    // Giỗ Tổ used to be glued into this one 30/4 entry, which put the Hùng
    // Kings on a date that is not theirs — it moves with the lunar calendar and
    // usually lands in mid-April, weeks before Reunification Day. Two holidays,
    // two dates, their own names.
    { name: bi('Thống nhất 30/4 · Quốc tế Lao động 1/5', "Reunification Day · International Workers' Day"), ts: utc(y, 4, 30), spanDays: 2, note: bi('Kỳ nghỉ dài, khách đi du lịch — làm móng trước khi đi', 'A long break and customers travel — they get their nails done before they leave'), scope: 'national' },
    { name: bi('Valentine 14/2', "Valentine's Day"), ts: utc(y, 2, 14), note: bi('Tông hồng đỏ, nail art trái tim — khách trẻ đặt kín buổi tối', 'Pinks and reds, heart nail art — younger customers fill the evening'), scope: 'national' },
    { name: bi('Quốc tế Thiếu nhi 1/6', "Children's Day (1 Jun)"), ts: utc(y, 6, 1), note: bi('Mẹ dẫn con đi chơi — gói mẹ và bé, làm nhanh', 'Mothers take the children out — a quick mother-and-child package'), scope: 'national' },
    { name: bi('Ngày Gia đình Việt Nam 28/6', 'Vietnamese Family Day (28 Jun)'), ts: utc(y, 6, 28), note: bi('Ảnh gia đình, tụ họp — đẩy gói đôi mẹ-con', 'Family photos and gatherings — push the mother-and-daughter package'), scope: 'national' },
    { name: 'Halloween', ts: utc(y, 10, 31), note: bi('Nail art chủ đề ở các thành phố lớn — nội dung dễ lan', 'Themed nail art in the big cities — content that gets shared'), scope: 'national' },
    { name: bi('Quốc khánh 2/9', 'National Day (2 Sep)'), ts: utc(y, 9, 2), note: bi('Nghỉ lễ, tụ họp, chụp ảnh', 'Day off, family gatherings, photos'), scope: 'national' },
    { name: bi('Phụ nữ Việt Nam 20/10', "Vietnamese Women's Day (20 Oct)"), ts: utc(y, 10, 20), note: bi('Dịp tặng quà lớn thứ hai trong năm sau 8/3', 'The second biggest gift day of the year after 8 March'), scope: 'national' },
    { name: bi('Nhà giáo 20/11', "Teachers' Day (20 Nov)"), ts: utc(y, 11, 20), note: bi('Tệp khách giáo viên — gói làm nhanh sau giờ dạy', 'Teachers are the customers — a quick package after class'), scope: 'national' },
    { name: bi('Giáng sinh', 'Christmas'), ts: utc(y, 12, 25), note: bi('Giới trẻ đi chơi, chụp ảnh — nail art theo chủ đề', 'Young customers go out and take photos — themed nail art'), scope: 'national' },
  ];
  // The 10th day of the 3rd lunar month, from the table — not counted from Tết,
  // because a leap month would put it a month out.
  const hk = hungKings(y);
  if (hk !== null) {
    S.push({
      name: bi('Giỗ Tổ Hùng Vương 10/3 âm lịch', "Hùng Kings' Commemoration Day"),
      ts: hk,
      note: bi('Nghỉ lễ giữa tuần, khách rảnh — ngày tốt để chạy ưu đãi', 'A midweek day off and customers are free — a good day to run an offer'),
      scope: 'national',
    });
  }

  const lny = lunarNewYear(y);
  if (lny !== null) {
    S.push({ name: bi('Tết Nguyên đán', 'Lunar New Year (Tết)'), ts: lny, spanDays: 5, note: bi('Mùa lớn nhất năm. Nhận khách kín từ 23 tháng Chạp — mở sổ đặt trước 3 tuần', 'The biggest season of the year. Booked solid from the 23rd of the last lunar month — open the book three weeks ahead'), scope: 'national' });
    S.push({ name: bi('Cao điểm trước Tết', 'Pre-Tết rush'), ts: lny - 14 * DAY, spanDays: 12, precision: 'approximate', scope: 'national', note: bi('Hai tuần trước Tết là lúc đông nhất — tăng giá giờ cao điểm, mở thêm ca', 'The two weeks before Tết are the busiest of the year — charge peak-hour prices and add a shift'), caveat: bi('Tùy năm, khách bắt đầu dồn từ 10-20 ngày trước Tết', 'Depending on the year, the rush starts 10-20 days before Tết') });
  }
  return S;
}

/**
 * Everything coming up inside `horizonDays`, nearest first.
 *
 * Events are seeded for this year and next, then filtered — which is what makes
 * a December run see New Year and Tết correctly instead of showing dates that
 * have already gone by.
 */
export function regionEvents(
  today: Date,
  input: RegionInput = {},
  opts: { horizonDays?: number; includeCultural?: boolean; /** the trade the notes are for (rt737); absent = as written, for a nail salon */ trade?: string | null } = {},
): { region: ResolvedRegion; events: DatedEvent[] } {
  const r = resolveRegion(input);
  const horizon = opts.horizonDays ?? 45;
  const y = today.getUTCFullYear();
  const now = utc(today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate());

  /**
   * One country's own calendar, and only that one.
   *
   * Canada used to be handed the American list: the Fourth of July, an
   * American Thanksgiving six weeks late, and no Canada Day. Each market now
   * seeds from its own function.
   */
  const seeds = r.market === 'VN'
    ? [...vnSeeds(y), ...vnSeeds(y + 1)]
    : r.market === 'CA'
      ? [...caSeeds(y, r), ...caSeeds(y + 1, r)]
      : r.market === 'AU'
        ? [...auSeeds(y, r), ...auSeeds(y + 1, r)]
        : [...usSeeds(y, r), ...usSeeds(y + 1, r)];

  const seen = new Set<string>();
  const events: DatedEvent[] = [];
  for (const s of seeds.sort((a, b) => a.ts - b.ts)) {
    const span = s.spanDays ?? 0;
    // A window counts as upcoming until its LAST day: a salon should still be
    // told "mùa prom" on the second week of it, not have it vanish on day one.
    const endsAway = Math.round((s.ts + span * DAY - now) / DAY);
    const daysAway = Math.round((s.ts - now) / DAY);
    if (endsAway < 0 || daysAway > horizon) continue;
    // The name is bilingual now, so the Vietnamese side is the dedupe key —
    // one stable string per event, whatever language the screen ends up in.
    /**
     * A day that belongs to somebody else's country stays out by default.
     *
     * Tết on a Texas salon's calendar is the example: real for a shop with
     * Vietnamese customers, noise for the shop next door, and indistinguishable
     * from a national holiday once it is in the list. The seeds and their
     * caveats are kept — a caller that knows the customer base can ask for them
     * — but the salon's calendar shows the calendar of the country the salon is
     * standing in.
     */
    if (s.scope === 'cultural' && opts.includeCultural !== true) continue;
    const key = viOf(s.name);
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({
      name: s.name,
      date: iso(s.ts),
      daysAway,
      spanDays: span,
      note: noteFor(s.name, s.note, opts.trade),
      scope: s.scope,
      precision: s.precision ?? 'exact',
      ...(s.caveat ? { caveat: s.caveat } : {}),
    });
  }
  return { region: r, events: events.sort((a, b) => a.daysAway - b.daysAway) };
}

/** The calendar as prompt text, with its uncertainty intact. */
export function eventsToPrompt(r: ResolvedRegion, events: DatedEvent[]): string {
  if (!events.length) return '';
  const L = [`SỰ KIỆN SẮP TỚI TẠI ${r.label.toUpperCase()}:`];
  for (const e of events) {
    const when = e.daysAway <= 0 ? 'đang diễn ra' : `còn ${e.daysAway} ngày`;
    const span = e.spanDays ? ` (kéo dài ~${e.spanDays} ngày)` : '';
    // Prompt text, so every bilingual phrase is unwrapped to its Vietnamese
    // side: the prompt library is one language on purpose.
    L.push(`- ${viOf(e.name)} — ${when}${span}. ${viOf(e.note)}`);
    if (e.caveat) L.push(`  (không chắc chắn: ${viOf(e.caveat)})`);
  }
  if (!r.regionKnown) {
    L.push('LƯU Ý: tiệm chưa điền thành phố/bang, nên đây chỉ là các dịp áp dụng ở mọi nơi.');
    L.push('Không được suy đoán tiệm nằm ở đâu, không nhắc tên địa phương nào.');
  }
  return L.join('\n');
}
