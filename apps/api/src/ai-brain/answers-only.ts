/**
 * "CHỈ GỬI CÂU TRẢ LỜI ĐÃ LƯU" — the chat bot without a writer.
 *
 * Some owners want no AI words at all: the bot may send ONE of the answers
 * they saved, exactly as saved, or nothing. Amy's Lash and Brows (Dec 2026)
 * had the rule at top priority and the bot still:
 *   1. stitched two saved answers into one (eyeliner: price + "does it hurt"),
 *   2. sent another service's answer (SMP asked, plasma sent),
 *   3. wrote its own reply to a question with no saved answer ("có làm môi
 *      không" → a price list).
 * A rule in a prompt is a request to a writer. This file removes the writer:
 * the reply is picked by code from the saved answers, and the text sent is the
 * stored text, byte for byte.
 *
 * Picking is stricter than the prompt matcher (instructions.ts matchScore):
 *   - A saved answer only counts when the message names what is DISTINCTIVE
 *     about it — a word in its example questions that the salon's other
 *     answers do not use ("smp", "plasma", "eyeliner"). Words every answer
 *     shares ("giá", "bao nhiêu", "how much") never pick an answer alone.
 *     That is what sent plasma for SMP.
 *   - Vietnamese accents count when both sides typed them: "đầu" (head, as in
 *     da đầu) is not "đau" (hurt), though both are "dau" without accents.
 *   - ONE answer is sent. When two saved answers fit equally, nothing is sent
 *     and a person answers — a guess between two of the owner's answers is
 *     exactly the mistake the owner asked to be rid of.
 *   - No match → silence. Never a reply of the bot's own.
 *
 * Pure. The list is ONE salon's (the caller reads it by tenantId).
 */
import { normalize, onChannel, tokens, type Instruction, type InstructionChannel } from './instructions';

export const PICK_MIN = 0.6;
/** The best answer must beat the next by this much, or the choice is a guess. */
export const PICK_MARGIN = 0.2;

/** Words a question about anything uses — never what makes an answer THIS answer. */
const GENERIC = new Set([
  'gia', 'bao', 'nhieu', 'tien', 'phi', 'chi', 'price', 'prices', 'cost', 'costs', 'much', 'many', 'long', 'last', 'lasts', 'take', 'takes',
  'lam', 'dich', 'vu', 'service', 'services', 'book', 'booking', 'dat', 'lich', 'hen', 'appointment', 'open', 'time', 'gio', 'ngay',
  'hurt', 'pain', 'painful', 'dau', 'giu', 'duoc', 'lau', 'bao', 'want', 'need', 'muon', 'can', 'xin', 'hoi', 'thong', 'tin', 'info',
]);

/** Accent marks kept, case folded — to tell "đầu" from "đau" when both were typed with accents. */
function accented(word: string): string {
  return word.normalize('NFC').toLowerCase();
}
const hasMarks = (w: string) => w.normalize('NFD') !== w.normalize('NFD').replace(/[̀-ͯ]/g, '') || /đ/i.test(w);

/** The words of a text, each with its accented form beside the plain one. */
function words(text: string): { plain: string; raw: string }[] {
  const raws = String(text ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out: { plain: string; raw: string }[] = [];
  for (const r of raws) {
    const plain = normalize(r);
    if (plain.length < 2) continue;
    out.push({ plain, raw: accented(r) });
  }
  return out;
}

/** Same word: plain forms agree (give or take a short ending) and, when both carry accents, the accents agree too. */
function sameWord(a: { plain: string; raw: string }, b: { plain: string; raw: string }): boolean {
  const plainSame = a.plain === b.plain || (a.plain.length >= 4 && b.plain.length >= 4 && (() => {
    const [s, l] = a.plain.length <= b.plain.length ? [a.plain, b.plain] : [b.plain, a.plain];
    return l.startsWith(s) && l.length - s.length <= 3;
  })());
  if (!plainSame) return false;
  if (hasMarks(a.raw) && hasMarks(b.raw) && a.plain === b.plain) return a.raw === b.raw;
  return true;
}

export type Pick =
  | { kind: 'send'; ins: Instruction; text: string; score: number }
  | { kind: 'silent'; reason: 'no-answers' | 'no-match' | 'ambiguous'; candidates: string[] };

/**
 * The one saved answer to send for this message, or why nothing is sent.
 * Every saved answer counts (word-for-word or not): in this mode its stored
 * text IS the reply.
 */
export function pickSavedAnswer(list: Instruction[], message: string, channel: InstructionChannel): Pick {
  const answers = list.filter((i) => i.kind === 'answer' && i.on && onChannel(i, channel) && i.triggers.length && i.text.trim());
  if (!answers.length) return { kind: 'silent', reason: 'no-answers', candidates: [] };

  // How many answers use each word in their example questions.
  const df = new Map<string, number>();
  for (const a of answers) {
    const seen = new Set(a.triggers.flatMap((t) => tokens(t)));
    for (const w of seen) df.set(w, (df.get(w) ?? 0) + 1);
  }
  const distinctiveLimit = Math.max(1, Math.floor(answers.length * 0.25));

  const msg = words(message);
  const msgPlain = normalize(message);
  const scored: { ins: Instruction; score: number }[] = [];
  for (const a of answers) {
    let best = 0;
    for (const t of a.triggers) {
      const tw = words(t).filter((w) => tokens(w.plain).length);
      if (!tw.length) continue;
      const key = tw.filter((w) => !GENERIC.has(w.plain) && (df.get(w.plain) ?? 0) <= distinctiveLimit);
      // The message must name what makes this answer this answer.
      if (key.length && !key.some((k) => msg.some((m) => sameWord(k, m)))) continue;
      if (!key.length) {
        // An example made only of common words counts only when the message says it whole.
        const whole = normalize(t);
        if (!(whole.length >= 6 && msgPlain.includes(whole))) continue;
        best = Math.max(best, 1);
        continue;
      }
      const hit = tw.filter((w) => msg.some((m) => sameWord(w, m))).length;
      const s = hit / tw.length;
      // A single distinctive word the customer typed is enough for a one-word example ("smp").
      best = Math.max(best, tw.length === 1 ? 1 : s);
    }
    if (best >= PICK_MIN) scored.push({ ins: a, score: best });
  }
  if (!scored.length) return { kind: 'silent', reason: 'no-match', candidates: [] };
  scored.sort((x, y) => y.score - x.score);
  const [top, next] = scored;
  if (next && top.score - next.score < PICK_MARGIN) {
    return { kind: 'silent', reason: 'ambiguous', candidates: scored.slice(0, 3).map((s) => s.ins.id) };
  }
  return { kind: 'send', ins: top.ins, text: top.ins.text, score: top.score };
}
