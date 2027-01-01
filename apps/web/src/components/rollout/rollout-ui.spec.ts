import { PILES, logText, nudge, shift, when, type LogRow } from './rollout-ui';

const T = '2027-01-01';
describe('rt760 what the screens say', () => {
  it('the reminder names the shops left and why, and counts only today', () => {
    const t = nudge('Quỳnh', 2, 8, [{ id: 'a', name: 'Hoa Mai', why: 'Chưa ai giải thích cho khách' }]); expect(t).toContain('2/8'); expect(t).toContain('1. Hoa Mai: chưa ai giải thích'); expect(t).not.toMatch(/undefined|null/);
  });
  it('every stage is in one pile only', () => { const all = PILES.flatMap((p) => p.in); expect([...all].sort()).toEqual(['doing', 'finish', 'none', 'talk', 'wait']); });
  it('a log line says what was done', () => { const e = (x: Partial<LogRow>) => logText({ kind: 'contact', result: 'talk', ...x } as LogRow); expect(e({})).toBe('Đã nói chuyện'); expect(e({ kind: 'step', result: 'stuck' })).toBe('Đang vướng'); expect(e({ kind: 'remind', result: null })).toBe('Nhắc khách xác nhận'); });
  it('says the time on the team\'s clock', () => { expect(when('2026-12-31T18:30:00Z', T)).toMatch(/^Hôm nay/); expect(when('2026-12-31T10:30:00Z', T)).toMatch(/^Hôm qua/); expect(when('2026-12-20T10:30:00Z', T)).toMatch(/^20\/12/); expect(shift('2027-01-01', -1)).toBe('2026-12-31'); });
});
