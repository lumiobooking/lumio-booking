/**
 * rt314 — THE HOTLINE CHECKS ITS OWN CALLS.
 *
 * The chat has a golden run; the phone had nothing that said "this call went
 * wrong". Each recent call is now read by plain rules (no model, no cost) for
 * the faults a caller actually suffers:
 *
 *   claimed   the AI said "you're booked / all set" but nothing was booked
 *   promise   the AI said "someone will call you back" but no call-back task exists
 *   repeat    the AI had to say "sorry, say that again?" 3+ times
 *   dropped   the caller hung up mid-way (the AI's last line was a question, nothing booked)
 *   slow      a turn took longer than 4 s
 *   error     the call ended on an error
 *
 * Shown on the AI page with a count per fault and the calls to listen to.
 */
import { claimsDone, promisesCallback } from './booking-guards';
import { cannedLines } from './voice-lang';

export type CallFault = 'claimed' | 'promise' | 'repeat' | 'dropped' | 'slow' | 'error';
export const CALL_FAULTS: CallFault[] = ['claimed', 'promise', 'repeat', 'dropped', 'slow', 'error'];
export const SLOW_TURN_MS = 4_000;

export interface QualityCall {
  id: string; outcome: string; appointmentId: string | null; transcript: unknown;
  /** From the AI session of this call, when there is one. */
  maxTurnMs?: number | null; endReason?: string | null;
  /** A call-back task exists for this call. */
  hasCallback?: boolean;
}

type T = { role?: string; content?: unknown };

const RETRY_LINES = ['en-US', 'vi-VN'].flatMap((l) => [cannedLines(l).slowRetry, cannedLines(l).didntCatch]);

export function callFaults(c: QualityCall): { fault: CallFault; line: string }[] {
  const turns = (Array.isArray(c.transcript) ? c.transcript : []) as T[];
  const ai = turns.filter((t) => t.role === 'assistant' && typeof t.content === 'string').map((t) => String(t.content));
  const booked = c.outcome === 'booked' || !!c.appointmentId;
  const out: { fault: CallFault; line: string }[] = [];
  const claim = ai.find((a) => claimsDone(a));
  if (claim && !booked) out.push({ fault: 'claimed', line: claim });
  const promise = ai.find((a) => promisesCallback(a));
  if (promise && !c.hasCallback) out.push({ fault: 'promise', line: promise });
  const retries = ai.filter((a) => RETRY_LINES.some((r) => a.includes(r)));
  if (retries.length >= 3) out.push({ fault: 'repeat', line: retries[0] });
  const last = turns[turns.length - 1];
  const users = turns.filter((t) => t.role === 'user').length;
  if (!booked && c.endReason === 'caller_hangup' && users >= 2 && last?.role === 'assistant' && /[?？]\s*$/.test(String(last.content ?? ''))) {
    out.push({ fault: 'dropped', line: String(last.content) });
  }
  if ((c.maxTurnMs ?? 0) > SLOW_TURN_MS) out.push({ fault: 'slow', line: `${Math.round((c.maxTurnMs ?? 0) / 100) / 10}s` });
  if (c.outcome === 'error' || ['error', 'deadline', 'tool_loop'].includes(String(c.endReason ?? ''))) out.push({ fault: 'error', line: String(c.endReason ?? c.outcome) });
  return out.map((f) => ({ ...f, line: f.line.slice(0, 200) }));
}

export const FAULT_LABEL: Record<CallFault, { vi: string; en: string }> = {
  claimed: { vi: 'Báo “đã đặt” nhưng chưa đặt', en: 'Said “booked” but nothing was booked' },
  promise: { vi: 'Hứa gọi lại nhưng không có việc gọi lại', en: 'Promised a call back, no task made' },
  repeat: { vi: 'Phải nhờ khách nói lại 3+ lần', en: 'Asked the caller to repeat 3+ times' },
  dropped: { vi: 'Khách gác máy giữa chừng', en: 'Caller hung up mid-way' },
  slow: { vi: 'Có lượt trả lời chậm hơn 4 giây', en: 'A reply took over 4 seconds' },
  error: { vi: 'Cuộc gọi kết thúc vì lỗi', en: 'Call ended on an error' },
};
