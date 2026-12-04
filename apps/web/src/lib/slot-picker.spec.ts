import { dayIsOpen, dayOptions, firstOpenDay, monthCells, periodOf, slotsForDay, wallOf } from './slot-picker';

const week = Array.from({ length: 7 }, (_, d) => (d === 0 ? { closed: true } : { openMinutes: 600, closeMinutes: 1080 }));
const rules = { businessHours: week, daysOff: ['2026-10-20'] };
const hhmm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

describe('booking time picker', () => {
  it('offers only open days, marking Sundays and days off', () => {
    const days = dayOptions('2026-10-15', rules, 7);
    expect(days.map((d) => `${d.d}${d.open ? '' : `:${d.reason}`}`)).toEqual(['15', '16', '17', '18:closed', '19', '20:dayOff', '21']);
  });

  it('only times inside opening hours, never one already gone', () => {
    const s = slotsForDay('2026-10-16', rules, { nowWall: '2026-10-15T08:31' });
    expect(hhmm(s[0].min)).toBe('10:00');
    expect(hhmm(s[s.length - 1].min)).toBe('17:45');
    expect(s).toHaveLength(32);
    const today = slotsForDay('2026-10-15', rules, { nowWall: '2026-10-15T14:05' });
    expect(hhmm(today[0].min)).toBe('14:15');
    expect(slotsForDay('2026-10-18', rules, { nowWall: '2026-10-15T08:00' })).toEqual([]);
    expect(slotsForDay('2026-10-20', rules, { nowWall: '2026-10-15T08:00' })).toEqual([]);
  });

  it('the desk can bring back today\'s earlier times for a customer already here', () => {
    const s = slotsForDay('2026-10-15', rules, { nowWall: '2026-10-15T14:05', showPast: true });
    expect(hhmm(s[0].min)).toBe('10:00');
    expect(s.filter((x) => x.past).length).toBe(17); // 10:00 … 14:00
  });

  it('a split day keeps its lunch break out', () => {
    const split = { businessHours: Array.from({ length: 7 }, () => ({ intervals: [{ open: 540, close: 720 }, { open: 780, close: 840 }] })) };
    expect(slotsForDay('2026-10-16', split, { nowWall: '2026-10-15T08:00' }).map((x) => hhmm(x.min))).toEqual(
      ['9:00', '9:15', '9:30', '9:45', '10:00', '10:15', '10:30', '10:45', '11:00', '11:15', '11:30', '11:45', '13:00', '13:15', '13:30', '13:45']);
  });

  it('after closing, the first day with a time left is tomorrow', () => {
    expect(firstOpenDay('2026-10-15', rules, '2026-10-15T18:10')).toBe('2026-10-16');
    expect(firstOpenDay('2026-10-17', rules, '2026-10-17T19:00')).toBe('2026-10-19'); // Sunday shut
    expect(wallOf('2026-10-16', 570)).toBe('2026-10-16T09:30');
  });

  it('a month grid: Monday first, padded, past and closed days marked', () => {
    const cells = monthCells(2026, 10, '2026-10-15', rules);
    expect(cells).toHaveLength(42);
    expect(cells[0].ymd).toBe('2026-09-28'); // Oct 1 2026 is a Thursday → 3 lead days
    expect(cells[0].inMonth).toBe(false);
    const oct = cells.filter((c) => c.inMonth);
    expect(oct.find((c) => c.d === 14)?.past).toBe(true);
    expect(oct.find((c) => c.d === 15)).toMatchObject({ past: false, today: true, open: true });
    expect(oct.find((c) => c.d === 18)?.open).toBe(false); // Sunday
    expect(oct.find((c) => c.d === 20)?.open).toBe(false); // day off
    expect(dayIsOpen('2026-10-16', rules)).toBe(true);
    expect([periodOf(9 * 60), periodOf(12 * 60), periodOf(17 * 60)]).toEqual(['morning', 'afternoon', 'evening']);
  });
});

describe('rt273 outsideSlotsForDay — earlier / later than opening hours', () => {
  // Fri 2026-12-04, open 10:00–19:00.
  const open = { closed: false, openMinutes: 600, closeMinutes: 1140 };
  const rules = { businessHours: [ { closed: true, openMinutes: 600, closeMinutes: 1140 }, open, open, open, open, open, open ], daysOff: [] as string[] };
  it('offers 9:00 on a day that opens at 10:00 (Amy\'s)', () => {
    const { outsideSlotsForDay } = require('./slot-picker');
    const xs = outsideSlotsForDay('2026-12-04', rules, { nowWall: '2026-12-03T21:00' }).map((x: { min: number }) => x.min);
    expect(xs).toContain(540);
    expect(xs).toContain(420); // 3 h before
    expect(xs).not.toContain(600); // opening time itself is a normal slot
    expect(xs).toContain(1140); // right after closing
  });
  it('closed days and past times give nothing', () => {
    const { outsideSlotsForDay } = require('./slot-picker');
    expect(outsideSlotsForDay('2026-12-06', rules, { nowWall: '2026-12-03T21:00' })).toEqual([]); // Sunday closed
    const today = outsideSlotsForDay('2026-12-04', rules, { nowWall: '2026-12-04T09:20' }).map((x: { min: number }) => x.min);
    expect(today).not.toContain(540);
    expect(today).not.toContain(555);
    expect(today).toContain(570);
  });
});
