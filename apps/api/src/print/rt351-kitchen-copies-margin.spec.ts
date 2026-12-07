import { agentScript } from './agent-scripts';
import { cleanSettings, DEFAULT_SETTINGS } from '../restaurant/check-logic';

/**
 * rt351 — Cá Ngừ: the first letter of every line was cut on the XP-80C, and
 * the kitchen wants two copies of each order ticket.
 */
describe('rt351 raster left margin', () => {
  it('starts the text 28 dots in on 80 mm paper, 8 on 58 mm', () => {
    const s = agentScript();
    expect(s).toMatch(/\$left = 8\s+if \(\$dots -eq 576\) \{ \$left = 28 \}\s+\$W = \[single\]\(\$dots - \$left - 8\)/);
    expect(s).toMatch(/TranslateTransform\(\[single\]\$left, \[single\]8\)/);
  });
});

describe('rt351 kitchen ticket copies', () => {
  it('defaults to 1, accepts only 1 or 2', () => {
    expect(DEFAULT_SETTINGS.kitchenCopies).toBe(1);
    expect(cleanSettings({}).kitchenCopies).toBe(1);
    expect(cleanSettings({ kitchenCopies: 2 }).kitchenCopies).toBe(2);
    expect(cleanSettings({ kitchenCopies: '2' }).kitchenCopies).toBe(2);
    expect(cleanSettings({ kitchenCopies: 5 }).kitchenCopies).toBe(1);
  });
});
