/**
 * rt618 — which way of EDITING a reel each trade wears (the editing itself is
 * in web lib/reel-format). Beauty opens on a hook and ends on the reveal;
 * food cuts fast on the beat; a spa is slow and editorial; a clinic or a
 * service explains cleanly. Each trade has more than one, turned from reel to
 * reel so a feed is not one edit repeated. The keys must match the web's
 * formats — a web test reads this list.
 */
import { freshReel } from './shop-signature';

export type ReelFormat = 'reveal' | 'beats' | 'editorial' | 'explain';
export const REEL_FORMATS: readonly ReelFormat[] = ['reveal', 'beats', 'editorial', 'explain'];

export const REELS_BY_TRADE: Record<string, ReelFormat[]> = {
  NAIL: ['reveal', 'editorial', 'beats'], LASH: ['reveal', 'editorial'], HAIR: ['reveal', 'beats', 'editorial'],
  SPA: ['editorial', 'reveal'], MASSAGE: ['editorial', 'reveal'],
  RESTAURANT: ['beats', 'reveal', 'editorial'], FAST_FOOD: ['beats', 'reveal'], CAFE: ['beats', 'editorial', 'reveal'],
  DENTAL: ['explain', 'editorial'], REAL_ESTATE: ['editorial', 'explain'], SERVICE: ['explain', 'reveal'],
};

export const REEL_NAMES_VI: Record<ReelFormat, string> = { reveal: 'Hook rồi lộ thành phẩm', beats: 'Cắt nhanh theo nhịp', editorial: 'Chậm, sang, kiểu tạp chí', explain: 'Giải thích gọn' };

/**
 * rt619: what to tell the person looking at a reel about how it was cut — so
 * "did the new edit run?" has an answer on the screen. `wanted` is the format
 * the design asked for, `cut` what the page that drew it reports. Pure.
 */
export function reelCutNote(wanted: unknown, cut: unknown): { name: string; ok: boolean } | null {
  const isF = (v: unknown): v is ReelFormat => (REEL_FORMATS as readonly string[]).includes(String(v));
  if (isF(cut)) return { name: REEL_NAMES_VI[cut], ok: true };
  if (!isF(wanted) || cut === undefined || cut === null) return null; // an older reel, or one drawn before the cut was recorded: nothing is claimed
  if (cut === 'spoken') return { name: 'Dựng theo lời nói, có phụ đề (clip có người nói nên không cắt theo kiểu mới)', ok: true };
  return { name: `Cách dựng cũ. Video này được dựng bằng trang chưa tải bản mới: tải lại trang (Ctrl+F5) rồi nhấn "Thiết kế lại" để dựng kiểu "${REEL_NAMES_VI[wanted]}"`, ok: false };
}

/** The format of this trade's `index`-th reel; a trade we do not know edits as a service does. Pure. */
export function reelFormatFor(tradeKey: string | null | undefined, index = 0, shop?: { id: string; reels?: readonly string[] } | null): ReelFormat {
  const list = REELS_BY_TRADE[String(tradeKey ?? '').toUpperCase()] ?? REELS_BY_TRADE.SERVICE;
  // rt621: each shop starts its trade's edits at its own place and does not repeat the edit of its last reel
  if (shop?.id) return freshReel(list, shop.id, index, shop.reels?.[0]);
  return list[((Math.floor(index) % list.length) + list.length) % list.length];
}
