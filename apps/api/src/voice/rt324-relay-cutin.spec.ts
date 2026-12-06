import { RELAY_CUTIN_WAIT_MS, RelaySession, type RelayDeps } from './relay';
import type { TurnAction } from './voice.service';

/** rt324 — a caller who talks over a running answer is not talked over in return. */
describe('rt324 relay cut-in during a turn', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

  function harness() {
    const sent: Record<string, unknown>[] = [];
    const turns: string[] = [];
    const finishers: ((a: TurnAction) => void)[] = [];
    const deps: RelayDeps = {
      send: (m) => sent.push(m), close: () => undefined,
      setup: async () => ({ ok: true, lang: 'en-US', maxSilence: 2 }),
      turn: (_c, words, interim) => { turns.push(words); if (words === 'first') setTimeout(() => interim('We are open until six.'), 10); return new Promise((r) => finishers.push(r)); },
      silence: async () => ({ text: 'Sorry?', end: false, lang: 'en-US' }),
      interrupted: jest.fn(async () => undefined),
      filler: () => 'One moment.', log: () => undefined,
    };
    return { s: new RelaySession(deps), sent, turns, finishers, deps };
  }
  const msg = (s: RelaySession, m: object) => s.onMessage(JSON.stringify(m));

  it('the rest of the answer is not spoken; the caller\'s new words are answered, with what they heard noted', async () => {
    const { s, sent, turns, finishers, deps } = harness();
    await msg(s, { type: 'setup', callSid: 'CA1', accountSid: 'AC1', customParameters: {} });
    const run = msg(s, { type: 'prompt', voicePrompt: 'first', last: true });
    await flush(); jest.advanceTimersByTime(10);
    await msg(s, { type: 'interrupt', utteranceUntilInterrupt: 'We are open' });
    await msg(s, { type: 'prompt', voicePrompt: 'actually tomorrow', last: true });
    finishers[0]({ kind: 'say', text: 'We are open until six. Would you like to book today?', lang: 'en-US', lgFlag: null, spoken: 'We are open until six.' });
    await flush();
    expect(sent.map((m) => m.token)).not.toContain('Would you like to book today?');
    expect(turns).toEqual(['first', 'actually tomorrow']);
    expect(deps.interrupted).toHaveBeenCalledWith('CA1', 'We are open');
    finishers[1]({ kind: 'say', text: 'Tomorrow works.', lang: 'en-US', lgFlag: null });
    await run;
  });

  it('a noise with no words after it: the answer is said after a short wait', async () => {
    const { s, sent, finishers } = harness();
    await msg(s, { type: 'setup', callSid: 'CA1', accountSid: 'AC1', customParameters: {} });
    const run = msg(s, { type: 'prompt', voicePrompt: 'second', last: true });
    await flush();
    await msg(s, { type: 'interrupt', utteranceUntilInterrupt: '' });
    finishers[0]({ kind: 'say', text: 'Saturday at ten is open.', lang: 'en-US', lgFlag: null });
    await flush();
    expect(sent.map((m) => m.token)).not.toContain('Saturday at ten is open.');
    jest.advanceTimersByTime(RELAY_CUTIN_WAIT_MS);
    await run;
    expect(sent.at(-1)).toEqual({ type: 'text', token: 'Saturday at ten is open.', last: true, lang: 'en-US' });
  });
});

import { fallbackSummary } from './call-summary';
describe('rt325 — the plain call summary names every outcome', () => {
  const T = [{ role: 'user', content: 'hello?' }];
  it('a silent caller is a call back, not "hung up"', () => {
    expect(fallbackSummary('en', { outcome: 'no_action', fromNumber: '+1512', transcript: T })).toMatch(/Result: caller went silent[\s\S]*To do: call the customer back/);
  });
  it('a call being put through reads as such', () => {
    expect(fallbackSummary('vi', { outcome: 'transferring', fromNumber: '+1512', transcript: T })).toMatch(/Kết quả: đang chuyển máy/);
  });
});
