import { smartMode, smartPerDay, smartVisible, type GridTime } from './smart-slots';

/** 9:00 → 18:30 every 30 minutes; `taken` lists the wall times already booked. */
function day(taken: string[] = []): GridTime[] {
  const out: GridTime[] = [];
  for (let m = 9 * 60; m <= 18 * 60 + 30; m += 30) {
    const label = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    out.push({ minutes: m, free: !taken.includes(label) });
  }
  return out;
}
const freeShown = (g: GridTime[], keep: Set<number>) => g.filter((x, i) => x.free && keep.has(i)).map((x) => x.minutes);
const at = (h: number, m = 0) => h * 60 + m;

describe('rt272 Hiển thị giờ thông minh', () => {
  it('off shows every time; unset means auto (rt274 default)', () => {
    const g = day();
    expect(smartVisible(g, 'off', 6).size).toBe(g.length);
    expect(smartMode(undefined)).toBe('auto');
    expect(smartMode('nonsense')).toBe('auto');
    expect(smartVisible(g, undefined, 6).size).toBeLessThan(g.length);
  });

  it('an empty day shows only the limit, spread over the day, earliest first', () => {
    const g = day();
    const shown = freeShown(g, smartVisible(g, 'auto', 6));
    expect(shown).toHaveLength(6);
    expect(shown[0]).toBe(at(9));
    expect(shown.some((m) => m >= at(12) && m < at(17))).toBe(true);
    expect(shown.some((m) => m >= at(17))).toBe(true);
  });

  it('prefers free times right next to existing bookings', () => {
    const g = day(['14:00', '14:30']);
    const shown = freeShown(g, smartVisible(g, 'always', 6));
    expect(shown).toContain(at(13, 30));
    expect(shown).toContain(at(15));
    // Taken times are still drawn (crossed out) as before.
    const keep = smartVisible(g, 'always', 6);
    g.forEach((x, i) => { if (!x.free) expect(keep.has(i)).toBe(true); });
  });

  it('auto never trims a day that is half taken or more (busy salons unaffected)', () => {
    const busy = ['9:00', '9:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'];
    const g = day(busy);
    expect(smartVisible(g, 'auto', 6).size).toBe(g.length);
    // 'always' still trims it.
    expect(freeShown(g, smartVisible(g, 'always', 6))).toHaveLength(6);
  });

  it('a day with no more free times than the limit shows them all', () => {
    const g = day().map((x, i) => ({ ...x, free: i < 4 }));
    expect(smartVisible(g, 'always', 6).size).toBe(g.length);
  });

  it('never hides the time the customer already picked', () => {
    const g = day();
    const keep = smartVisible(g, 'always', 3, at(16, 30));
    expect(keep.has(g.findIndex((x) => x.minutes === at(16, 30)))).toBe(true);
  });

  it('only ever shows times that are free or already shown as taken — nothing invented', () => {
    const g = day(['11:00']);
    for (const i of smartVisible(g, 'always', 6)) expect(i).toBeLessThan(g.length);
  });

  it('per-day limit is clamped to 3–12', () => {
    expect(smartPerDay(1)).toBe(3);
    expect(smartPerDay(50)).toBe(12);
    expect(smartPerDay('x')).toBe(6);
  });
});
