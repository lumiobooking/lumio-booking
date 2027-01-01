/**
 * rt618 — which way of EDITING a reel each trade wears (the editing itself is
 * in web lib/reel-format). Beauty opens on a hook and ends on the reveal;
 * food cuts fast on the beat; a spa is slow and editorial; a clinic or a
 * service explains cleanly. Each trade has more than one, turned from reel to
 * reel so a feed is not one edit repeated. The keys must match the web's
 * formats — a web test reads this list.
 */
import { freshReel, mixedReel } from './shop-signature';
import { videoTemplateName } from './reel-topics';

export type ReelFormat = 'reveal' | 'beats' | 'editorial' | 'explain' | 'board';
export const REEL_FORMATS: readonly ReelFormat[] = ['reveal', 'beats', 'editorial', 'explain', 'board'];

export const REELS_BY_TRADE: Record<string, ReelFormat[]> = {
  // rt638: no trade has fewer than three edits (two meant "design again" came straight back to the first); the ones that
  // suit the trade best still come first
  // rt696: every trade also lays a reel out by hand on paper (the board — web lib/reel-board), second in its turn
  NAIL: ['reveal', 'board', 'editorial', 'beats', 'explain'], LASH: ['reveal', 'board', 'editorial', 'beats'], HAIR: ['reveal', 'board', 'beats', 'editorial', 'explain'],
  SPA: ['editorial', 'board', 'reveal', 'beats'], MASSAGE: ['editorial', 'board', 'reveal', 'explain'],
  RESTAURANT: ['beats', 'board', 'reveal', 'editorial'], FAST_FOOD: ['beats', 'board', 'reveal', 'explain'], CAFE: ['beats', 'board', 'editorial', 'reveal'],
  DENTAL: ['explain', 'board', 'editorial', 'reveal'], REAL_ESTATE: ['editorial', 'board', 'explain', 'reveal'], SERVICE: ['explain', 'board', 'reveal', 'editorial'],
};

export const REEL_NAMES_VI: Record<ReelFormat, string> = { reveal: 'Hook rồi lộ thành phẩm', beats: 'Cắt nhanh theo nhịp', editorial: 'Chậm, sang, kiểu tạp chí', explain: 'Giải thích gọn', board: 'Bảng dán ảnh làm tay' };

/**
 * rt619: what to tell the person looking at a reel about how it was cut — so
 * "did the new edit run?" has an answer on the screen. `wanted` is the format
 * the design asked for, `cut` what the page that drew it reports. Pure.
 */
export function reelCutNote(wanted: unknown, cut: unknown, redo?: unknown, /** rt762: the template asked for, by key */ tpl?: unknown): { name: string; ok: boolean } | null {
  const isF = (v: unknown): v is ReelFormat => (REEL_FORMATS as readonly string[]).includes(String(v));
  // rt704: how many times it has been designed again is said too — so "did my press do anything?" has an answer on the screen
  const times = Number.isInteger(redo) && Number(redo) > 0 ? ` · đã thiết kế lại ${Number(redo)} lần` : '';
  // rt762: drawn in a template made for its subject or its day
  const own = typeof cut === 'string' && cut.startsWith('tpl:') ? videoTemplateName(cut.slice(4)) : null; if (own) return { name: `Mẫu ${own}${times}`, ok: true };
  const asked = videoTemplateName(tpl); if (asked && isF(cut)) return { name: `${REEL_NAMES_VI[cut]}${times}. Máy đã chọn mẫu "${asked}" nhưng trang này dựng kiểu cũ: tải lại trang (Ctrl+F5) rồi nhấn "Thiết kế lại toàn bộ"`, ok: false };
  // rt704: a page that drew ANOTHER edit than the one asked for is a page running older code (it does not know the edit asked for)
  if (isF(cut) && isF(wanted) && cut !== wanted) return { name: `${REEL_NAMES_VI[cut]}${times}. Máy đã chọn kiểu "${REEL_NAMES_VI[wanted]}" nhưng trang này dựng kiểu cũ: tải lại trang (Ctrl+F5) rồi nhấn "Thiết kế lại toàn bộ"`, ok: false };
  if (isF(cut)) return { name: `${REEL_NAMES_VI[cut]}${times}`, ok: true };
  if (!isF(wanted) || cut === undefined || cut === null) return null; // an older reel, or one drawn before the cut was recorded: nothing is claimed
  if (cut === 'spoken') return { name: 'Dựng theo lời nói, có phụ đề (clip có người nói nên không cắt theo kiểu mới)', ok: true };
  return { name: `Cách dựng cũ. Video này được dựng bằng trang chưa tải bản mới: tải lại trang (Ctrl+F5) rồi nhấn "Thiết kế lại" để dựng kiểu "${REEL_NAMES_VI[wanted]}"`, ok: false };
}

