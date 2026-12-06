import { chat, imageUnreadable, onChatOutcome, retryDelayMs, retryWorthIt, type ChatResult } from './llm';
import { addOutcome, cleanDay, emptyDay, mergeDays, outcomes } from './ai-usage';

const ok = (text = 'hi'): ChatResult => ({ ok: true, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text }], provider: 'anthropic' } });
const fail = (kind: 'server' | 'rate-limit' | 'timeout' | 'other', status: number | null = 529): ChatResult => ({ ok: false, status, body: 'overloaded', kind, provider: 'anthropic', fellBack: false });
const req = { system: 's', messages: [{ role: 'user' as const, content: 'x' }], max_tokens: 10 };

describe('rt318b — a second try, and what happened, counted', () => {
  const heard: string[] = [];
  beforeEach(() => { heard.length = 0; onChatOutcome((k) => heard.push(k)); delete process.env.OPENAI_API_KEY; });
  afterAll(() => onChatOutcome(null));

  it('retries an overload once, after a short pause, and says it was saved', async () => {
    const calls: number[] = []; const slept: number[] = [];
    const seq = [fail('server'), ok('second time')];
    const out = await chat(req, { anthropic: async () => { calls.push(1); return seq.shift()!; }, sleep: async (ms) => { slept.push(ms); } });
    expect(out.ok && out.reply.content[0]).toEqual({ type: 'text', text: 'second time' });
    expect(out.ok && out.reply.firstFailure?.kind).toBe('server');
    expect(calls.length).toBe(2);
    expect(slept[0]).toBeGreaterThanOrEqual(600);
    expect(heard).toEqual(['fail:anthropic:server', 'saved:retry']);
  });

  it('does not retry a timeout or a bad request, nor when the caller said no', async () => {
    for (const [f, r] of [[fail('timeout', null), true], [fail('other', 400), true], [fail('server'), false]] as const) {
      let n = 0;
      await chat({ ...req, retry: r }, { anthropic: async () => { n += 1; return f; }, sleep: async () => undefined });
      expect(n).toBe(1);
    }
    expect(heard.filter((k) => k.startsWith('lost:'))).toEqual(['lost:timeout', 'lost:other', 'lost:server']);
  });

  it('after the retry fails too, the other provider answers when a key exists', async () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    const out = await chat(req, { anthropic: async () => fail('rate-limit', 429), openai: async () => ({ ok: true, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'oai' }], provider: 'openai' } }), sleep: async () => undefined });
    expect(out.ok && out.reply.provider).toBe('openai');
    expect(heard).toEqual(['fail:anthropic:rate-limit', 'fail:anthropic:rate-limit', 'saved:openai']);
  });

  it('pause is 600–1200 ms; only overload and rate limit are retried', () => {
    expect([retryDelayMs(() => 0), retryDelayMs(() => 1), retryDelayMs(() => 9)]).toEqual([600, 1200, 1200]);
    expect(['server', 'rate-limit', 'timeout', 'auth', 'credit', 'other'].map((k) => retryWorthIt(k as never))).toEqual([true, true, false, false, false, false]);
  });

  it('tells an unreadable photo from other bad requests', () => {
    expect(imageUnreadable(400, 'Could not fetch image from URL')).toBe(true);
    expect(imageUnreadable(400, 'messages: text content blocks must be non-empty')).toBe(false);
    expect(imageUnreadable(500, 'could not fetch image')).toBe(false);
  });

  it('outcomes survive storage, add up across instances, and read back as a summary', () => {
    const a = emptyDay('2026-12-06'); const b = emptyDay('2026-12-06');
    for (const k of ['fail:anthropic:server', 'fail:anthropic:server', 'saved:retry', 'lost:server']) addOutcome(a, k);
    for (const k of ['fail:anthropic:rate-limit', 'saved:openai', 'DROP TABLE x;']) addOutcome(b, k);
    const both = mergeDays([cleanDay(JSON.parse(JSON.stringify(a)), a.d), cleanDay(JSON.parse(JSON.stringify(b)), b.d)], a.d);
    expect(outcomes(both)).toEqual({
      failures: [{ kind: 'server', count: 2 }, { kind: 'rate-limit', count: 1 }],
      savedByRetry: 1, savedByOpenAi: 1, lost: [{ kind: 'server', count: 1 }], hardTurns: [],
    });
    expect(cleanDay({ k: { 'bad key!': 3, 'saved:retry': -1 } }, a.d).k).toBeUndefined();
  });
});
