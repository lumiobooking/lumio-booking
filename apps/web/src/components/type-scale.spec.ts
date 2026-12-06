import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * rt328 — ONE TYPE SCALE. Text sizes come from 10 · 11 · 12 · 13 · 14 · 15 · 16 ·
 * 18 · 20 · 22 · 24 · 26 · 28 · 30 · 32 · 34 · 40 · 44 (no half pixels, no 17/19/21/23),
 * so the same kind of text is the same size on every screen. Pages whose look is
 * fixed on purpose keep theirs: the public booking page, printed slips, the TV
 * and customer-facing screens.
 */
const ROOT = join(__dirname, '..');
const EXCLUDE = ['/app/book/', 'SlipPreview', 'receipt', 'Receipt', '/app/queue-tv/', '/app/turns-tv/', '/app/display/', '/app/pos-display/', '/components/display/', 'global-error', 'SalonCard', 'static-menu'];
const OFF = /fontSize:\s*(?:[^,}\n]*?[?:]\s*)?(\d+\.5|17|19|21|23)(?![\d.])/;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'node_modules') out.push(...files(p)); continue; }
    if (p.endsWith('.tsx') && !EXCLUDE.some((x) => p.includes(x))) out.push(p);
  }
  return out;
}

describe('rt328 one type scale', () => {
  it('no screen uses a size off the scale', () => {
    const bad: string[] = [];
    for (const f of files(ROOT)) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => { if (OFF.test(line)) bad.push(`${f.replace(ROOT, '')}:${i + 1}`); });
    }
    expect(bad).toEqual([]);
  });
});
