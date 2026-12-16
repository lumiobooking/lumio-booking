/**
 * rt432 — THE SEASON on the client-facing pages (booking page, client account).
 *
 * The salon chooses in Settings → Branding: 'auto' (follows the calendar, the
 * default for every salon since rt433), one fixed season, or 'off' (its own
 * colours). Client pages wear the full look; admin screens show one band
 * (rt434). A season brings a colour, a light decoration and a one-line band
 * the salon can rewrite. rt435: nothing has to be switched by hand — each
 * holiday ends on its date and the next season starts the day after.
 */
export type SeasonKey = 'christmas' | 'newyear' | 'lunar' | 'valentine' | 'spring' | 'summer' | 'mother' | 'halloween' | 'thanksgiving' | 'fall' | 'winter';

export interface Season {
  key: SeasonKey;
  accent: string;
  /** second colour for the decoration */
  accent2: string;
  /** built-in band text, per language */
  line: { vi: string; en: string };
  deco: 'pine' | 'confetti' | 'hearts' | 'leaves' | 'flowers' | 'snow' | 'none';
}

const S: Record<SeasonKey, Season> = {
  christmas: { key: 'christmas', accent: '#b3202f', accent2: '#1f6b45', deco: 'pine', line: { vi: 'Mùa Giáng sinh: đặt lịch sớm để giữ giờ đẹp trước lễ', en: 'Holiday season: book early to keep the best times before Christmas' } },
  newyear: { key: 'newyear', accent: '#1d3557', accent2: '#c9a227', deco: 'confetti', line: { vi: 'Năm mới, bộ móng mới: đặt lịch ngay', en: 'New year, fresh set: book your visit' } },
  lunar: { key: 'lunar', accent: '#c8102e', accent2: '#f2c14e', deco: 'confetti', line: { vi: 'Tết đến rồi: làm đẹp đón năm mới, đặt lịch sớm kẻo hết giờ', en: 'Lunar New Year: book early, the days before Tết fill fast' } },
  summer: { key: 'summer', accent: '#0d8bb8', accent2: '#ffd166', deco: 'flowers', line: { vi: 'Mùa hè: móng tươi màu cho những ngày nắng', en: 'Summer: bright colours for sunny days' } },
  valentine: { key: 'valentine', accent: '#d6336c', accent2: '#f783ac', deco: 'hearts', line: { vi: 'Valentine sắp đến: đặt lịch cho hai người', en: "Valentine's is close: book for two" } },
  spring: { key: 'spring', accent: '#0e8f63', accent2: '#f4a6c0', deco: 'flowers', line: { vi: 'Mùa xuân: màu mới cho bộ móng của bạn', en: 'Spring is here: try a fresh colour' } },
  mother: { key: 'mother', accent: '#c2417a', accent2: '#f2b5cf', deco: 'flowers', line: { vi: "Mother's Day: tặng mẹ một buổi làm đẹp", en: "Mother's Day: treat Mom to a pamper visit" } },
  halloween: { key: 'halloween', accent: '#d9590f', accent2: '#3b2a4f', deco: 'leaves', line: { vi: 'Halloween: thử bộ móng theo mùa', en: 'Halloween: try a seasonal set' } },
  thanksgiving: { key: 'thanksgiving', accent: '#b45309', accent2: '#7c2d12', deco: 'leaves', line: { vi: 'Lễ Tạ ơn: đặt lịch trước kỳ nghỉ', en: 'Thanksgiving: book before the long weekend' } },
  fall: { key: 'fall', accent: '#c2620f', accent2: '#7c2d12', deco: 'leaves', line: { vi: 'Mùa thu: màu ấm cho bộ móng mới', en: 'Fall colours are in: book your set' } },
  winter: { key: 'winter', accent: '#2457c5', accent2: '#9cc3f5', deco: 'snow', line: { vi: 'Mùa đông: thư giãn và chăm sóc bản thân', en: 'Winter: time to relax and treat yourself' } },
};

/** The fourth Thursday of November (US Thanksgiving). */
function thanksgiving(y: number): number {
  const first = new Date(y, 10, 1).getDay();
  return 1 + ((4 - first + 7) % 7) + 21;
}
/** The second Sunday of May (Mother's Day in the US, CA and AU). */
function mothersDay(y: number): number {
  const first = new Date(y, 4, 1).getDay();
  return 1 + ((7 - first) % 7) + 7;
}