/**
 * rt638: the seed a reel is cut from — its shop and its turn (the day, plus each "design again"). The same reel always
 * gets the same seed (the drawers must agree); another shop, another day or another press of "design again" gets
 * another, and so another cut within the same format. Always positive. Pure.
 */
export function reelSeed(tenantId: string | null | undefined, turn: number): number {
  let h = 0; for (const c of String(tenantId ?? '')) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return 1 + h + Math.max(0, Math.floor(turn)) * 101;
}

/**
 * rt693 — what a trade's reel is MADE OF (the web's lib/reel-dress draws it): the same materials as its photo posts,
 * so a shop's pictures and videos read as one hand. The format says how the reel is cut; the dress is the paper it is
 * cut from. The keys must match the web's dresses — a web test reads this list.
 */
export type ReelDress = 'craft' | 'dish' | 'calm' | 'steps' | 'print';
export const REEL_DRESSES: readonly ReelDress[] = ['craft', 'dish', 'calm', 'steps', 'print'];
export const DRESS_BY_TRADE: Record<string, ReelDress> = {
  NAIL: 'craft', LASH: 'craft', HAIR: 'craft', SPA: 'calm', MASSAGE: 'calm',
  RESTAURANT: 'dish', FAST_FOOD: 'dish', CAFE: 'print',
  DENTAL: 'steps', REAL_ESTATE: 'steps', SERVICE: 'steps',
};
/** The dress of this trade's reels; a trade we do not know dresses as a service does. Pure. */
export function reelDressFor(tradeKey: string | null | undefined): ReelDress { return DRESS_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? 'steps'; }

/** The format of this trade's `index`-th reel; a trade we do not know edits as a service does. Pure. */
/** rt697 → rt703: how many clips or photos a board needs. One is enough now: a board from one or two files lays only its one- and two-window scenes (web lib/reel-board), so no card repeats a picture. */
export const BOARD_MIN = 1;
export function reelFormatFor(tradeKey: string | null | undefined, index = 0, shop?: { id: string; reels?: readonly string[] } | null, sources?: number): ReelFormat {
  const all = REELS_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? REELS_BY_TRADE.SERVICE;
  // (a post with no file at all is never laid out as a board)
  const list = sources !== undefined && sources < BOARD_MIN ? all.filter((f) => f !== 'board') : all;
  // rt621: each shop starts its trade's edits at its own place and does not repeat the edit of its last reel
  // rt704: with the board among them, a shop's reels alternate board / full-screen edit (see mixedReel)
  if (shop?.id) return list.includes('board') ? mixedReel(list, shop.id, index, shop.reels ?? []) : freshReel(list, shop.id, index, shop.reels?.[0]);
  return list[((Math.floor(index) % list.length) + list.length) % list.length];
}

/**
 * rt701: the edit a reel wore until now, read off its design — what was really drawn (`cut`) when the page that drew
 * it said so, else what was asked for. Null for a design that is not a reel or names no known edit. Pure.
 */
export function woreEdit(spec: unknown): ReelFormat | null {
  const s = spec as { kind?: unknown; reel?: unknown; cut?: unknown } | null; if (!s || typeof s !== 'object' || s.kind !== 'reel') return null;
  const is = (v: unknown): v is ReelFormat => (REEL_FORMATS as readonly string[]).includes(String(v));
  return is(s.cut) ? s.cut : is(s.reel) ? s.reel : null;
}
