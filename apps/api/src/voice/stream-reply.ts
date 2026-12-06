/**
 * rt311 — THE HOTLINE STARTS TALKING WHILE IT IS STILL THINKING.
 *
 * Before: on the streaming engine (ConversationRelay) the caller heard nothing
 * until the model had written its WHOLE reply — 1–3 s of silence every turn.
 * Now the model's answer is read as it is written: each finished sentence is
 * handed to the phone at once, while the next one is still being generated.
 *
 * SAFETY FIRST. A sentence goes out early only if it passes the same cheap
 * checks the full reply would (it does not claim a booking that does not
 * exist, promise a call back, talk about a review note, or end the call), and
 * only on a turn where no owner instruction needs its slower judge. The first
 * sentence that fails stops the early speech; the rest is spoken at the end,
 * after every usual check, exactly as before. Off with VOICE_STREAM=0.
 *
 * Pure parsers here; voice.service.ts does the fetch.
 */
export interface StreamBlock { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }
export interface StreamResult { stop_reason?: string; content: StreamBlock[]; model?: string; usage: Record<string, number> }

export function streamingOn(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.VOICE_STREAM ?? '').trim() !== '0';
}

/**
 * Rebuilds the Messages API response from its server-sent events, and calls
 * `onText` with every text delta as it arrives.
 */
export class SseAssembler {
  private buf = '';
  private blocks: (StreamBlock & { json?: string })[] = [];
  readonly result: StreamResult = { content: [], usage: {} };

  constructor(private readonly onText?: (delta: string) => void) {}

  push(chunk: string): void {
    this.buf += chunk;
    let i: number;
    while ((i = this.buf.indexOf('\n\n')) >= 0) {
      const raw = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      const data = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (data) this.event(data);
    }
  }

  private event(data: string): void {
    let e: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { e = JSON.parse(data); } catch { return; }
    switch (e.type) {
      case 'message_start':
        this.result.model = e.message?.model;
        Object.assign(this.result.usage, e.message?.usage ?? {});
        break;
      case 'content_block_start':
        this.blocks[e.index] = { ...(e.content_block ?? { type: 'text' }), ...(e.content_block?.type === 'tool_use' ? { json: '' } : {}) };
        if (this.blocks[e.index].type === 'text') this.blocks[e.index].text = this.blocks[e.index].text ?? '';
        break;
      case 'content_block_delta': {
        const b = this.blocks[e.index];
        if (!b) break;
        if (e.delta?.type === 'text_delta') { b.text = (b.text ?? '') + String(e.delta.text ?? ''); this.onText?.(String(e.delta.text ?? '')); }
        else if (e.delta?.type === 'input_json_delta') b.json = (b.json ?? '') + String(e.delta.partial_json ?? '');
        break;
      }
      case 'message_delta':
        if (e.delta?.stop_reason) this.result.stop_reason = e.delta.stop_reason;
        Object.assign(this.result.usage, e.usage ?? {});
        break;
      case 'error':
        throw new Error(`stream error: ${String(e.error?.type ?? '')} ${String(e.error?.message ?? '').slice(0, 120)}`);
    }
  }

  /** The finished response, shaped like the non-streaming one. */
  done(): StreamResult {
    this.result.content = this.blocks.filter(Boolean).map((b) => {
      if (b.type !== 'tool_use') return { type: b.type, text: b.text };
      let input: Record<string, unknown> = {};
      try { input = b.json ? JSON.parse(b.json) : (b.input ?? {}); } catch { input = {}; }
      return { type: 'tool_use', id: b.id, name: b.name, input };
    });
    return this.result;
  }
}

/**
 * Cuts the streamed text into whole sentences. A sentence ends at . ! ? …
 * (or their full-width forms) followed by a space — so never inside a number
 * ("3.5", "$45.00") — and not before it has 12 characters.
 */
/** Words whose dot is part of the word (rt322). */
const ABBREV = /(?:^|[\s(])(?:a\.m|p\.m|mr|mrs|ms|dr|st|ave|blvd|rd|ste|no|vs|approx|e\.g|i\.e|etc|jr|sr)\.$/i;

export class SentenceCutter {
  private pending = '';
  push(delta: string): string[] {
    this.pending += delta;
    const out: string[] = [];
    const re = /[.!?…。！？](?=\s)/g;
    let m: RegExpExecArray | null;
    let from = 0;
    while ((m = re.exec(this.pending))) {
      const end = m.index + 1;
      // rt322: "9 a.m. on Saturday", "Dr. Lee", "St. Clair" — an abbreviation's
      // dot is not the end of a sentence; cutting there put a pause mid-sentence.
      if (ABBREV.test(this.pending.slice(Math.max(from, end - 8), end))) continue;
      const s = this.pending.slice(from, end).trim();
      if (s.length >= 12) { out.push(s); from = end; }
    }
    this.pending = this.pending.slice(from);
    return out;
  }
}

/** Remove what the caller already heard from the reply about to be spoken. */
export function unspoken(reply: string, spoken: string): string {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const r = norm(reply);
  const sp = norm(spoken);
  if (!sp || !r.startsWith(sp)) return reply;
  return r.slice(sp.length).trim();
}
