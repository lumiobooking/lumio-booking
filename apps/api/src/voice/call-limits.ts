/**
 * rt315 — THE HOTLINE STOPS PAYING FOR ROBOTS AND ENDLESS CALLS.
 *
 * Every minute the AI is on the line is a minute the salon pays for. Two kinds
 * of call used to burn them:
 *
 *  - ROBOCALLS and recorded sales pitches ("this is an automated message…",
 *    "press 1 to…", "your Google listing…", "extended warranty…"). The AI
 *    answered them politely, sometimes for minutes. Now the first lines are
 *    checked; a recorded pitch is hung up on with a short line, logged as
 *    spam, and nobody is alerted or asked to call it back.
 *  - CALLS WITH NO END (a forgotten phone, a caller who keeps chatting): past
 *    MAX_CALL_MIN (15 min, VOICE_MAX_CALL_MIN to change) the AI wraps up
 *    politely, leaves the desk a call-back task, and hangs up.
 *
 * Pure checks; voice.service.ts acts on them.
 */
export const MAX_CALL_MIN_DEFAULT = 15;

export function maxCallMs(env: Record<string, string | undefined> = process.env): number {
  const n = Number(String(env.VOICE_MAX_CALL_MIN ?? '').trim());
  const min = Number.isFinite(n) && n >= 3 && n <= 60 ? n : MAX_CALL_MIN_DEFAULT;
  return min * 60_000;
}

const ROBO: RegExp[] = [
  // rt320: only the recording's own opening — a customer saying "I got an
  // automated message about my appointment", or asking "is this a robocall?",
  // is a customer, not a robot.
  /\b(this is an? (automated|recorded|pre-?recorded) (message|call)|you are receiving (an? )?(automated|recorded) (message|call))\b/i,
  /\bpress (1|one|2|two|9|nine)\b[^.]{0,40}\b(to (speak|talk|be removed|opt out|learn more|connect)|for (more|a representative|an agent))\b/i,
  /\b(your|the) (google|business) (listing|profile)\b[^.]{0,60}\b(verify|verified|suspend|removed|final notice|deactivat)/i,
  /\b(extended (auto |car |vehicle )?warranty|car'?s warranty|final notice|social security (number )?(has been|is) (suspended|compromised)|lower your (credit card )?interest rate|student loan forgiveness|you('ve| have) (been selected|won)|pre-?approved for a (business )?loan|merchant (services|cash advance)|credit card processing rates?)\b/i,
  /(?<!\p{L})(đây là cuộc gọi tự động|bấm phím (1|một) để|tài khoản của quý khách (đã )?bị khoá|quý khách đã trúng thưởng|chúc mừng quý khách đã trúng)(?!\p{L})/iu,
];

/** A recorded pitch / robocall, from the caller's words on the first two turns. */
export function looksLikeRobocall(speech: string, callerTurnsSoFar: number): boolean {
  if (callerTurnsSoFar > 1) return false;
  const t = String(speech ?? '');
  return t.length >= 15 && ROBO.some((re) => re.test(t));
}

export function robocallBye(lang: string): string {
  return lang === 'vi-VN' ? 'Dạ tiệm không nhận cuộc gọi quảng cáo. Chào anh chị.' : 'Sorry, we do not take sales or automated calls. Goodbye.';
}

export function tooLongBye(lang: string): string {
  return lang === 'vi-VN'
    ? 'Dạ cuộc gọi đã khá lâu, em xin phép dừng ở đây. Em đã nhắn nhân viên gọi lại cho anh chị sớm để giúp tiếp ạ. Cảm ơn anh chị, chào anh chị.'
    : "We've been on the line a while, so I'll let you go here. I've asked a team member to call you back shortly to finish up. Thank you, goodbye.";
}
