/**
 * rt598 — WHEN A POST IS FOR AN OCCASION.
 *
 * The designer dresses a post for Christmas, the New Year, Tết, Valentine's…
 * (web/lib/design-occasion). This decides which post gets which: the post has
 * to be ABOUT the occasion — its subject, brief or headline names it — and its
 * day has to fall in the occasion's season. A December post about gel care is
 * not a Christmas post, and "Christmas" in a July brief is not one either.
 *
 * rt738 — three things the first version got wrong, found by reading every
 * shop's plan: (1) Women's Day (Vietnam's third biggest gift day), 20/10,
 * Father's Day, Easter, Mid-Autumn and Teachers' Day were in the plan but not
 * here, so those posts came out in everyday clothes; (2) outside Vietnam "năm
 * mới" in the team's Vietnamese notes put a LUNAR New Year seal on an ordinary
 * January post; (3) the route writes "Gắn với Valentine" on every post near
 * the day, so "Da nhạy cảm có làm được không?" went out under a Happy
 * Valentine's seal. Pure.
 */
import { lunarNewYear } from './region-events';

export type Occasion = 'christmas' | 'newyear' | 'tet' | 'valentine' | 'women' | 'easter' | 'mothers' | 'fathers' | 'midautumn' | 'vnwomen' | 'halloween' | 'teachers' | 'thanksgiving' | 'blackfriday';

