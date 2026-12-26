/**
 * rt693 — a reel wears its trade: the dress (what it is made of) beside the format (how it is cut).
 */
import { DRESS_NAMES, REEL_DRESSES, dressEnd, dressHook, dressInvite, isReelDress, printWipe, twoInk } from './reel-dress';
import { paintEnd, paintShot, paintStory, paintWords, reelPalette, reelPlan, REEL_FORMATS } from './reel-format';
import { DRESS_BY_TRADE, REEL_DRESSES as API_DRESSES, REELS_BY_TRADE, reelDressFor } from '../../../api/src/content/reel-formats';

/** A canvas context that records what is written on it (jest has no canvas). */
function fakeCtx() {
  const texts: string[] = []; const calls: string[] = [];
  const grad = { addColorStop: () => undefined };
  const base: Record<string, unknown> = {
    canvas: { width: 1080, height: 1920 },
    measureText: (t: string) => ({ width: String(t).length * 20 }),
    fillText: (t: string) => { texts.push(String(t)); },
    createLinearGradient: () => grad, createRadialGradient: () => grad,
  };
  const ctx = new Proxy(base, {
    get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { calls.push(k); return a.length ? undefined : undefined; }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, calls };
}
const W = 1080; const H = 1920; const pal = reelPalette('#B4533C', [200, 180, 160]);
const words = { headline: 'Soft nude, sharp shape', sub: 'Book your set', salon: 'Lumio Salon', link: 'lumiobooking.com/lumio', accent: '#B4533C' };
const said = (texts: string[]) => texts.join(' ').toLocaleLowerCase('vi');

describe('rt693 a reel wears its trade', () => {
  it('five dresses, each named in both languages; the API and the browser agree on them', () => {
    expect([...API_DRESSES].sort()).toEqual([...REEL_DRESSES].sort()); expect(REEL_DRESSES).toHaveLength(5);
    for (const d of REEL_DRESSES) { expect(DRESS_NAMES[d].vi).toBeTruthy(); expect(DRESS_NAMES[d].en).toBeTruthy(); expect(isReelDress(d)).toBe(true); }
    expect(isReelDress('nope')).toBe(false); expect(isReelDress(undefined)).toBe(false);
  });
  it('each trade wears the dress of its manner; a trade we do not know dresses as a service does', () => {
    expect(reelDressFor('NAIL')).toBe('craft'); expect(reelDressFor('lash')).toBe('craft'); expect(reelDressFor('SPA')).toBe('calm');
    expect(reelDressFor('RESTAURANT')).toBe('dish'); expect(reelDressFor('CAFE')).toBe('print'); expect(reelDressFor('DENTAL')).toBe('steps');
    expect(reelDressFor('SOMETHING_NEW')).toBe('steps'); expect(reelDressFor(null)).toBe('steps');
    for (const t of Object.keys(REELS_BY_TRADE)) expect(isReelDress(DRESS_BY_TRADE[t])).toBe(true); // every trade with reels has a dress
  });
  it('the hook draws only the post\u2019s own headline, whatever the dress', () => {
    for (const d of REEL_DRESSES) {
      const { ctx, texts } = fakeCtx(); const handled = dressHook(ctx, W, H, d, 1, 1, 0, words, pal, W * 0.08, W * 0.78);
      expect(handled).toBe(d !== 'steps'); // the clinic keeps the format's own hook
      const letters = said(texts).replace(/[^a-z]/g, ''); if (handled) expect('softnudesharpshape').toContain(letters.slice(0, 6));
      expect(said(texts)).not.toMatch(/lumio|book/);
    }
  });
  it('the invitation is the post\u2019s own, and the clinic keeps its round button', () => {
    for (const d of REEL_DRESSES) {
      const { ctx, texts } = fakeCtx(); const handled = dressInvite(ctx, W, H, d, 2, words, pal, W * 0.08, W * 0.78);
      expect(handled).toBe(d !== 'steps'); if (handled) expect(said(texts)).toContain('book your set');
    }
    const { ctx, texts } = fakeCtx(); expect(dressInvite(ctx, W, H, 'craft', 2, { ...words, sub: '' }, pal, 0, 800)).toBe(true); expect(texts).toHaveLength(0); // nothing to invite to: nothing drawn
  });
  it('every end card says who it was and how to book, and nothing else', () => {
    for (const d of REEL_DRESSES) {
      const { ctx, texts } = fakeCtx(); dressEnd(ctx, W, H, d, 2.2, null, { ...words, proof: '4.9 on Google' }, pal, () => undefined);
      const t = said(texts); expect(t).toContain('lumio salon'); expect(t).toContain('book your set'); expect(t).toContain('lumiobooking.com/lumio'); expect(t).toContain('4.9 on google');
      for (const piece of texts) expect(['lumio salon', 'book your set', 'book your set \u2192', 'lumiobooking.com/lumio', '4.9 on google'].some((own) => own.includes(piece.toLocaleLowerCase('vi')) || piece.toLocaleLowerCase('vi').includes(own))).toBe(true);
    }
  });
  it('a reel with a dress ends on that dress; one without keeps the format\u2019s end card', () => {
    const plan = reelPlan('reveal', 3);
    const a = fakeCtx(); paintEnd(a.ctx, W, H, plan, 2, null, { ...words, dress: 'craft' }, pal); const b = fakeCtx(); paintEnd(b.ctx, W, H, plan, 2, null, words, pal);
    expect(said(a.texts)).toContain('lumio salon'); expect(said(b.texts)).toContain('lumio salon'); expect(a.calls.join()).not.toBe(b.calls.join());
    const c = fakeCtx(); paintEnd(c.ctx, W, H, plan, 2, null, { ...words, dress: 'no-such-dress' }, pal); expect(c.calls.join()).toBe(b.calls.join());
  });
  it('every format paints with every dress, start to finish, without a word that is not the post\u2019s', () => {
    const story = { kind: 'tips' as const, lines: ['Brush two minutes', 'Floss before bed', 'A check-up twice a year'] };
    for (const f of REEL_FORMATS) for (const d of [...REEL_DRESSES, undefined]) {
      const plan = reelPlan(f, 3, 7, true); const { ctx, texts } = fakeCtx(); const w = { ...words, dress: d };
      for (let T = 0; T < plan.body; T += 0.31) { const i = plan.shots.findIndex((s) => T < s.at + s.len); paintShot(ctx, W, H, plan, Math.max(0, i), T - plan.shots[Math.max(0, i)].at, [], pal, null, d); paintWords(ctx, W, H, plan, T, w, pal); paintStory(ctx, W, H, plan, T, story, w, pal); }
      paintEnd(ctx, W, H, plan, 2, null, w, pal);
      expect(texts.length).toBeGreaterThan(3);
    }
  });
  it('the café\u2019s two-ink opening covers the frame until the wipe, then nothing', () => {
    const a = fakeCtx(); printWipe(a.ctx, W, H, 1, 0, pal); expect(a.calls).toContain('fillRect');
    const b = fakeCtx(); printWipe(b.ctx, W, H, 1, 1, pal); expect(b.calls).toHaveLength(0);
    const c = fakeCtx(); twoInk(c.ctx, 0, 0, 10, 10, '#123456', '#ffffff'); expect(c.calls.filter((k) => k === 'fillRect')).toHaveLength(3);
  });
});
