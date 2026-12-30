/**
 * rt745 — THE YEAR A POST NAMES.
 *
 * A New Year's Day post for 2027 was found waiting with "We're opening 2025 with warm soaks" (30/12/2026): the model that
 * writes the caption falls back on the years it learned from. It is told the date (rt701), but a caption written before
 * that, or a reply that ignores it, still reached the approval screen and nothing there noticed.
 *
 * Only a year said ABOUT NOW is judged: a greeting ("Happy New Year 2025", "opening 2025") or a look back ("thank you for
 * 2025"). A year of history ("open since 2019", "award 2025") is the shop's own fact and is never touched. Pure.
 */
export interface YearSlip { found: string; expected: string }

const FACT = /(?<!\p{L})(since|est\.?|established|founded|opened|award(?:ed|s)?|winner|voted|best of|from|depuis|fond[ée]e?|ouvert|prix|từ|thành lập|khai trương|giải|©|copyright)(?!\p{L})[^.!?\n]{0,24}$/iu;
const AHEAD = /(?<!\p{L})(new year'?s?|welcome|hello|opening|start(?:ing)?|begin(?:ning)?|kick(?:ing)? off|ring(?:ing)? in|step(?:ping)? into|into|ready for|cheers to|here'?s to|chào|chúc mừng|năm mới|đón|bonne année|nouvelle année|bienvenue|accueillir|commencer|prêt(?:e|es|s)? pour)(?!\p{L})[^.!?\n]{0,24}$/iu;
const BACK = /(?<!\p{L})(thank(?:s| you)?|thankful|grateful|goodbye|wrap(?:ping)?(?: up)?|recap|look(?:ing)? back|ending|farewell|cảm ơn|tạm biệt|khép lại|tổng kết|nhìn lại|merci|au revoir)(?!\p{L})[^.!?\n]{0,48}$/iu;

/** Each wrong year in the text, with where it stands and what it should be. */
function slips(text: string, at: Date): { index: number; found: string; expected: string }[] {
  const year = at.getUTCFullYear(); const month = at.getUTCMonth() + 1; if (!Number.isFinite(year)) return [];
  const out: { index: number; found: string; expected: string }[] = [];
  for (const m of text.matchAll(/(?<![\d$€₫.,/#@_-])20\d{2}(?![\d%]|[.,]\d)/g)) {
    const y = Number(m[0]); const index = m.index ?? 0; const before = text.slice(Math.max(0, index - 90), index);
    if (y < year - 4 || y > year + 1 || FACT.test(before)) continue;
    const back = BACK.test(before); const ahead = !back && AHEAD.test(before); if (!back && !ahead) continue;
    // late in the year both the year ending and the one coming are talked about; in its first weeks, so is the one just over
    const ok = ahead ? (month >= 10 ? [year, year + 1] : [year]) : month <= 2 ? [year - 1, year] : [year];
    if (!ok.includes(y)) out.push({ index, found: m[0], expected: String(ahead ? (month >= 11 ? year + 1 : year) : month <= 2 ? year - 1 : year) });
  }
  return out;
}

const day = (at: Date | string | null | undefined): Date | null => { const d = at ? new Date(at) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };

/** What a person is shown: each wrong year once. No date for the post = nothing is judged. */
export function yearSlips(text: unknown, at: Date | string | null | undefined): YearSlip[] {
  const d = day(at); if (!d) return [];
  const seen = new Set<string>(); return slips(String(text ?? ''), d).filter((s) => !seen.has(s.found) && seen.add(s.found)).map(({ found, expected }) => ({ found, expected }));
}

/** The machine's own words, put right before anyone reads them. */
export function fixYears(text: string, at: Date | string | null | undefined): string {
  const d = day(at); if (!d || !text) return text;
  let out = text; for (const s of slips(text, d).reverse()) out = out.slice(0, s.index) + s.expected + out.slice(s.index + 4);
  return out;
}

export const yearNote = (slip: YearSlip) => `Bài ghi năm ${slip.found}, nhưng ngày đăng thì phải là ${slip.expected}.`;
