/**
 * rt639 — A REEL TELLS ITS POST'S STORY ON THE SCREEN.
 *
 * Every reel carried the same three things: the headline, the shop's name and
 * the invitation. Between the hook and the end nothing was said, so a reel
 * about a pedicure's steps, a reel of three aftercare tips and a reel that
 * answers a customer's question all looked alike — footage with a title. An
 * editor puts a short line on the screen every couple of seconds: it is what
 * holds a muted viewer, and it is where the post's point is made.
 *
 * The day's subject decides WHICH story a reel tells (its steps, its tips, a
 * question and its answer, or the details being looked at); the same request
 * that writes the caption also writes the few lines (no extra call, no extra
 * cost). The lines are short, in the post's language, and never carry a
 * number, a price or a promise. A reel with no lines is cut as before. Pure.
 */
export type StoryKind = 'steps' | 'tips' | 'ask' | 'detail' | 'pov';
export const STORY_KINDS: readonly StoryKind[] = ['steps', 'tips', 'ask', 'detail', 'pov'];
export interface ReelStory { kind: StoryKind; lines: string[] }
export const STORY_NAMES_VI: Record<StoryKind, string> = { steps: 'Quy trình từng bước', tips: 'Mẹo / lý do theo số', ask: 'Hỏi rồi đáp', detail: 'Gọi tên chi tiết', pov: 'Góc nhìn của khách' };

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Which story a video day tells, from its subject, its brief and its pillar. null = not a video day. */
export function storyKind(e: { topic?: string | null; detail?: string | null; pillar?: string | null; format?: string | null }): StoryKind | null {
  if (!/video|reel|clip/i.test(String(e.format ?? ''))) return null;
  const t = plain(`${e.topic ?? ''} ${String(e.detail ?? '').slice(0, 300)}`);
  if (/hoi dap|giai dap|cau hoi|thac mac|\bfaq\b|q&a|question/.test(t)) return 'ask';
  if (/\bmeo\b|\btips?\b|ly do|reasons?|sai lam|mistakes?|luu y|cham soc tai nha|aftercare|kien thuc|nen biet/.test(t)) return 'tips';
  if (/quy trinh|process|cac buoc|tung buoc|\bsteps?\b|how we|hau truong|behind/.test(t) || e.pillar === 'behind') return 'steps';
  // rt641: a post about being there (the visit, the room, an hour to oneself) is told from the customer's side
  if (/trai nghiem|experience|\bpov\b|mot ngay|a day (at|in)|khong gian|thu gian|relax|self.?care|cham soc ban than|me time/.test(t)) return 'pov';
  return 'detail';
}

/** What the caption request also asks for, so the lines come with the caption. */
export function storyAsk(kind: StoryKind): string {
  const what = {
    steps: '3 or 4 lines naming the stages of this service in the order a customer goes through them, 1 to 3 words each. Only stages every shop of this trade does for this service; nothing the subject does not support.',
    tips: '3 lines, each one short tip or reason about this subject, 2 to 5 words each.',
    ask: '3 lines: first a question customers often ask about this subject (at most 7 words, ending with a question mark), then the answer in two lines of 2 to 5 words each.',
    detail: '3 lines of 2 to 4 words each, naming what the viewer is looking at or would feel (a detail, a texture, a moment). Describe; do not claim.',
    pov: '3 lines: the first starts with "POV:" and names the moment from the customer\'s side (at most 7 words after it), then two lines of 2 to 4 words each saying what they notice or feel there. Describe; do not claim.',
  }[kind];
  return `After the caption, on its own line write SCENES: and then, one per line, the words that appear on screen during the video — ${what} Same language as the caption. No numbers, no prices, no promises of a result, no emoji, no hashtags, no punctuation at the end except a question mark.`;
}

/** The reply, split into the caption and the on-screen lines (cleaned; fewer than two usable lines = none). */
export function splitScenes(text: string, kind: StoryKind | null): { body: string; lines: string[] } {
  const t = String(text ?? '').replace(/\r/g, '');
  const m = /\n\s*\**\s*SCENES\s*\**\s*:\s*\**\s*\n?([\s\S]*)$/i.exec(t);
  if (!m) return { body: t.trim(), lines: [] };
  const body = t.slice(0, m.index).trim();
  if (!kind) return { body, lines: [] };
  const lines = m[1].split('\n').map((l) => l.replace(/^[\s\-–—•*·]+|^\(?\d+[.)]\s*/g, '').replace(/[*_"“”]/g, '').trim().replace(/[.!,;:…]+$/, '').trim())
    .filter((l, i) => l.length >= 2 && l.length <= ((kind === 'ask' || kind === 'pov') && i === 0 ? 52 : 34) && !/[\d#@%$€£₫]|https?:|www\./i.test(l))
    .slice(0, 4);
  return { body, lines: lines.length >= 2 ? lines : [] };
}

/** A stored story, trusted only as far as its shape. */
export function cleanStory(raw: unknown): ReelStory | null {
  const r = raw as { kind?: unknown; lines?: unknown } | null;
  if (!r || typeof r !== 'object' || !(STORY_KINDS as readonly string[]).includes(String(r.kind)) || !Array.isArray(r.lines)) return null;
  const lines = r.lines.filter((l): l is string => typeof l === 'string' && l.trim().length >= 2 && l.length <= 52).map((l) => l.trim()).slice(0, 4);
  return lines.length >= 2 ? { kind: r.kind as StoryKind, lines } : null;
}
