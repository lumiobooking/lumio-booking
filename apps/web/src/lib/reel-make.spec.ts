/** rt701 — a reel designed again does not come back wearing the same hook and invitation; a pen rings the work only where the work is known to be. */
import { DRESS_MAKES, REEL_DRESSES, dressHook, dressInvite } from './reel-dress';
import { makeOf, reelPalette, reelPlan, REEL_FORMATS } from './reel-format';

function fake() {
  const calls: string[] = []; const texts: string[] = []; const fills: string[] = []; const grad = { addColorStop: () => undefined };
  const base: Record<string, unknown> = { canvas: { width: 1080, height: 1920 }, measureText: (t: string) => ({ width: String(t).length * 20 }), createLinearGradient: () => grad, createRadialGradient: () => grad, fillText: (t: string) => { texts.push(String(t)); } };
  const ctx = new Proxy(base, { get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { calls.push(k); return a.length ? undefined : undefined; }), set: (o, k: string, v) => { if (k === 'fillStyle' || k === 'strokeStyle') fills.push(String(v)); o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts, fills };
}
const pal = reelPalette('#B4536A', null);
const W = { headline: 'Start the year in good hands', sub: 'Come and see us', salon: 'Lumio Salon', link: 'lumio.example' };
const sig = (f: ReturnType<typeof fake>) => `${f.calls.join(',')}|${f.fills.join(',')}`;

describe('rt701 — the makes of a dress', () => {
  it('each turn of a shop\u2019s seed moves to the next make, and three turns come round', () => {
    expect(DRESS_MAKES).toBe(3); expect(makeOf(0)).toBe(0);
    for (const shop of [0, 17, 4242, 9972]) { const m = [0, 1, 2, 3].map((turn) => makeOf(1 + shop + turn * 101)); expect(m[1]).toBe((m[0] + 1) % 3); expect(m[2]).toBe((m[1] + 1) % 3); expect(m[3]).toBe(m[0]); for (const x of m) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(3); } }
    for (const f of REEL_FORMATS) { const p = reelPlan(f, 3, 1 + 55 + 2 * 101, false, undefined, 'craft'); expect([0, 1, 2]).toContain(p.make); if (f !== 'board') expect(p.make).toBe(makeOf(1 + 55 + 2 * 101)); }
    expect(reelPlan('reveal', 2, 0).make).toBe(0);
  });
  it('a nail shop\u2019s and a kitchen\u2019s three makes are drawn differently, hook and invitation both — and all three still say only the post\u2019s words', () => {
    for (const d of ['craft', 'dish'] as const) {
      const hooks = new Set<string>(); const invites = new Set<string>();
      for (let m = 0; m < 3; m += 1) {
        const h = fake(); expect(dressHook(h.ctx, 1080, 1920, d, 1.2, 1, 0, W, pal, 86, 842, m)).toBe(true); hooks.add(sig(h));
        const i = fake(); expect(dressInvite(i.ctx, 1080, 1920, d, 2, W, pal, 86, 842, m)).toBe(true); invites.add(sig(i));
        const said = [...h.texts, ...i.texts].join(' ').toLowerCase().replace(/\s+/g, ''); for (const ch of said.replace(/[→\u2192.]/g, '')) expect(`${W.headline}${W.sub}${W.link}`.toLowerCase().replace(/\s+/g, '')).toContain(ch);
      }
      expect(hooks.size).toBe(3); expect(invites.size).toBe(3);
    }
  });
  it('every dress paints every make, and a make out of range is folded back in', () => {
    for (const d of REEL_DRESSES) for (const m of [0, 1, 2, 3, -1, 7]) { const f = fake(); expect(() => dressHook(f.ctx, 1080, 1920, d, 1, 1, 1, W, pal, 86, 842, m)).not.toThrow(); expect(() => dressInvite(f.ctx, 1080, 1920, d, 2, W, pal, 86, 842, m)).not.toThrow(); }
  });
  it('the pen ring is drawn only when the work\u2019s place on screen is known', () => {
    const pen = '#D23B2A';
    const without = fake(); dressInvite(without.ctx, 1080, 1920, 'craft', 2, W, pal, 86, 842, 0); expect(without.fills).not.toContain(pen);
    const withRing = fake(); dressInvite(withRing.ctx, 1080, 1920, 'craft', 2, { ...W, ring: true }, pal, 86, 842, 0); expect(withRing.fills).toContain(pen);
  });
});