/** Tết (Lunar New Year) — the first day, by year. Extend the table yearly. */
const TET: Record<number, string> = { 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13', 2030: '2030-02-03', 2031: '2031-01-23', 2032: '2032-02-11' };

/** The second Monday of October (Thanksgiving in Canada). */
function caThanksgiving(y: number): number {
  const first = new Date(y, 9, 1).getDay();
  return 1 + ((8 - first) % 7) + 7;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (iso: string, n: number) => { const t = new Date(`${iso}T12:00:00`); t.setDate(t.getDate() + n); return ymd(t); };

/** The country to read the calendar for: the one the salon set, else its timezone (an Australian salon is often filed under market US). */
export function seasonCountry(country?: string | null, timezone?: string | null): string {
  const tz = String(timezone ?? '');
  if (tz.startsWith('Australia/')) return 'AU';
  if (tz === 'Pacific/Auckland' || tz === 'Pacific/Chatham') return 'NZ';
  if (tz === 'Asia/Ho_Chi_Minh' || tz === 'Asia/Saigon') return 'VN';
  return String(country ?? '').toUpperCase();
}

export interface SeasonOpts {
  /** The salon's country or market (US, CA, AU, NZ, VN…): seasons and holidays differ. */
  country?: string | null;
  /** When the salon picked a fixed season by hand (ISO). */
  pickedAt?: string | null;
}

/**
 * The season the calendar is in on this date, or null when nothing is on.
 * Each one ends on its own date and the next begins the day after, with no
 * one to switch it: Christmas to 26/12, New Year to 6/1, Tết (Vietnam) from
 * two weeks before to three days after, Valentine to 14/2, Mother's Day to
 * its Sunday, Halloween in October, Thanksgiving (US: November, Canada:
 * October), and the four seasons in between, flipped south of the equator.
 */
export function seasonByDate(d: Date, country?: string | null): SeasonKey | null {
  const c = String(country ?? '').toUpperCase();
  const south = c === 'AU' || c === 'NZ';
  const m = d.getMonth() + 1; const day = d.getDate(); const y = d.getFullYear();
  const today = ymd(d);
  if (m === 12 && day <= 26) return 'christmas';
  if ((m === 12 && day >= 27) || (m === 1 && day <= 6)) return 'newyear';
  if (c === 'VN') {
    const tet = TET[y];
    if (tet && today >= addDays(tet, -14) && today <= addDays(tet, 3)) return 'lunar';
  }
  if (m === 2 && day <= 14) return 'valentine';
  if (m === 5 && day <= mothersDay(y)) return 'mother';
  if (c === 'CA' && m === 10 && day <= caThanksgiving(y)) return 'thanksgiving';
  if (m === 10 && !south && c !== 'VN') return 'halloween';
  if (c !== 'CA' && c !== 'AU' && c !== 'NZ' && c !== 'VN' && m === 11 && day <= thanksgiving(y)) return 'thanksgiving';
  if (south) {
    if (m >= 3 && m <= 5) return 'fall';
    if (m >= 6 && m <= 8) return 'winter';
    if (m >= 9 && m <= 11) return 'spring';
    return 'summer';
  }
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'fall';
  return 'winter';
}

/** How long a season picked by hand holds once the calendar has moved past it. */
export const PICK_HOLD_DAYS = 45;

/** Old fixed choices (rt-era 'holiday') map onto the new seasons. */
const ALIAS: Record<string, SeasonKey | 'byDate'> = { holiday: 'byDate' };

/**
 * What the salon's setting means today. Fully automatic: 'auto' (the default)
 * always follows the calendar. A season picked by hand is kept while the
 * calendar is in that season, or for PICK_HOLD_DAYS after it was picked;
 * after that the page goes back to the calendar by itself. Only 'off' stays off.
 */
export function seasonFor(setting: string | null | undefined, now = new Date(), opts: SeasonOpts = {}): Season | null {
  // Unset means the default, which is on (rt433): only an explicit 'off' turns it off.
  const v = String(setting || 'auto');
  if (v === 'off') return null;
  const cal = seasonByDate(now, opts.country);
  const byCal = cal ? S[cal] : null;
  // 'auto', the old 'holiday' choice, or anything unknown: the calendar.
  if (v === 'auto' || ALIAS[v] === 'byDate') return byCal;
  if (!(v in S)) return byCal;
  const picked = v as SeasonKey;
  if (picked === cal) return S[picked];
  const at = opts.pickedAt ? Date.parse(opts.pickedAt) : NaN;
  if (Number.isFinite(at) && now.getTime() - at <= PICK_HOLD_DAYS * 86400_000) return S[picked];
  return byCal;
}

/** The band line: the salon's own words, else the built-in one. */
export function seasonLine(s: Season, lang: 'vi' | 'en', own?: string | null): string {
  const mine = String(own ?? '').trim();
  return mine || s.line[lang];
}