interface Rule {
  key: Occasion;
  /** its season, MM-DD, may wrap the year; more than one when countries keep it at different times */
  spans: [string, string][];
  /** the words that name it in a plan or a headline */
  re: RegExp;
  /** the words that name it in what a photo shows ("móng Noel"); absent = photos are never tied to it */
  shows?: RegExp;
  /** only in Vietnam */
  vn?: true;
}
/** The first that fits wins. */
const RULES: Rule[] = [
  { key: 'valentine', spans: [['01-25', '02-14']], re: /valentine|lễ tình nhân|ngày tình nhân/i, shows: /valentine/i },
  { key: 'women', spans: [['02-20', '03-08']], re: /quốc tế phụ nữ|(^|\D)0?8[/-]0?3(?!\d)|women['’]?s day|mùng 8 tháng 3|journée des femmes/i },
  { key: 'easter', spans: [['03-10', '04-25']], re: /easter|phục sinh|pâques/i, shows: /easter|phục sinh/i },
  { key: 'christmas', spans: [['12-01', '12-26']], re: /christmas|x-?mas|giáng sinh|noel|noël/i, shows: /christmas|x-?mas|giáng sinh|noel|noël|cây thông|tuần lộc|ông già tuyết|người tuyết|santa|reindeer|snowman/i },
  { key: 'blackfriday', spans: [['11-15', '12-02']], re: /black friday/i },
  { key: 'thanksgiving', spans: [['10-01', '10-14'], ['11-10', '11-30']], re: /thanksgiving|lễ tạ ơn|action de grâce/i, shows: /thanksgiving/i },
  { key: 'halloween', spans: [['10-10', '10-31']], re: /halloween/i, shows: /halloween|bí ngô|mạng nhện|con ma|pumpkin|spider ?web/i },
  { key: 'mothers', spans: [['04-25', '05-15']], re: /mother['’]?s day|ngày của mẹ|fête des mères/i },
  { key: 'fathers', spans: [['06-01', '06-21'], ['08-20', '09-07']], re: /father['’]?s day|ngày của (cha|bố|ba)|fête des pères/i },
  { key: 'midautumn', spans: [['08-25', '10-05']], re: /trung thu|mid-?autumn/i, shows: /trung thu|đèn lồng|bánh trung thu/i },
  { key: 'vnwomen', spans: [['10-05', '10-20']], re: /phụ nữ việt nam|(^|\D)20[/-]10(?!\d)/i, vn: true },
  { key: 'teachers', spans: [['11-10', '11-20']], re: /nhà giáo|(^|\D)20[/-]11(?!\d)/i, vn: true },
  // "năm mới" in late December is the calendar new year; near the lunar one it is Tết (below)
  { key: 'newyear', spans: [['12-20', '01-07']], re: /new year|năm mới|countdown|tất niên|chào 20\d\d|nouvel an|bonne année/i, shows: /new year|năm mới 20|pháo hoa|firework|countdown/i },
];
const TET_WORDS = /(^|[^\p{L}])tết(?=[^\p{L}]|$)|\btet\b|lunar new year|nguyên đán|khai xuân|lì xì|đầu xuân|du xuân|nouvel an lunaire/iu;
const TET_SHOWS = /(^|[^\p{L}])tết(?=[^\p{L}]|$)|lunar new year|hoa mai|hoa đào|lì xì|bánh chưng/iu;

const inSeason = (md: string, from: string, to: string) => (from <= to ? md >= from && md <= to : md >= from || md <= to);
const mdOf = (day: string) => String(day ?? '').slice(5, 10);
/** Tết moves by up to a month: from 30 days before it to 14 after. With no table for the year, 8 January to 28 February. */
function tetSeason(day: string): boolean {
  const at = Date.parse(`${String(day).slice(0, 10)}T00:00:00Z`); if (!Number.isFinite(at)) return false;
  const tet = lunarNewYear(Number(String(day).slice(0, 4)));
  if (tet === null) return inSeason(mdOf(day), '01-08', '02-28');
  const d = Math.round((at - tet) / 86_400_000); return d >= -30 && d <= 14;
}

/**
 * The route adds "Gắn với <holiday>" to every post of the days before it. That line dresses a post only when its subject
 * can carry a holiday (the look of the month, an offer, an invitation, a greeting); a post that explains, answers a
 * question, shows a review or introduces the team keeps the shop's own clothes. A subject that names the holiday itself
 * always counts, and so does a day the team wrote (it has no "Chủ đề:" head). Pure.
 */
const PLAIN_SUBJECT = /^Chủ đề:\s*(Kiến thức|Vấn đề|Giới thiệu đội ngũ|Review|Quy trình|Mẹo|Câu hỏi|Không gian)/im;
export function occasionText(e: { topic?: string | null; detail?: string | null }, headline = ''): string {
  const detail = String(e.detail ?? '').normalize('NFC').slice(0, 600);
  const kept = PLAIN_SUBJECT.test(detail) ? detail.split('\n').filter((l) => !/Gắn với/i.test(l)).join('\n') : detail;
  return `${e.topic ?? ''} ${kept.slice(0, 400)} ${headline}`;
}

/** The occasion a post is for, or null. `day` is "YYYY-MM-DD"; `text` is its subject, brief and headline together (occasionText); `market` the shop's country. Pure. */
export function occasionOf(day: string, text: string, market?: string | null): Occasion | null {
  const md = mdOf(day);
  if (!/^\d{2}-\d{2}$/.test(md)) return null;
  const t = String(text ?? '').normalize('NFC'); const m = String(market ?? '').toUpperCase(); const vn = !m || m === 'VN';
  const hit = RULES.find((r) => (vn || !r.vn) && r.re.test(t) && r.spans.some(([a, b]) => inSeason(md, a, b)));
  if (hit && hit.key !== 'newyear') return hit.key;
  // "năm mới" on its own says Tết only in Vietnam, and only once the calendar new year is past
  if (tetSeason(day) && (TET_WORDS.test(t) || (vn && !hit && /năm mới/i.test(t)))) return 'tet';
  return hit?.key ?? null;
}

/**
 * rt738 — A CHRISTMAS SET IS NOT A FEBRUARY POST. What a library file shows, in the words the reading gave it, may tie it
 * to one holiday. Such a file is right in that holiday's season and wrong on every other day. Null = any day. Pure.
 */
export function photoOccasion(about: string): Occasion | null {
  const t = String(about ?? '').normalize('NFC');
  return RULES.find((r) => r.shows?.test(t))?.key ?? (TET_SHOWS.test(t) ? 'tet' : null);
}
/** May a file that shows this be used on `day`? Pure. */
export function photoInSeason(about: string, day: string): boolean {
  const o = photoOccasion(about); if (!o || !/^\d{4}-\d{2}-\d{2}/.test(String(day ?? ''))) return true;
  if (o === 'tet') return tetSeason(day);
  return RULES.find((r) => r.key === o)!.spans.some(([a, b]) => inSeason(mdOf(day), a, b));
}
