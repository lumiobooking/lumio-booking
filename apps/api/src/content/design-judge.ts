/**
 * rt609 — THE SECOND LOOK. A post is drawn in three looks; somebody has to
 * say which one goes out. That was always a person. Here a vision model is
 * shown the three finished pictures ONCE and marks each the way a senior
 * designer would at a glance — is the work (the nails, the dish) clear of
 * type, can every line be read, does it sit well, does it suit the trade —
 * and the best one becomes the post's picture. The team can still pick
 * another; the model's choice is a default, never a lock.
 *
 * Cost is fixed by construction: one call per drawing (the verdict is kept on
 * the post, so it is never asked twice), and a ceiling per salon per day.
 * This file is the pure part: the question, and reading the answer.
 */
import { stripFlags } from './no-flags';

/** A salon's posts are looked at this many times a day at most; the rest keep the first look. */
export const JUDGES_PER_DAY = 10;
export const JUDGE_ACTION = 'content.design_judged';

export interface Verdict { pick: number; scores: number[]; bad: boolean[]; why: string; /** rt738: what the photo shows instead, when it is plainly not what the post is about */ off?: string }

export const JUDGE_SYSTEM = 'You are a senior social-media designer reviewing finished post designs for a small local business. Reply with ONE JSON object only.';

/** The question, for `n` pictures sent in order. Pure. */
/**
 * rt738: `about` is the post's own words and `day` the day it goes out, so the one look that already happens also says
 * whether the PHOTO belongs to the post (a snowman in February, a finished face on a post about hours). Pure.
 */
export function judgeQuestion(trade: string, n: number, about = '', day = ''): string {
  const words = String(about ?? '').replace(/\s+/g, ' ').trim().slice(0, 260);
  return `These are ${n} finished designs (numbered 0 to ${n - 1}, in the order sent) of the SAME social post for a ${trade}. `
    + 'Each uses the same words and photos in a different layout. Mark each one as it would look in a phone feed:\n'
    + '- "score" 1-10: the work in the photo (nails, lashes, the dish, the room) is clearly visible and is the hero; every line of type is easy to read against what is behind it; the layout is balanced and looks made by a professional; it suits this trade.\n'
    + '- "bad": true only for a real defect — type or a shape covers the main subject or a face, a line of type is hard to read, type is cut off or overlaps other type, or the photo is cropped so the subject is lost.\n'
    + 'Judge only what you see. Do not prefer a design for its position in the list.\n'
    + (words ? `The post${day ? `, which goes out on ${day},` : ''} says: "${words}"\n- "fit": false ONLY when the photo plainly belongs to another subject, another kind of business, or a holiday that is not this post's day; a general photo of the business is fine and is true. When false, "unfit" says in Vietnamese, at most 12 words, what the photo shows instead.\n` : '')
    + `Return JSON: {"designs":[{"score":n,"bad":true|false} × ${n}],"why":"one short sentence in Vietnamese (at most 18 words) saying why the best one is best — describe the design, never refer to it by its number"${words ? ',"fit":true|false,"unfit":""' : ''}}`;
}

/**
 * The best of the marked designs: the highest score among those without a
 * defect; when every one has a defect, simply the highest. A tie keeps the
 * earlier one (the look the day's rotation led with). Pure.
 */
export function pickBest(scores: number[], bad: boolean[]): number {
  const order = scores.map((s, i) => ({ s, i, b: !!bad[i] }));
  const pool = order.some((o) => !o.b) ? order.filter((o) => !o.b) : order;
  return pool.reduce((best, o) => (o.s > best.s ? o : best), pool[0]).i;
}

/** rt738: the line the staff read before approving a post whose photo does not belong to it. */
export const OFF_NOTE = 'CẦN XEM LẠI: hình chưa khớp chủ đề bài';
/** …set once at the head of the post's note; a later look that finds nothing wrong takes it away. Pure. */
export function withOffNote(note: unknown, off?: string | null): string {
  const rest = String(note ?? '').replace(new RegExp(`^${OFF_NOTE}[^\\n]*\\n?`), '');
  return off ? `${OFF_NOTE} (${off.replace(/[.\s]+$/, '')}). Nên đổi ảnh trước khi duyệt.\n${rest}` : rest;
}

/** Read the model's answer for `n` designs; anything malformed is no verdict (the first look stays). Pure. */
export function parseVerdict(text: unknown, n: number): Verdict | null {
  const m = /\{[\s\S]*\}/.exec(String(text ?? ''));
  if (!m || n < 2) return null;
  let o: { designs?: unknown; why?: unknown; fit?: unknown; unfit?: unknown };
  try { o = JSON.parse(m[0]); } catch { return null; }
  const list = Array.isArray(o?.designs) ? (o.designs as { score?: unknown; bad?: unknown }[]) : [];
  if (list.length !== n) return null;
  const scores = list.map((d) => Number(d?.score));
  if (scores.some((s) => !Number.isFinite(s) || s < 1 || s > 10)) return null;
  const bad = list.map((d) => d?.bad === true);
  // a design's number means nothing to the person reading (the picker shows names), so a reason that leans on it is reworded
  const why = stripFlags(String(o.why ?? '')).replace(/(thiết kế|mẫu|phương án|design)\s*(số\s*|thứ\s*|#\s*)?\d+/giu, 'Mẫu này').replace(/\s+/g, ' ').trim().slice(0, 140);
  return { pick: pickBest(scores, bad), scores: scores.map((s) => Math.round(s * 10) / 10), bad, why, ...(o.fit === false ? { off: stripFlags(String(o.unfit ?? '')).replace(/\s+/g, ' ').trim().slice(0, 90) || 'ảnh thuộc chủ đề khác' } : {}) };
}

/**
 * May this post be looked at? Only a finished drawing with two or more looks,
 * all drawn, not yet judged, not already chosen by a person, and not on its
 * way out. Pure.
 */
export function mayJudge(p: { status?: unknown; designState?: unknown; designSpec?: unknown }): string[] | null {
  const s = (p.designSpec && typeof p.designSpec === 'object' ? p.designSpec : {}) as { kind?: unknown; options?: unknown; rendered?: unknown; judge?: unknown; pickedBy?: unknown };
  if (p.designState !== 'done' || (p.status !== 'draft' && p.status !== 'scheduled')) return null;
  if (s.kind !== 'photo' || s.judge || s.pickedBy === 'team') return null;
  const n = Array.isArray(s.options) ? s.options.length : 0;
  const urls = Array.isArray(s.rendered) ? (s.rendered as unknown[]) : [];
  if (n < 2 || n > 4 || urls.length !== n || !urls.every((u) => typeof u === 'string' && /^https:\/\//.test(u))) return null;
  return urls as string[];
}
