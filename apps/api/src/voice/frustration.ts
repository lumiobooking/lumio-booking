/**
 * rt313 — A CALLER WHO IS GETTING UPSET IS HANDED TO A PERSON EARLY.
 *
 * Big voice agents watch for the moment a caller stops being helped: swearing,
 * "this is ridiculous", "you're not listening", "I already told you", asking
 * for the manager, or the same request said three times. Then they stop
 * pushing and offer a human. Ours waited for the caller to say "transfer me".
 *
 * Pure scoring over the caller's own words (this turn + the turns before).
 * The service turns a hit into one extra line in the turn's prompt:
 * apologise once, and offer a team member now (transfer if the line can,
 * otherwise a call back).
 */
export interface FrustrationTurn { role: string; content: string }

const ANGRY: RegExp[] = [
  /\b(f+u+c+k+\w*|shit\w*|wtf|bullshit|idiot\w*|useless|ridiculous|unbelievable|annoying|frustrat\w*)\b/i,
  /\b(you('| a)?re not listening|not listening to me|i (already|just) (said|told you)|i told you (already|that)|how many times|stop (asking|repeating)|this is (a joke|ridiculous|stupid|crazy))\b/i,
  // rt320: "is the owner in today?" is a booking (at many salons the owner
  // does nails) and "are you a robot?" is a question — neither is anger.
  /\b((speak|talk) (to|with) (the |a |your )?(manager|supervisor|owner|real person|human|person|someone( real)?)|(get|give) me (the |a |your )?(manager|supervisor|owner|real person|human)|real person|human being|someone real)\b/i,
  /(?<!\p{L})(bực|bực mình|chán quá|điên|vô lý|không hiểu gì|nói hoài|nói rồi mà|tôi nói rồi|nói mấy lần|gặp chủ|gặp quản lý|người thật|máy móc quá|robot à|đồ ngu|mất thời gian)(?!\p{L})/iu,
];

const words = (s: string) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);

/** How alike two caller lines are (0–1, by shared words). */
function overlap(a: string, b: string): number {
  const A = new Set(words(a)); const B = new Set(words(b));
  if (A.size < 3 || B.size < 3) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n += 1;
  return n / Math.min(A.size, B.size);
}

/**
 * 'angry' — the caller's words this turn; 'looping' — the same request a
 * third time; null — fine.
 */
export function frustration(history: FrustrationTurn[], speech: string): 'angry' | 'looping' | null {
  const now = String(speech ?? '');
  if (ANGRY.some((re) => re.test(now))) return 'angry';
  const mine = history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')).slice(-4);
  const same = mine.filter((m) => overlap(m, now) >= 0.7).length;
  return same >= 2 ? 'looping' : null;
}

/** The one line added to this turn's prompt. */
export function frustrationRule(kind: 'angry' | 'looping', canTransfer: boolean): string {
  const why = kind === 'angry' ? 'The caller sounds UPSET or asked for a person.' : 'The caller has asked for the SAME thing three times — you are not getting them what they need.';
  const act = canTransfer
    ? 'Apologise once, briefly and sincerely, then OFFER to connect them to a team member right now; if they say yes (or already asked for a person), call transfer_to_human.'
    : 'Apologise once, briefly and sincerely, then offer a call back from a team member; if they accept, call request_callback with a one-line summary of what they need.';
  return `${why} ${act} Do not argue, do not repeat the same question again, keep it short.`;
}
