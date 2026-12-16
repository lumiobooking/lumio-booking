/** rt428 — Alberta keeps UTC-6 all year from 2026-03-08, whatever the runtime's own tz data says. */
import { installTzFix } from './tz-fix';

describe('Alberta year-round UTC-6', () => {
  beforeAll(() => installTzFix(true));
  const fmt = (t: number, tz = 'America/Edmonton') => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(t)).replace(/\s/g, ' ');

  it('a December instant in Calgary is UTC-6', () => {
    expect(fmt(Date.UTC(2026, 11, 16, 2, 14))).toBe('8:14 PM');
    expect(new Date(Date.UTC(2026, 11, 16, 2, 14)).toLocaleTimeString('en-US', { timeZone: 'America/Edmonton', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ')).toBe('8:14 PM');
    expect(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Edmonton', hour: 'numeric', minute: '2-digit' }).formatToParts(new Date(Date.UTC(2026, 11, 16, 2, 14))).map((p) => p.value).join('').replace(/\s/g, ' ')).toBe('8:14 PM');
  });
  it('before the change, the old winter offset stays', () => {
    expect(fmt(Date.UTC(2025, 11, 16, 2, 14))).toBe('7:14 PM');
  });
  it('British Columbia stays UTC-7; other zones and the zone name are untouched', () => {
    expect(fmt(Date.UTC(2026, 11, 16, 2, 14), 'America/Vancouver')).toBe('7:14 PM');
    expect(fmt(Date.UTC(2025, 11, 16, 2, 14), 'America/Vancouver')).toBe('6:14 PM');
    expect(fmt(Date.UTC(2026, 11, 16, 2, 14), 'America/Toronto')).toBe('9:14 PM');
    expect(new Intl.DateTimeFormat('en', { timeZone: 'America/Edmonton' }).resolvedOptions().timeZone).toBe('America/Edmonton');
  });
});
