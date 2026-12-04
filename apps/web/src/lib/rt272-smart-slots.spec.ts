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

describe('rt277 quiet days differ from each other', () => {
  const g = day(); // 9:00–18:30, nothing booked
  const pick = (seed: string) => freeShown(g, smartVisible(g, 'auto', 6, null, seed)).join(',');

  it('the same salon + date always shows the same times (no reshuffle on refresh)', () => {
    expect(pick('lux|2026-12-05')).toBe(pick('lux|2026-12-05'));
  });

  it('a week of empty days does not repeat one fixed set', () => {
    const week = ['04', '05', '07', '08', '09', '10', '11'].map((d) => pick(`lux|2026-12-${d}`));
    expect(new Set(week).size).toBeGreaterThanOrEqual(5);
  });

  it('each day still has 4–6 times, covers every part of the day, and none side by side', () => {
    for (const d of ['04', '05', '07', '08', '09', '10', '11', '12', '14', '15']) {
      const shown = freeShown(g, smartVisible(g, 'auto', 6, null, `lux|2026-12-${d}`));
      expect(shown.length).toBeGreaterThanOrEqual(4);
      expect(shown.length).toBeLessThanOrEqual(6);
      expect(shown.some((m) => m < at(12))).toBe(true);
      expect(shown.some((m) => m >= at(12) && m < at(17))).toBe(true);
      expect(shown.some((m) => m >= at(17))).toBe(true);
      const sorted = [...shown].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(60);
    }
  });

  it('a day with bookings still keeps the times next to them and the earliest', () => {
    const b = day(['14:00', '14:30']);
    const shown = freeShown(b, smartVisible(b, 'always', 6, null, 'lux|2026-12-05'));
    expect(shown).toContain(at(9));
    expect(shown).toContain(at(13, 30));
    expect(shown).toContain(at(15));
  });
});

describe('rt279 "any technician" sees the real bookings', () => {
  it('free times against a booking (near) are preferred even when no time is fully taken', () => {
    // Nothing is fully taken (someone is always free), but a tech has a visit
    // ending 11:30 and another starting 15:00.
    const g = day().map((x) => ({ ...x, near: x.minutes === at(11, 30) || x.minutes === at(14, 30) }));
    for (const seed of ['amy|a', 'amy|b', 'amy|c']) {
      const shown = freeShown(g, smartVisible(g, 'auto', 6, null, seed));
      expect(shown).toContain(at(11, 30));
      expect(shown).toContain(at(14, 30));
      expect(shown).toContain(at(9)); // a day with bookings keeps the earliest
    }
  });
  it('different technicians on the same empty day get different sets', () => {
    const g = day();
    const a = freeShown(g, smartVisible(g, 'auto', 6, null, 'lux|2026-12-04|nina')).join(',');
    const b = freeShown(g, smartVisible(g, 'auto', 6, null, 'lux|2026-12-04|vivian')).join(',');
    const c = freeShown(g, smartVisible(g, 'auto', 6, null, 'lux|2026-12-04|hellen')).join(',');
    expect(new Set([a, b, c]).size).toBeGreaterThanOrEqual(2);
  });
});

describe('rt281 "Show more times" only adds — never reshuffles, never the whole day', () => {
  it('a bigger limit keeps every time already shown', () => {
    const g = day();
    for (const d of ['04', '05', '07', '08']) {
      const seed = `lux|2026-12-${d}|any`;
      const a = new Set(freeShown(g, smartVisible(g, 'auto', 6, null, seed)));
      const b = new Set(freeShown(g, smartVisible(g, 'auto', 8, null, seed)));
      const c = new Set(freeShown(g, smartVisible(g, 'auto', 10, null, seed)));
      for (const m of a) expect(b.has(m)).toBe(true);
      for (const m of b) expect(c.has(m)).toBe(true);
      expect(c.size).toBeLessThan(g.length); // 20 free times; two taps never show them all
    }
  });
});
