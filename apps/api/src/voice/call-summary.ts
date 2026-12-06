/**
 * rt310 — AFTER EVERY AI CALL, THE OWNER KNOWS WHAT HAPPENED.
 *
 * When the line goes down, the transcript becomes three short lines in the
 * salon's language:
 *   Khách / Caller  — who (name if given, number) and what they wanted
 *   Kết quả / Result — booked (when), answered, asked for a call back, hung up…
 *   Cần làm / To do  — what the desk should do now, or "Không" / "None"
 *
 * Written by the model from the transcript ONLY (no guessing); if the model is
 * unavailable a plain fallback is built from the outcome and the caller's last
 * words, so the owner is never left without a line. Saved on the call
 * (voice_calls.summary, once) and pushed to the owner's phone.
 *
 * Pure parts here; VoiceService does the I/O.
 */
export type SummaryLang = 'vi' | 'en';

export interface SummaryTurn { role: string; content: string; meta?: string }

/** Calls worth a summary: the AI spoke with someone who said something. */
export function wantsSummary(c: { outcome: string; transcript: unknown }): boolean {
  if (['forwarded', 'voicemail', 'spam', 'in_progress_forward'].includes(c.outcome)) return false;
  const turns = (Array.isArray(c.transcript) ? c.transcript : []) as SummaryTurn[];
  return turns.some((t) => t && t.role === 'user' && typeof t.content === 'string' && t.content.trim().length > 1 && t.meta !== 'voicemail');
}

export function summaryLang(callLanguage: string | null | undefined, lineLanguage: string | null | undefined): SummaryLang {
  const l = String(callLanguage || lineLanguage || '').toLowerCase();
  return l.startsWith('vi') || (l === 'bilingual' && !callLanguage) ? 'vi' : 'en';
}

/** The transcript as the model reads it (newest 30 turns, each capped). */
export function transcriptText(transcript: unknown): string {
  const turns = (Array.isArray(transcript) ? transcript : []) as SummaryTurn[];
  return turns
    .filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim())
    .slice(-30)
    .map((t) => `${t.role === 'user' ? 'Caller' : 'AI'}: ${String(t.content).replace(/\s+/g, ' ').trim().slice(0, 400)}`)
    .join('\n');
}

export function summaryPrompt(lang: SummaryLang, salon: string, outcome: string): string {
  const head = lang === 'vi'
    ? 'Bạn tóm tắt cuộc gọi giữa lễ tân AI và khách cho CHỦ TIỆM đọc trên điện thoại. Viết đúng 3 dòng tiếng Việt, mỗi dòng bắt đầu bằng nhãn:\nKhách: <tên nếu khách nói, và khách muốn gì>\nKết quả: <đã đặt lịch (dịch vụ, ngày giờ) / đã trả lời / hẹn gọi lại / khách gác máy / …>\nCần làm: <việc tiệm cần làm ngay, hoặc "Không">'
    : 'Summarise a call between an AI receptionist and a caller for the OWNER, read on a phone. Write exactly 3 lines in English, each starting with its label:\nCaller: <name if given, and what they wanted>\nResult: <booked (service, day/time) / answered / asked for a call back / hung up / …>\nTo do: <what the shop should do now, or "None">';
  return `${head}\nOnly what the transcript says — never invent names, times or prices. Each line under 120 characters. No greeting, no extra lines.\nSalon: ${salon}. System outcome: ${outcome}.`;
}

/** Keep the model's 3 labelled lines; anything else → null (use the fallback). */
export function cleanSummary(raw: string, lang: SummaryLang): string | null {
  const labels = lang === 'vi' ? ['Khách:', 'Kết quả:', 'Cần làm:'] : ['Caller:', 'Result:', 'To do:'];
  const lines = String(raw ?? '').split('\n').map((l) => l.replace(/^[-*•\s]+/, '').trim()).filter(Boolean);
  const out = labels.map((lb) => lines.find((l) => l.toLowerCase().startsWith(lb.toLowerCase())));
  if (out.some((l) => !l)) return null;
  return out.map((l) => l!.slice(0, 160)).join('\n');
}

const OUTCOME: Record<string, [string, string]> = {
  booked: ['đã đặt lịch', 'booked'],
  info: ['đã trả lời câu hỏi', 'answered questions'],
  handoff: ['cần người gọi lại', 'needs a call back'],
  transferred: ['đã chuyển máy cho nhân viên', 'transferred to staff'],
  transfer_missed: ['chuyển máy nhưng không ai nghe', 'transfer not answered'],
  error: ['lỗi giữa chừng', 'something went wrong'],
  // rt325: outcomes the plain fallback did not know read "caller hung up".
  transferring: ['đang chuyển máy cho nhân viên', 'being put through to staff'],
  no_action: ['khách im lặng, AI đã hẹn gọi lại', 'caller went silent, a call back was promised'],
};

/** When the model cannot: outcome + the caller's last words. */
export function fallbackSummary(lang: SummaryLang, c: { outcome: string; fromNumber: string | null; transcript: unknown }): string {
  const turns = (Array.isArray(c.transcript) ? c.transcript : []) as SummaryTurn[];
  const last = [...turns].reverse().find((t) => t.role === 'user' && typeof t.content === 'string' && t.content.trim());
  const said = last ? String(last.content).replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  const res = OUTCOME[c.outcome]?.[lang === 'vi' ? 0 : 1] ?? (lang === 'vi' ? 'khách gác máy' : 'caller hung up');
  const needCall = ['handoff', 'transfer_missed', 'error', 'no_action'].includes(c.outcome);
  return lang === 'vi'
    ? `Khách: ${c.fromNumber || 'số ẩn'}${said ? ` — "${said}"` : ''}\nKết quả: ${res}\nCần làm: ${needCall ? 'gọi lại cho khách' : 'Không'}`
    : `Caller: ${c.fromNumber || 'unknown number'}${said ? ` — "${said}"` : ''}\nResult: ${res}\nTo do: ${needCall ? 'call the customer back' : 'None'}`;
}

/** The push: title says who, body is the 3 lines. */
export function summaryPush(lang: SummaryLang, from: string | null, summary: string): { title: string; body: string } {
  const todo = summary.split('\n')[2] ?? '';
  const urgent = !/:\s*(Không|None)\.?$/i.test(todo);
  const who = from || (lang === 'vi' ? 'số ẩn' : 'unknown');
  return {
    title: lang === 'vi' ? `${urgent ? '📞❗' : '📞'} Cuộc gọi AI · ${who}` : `${urgent ? '📞❗' : '📞'} AI call · ${who}`,
    body: summary.slice(0, 300),
  };
}
