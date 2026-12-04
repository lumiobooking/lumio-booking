import { subscribeViewport } from './responsive';

/** A fake window: records listeners, timers run on demand. */
function fakeWin() {
  const on: Record<string, Array<() => void>> = {};
  const mqOn: Array<() => void> = [];
  const vvOn: Array<() => void> = [];
  const timers: Array<() => void> = [];
  const win = {
    matchMedia: () => ({ matches: false, addEventListener: (_: 'change', f: () => void) => mqOn.push(f), removeEventListener: (_: 'change', f: () => void) => mqOn.splice(mqOn.indexOf(f), 1) }),
    addEventListener: (t: string, f: () => void) => (on[t] ??= []).push(f),
    removeEventListener: (t: string, f: () => void) => on[t]?.splice(on[t].indexOf(f), 1),
    visualViewport: { addEventListener: (_: string, f: () => void) => vvOn.push(f), removeEventListener: (_: string, f: () => void) => vvOn.splice(vvOn.indexOf(f), 1) },
    setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
    clearTimeout: () => undefined,
  };
  return { win, on, mqOn, vvOn, timers };
}

describe('rt290 turning the phone sideways and back re-reads the layout', () => {
  it('re-reads on rotation, resize and the media query — and again a moment later', () => {
    const f = fakeWin();
    let n = 0;
    const off = subscribeViewport(f.win, '(max-width: 768px)', () => { n += 1; });
    f.on.orientationchange[0]();
    expect(n).toBe(1);
    f.timers.forEach((t) => t());
    expect(n).toBe(3);
    f.on.resize[0](); f.mqOn[0](); f.vvOn[0]();
    expect(n).toBe(6);
    off();
    expect(f.on.resize).toHaveLength(0);
    expect(f.on.orientationchange).toHaveLength(0);
    expect(f.mqOn).toHaveLength(0);
    expect(f.vvOn).toHaveLength(0);
  });

  it('the booking page never stays two columns on an upright phone', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../app/book/[slug]/page.tsx'), 'utf8') as string;
    expect(src).toMatch(/className="lumio-cols"/);
    expect(src).toMatch(/@media \(max-width: 768px\) \{ \.lumio-cols \{ grid-template-columns: minmax\(0, 1fr\) !important/);
  });
});
