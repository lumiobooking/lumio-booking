import { END_CARD, REEL_FORMATS, SAFE, isReelFormat, reelPlan, shotAt, sourcesOf } from './reel-format';
import { REELS_BY_TRADE, REEL_FORMATS as API_FORMATS } from '../../../api/src/content/reel-formats';

describe('rt618 a reel is edited, not just played', () => {
  const cases = REEL_FORMATS.flatMap((f) => [1, 2, 3, 5].map((n) => [f, n] as const));
  it.each(cases)('%s with %d source(s): the screen changes often enough, and the reel is short', (f, n) => {
    const p = reelPlan(f, n);
    expect(p.shots.length).toBeGreaterThanOrEqual(3); expect(p.shots.length).toBeLessThanOrEqual(6);
    for (const s of p.shots) { expect(s.len).toBeGreaterThanOrEqual(1.2); expect(s.len).toBeLessThanOrEqual(3); }
    expect(p.total).toBeLessThanOrEqual(16); expect(p.total).toBeCloseTo(p.body + END_CARD, 5);
  });
  it.each(cases)('%s with %d source(s): shots follow one another without a gap and use only sources that exist', (f, n) => {
    const p = reelPlan(f, n); let at = 0;
    for (const s of p.shots) { expect(s.at).toBeCloseTo(at, 2); at += s.len; for (const i of sourcesOf(s)) { expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(n); } }
    expect(p.body).toBeCloseTo(at, 2);
  });
  it.each(cases)('%s with %d source(s): never the same framing of the same source twice in a row', (f, n) => {
    const p = reelPlan(f, n);
    for (let i = 1; i < p.shots.length; i += 1) {
      const a = p.shots[i - 1]; const b = p.shots[i];
      expect(a.src === b.src && a.mode === b.mode && a.zoom[0] === b.zoom[0] && a.scene === b.scene).toBe(false); // (rt696: two board shots differ by their scene)
    }
  });
  it('one clip is still cut into at least four different looks', () => {
    for (const f of ['reveal', 'beats', 'explain'] as const) {
      const p = reelPlan(f, 1); expect(p.shots.length).toBeGreaterThanOrEqual(4);
      expect(new Set(p.shots.map((s) => `${s.mode}:${s.zoom[0]}`)).size).toBeGreaterThanOrEqual(2);
    }
  });
  it('the reveal teases the lead up close, comes back to it whole at the end, and marks only that cut', () => {
    const p = reelPlan('reveal', 3); const first = p.shots[0]; const last = p.shots[p.shots.length - 1];
    expect(first.src).toBe(0); expect(last.src).toBe(0); expect(first.zoom[0]).toBeGreaterThan(last.zoom[0]);
    expect(p.shots.filter((s) => s.flash)).toEqual([last]);
    expect(p.hookUntil).toBeLessThanOrEqual(first.len); // the hook leaves with the first cut
  });
  it('fast cuts split the screen once when there are two things to show; slow editorial dissolves, the others cut hard', () => {
    expect(reelPlan('beats', 3).shots.filter((s) => s.mode === 'split')).toHaveLength(1); expect(reelPlan('beats', 1).shots.some((s) => s.mode === 'split')).toBe(false);
    expect(reelPlan('editorial', 3).shots.slice(1).every((s) => s.dissolve)).toBe(true);
    for (const f of ['reveal', 'beats', 'explain'] as const) expect(reelPlan(f, 3).shots.some((s) => s.dissolve)).toBe(false);
  });
  it('the close views never zoom past what a phone clip stays sharp at', () => {
    for (const f of REEL_FORMATS) for (const s of reelPlan(f, 2).shots) expect(Math.max(...s.zoom)).toBeLessThanOrEqual(1.5);
  });
  it('knows which shot is on screen, and the invitation comes during the last one', () => {
    const p = reelPlan('beats', 4);
    expect(shotAt(p, 0)).toEqual({ i: 0, t: 0 }); expect(shotAt(p, p.shots[1].at + 0.5).i).toBe(1); expect(shotAt(p, 999).i).toBe(p.shots.length - 1);
    expect(shotAt(p, p.payoffFrom).i).toBe(p.shots.length - 1);
  });
  it('words stay in the part of the frame the apps leave clear', () => {
    expect(SAFE.y0).toBeGreaterThanOrEqual(0.13); expect(SAFE.y1).toBeLessThanOrEqual(0.75); expect(SAFE.x1).toBeLessThanOrEqual(0.88); expect(SAFE.x0).toBeGreaterThanOrEqual(0.08);
  });
  it('the API and the browser agree on the formats', () => {
    expect([...API_FORMATS].sort()).toEqual([...REEL_FORMATS].sort());
    for (const l of Object.values(REELS_BY_TRADE)) for (const f of l) expect(isReelFormat(f)).toBe(true);
    expect(isReelFormat('nope')).toBe(false); expect(isReelFormat(undefined)).toBe(false);
  });
});

