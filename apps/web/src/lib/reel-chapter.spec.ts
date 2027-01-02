/** rt770 — three lengths, no picture twice, nothing stretched; and a shop's name is never cut in two. */
import { LENGTHS, chapterSources, chaptersLong, chaptersOf } from './reel-chapter';
import { topicPlan } from './reel-format';
import { REEL_TPLS, beatWords, seamOf, topicCut } from './reel-topic';
import { share } from './reel-craft';
import { lockSettings, wordsOf } from './design-hand';

const sum = (p: { len: number }[]) => Math.round(p.reduce((a, s) => a + s.len, 0) * 100) / 100;
describe('how long a reel runs', () => {
  it('every template: finished work 15–20 s, something told up to 30 s, an offer as before; the clock has no hole in it', () => {
    for (const tpl of REEL_TPLS) for (const lines of [0, 3]) for (const n of [1, 2, 3, 4, 5]) for (const len of ['short', 'show', 'tell'] as const) {
      const base = topicCut(tpl, n, lines).total; const p = topicPlan(tpl, n, lines, { len, seed: n * 7 }); let t = 0; for (const s of p.shots) { expect(s.at).toBeCloseTo(t, 1); expect(s.len).toBeGreaterThan(0.05); t += s.len; } expect(t).toBeCloseTo(p.total, 1); expect(p.body).toBe(p.total); expect(p.payoffFrom).toBeLessThan(p.total); expect(p.shots.some((s) => s.hero)).toBe(true);
      if (len === 'short' || n < 3) { expect([tpl, p.total]).toEqual([tpl, base]); expect(p.chap).toBeNull(); continue; }
      if (tpl === 'before') continue; expect(p.total).toBeLessThanOrEqual(LENGTHS[len].most); expect([tpl, n, len, p.total >= (len === 'show' ? 14.9 : 17.9)]).toEqual([tpl, n, len, true]); if (len === 'tell' && n >= 4) expect(p.total).toBeGreaterThanOrEqual(20);
      const src = p.chap!.list.map((c) => c.src); expect(new Set(src).size).toBe(src.length); expect(new Set(p.chap!.list.map((c) => c.kind)).size).toBe(src.length);
      expect(p.beats!.map((b) => b.at)).toEqual([...p.beats!.map((b) => b.at)].sort((a, b) => a - b));
    }
  });
  it('a before/after never shows its "before" again', () => { expect(topicPlan('before', 3, 2, { len: 'show' }).chap!.list.map((c) => c.src)).not.toContain(0); });
  it('the chapters stand before the ending', () => { for (const tpl of REEL_TPLS) for (const l of [0, 2, 4]) { const s = seamOf(tpl, l); const c = topicCut(tpl, 3, l); expect(s).toBeGreaterThan(2.5); expect(s).toBeLessThan(c.total - 1.2); } });
  it('clips: another moment of a long one counts, a short one is shown once', () => {
    expect(chapterSources('tell', 9, [1], [4])).toEqual([]); expect(chapterSources('tell', 9, [1], [14])).toEqual([0, 0]); expect(chapterSources('tell', 9, [1, 0, 0], [4, 4, 4])).toEqual([1, 2, 0]); expect(chapterSources('tell', 9, [1, 1], [4, 4])).toEqual([]);
    const s = chapterSources('tell', 9, [1, 1, 0], [20, 20, 20]); expect(s).toHaveLength(5); expect(s[0]).toBe(2); s.slice(1).forEach((v, i) => expect(v).not.toBe(s[i]));
    expect(chapterSources('show', 9, [1, 1], null)).toEqual([]); expect(chapterSources('short', 9, [1, 0, 0], null)).toEqual([]);
  });
  it('the post\'s lines go on the chapters only where the template does not write them', () => { expect(topicPlan('loupe', 4, 3, { len: 'tell' }).chap!.list.map((c) => c.line)).toEqual([0, 1, 2, null]); expect(topicPlan('scrapbook', 4, 3, { len: 'tell' }).chap!.list.every((c) => c.line === null)).toBe(true); expect(chaptersLong(null)).toBe(0); expect(chaptersOf([], 'tell', 1, 0, 1)).toBeNull(); });
});
describe('the shop\'s name', () => {
  const N = 'Pedi N Nails West';
  it('stands on one line, in one face, whatever is written round it', () => {
    for (const t of [`${N}: Meet the Owner`, `Meet the team at ${N}`, `Why PEDI N NAILS WEST is open late on Fridays`, N]) for (const s of lockSettings(t, N)) { const own = s.filter((l) => l.t.toLowerCase().includes(N.toLowerCase())); expect(own).toHaveLength(1); expect(s.map((l) => l.t).join(' ')).toBe(t); expect(own[0].big).toBe(true); }
    expect(wordsOf(`${N}: Meet`, N)).toEqual([`${N}:`, 'Meet']); expect(share(`${N}: Meet the Owner`, 4, N)[0]).toBe(N); expect(beatWords(`${N}: Meet the Owner`, N)[0]).toBe(`${N}:`);
  });
  it('a headline without it is set as before', () => { for (const t of ['Glossy Pink Gel Nails', 'Chăm sóc da mặt mùa hè', 'a (b) [c]? N*']) expect(lockSettings(t, N)).toEqual(lockSettings(t)); expect(lockSettings('Lumio', 'Lumio')).toEqual(lockSettings('Lumio')); expect(lockSettings('A+ (Nails) *Bar now', 'A+ (Nails) *Bar')[0][0].t).toBe('A+ (Nails) *Bar'); });
});
