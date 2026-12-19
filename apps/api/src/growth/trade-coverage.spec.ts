import { planCoverage } from './trade-coverage';

describe('rt515 planCoverage — the plan writes itself only for a trade it knows', () => {
  it.each(['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA'])('%s is covered', (t) => {
    expect(planCoverage(t).ok).toBe(true);
  });
  it('an unclear beauty shop asks the team to pick the trade', () => {
    const g = planCoverage('BEAUTY');
    expect(g.ok).toBe(false);
    if (!g.ok) { expect(g.reason).toBe('unclear'); expect(g.vi).toMatch(/Ngành nghề/); }
  });
  it.each(['SERVICE', 'REAL_ESTATE', '', 'INSURANCE'])('%s is not written by the system', (t) => {
    const g = planCoverage(t);
    expect(g.ok).toBe(false);
    if (!g.ok) { expect(g.reason).toBe('uncovered'); expect(g.vi).toMatch(/KHÔNG tự viết Plan/); expect(g.vi).not.toMatch(/móng|nail|mẫu/i); }
  });
});