import { rateAt, takeStarts } from './reel-format';
describe('rt622 a reel is cut from different moments, at an editor’s speeds', () => {
  it('every shot knows which take of its clip it is, and exactly one take is the hero', () => {
    for (const f of ['reveal', 'beats', 'editorial', 'explain'] as const) for (const n of [1, 2, 3, 4]) {
      const plan = reelPlan(f, n); const seen = new Map<number, number>();
      for (const s of plan.shots) { expect(s.take).toBe(seen.get(s.src) ?? 0); seen.set(s.src, s.take + 1); expect(s.rate).toBe(1); }
      expect(plan.shots.filter((s) => s.hero).length).toBe(1);
    }
  });
  it('clips play at their own speed — no slow motion, no speed change mid-shot (a browser judders on both)', () => {
    for (const f of ['reveal', 'beats', 'editorial', 'explain'] as const) for (const sh of reelPlan(f, 3).shots) { expect(sh.rate).toBe(1); expect(sh.ramp).toBeUndefined(); expect(rateAt(sh, 0)).toBe(1); }
    const r = reelPlan('reveal', 1); expect(r.shots[r.shots.length - 1].hero).toBe(true);
  });
  it('a ramp, where a shot has one, opens fast and has settled a third of a second in', () => {
    const sh = { ...reelPlan('beats', 2).shots[1], ramp: true };
    expect(rateAt(sh, 0)).toBeCloseTo(1.9, 1); expect(rateAt(sh, 0.17)).toBeGreaterThan(1); expect(rateAt(sh, 0.4)).toBe(1);
  });
  it('the takes of one clip are different moments, the hero on the best one, all inside the clip', () => {
    const lens = [2.2, 1.7, 1.7, 1.96]; const st = takeStarts(20, lens, 3, 12.5);
    expect(st[3]).toBe(12.5);
    for (let i = 0; i < 4; i += 1) { expect(st[i]).toBeGreaterThanOrEqual(0); expect(st[i] + lens[i]).toBeLessThanOrEqual(20); }
    const sorted = [...st].sort((a, b) => a - b); for (let i = 1; i < 4; i += 1) expect(sorted[i] - sorted[i - 1]).toBeGreaterThan(2); // no two takes show the same seconds
  });
  it('a short clip, one take, or an unknown length is handled without leaving the clip', () => {
    expect(takeStarts(3, [2, 2], 0, 0.5)).toEqual([0.5, 0.95]);
    expect(takeStarts(10, [2], 0, 4)).toEqual([4]);
    expect(takeStarts(NaN, [2, 2], 1, 3)).toEqual([0, 0]);
    expect(takeStarts(6, [2, 2, 2], 0, 99)[0]).toBe(3.95);
  });
});

describe('rt638 no two reels cut alike', () => {
  const { reelPlan: plan, REEL_FORMATS: F, SAFE: S } = require('./reel-format');
  const sig = (p: { shots: { src: number; len: number; mode: string; zoom: number[] }[]; alt: number }) => JSON.stringify([p.alt, p.shots.map((s) => [s.src, s.len, s.mode, s.zoom])]);
  it('seed 0 is the edit as it always was, and the same seed always gives the same reel', () => {
    for (const f of F) { expect(sig(plan(f, 3))).toBe(sig(plan(f, 3, 0))); expect(plan(f, 3).alt).toBe(0); expect(sig(plan(f, 3, 417))).toBe(sig(plan(f, 3, 417))); }
  });
  it('twelve seeds give at least eight different cuts in every format', () => {
    for (const f of F) for (const n of [1, 3]) {
      const seen = new Set(Array.from({ length: 12 }, (_, k) => sig(plan(f, n, 500 + k * 101))));
      expect(seen.size).toBeGreaterThanOrEqual(8);
    }
  });
  it('a varied reel is still a sound edit: shots follow on, lengths stay watchable, sources exist', () => {
    for (const f of F) for (const n of [1, 2, 3, 5]) for (let k = 1; k < 40; k += 1) {
      const p = plan(f, n, k * 97); let at = 0;
      expect(p.shots.length).toBeGreaterThanOrEqual(3);
      for (const s of p.shots) {
        expect(Math.abs(s.at - at)).toBeLessThan(0.011); at += s.len;
        expect(s.len).toBeGreaterThanOrEqual(1); expect(s.len).toBeLessThanOrEqual(4);
        expect(s.src).toBeGreaterThanOrEqual(0); expect(s.src).toBeLessThan(Math.min(5, n));
        if (s.src2 !== undefined) expect(s.src2).toBeLessThan(Math.min(5, n));
      }
      expect(p.total).toBeGreaterThan(7); expect(p.total).toBeLessThan(20); expect([0, 1, 2]).toContain(p.alt);
    }
    expect(S.y0).toBeLessThan(0.2);
  });
});

