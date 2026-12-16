/**
 * rt432 — THE SEASON on the client-facing pages (booking page, client account).
 *
 * The salon chooses in Settings → Branding: 'auto' (follows the calendar, the
 * default for every salon since rt433), one fixed season, or 'off' (its own colours). Only the pages
 * a client sees change; admin screens never do. A season brings a colour, a
 * light decoration and a one-line band the salon can rewrite.
 */
export type SeasonKey = 'christmas' | 'newyear' | 'valentine' | 'spring' | 'mother' | 'halloween' | 'thanksgiving' | 'fall' | 'winter';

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

/** The season the calendar is in on this date, or null when nothing is on. */
export function seasonByDate(d: Date): SeasonKey | null {
  const m = d.getMonth() + 1; const day = d.getDate(); const y = d.getFullYear();
  if (m === 12 && day <= 26) return 'christmas';
  if ((m === 12 && day >= 27) || (m === 1 && day <= 6)) return 'newyear';
  if (m === 2 && day <= 14) return 'valentine';
  if (m === 5 && day <= mothersDay(y)) return 'mother';
  if (m >= 3 && m <= 5) return 'spring';
  if (m === 10) return 'halloween';
  if (m === 11 && day <= thanksgiving(y)) return 'thanksgiving';
  if (m === 9 || m === 11) return 'fall';
  if (m === 1 || m === 2) return 'winter';
  return null;
}

/** Old fixed choices (rt-era 'holiday') map onto the new seasons. */
const ALIAS: Record<string, SeasonKey | 'byDate'> = { holiday: 'byDate', valentine: 'valentine', spring: 'spring', fall: 'fall', winter: 'winter' };

/**
 * What the salon's setting means today. 'holiday' follows the late-year
 * calendar (Christmas, then New Year) as it always meant "the holidays".
 */
export function seasonFor(setting: string | null | undefined, now = new Date()): Season | null {
  // Unset means the default, which is on (rt433): only an explicit 'off' turns it off.
  const v = String(setting || 'auto');
  if (v === 'off') return null;
  if (v === 'auto') { const k = seasonByDate(now); return k ? S[k] : null; }
  if (v in S) return S[v as SeasonKey];
  const a = ALIAS[v];
  if (a === 'byDate') {
    const k = seasonByDate(now);
    return S[k === 'newyear' ? 'newyear' : 'christmas'];
  }
  return a ? S[a] : null;
}

/** The band line: the salon's own words, else the built-in one. */
export function seasonLine(s: Season, lang: 'vi' | 'en', own?: string | null): string {
  const mine = String(own ?? '').trim();
  return mine || s.line[lang];
}
