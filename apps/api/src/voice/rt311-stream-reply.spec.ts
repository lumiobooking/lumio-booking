import { readFileSync } from 'fs';
import { join } from 'path';
import { SentenceCutter, SseAssembler, streamingOn, unspoken } from './stream-reply';

/** rt311 — the hotline reads the reply while it is still being written, sentence by sentence, safely. */
const ev = (o: unknown) => `event: x\ndata: ${JSON.stringify(o)}\n\n`;

describe('rt311 streaming replies on the hotline', () => {
  it('rebuilds text and tool calls from the event stream, passing text as it comes', () => {
    const seen: string[] = [];
    const a = new SseAssembler((d) => seen.push(d));
    const all = [
      ev({ type: 'message_start', message: { model: 'claude-haiku-5-5', usage: { input_tokens: 900, cache_read_input_tokens: 800 } } }),
      ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
      ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Sure, let me ' } }),
      ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'check Friday.' } }),
      ev({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu1', name: 'check_availability', input: {} } }),
      ev({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"date":"2026-' } }),
      ev({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '12-11"}' } }),
      ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 40 } }),
    ].join('');
    // Arrives in odd-sized pieces, as a network does.
    for (let i = 0; i < all.length; i += 37) a.push(all.slice(i, i + 37));
    const r = a.done();
    expect(seen.join('')).toBe('Sure, let me check Friday.');
    expect(r.stop_reason).toBe('tool_use');
    expect(r.content).toEqual([{ type: 'text', text: 'Sure, let me check Friday.' }, { type: 'tool_use', id: 'tu1', name: 'check_availability', input: { date: '2026-12-11' } }]);
    expect(r.usage).toMatchObject({ input_tokens: 900, cache_read_input_tokens: 800, output_tokens: 40 });
  });

  it('cuts whole sentences only — never inside a price, never a tiny fragment', () => {
    const c = new SentenceCutter();
    expect(c.push('Gel manicure is $45.')).toEqual([]);
    expect(c.push('00 and takes 45 minutes. Would ')).toEqual(['Gel manicure is $45.00 and takes 45 minutes.']);
    expect(c.push('Friday work? Ok. ')).toEqual(['Would Friday work?']);
    expect(c.push('Dạ được ạ, em kiểm tra nhé! ')).toEqual(['Ok. Dạ được ạ, em kiểm tra nhé!']);
  });

  it('what was already heard is not read again; a replaced reply is read whole', () => {
    expect(unspoken('Sure thing.  Would 3pm work?', 'Sure thing.')).toBe('Would 3pm work?');
    expect(unspoken('Sorry, I could not save that booking.', 'You are all set.')).toBe('Sorry, I could not save that booking.');
    expect(streamingOn({})).toBe(true);
    expect(streamingOn({ VOICE_STREAM: '0' })).toBe(false);
  });

  it('wired: only on the relay, never past a booking claim / call-back promise / review note, not on owner-instruction turns', () => {
    const s = readFileSync(join(__dirname, 'voice.service.ts'), 'utf8');
    expect(s).toMatch(/const canStream = !!onInterim && streamingOn\(\) && !\(owner\?\.matches\?\.length\);/);
    expect(s).toMatch(/\(!booked && claimsDone\(sentence\)\) \|\| promisesCallback\(sentence\) \|\| leaksCorrection\(sentence\)\) \{ earlyStopped = true; break; \}/);
    expect(s).toMatch(/\.\.\.\(sse \? \{ stream: true \} : \{\}\)/);
    const r = readFileSync(join(__dirname, 'relay.ts'), 'utf8');
    expect(r).toMatch(/const rest = a\.spoken \? unspoken\(a\.text, a\.spoken\) : a\.text;/);
  });
});
