import { readFileSync } from 'fs';
import { join } from 'path';
import { VoiceService } from './voice.service';
import { callFaults } from './call-quality';
import { cannedLines } from './voice-lang';

/** rt314 — the hotline reads its own recent calls for faults. */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const u = (content: string) => ({ role: 'user', content });
const a = (content: string) => ({ role: 'assistant', content });

describe('rt314 call faults', () => {
  it('said booked, nothing booked', () => {
    const f = callFaults({ id: 'c', outcome: 'info', appointmentId: null, transcript: [u('Friday 3pm'), a("You're all set for Friday at 3pm!")] });
    expect(f.map((x) => x.fault)).toContain('claimed');
    expect(callFaults({ id: 'c', outcome: 'booked', appointmentId: 'ap1', transcript: [u('Friday 3pm'), a("You're all set for Friday at 3pm!")] }).map((x) => x.fault)).not.toContain('claimed');
  });

  it('promised a call back without a task; three "say that again"; hung up on a question; slow; error', () => {
    const retry = cannedLines('en-US').slowRetry;
    const f = callFaults({
      id: 'c', outcome: 'info', appointmentId: null, maxTurnMs: 5200, endReason: 'caller_hangup', hasCallback: false,
      transcript: [u('hi'), a(retry), u('hi'), a(retry), u('price?'), a(retry), u('ok'), a('A team member will call you back shortly. What day works for you?')],
    }).map((x) => x.fault);
    expect(f).toEqual(expect.arrayContaining(['promise', 'repeat', 'dropped', 'slow']));
    expect(callFaults({ id: 'c', outcome: 'error', appointmentId: null, transcript: [u('hi')] }).map((x) => x.fault)).toEqual(['error']);
    expect(callFaults({ id: 'c', outcome: 'info', appointmentId: null, hasCallback: true, transcript: [u('x'), a('A team member will call you back shortly.')] })).toEqual([]);
  });

  it("counts only this salon's calls", async () => {
    const calls: Row[] = [
      { id: 'c1', tenantId: 'A', callSid: 'CA1', fromNumber: '+1', outcome: 'info', appointmentId: null, transcript: [u('x'), a("You're all set for Friday at 3pm!")], createdAt: new Date() },
      { id: 'c2', tenantId: 'B', callSid: 'CA2', fromNumber: '+2', outcome: 'info', appointmentId: null, transcript: [u('x'), a("You're all set for Friday at 3pm!")], createdAt: new Date() },
    ];
    const prisma: Row = {
      voiceCall: { findMany: async ({ where }: Row) => calls.filter((c) => c.tenantId === where.tenantId) },
      aiSession: { findMany: async ({ where }: Row) => (where.tenantId === 'A' ? [{ id: 's1', externalId: 'CA1', maxTurnMs: 1000, endReason: 'goodbye' }] : []) },
      aiCallbackTask: { findMany: async () => [] },
    };
    const s = new VoiceService(prisma as never, {} as never, {} as never, {} as never);
    const r = await s.quality({ userId: 'u', tenantId: 'A', role: 'SALON_ADMIN' } as never, 7);
    expect(r).toMatchObject({ checked: 1, withFaults: 1, counts: { claimed: 1 } });
    expect(r.examples.map((x) => x.callId)).toEqual(['c1']);
  });

  it('wired: endpoint and the AI page box', () => {
    expect(readFileSync(join(__dirname, 'voice.controller.ts'), 'utf8')).toMatch(/@Get\('quality'\)/);
    expect(readFileSync(join(__dirname, '..', '..', '..', 'web', 'src', 'app', 'salon', 'ai', 'page.tsx'), 'utf8')).toMatch(/<VoiceQualityBox token=\{token\} vi=\{vi\} \/>/);
  });
});
