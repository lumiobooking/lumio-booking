import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * rt678 — the browser must not translate the app. A translated page crashes React ("removeChild … not a child of this
 * node"): a shop's till showed that screen again and again on 25/12/2026. Three switches, all three kept.
 */
describe('rt678 the app opts out of automatic translation', () => {
  const layout = readFileSync(join(__dirname, '..', 'app', 'layout.tsx'), 'utf8');
  it('the root <html> says translate="no" and carries the notranslate class', () => {
    const html = layout.split('\n').find((l) => l.trim().startsWith('<html'))!;
    expect(html).toContain('translate="no"');
    expect(html).toContain('notranslate');
  });
  it('the head carries the google notranslate meta', () => { expect(layout).toMatch(/other:\s*\{\s*google:\s*'notranslate'\s*\}/); });
  it('the crash screens are not translated either, and name the cause when translation did it', () => {
    expect(readFileSync(join(__dirname, '..', 'app', 'global-error.tsx'), 'utf8')).toContain('translate="no"');
    const err = readFileSync(join(__dirname, '..', 'app', 'error.tsx'), 'utf8');
    expect(err).toContain('removeChild|insertBefore');
    expect(err).toContain('Không bao giờ dịch trang web này');
  });
});
