/**
 * rt320 — THE AI DOES NOT GO QUIET ON A QUESTION BY ITS OWN CHOICE.
 *
 * Platform report, 7 days (06/12/2026): at the busiest salon with the AI on,
 * 21 conversations ended with the AI choosing silence ([NO_REPLY]) on a
 * customer who had asked something or answered the AI's own question — and
 * 28 customers were left waiting for a person. Silence is right for "no
 * thanks", "bye", a thumbs-up, or where the OWNER wrote "do not reply" for
 * this situation. It is wrong on "how much is a fill?".
 *
 * So a [NO_REPLY] on a question gets one second look: the model is asked to
 * answer — unless one of the owner's instructions says not to reply. A second
 * [NO_REPLY] is respected (and the staff are told, as before). Pure.
 */
import { needsAnswer } from './agent-fallback';
import { isCloser } from './outbound-guard';

/** An owner's instruction that asks for no reply in some situation. */
const NO_REPLY_WORDS = /(?<!\p{L})(không|đừng|ko|k|chớ|khỏi)\s+(cần\s+)?(trả lời|rep|reply|nhắn lại|phản hồi)(?!\p{L})|(?<!\p{L})im lặng(?!\p{L})|\b(do not|don't|dont|never|no need to)\s+(reply|respond|answer)\b|\bno reply\b|\bstay silent\b|\bleave (it|them) (to|for) (the )?(staff|owner|team)\b/iu;

export function ownerAllowsSilence(instructionTexts: string[]): boolean {
  return instructionTexts.some((t) => NO_REPLY_WORDS.test(String(t ?? '')));
}

/** Should a [NO_REPLY] on this message be looked at again? */
export function silenceNeedsSecondLook(o: { customer: string; lastBot: string | null | undefined; ownerTexts: string[] }): boolean {
  const c = String(o.customer ?? '').trim();
  if (!c || isCloser(c)) return false;
  const asked = needsAnswer(c) || String(o.lastBot ?? '').includes('?');
  return asked && !ownerAllowsSilence(o.ownerTexts);
}

export const SILENCE_CHECK = 'SYSTEM CHECK (not the customer): you chose not to reply, but the customer\'s latest message asks something or answers your own question, and none of the owner\'s instructions says to leave this kind of message unanswered. Write the reply to the customer now. If you truly cannot help with it, say so in one short line and offer to have the team follow up.';
