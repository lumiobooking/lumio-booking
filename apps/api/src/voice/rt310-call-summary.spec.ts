import { readFileSync } from 'fs';
import { join } from 'path';
import { VoiceService } from './voice.service';
import { cleanSummary, fallbackSummary, summaryLang, summaryPush, transcriptText, wantsSummary } from './call-summary';

/** rt310 — after every AI call the owner gets 3 lines: who/what, result, to do. */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const T = [{ role: 'user', content: 'Hi, this is Lisa, can I get a gel mani Friday 3pm?' }, { role: 'assistant', content: 'Booked Friday 3pm.' }];

describe('rt310 call summary', () => {
  it('only calls the AI really talked in; language follows the call', () => {
    expect(wantsSummary({ outcome: 'booked', transcript: T })).toBe(true);
    expect(wantsSummary({ outcome: 'forwarded', transcript: T })).toBe(false);
    expect(wantsSummary({ outcome: 'voicemail', transcript: T })).toBe(false);
    expect(wantsSummary({ outcome: 'info', transcript: [{ role: 'assistant', content: 'Hello?' }] })).toBe(false);
    expect(summaryLang('vi-VN', 'bilingual')).toBe('vi');
    expect(summaryLang(null, 'en-US')).toBe('en');
    expect(transcriptText(T)).toBe('Caller: Hi, this is Lisa, can I get a gel mani Friday 3pm?\nAI: Booked Friday 3pm.');
  });

  it("keeps only the model's 3 labelled lines, else falls back", () => {
    expect(cleanSummary('Khách: Lisa muốn sơn gel\nKết quả: đã đặt T6 15:00\nCần làm: Không', 'vi')).toBe('Khách: Lisa muốn sơn gel\nKết quả: đã đặt T6 15:00\nCần làm: Không');
    expect(cleanSummary('Sure! Here it is:\n- Caller: Lisa\n- Result: booked\n- To do: None', 'en')).toBe('Caller: Lisa\nResult: booked\nTo do: None');
    expect(cleanSummary('Lisa booked', 'en')).toBeNull();
    expect(fallbackSummary('vi', { outcome: 'handoff', fromNumber: '+1512', transcript: T })).toMatch(/Cần làm: gọi lại cho khách/);
    expect(summaryPush('vi', '+1512', 'Khách: a\nKết quả: b\nCần làm: gọi lại').title).toMatch(/❗/);
    expect(summaryPush('en', '+1512', 'Caller: a\nResult: b\nTo do: None').title).not.toMatch(/❗/);
  });

  function svc(calls: Row[], llmText: string | null) {
    const pushed: Row[] = [];
    const prisma: Row = {
      voiceCall: {
        findFirst: async ({ where }: Row) => calls.find((c) => c.id === where.id && c.tenantId === where.tenantId) ?? null,
        updateMany: async ({ where, data }: Row) => { const c = calls.filter((x) => x.id === where.id && x.tenantId === where.tenantId && x.summary == null); c.forEach((x) => Object.assign(x, data)); return { count: c.length }; },
      },
      voiceLine: { findUnique: async () => ({ language: 'en-US' }) },
      tenant: { findUnique: async () => ({ name: 'Lux Nails' }) },
      user: { findMany: async ({ where }: Row) => [{ id: `own-${where.tenantId}` }] },
    };
    const push = { sendToTenant: async (t: string, p: Row, o: Row) => { pushed.push({ t, p, o }); } };
    const s = new VoiceService(prisma as never, {} as never, {} as never, {} as never, undefined, undefined, undefined, undefined, push as never);
    const llm = async () => (llmText == null ? { ok: false } : { ok: true, reply: { content: [{ type: 'text', text: llmText }], usage: { input: 10, output: 5 } } });
    return { s, pushed, llm: llm as never };
  }

  it('writes it once, pushes to that salon\'s owners only, and another salon cannot trigger it', async () => {
    const calls: Row[] = [{ id: 'c1', tenantId: 'A', outcome: 'booked', fromNumber: '+1512', transcript: T, language: null, summary: null }];
    const { s, pushed, llm } = svc(calls, 'Caller: Lisa, gel mani\nResult: booked Fri 3pm\nTo do: None');
    expect(await s.summarizeCall('c1', 'B', llm)).toBeNull();
    expect(await s.summarizeCall('c1', 'A', llm)).toBe('Caller: Lisa, gel mani\nResult: booked Fri 3pm\nTo do: None');
    expect(await s.summarizeCall('c1', 'A', llm)).toBeNull();
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ t: 'A', o: { onlyUserIds: ['own-A'] }, p: { url: '/salon/voice' } });
  });

  it('the model down → the plain fallback still reaches the owner', async () => {
    const calls: Row[] = [{ id: 'c2', tenantId: 'A', outcome: 'handoff', fromNumber: '+1512', transcript: T, language: null, summary: null }];
    const { s, pushed, llm } = svc(calls, null);
    expect(await s.summarizeCall('c2', 'A', llm)).toMatch(/^Caller: \+1512 — "Hi, this is Lisa/);
    expect(pushed[0].p.title).toMatch(/❗/);
  });

  it('wired: the status webhook starts it; list and detail return it', () => {
    const src = readFileSync(join(__dirname, 'voice.service.ts'), 'utf8');
    expect(src).toMatch(/void this\.summarizeCall\(call\.id, call\.tenantId\)/);
    expect(src.match(/createdAt: true(, language: true, transcript: true)?, summary: true/g)?.length).toBe(2);
  });
});
