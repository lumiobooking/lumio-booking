/**
 * rt621 — EVERY SHOP HAS ITS OWN HAND, AND NEVER WEARS THE SAME THING TWICE IN A ROW.
 *
 * The owner's rule (24/12/2026): pictures and videos must carry each shop's own
 * manner; a shop's feed must keep changing, not repeat one design; and one
 * design must not be put on every shop.
 *
 * Before this, two nail salons posting on the same day were offered the same
 * three looks (the choice turned on the trade and the day only), in the same
 * colour when neither had set a brand colour, in the same lettering.
 *
 * Three things, all worked out from the shop's own id — nothing is stored,
 * nothing is shared between shops, and a shop keeps its hand for good:
 *   1. a SIGNATURE: the lettering its headlines are set in, the paper its
 *      designs sit on, and — when it has no brand colour — a colour of its own
 *      from its trade's range;
 *   2. a WARDROBE: its own cut of its trade's looks, in its own order;
 *   3. FRESHNESS: the looks (and the video edit) it wore last are left out.
 * Pure.
 */
import type { ReelFormat } from './reel-formats';

export type Voice = 'recipe' | 'soft' | 'fine' | 'bold';
export type Paper = 'cream' | 'cool' | 'blush' | 'sand';
export interface ShopSig { voice: Voice; paper: Paper }
export const VOICES: readonly Voice[] = ['recipe', 'soft', 'fine', 'bold'];
export const PAPERS: readonly Paper[] = ['cream', 'cool', 'blush', 'sand'];
export const VOICE_VI: Record<Voice, string> = { recipe: 'chữ theo từng mẫu', soft: 'chữ có chân, mềm', fine: 'chữ có chân, thanh', bold: 'chữ đậm, khoẻ' };
export const PAPER_VI: Record<Paper, string> = { cream: 'nền kem', cool: 'nền trắng lạnh', blush: 'nền hồng phấn', sand: 'nền cát' };

