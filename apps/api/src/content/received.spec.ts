import { receivedByDay } from './received';

const NOW = new Date('2026-12-25T18:00:00Z');
const row = (iso: string, mediaType: string, status: string) => ({ createdAt: new Date(iso), mediaType, status });

describe('rt670 — what the shop sent, by day', () => {
  it('counts photos and clips by the shop\'s own day, newest first, with what can be used', () => {
    const r = receivedByDay([
      row('2026-12-25T15:00:00Z', 'photo', 'ready'), row('2026-12-25T15:01:00Z', 'photo', 'rejected'), row('2026-12-25T15:02:00Z', 'video', 'new'),
      row('2026-12-20T20:00:00Z', 'video', 'used'), row('2026-12-20T20:05:00Z', 'photo', 'ready'),
    ], 'America/Chicago', NOW);
    expect(r.last).toEqual({ day: '2026-12-25', photos: 2, clips: 1, usable: 1, held: 1, reading: 1 });
    expect(r.days.map((d) => d.day)).toEqual(['2026-12-25', '2026-12-20']);
    expect(r.total).toEqual({ photos: 3, clips: 2, usable: 3, held: 1, reading: 1 });
  });

  it('a file sent late in the evening in Texas belongs to that evening, not to the next day in UTC', () => {
    const r = receivedByDay([row('2026-12-25T03:30:00Z', 'photo', 'ready')], 'America/Chicago', NOW);
    expect(r.last?.day).toBe('2026-12-24');
  });

  it('nothing in the window: no last day, zeros; older files are not counted', () => {
    const r = receivedByDay([row('2026-11-01T12:00:00Z', 'photo', 'ready')], 'UTC', NOW);
    expect(r).toEqual({ windowDays: 14, last: null, days: [], total: { photos: 0, clips: 0, usable: 0, held: 0, reading: 0 } });
  });

  it('shows at most seven days and still totals the whole window', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(new Date(NOW.getTime() - (i + 1) * 86400000).toISOString(), 'photo', 'ready'));
    const r = receivedByDay(rows, 'UTC', NOW);
    expect(r.days).toHaveLength(7);
    expect(r.total.photos).toBe(10);
  });
});