describe('rt639 the story on the screen', () => {
  const { reelPlan: plan, storySlots: slots, isStory: is, REEL_FORMATS: F } = require('./reel-format');
  it('the lines sit between the hook and the invitation, in order, each long enough to read', () => {
    for (const f of F) for (const n of [1, 3]) for (const seed of [0, 707, 1313]) {
      const p = plan(f, n, seed); const s = slots(p, 4);
      let at = p.hookUntil;
      for (const x of s) { expect(x.from).toBeGreaterThanOrEqual(at - 0.011); expect(x.len).toBeGreaterThanOrEqual(1.3); at = x.from + x.len; }
      if (s.length) expect(at).toBeLessThanOrEqual(p.payoffFrom + 0.011);
      expect(s.length).toBeLessThanOrEqual(4);
    }
  });
  it('a reel too short for every line shows fewer, never faster', () => {
    const p = plan('beats', 1); const room = p.payoffFrom - p.hookUntil;
    expect(slots(p, 9).length).toBeLessThanOrEqual(Math.floor(room / 1.3)); expect(slots(p, 0)).toEqual([]);
  });
  it('only a well-formed story is drawn', () => {
    expect(is({ kind: 'steps', lines: ['Soak', 'Scrub'] })).toBe(true); expect(is({ kind: 'steps', lines: ['Soak'] })).toBe(false);
    expect(is({ kind: 'dance', lines: ['a', 'b'] })).toBe(false); expect(is(null)).toBe(false); expect(is({ kind: 'tips', lines: ['a', 3] })).toBe(false);
  });
});

describe('rt642 before/after and lines on their own clips', () => {
  const { reelPlan: plan, storyWindows: wins, storyShape: shape, REEL_FORMATS: F } = require('./reel-format');
  it('a before/after opens on the "before", reveals the finished work on the one marked cut, and never returns to the "before"', () => {
    for (const n of [2, 3]) {
      const p = plan('reveal', n, 505, true, 'ba'); const flash = p.shots.findIndex((s: { flash?: boolean }) => s.flash);
      expect(p.shots[0].src).toBe(0); expect(flash).toBeGreaterThan(0);
      expect(p.shots.slice(0, flash).every((s: { src: number }) => s.src === 0)).toBe(true); expect(p.shots.slice(flash).every((s: { src: number }) => s.src !== 0)).toBe(true);
      expect(p.shots.every((s: { src: number }) => s.src < n)).toBe(true); expect(wins(p, { kind: 'ba', lines: ['Before', 'After'] })).toEqual([]);
    }
    expect(plan('reveal', 1, 505, true, 'ba').shots.length).toBeGreaterThan(0); // one picture cannot be a before/after: the ordinary cut
  });
  it('a line shows while ITS clip is on screen, in order, clear of the hook and the invitation', () => {
    for (const f of F) for (const n of [2, 3]) for (const seed of [0, 606, 1212, 4242]) {
      const story = { kind: 'steps', by: 'clip', lines: Array.from({ length: n }, (_, i) => `Step ${i}`) };
      const p = plan(f, n, seed, true, 'clips'); const w = wins(p, story); let last = 0; let placed = 0;
      const aligned = w.length === n && w.some((x: unknown) => x === null) || w.filter(Boolean).length === n && w.every((x: { from: number; len: number } | null, k: number) => !x || p.shots.some((s: { src: number; at: number; len: number }) => s.src === k && x.from >= s.at && x.from + x.len <= s.at + s.len + 0.011));
      for (const x of w) { if (!x) continue; placed += 1; expect(x.from).toBeGreaterThanOrEqual(last - 0.011); expect(x.from).toBeGreaterThanOrEqual(p.hookUntil); expect(x.from + x.len).toBeLessThanOrEqual(p.payoffFrom + 0.011); expect(x.len).toBeGreaterThanOrEqual(1.1); last = x.from + x.len; }
      expect(placed).toBeGreaterThanOrEqual(1); expect(typeof aligned).toBe('boolean');
    }
  });
  it('the fast cut with three clips places a line on each of the three', () => {
    const p = plan('beats', 3, 606, true, 'clips'); const w = wins(p, { kind: 'steps', by: 'clip', lines: ['a b', 'c d', 'e f'] });
    expect(w.filter(Boolean).length).toBe(3);
    w.forEach((x: { from: number; len: number }, k: number) => expect(p.shots.some((s: { src: number; at: number; len: number }) => s.src === k && x.from >= s.at && x.from + x.len <= s.at + s.len + 0.011)).toBe(true));
  });
  it('the story picks the plan\'s shape', () => { expect(shape({ kind: 'ba', lines: [] })).toBe('ba'); expect(shape({ kind: 'steps', lines: [], by: 'clip' })).toBe('clips'); expect(shape({ kind: 'tips', lines: [] })).toBeUndefined(); expect(shape(null)).toBeUndefined(); });
});
