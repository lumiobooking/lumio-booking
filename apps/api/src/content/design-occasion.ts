/**
 * rt598 — WHEN A POST IS FOR AN OCCASION.
 *
 * The designer dresses a post for Christmas, the New Year, Tết, Valentine's…
 * (web/lib/design-occasion). This decides which post gets which: the post has
 * to be ABOUT the occasion — its subject, brief or headline names it — and its
 * day has to fall in the occasion's season. A December post about gel care is
 * not a Christmas post, and "Christmas" in a July brief is not one either.
 * Pure.
 */
export type Occasion = 'christmas' | 'newyear' | 'tet' | 'valentine' | 'mothers' | 'halloween' | 'thanksgiving' | 'blackfriday';

/** [occasion, first day, last day (MM-DD, may wrap the year), the words that name it]. The first that fits wins. */
const RULES: [Occasion, string, string, RegExp][] = [
  ['valentine', '01-25', '02-14', /valentine|lễ tình nhân|ngày tình nhân/i],
  ['christmas', '12-01', '12-26', /christmas|x-?mas|giáng sinh|noel/i],
  ['blackfriday', '11-15', '12-02', /black friday/i],
  ['thanksgiving', '11-10', '11-30', /thanksgiving|lễ tạ ơn/i],
  ['halloween', '10-10', '10-31', /halloween/i],
  ['mothers', '04-25', '05-15', /mother'?s day|ngày của mẹ/i],
  // "năm mới" in late December is the calendar new year; from the second week of January it is Tết
  ['newyear', '12-20', '01-07', /new year|năm mới|countdown|tất niên|chào 20\d\d/i],
  ['tet', '01-08', '02-28', /\btết\b|\btet\b|lunar new year|nguyên đán|năm mới|đầu xuân|lì xì|khai xuân/i],
];

const inSeason = (md: string, from: string, to: string) => (from <= to ? md >= from && md <= to : md >= from || md <= to);

/** The occasion a post is for, or null. `day` is "YYYY-MM-DD"; `text` is its subject, brief and headline together. Pure. */
export function occasionOf(day: string, text: string): Occasion | null {
  const md = String(day ?? '').slice(5, 10);
  if (!/^\d{2}-\d{2}$/.test(md)) return null;
  const t = String(text ?? '').normalize('NFC');
  return RULES.find(([, from, to, re]) => inSeason(md, from, to) && re.test(t))?.[0] ?? null;
}