/** A steady number from a shop's id (FNV-1a). `salt` gives independent draws from one id. */
export function shopSeed(tenantId: string, salt = ''): number {
  let h = 0x811c9dc5;
  for (const ch of `${tenantId}|${salt}`) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function shopSig(tenantId: string): ShopSig {
  return { voice: VOICES[shopSeed(tenantId, 'voice') % VOICES.length], paper: PAPERS[shopSeed(tenantId, 'paper') % PAPERS.length] };
}

/** Colours a trade can wear — each deep enough to carry cream lettering, none a neon. */
const ACCENTS: Record<string, string[]> = {
  BEAUTY: ['#B5485D', '#8A4F7D', '#C2603F', '#2F6B5E', '#5B3FD9', '#A63D5B', '#A8772A', '#3D5A80'],
  CALM: ['#5F7A61', '#8C6A4F', '#3E6B73', '#94743F', '#6B5B7B', '#4F6D8F'],
  FOOD: ['#C8372D', '#C96A22', '#2E6B3E', '#A87A0B', '#8B2E2E', '#1F5F8B'],
  CAFE: ['#7A4E2D', '#A65E2E', '#3F5E4A', '#9C5A1C', '#5A4A6B', '#2F5D62'],
  CLEAN: ['#1F6FB2', '#2A7F7A', '#3B5BA5', '#2E7D5B', '#5A5FB8', '#34657F'],
};
const GROUP: Record<string, string> = { NAIL: 'BEAUTY', LASH: 'BEAUTY', HAIR: 'BEAUTY', SPA: 'CALM', MASSAGE: 'CALM', RESTAURANT: 'FOOD', FAST_FOOD: 'FOOD', CAFE: 'CAFE' };

/** The colour of a shop that has not set one: its own, from its trade's range — not the one every shop of the trade had. */
export function shopAccent(tenantId: string, tradeKey: string | null | undefined): string {
  const list = ACCENTS[GROUP[String(tradeKey ?? '').toUpperCase()] ?? 'CLEAN'];
  return list[shopSeed(tenantId, 'accent') % list.length];
}

/**
 * The shop's own cut of its trade's looks, in its own order: about seven in
 * ten of them (never fewer than nine, or all when the trade has fewer), so two
 * shops of one trade neither wear the same set nor walk it in the same order.
 */
export function shopWardrobe<T>(tenantId: string, list: readonly T[]): T[] {
  const a = [...list]; let s = shopSeed(tenantId, 'wardrobe') || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
  for (let i = a.length - 1; i > 0; i -= 1) { const j = next() % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, Math.min(a.length, Math.max(9, Math.ceil(a.length * 0.7))));
}

/**
 * Three looks for this post: the wardrobe walked from `turn`, the ones the
 * shop wore most recently left out (as many as can be while three remain),
 * the three taken a third of what is left apart.
 */
export function freshLooks<T extends { key: string }>(wardrobe: readonly T[], turn: number, recent: readonly string[] = []): T[] {
  const n = wardrobe.length; if (n < 3) return [];
  const k = ((Math.floor(turn) % n) + n) % n;
  const walk = [...wardrobe.slice(k), ...wardrobe.slice(0, k)];
  const skip = new Set<string>();
  for (const key of recent) { if (walk.length - skip.size <= 3) break; if (walk.some((w) => w.key === key)) skip.add(key); }
  const left = walk.filter((w) => !skip.has(w.key)); const step = Math.max(1, Math.floor(left.length / 3));
  return [0, 1, 2].map((i) => left[(i * step) % left.length]);
}

/** The video edit for this reel: the trade's list walked from the shop's own start, never the edit of its last reel when there is another. */
export function freshReel(list: readonly ReelFormat[], tenantId: string, turn: number, last?: string | null): ReelFormat {
  const n = list.length; const k = (((shopSeed(tenantId, 'reel') + Math.floor(turn)) % n) + n) % n;
  return n > 1 && list[k] === last ? list[(k + 1) % n] : list[k];
}

/**
 * rt704 — EVERY OTHER REEL IS A BOARD. The four older edits all fill the screen with the footage and set words over
 * it; from one clip they look alike, and the CEO pressed "design again" many times and saw "the same template". The
 * board is the edit whose STRUCTURE is different (cards on paper) and it has twenty scenes to turn through. So a
 * shop's reels alternate: a board, then the next of the trade's full-screen edits, then a board with its next scenes…
 * Whatever comes is never the edit of the reel before (`last`). `list` holds the trade's edits with 'board' among
 * them; without 'board' it is walked as before. Pure.
 */
export function mixedReel(list: readonly ReelFormat[], tenantId: string, turn: number, recent?: readonly (string | null | undefined)[] | string | null): ReelFormat {
  const worn = (Array.isArray(recent) ? recent : [recent]).filter((r): r is string => typeof r === 'string'); const last = worn[0];
  const full = list.filter((f) => f !== 'board'); if (!list.includes('board') || !full.length) return freshReel(list, tenantId, turn, last);
  const k = shopSeed(tenantId, 'reel') + Math.max(0, Math.floor(turn));
  // the full-screen edit whose turn it is — stepping past the one this shop wore most recently, so two of them never repeat around a board
  const before = worn.find((r) => r !== 'board'); let other = full[Math.floor(k / 2) % full.length];
  if (other === before && full.length > 1) other = full[(Math.floor(k / 2) + 1) % full.length];
  if (last) return last === 'board' ? other : 'board';
  return k % 2 === 1 ? 'board' : other;
}

/** What a shop has worn lately, read off its own posts' designs (newest first): the look chosen for each, and each reel's edit. */
export function wornLately(specs: readonly unknown[]): { looks: string[]; reels: string[]; /** rt699: the turn of each board reel among them (see nextBoardTurn) */ boards: number[]; /** rt762: what each of its reels wore, its template (`tpl:…`) or its edit */ marks: string[] } {
  const marks: string[] = []; const looks: string[] = []; const reels: string[] = []; const boards: number[] = [];
  for (const raw of specs) {
    const s = raw as { kind?: unknown; reel?: unknown; chosen?: unknown; options?: unknown; boardTurn?: unknown } | null;
    if (!s || typeof s !== 'object') continue;
    if (s.kind === 'reel') { const m = markOfReel(raw); if (m) marks.push(m); if (typeof s.reel === 'string') reels.push(s.reel); if (s.reel === 'board' && Number.isInteger(s.boardTurn) && Number(s.boardTurn) >= 0) boards.push(Number(s.boardTurn)); continue; }
    const opts = Array.isArray(s.options) ? s.options as { recipe?: unknown }[] : [];
    const key = opts[Number.isInteger(s.chosen) ? Number(s.chosen) : 0]?.recipe;
    if (typeof key === 'string' && !looks.includes(key)) looks.push(key);
  }
  return { looks, reels, boards, marks };
}
/** rt762: a reel drawn in a template says so; one not drawn yet, what it was asked for; any other, its edit. */
function markOfReel(raw: unknown): string | null {
  const s = raw as { tpl?: unknown; reel?: unknown; cut?: unknown }; if (typeof s.cut === 'string' && s.cut.startsWith('tpl:')) return s.cut;
  if (typeof s.tpl === 'string' && (s.cut === undefined || s.cut === null)) return `tpl:${s.tpl}`; return typeof s.reel === 'string' ? s.reel : null;
}

/**
 * rt699 — A SHOP'S BOARD REELS WALK THROUGH ALL ITS SCENES. Each board reel carries a turn: one more than the highest
 * turn among the shop's recent board reels (0 for its first, or when none is recent). The drawer lays out the shop's
 * own order of its trade's twenty scenes four at a time from that turn, so the next board never repeats the last one's
 * scenes and every scene comes round before any comes back. Pure.
 */
export function nextBoardTurn(boards: readonly number[] | null | undefined): number {
  const seen = (boards ?? []).filter((n) => Number.isInteger(n) && n >= 0); return seen.length ? Math.max(...seen) + 1 : 0;
}
