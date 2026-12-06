import { HardBudget, hardReasons, modelForTurn } from './hard-turn';
import { addOutcome, emptyDay, outcomes } from './ai-usage';

const env = { ANTHROPIC_HARD_MODEL: 'claude-sonnet-5-5' };

describe('rt319 — the stronger model only where it earns its price', () => {
  it('a draft a guard sent back is no longer rewritten on the stronger model by default', () => {
    const budget = new HardBudget();
    expect(modelForTurn({ tenantId: 'ta', reason: 'corrected', budget, env })).toBeUndefined();
    expect(budget.usedToday('ta')).toBe(0); // and it spends nothing from the allowance
    for (const r of ['complaint', 'group', 'compare', 'long'] as const) expect(modelForTurn({ tenantId: 'ta', reason: r, budget, env })).toBe('claude-sonnet-5-5');
  });

  it('the platform can put it back, or narrow the list, with ANTHROPIC_HARD_REASONS', () => {
    const budget = new HardBudget();
    const back = { ...env, ANTHROPIC_HARD_REASONS: 'complaint, corrected' };
    expect(modelForTurn({ tenantId: 'ta', reason: 'corrected', budget, env: back })).toBe('claude-sonnet-5-5');
    expect(modelForTurn({ tenantId: 'ta', reason: 'long', budget, env: back })).toBeUndefined();
    expect([...hardReasons({ ANTHROPIC_HARD_REASONS: 'nonsense,GROUP' })]).toEqual(['group']);
  });

  it('the daily allowance is per salon: one salon spending its 25 leaves the next salon untouched', () => {
    const budget = new HardBudget();
    for (let i = 0; i < 25; i++) expect(modelForTurn({ tenantId: 'ta', reason: 'group', budget, env })).toBe('claude-sonnet-5-5');
    expect(modelForTurn({ tenantId: 'ta', reason: 'group', budget, env })).toBeUndefined();
    expect(modelForTurn({ tenantId: 'tb', reason: 'group', budget, env })).toBe('claude-sonnet-5-5');
  });

  it('hard turns are counted by why, next to the failures', () => {
    const d = emptyDay('2026-12-06');
    for (const k of ['hard:complaint', 'hard:long', 'hard:long', 'saved:retry']) addOutcome(d, k);
    expect(outcomes(d).hardTurns).toEqual([{ kind: 'long', count: 2 }, { kind: 'complaint', count: 1 }]);
  });
});
