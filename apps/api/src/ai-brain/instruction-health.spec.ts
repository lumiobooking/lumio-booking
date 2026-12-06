import { BLOCKED_SAMPLE_MAX, blockedSample, blocksOften } from './instruction-health';
import { fleetReport } from '../messenger/ai-fleet';

describe('rt318 instruction health', () => {
  it('keeps a short, single-line sample of the stopped draft', () => {
    expect(blockedSample(null)).toBeNull();
    expect(blockedSample('   ')).toBeNull();
    expect(blockedSample('Dạ  giá\n gel là 250k ạ')).toBe('Dạ giá gel là 250k ạ');
    const long = blockedSample('a'.repeat(1000)) as string;
    expect(long.length).toBe(BLOCKED_SAMPLE_MAX);
    expect(long.endsWith('…')).toBe(true);
  });

  it('marks a note only when it blocks often for how much it is used', () => {
    expect(blocksOften(5, 5)).toBe(false); // too few checks to say
    expect(blocksOften(40, 4)).toBe(false); // 10%
    expect(blocksOften(40, 12)).toBe(true); // 30%
    expect(blocksOften(40, 0)).toBe(false);
    expect(blocksOften(Number.NaN, 3)).toBe(false);
  });

  it('counts each salon\'s "sent nothing" reasons from its own notes only', () => {
    const from = new Date('2026-12-01T00:00:00Z'); const to = new Date('2026-12-06T00:00:00Z');
    const rep = fleetReport({
      salons: [{ id: 'a', name: 'A', slug: 'a', botOn: true }, { id: 'b', name: 'B', slug: 'b', botOn: true }],
      threads: [], bookings: [], instructions: [],
      why: [
        { tenantId: 'a', code: 'held_rule' }, { tenantId: 'a', code: 'held_rule' }, { tenantId: 'a', code: 'held_safety' },
        { tenantId: 'b', code: 'failed' }, { tenantId: 'b', code: 'silent_choice' }, { tenantId: 'b', code: 'nonsense' },
      ],
      from, to, days: 5,
    });
    const a = rep.rows.find((r) => r.tenantId === 'a')!;
    const b = rep.rows.find((r) => r.tenantId === 'b')!;
    expect(a.held).toEqual({ rule: 2, safety: 1, silent: 0, failed: 0 });
    expect(b.held).toEqual({ rule: 0, safety: 0, silent: 1, failed: 1 });
  });

  it('a salon with no notes reads all zeros (old callers pass no why)', () => {
    const from = new Date('2026-12-01T00:00:00Z'); const to = new Date('2026-12-06T00:00:00Z');
    const rep = fleetReport({ salons: [{ id: 'a', name: 'A', slug: 'a', botOn: true }], threads: [], bookings: [], instructions: [], from, to, days: 5 });
    expect(rep.rows[0].held).toEqual({ rule: 0, safety: 0, silent: 0, failed: 0 });
  });
});
