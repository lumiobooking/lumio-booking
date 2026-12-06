import { readFileSync } from 'fs';
import { join } from 'path';
import { silentQuestionPush } from './agent-fallback';

/** rt323 — "saved answers only": a question with no saved answer tells the staff. */
describe('rt323 answers-only silence on a question is announced', () => {
  const src = readFileSync(join(__dirname, 'messenger.service.ts'), 'utf8');
  it('the silent branch of answers-only sends the silent-question push, to THIS salon', () => {
    const at = src.indexOf("if (pick.kind === 'silent') {");
    const end = src.indexOf('answers-only: silent', at);
    const branch = src.slice(at, end);
    expect(at).toBeGreaterThan(0);
    expect(branch).toContain('this.push.sendToTenant(conn.tenantId, silentQuestionPush(');
    expect(branch).toMatch(/asksQuestion\(text\) \|\| needsAnswer\(text\)/);
  });
  it('the push speaks the conversation\'s language', () => {
    expect(silentQuestionPush('Lan', true).title).toContain('Lan');
    expect(silentQuestionPush(null, false).title).toMatch(/^A customer asked/);
  });
});
