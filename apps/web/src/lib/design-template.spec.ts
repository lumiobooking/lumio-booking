import { fitText } from './design-template';

// rt590: words fill a template's box at the largest size that fits, never past it.
const measure = (s: string, px: number) => s.length * px * 0.5;

describe('fitting words into a template box', () => {
  it('uses the largest size that fits the box', () => {
    const r = fitText(measure, 'Weekday Special', 600, 120, 3);
    expect(r.lines.every((l) => measure(l, r.px) <= 600)).toBe(true);
    expect(r.lines.length * r.px * 1.12).toBeLessThanOrEqual(120);
    expect(r.px).toBeGreaterThan(40);
  });
  it('wraps a long headline onto more lines instead of running out of the box', () => {
    const r = fitText(measure, 'Book any gel manicure Monday to Wednesday', 400, 300, 3);
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines.length).toBeLessThanOrEqual(3);
    expect(r.lines.every((l) => measure(l, r.px) <= 400)).toBe(true);
  });
  it('no words, no lines', () => {
    expect(fitText(measure, '  ', 400, 100, 2).lines).toEqual([]);
  });
});
