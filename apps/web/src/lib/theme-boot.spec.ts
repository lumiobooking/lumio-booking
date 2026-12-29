import { THEME_BOOT_SCRIPT } from './theme-boot';
import { chooseTheme, paintTheme, settleTheme, THEME_KEY, wantsDark } from './theme-choice';

const box = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const blocked = { getItem: () => { throw new Error('private'); }, setItem: () => { throw new Error('private'); }, removeItem: () => { throw new Error('private'); } };
function boot(store: { getItem: (k: string) => string | null }) {
  const dataset: Record<string, string> = {};
  new Function('document', 'localStorage', THEME_BOOT_SCRIPT)({ documentElement: { dataset } }, store);
  return dataset.theme ?? 'dark';
}

describe('rt249, rt736 light by default, dark only for who chose it, where they chose it', () => {
  it('a first visit, a blocked storage and every choice kept the old way open light', () => {
    expect(boot(box())).toBe('light'); expect(boot(blocked)).toBe('light');
    expect(boot(box({ 'lumio.theme': 'dark', 'lumio.theme.v2': 'dark' }))).toBe('light');
  });
  it('who chose dark keeps it on this device; choosing light again is remembered too', () => {
    const s = box(); chooseTheme(s, 'phong', true); expect([boot(s), settleTheme(s, 'phong')]).toEqual(['dark', true]);
    chooseTheme(s, 'phong', false); expect([boot(s), settleTheme(s, 'phong')]).toEqual(['light', false]);
  });
  it('the next person on the same computer gets light, and the first one finds dark again', () => {
    const s = box(); chooseTheme(s, 'phong', true); expect(settleTheme(s, 'salon-owner')).toBe(false); expect(boot(s)).toBe('light');
    expect([...s.m.keys()].some((k) => k.includes('salon-owner'))).toBe(false); expect(settleTheme(s, 'phong')).toBe(true); expect(boot(s)).toBe('dark');
  });
  it('signed out is light; the same person on another computer is light', () => {
    const s = box(); chooseTheme(s, 'phong', true); expect(settleTheme(s, null)).toBe(false); expect(wantsDark(s)).toBe(false); expect(settleTheme(box(), 'phong')).toBe(false);
    expect(settleTheme(blocked, 'phong')).toBe(false); expect(() => chooseTheme(blocked, 'phong', true)).not.toThrow(); expect(THEME_KEY).toBe('lumio.theme.v3');
  });
  it('a page left without the attribute is painted light again', () => {
    const g = globalThis as unknown as { document?: unknown }; const had = g.document; const el = { dataset: {} as Record<string, string> }; g.document = { documentElement: el };
    try { paintTheme(false); expect(el.dataset.theme).toBe('light'); paintTheme(true); expect('theme' in el.dataset).toBe(false); } finally { g.document = had; }
  });
});
