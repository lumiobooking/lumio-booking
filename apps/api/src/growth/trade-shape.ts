/**
 * rt535 — THE LAST PASS OVER THE REPORT, IN THE BUSINESS'S OWN TRADE.
 *
 * "Vườn Tùng Nhật Bản AKITA" is a bonsai garden. Its report spoke of "đặt
 * lịch", "lịch hẹn", "thợ", "tiệm làm đẹp" — a beauty salon's words for a
 * business that sells trees and is reached by a call, a Zalo message or a
 * visit. Two things happen here, after everything else is built:
 *
 *  - a business not measured by bookings (rt528 walk-in) loses the rows that
 *    only mean something with a booking page: "Dịch vụ trên trang đặt lịch",
 *    "Nguồn của lịch hẹn", the booking and deposit systems;
 *  - a garden or a shop (fam garden / shop) has every sentence said its way
 *    (trade-voice.placeWords): no booking words, its own place and people.
 *
 * Keys, links, ids and numbers are never touched — only text a person reads.
 */
import { NO_BOOKING_FAMS, type Fam } from './content-plan';
/** rt537: cafés and bakeries get their words too (the food route was written for a restaurant). */
const WORD_FAMS: Fam[] = [...NO_BOOKING_FAMS, 'cafe', 'bakery'];
import { placeWords, tradeWordPairs } from './trade-voice';

const BOOKING_ONLY_CHECKS = new Set(['services', 'source']);
const BOOKING_ONLY_SYSTEMS = new Set(['booking', 'deposit']);
/** fields that are machine values, never prose */
const SKIP_KEYS = new Set(['key', 'id', 'href', 'url', 'img', 'image', 'logo', 'src', 'link', 'slug', 'state', 'status', 'tone', 'mode', 'choice', 'kind', 'slot', 'date', 'day', 'month', 'start', 'at', 'tz', 'color', 'platform', 'see', 'work', 'icon']);

function words(fam: Fam, v: unknown, depth = 0): unknown {
  if (depth > 12) return v;
  if (typeof v === 'string') return /\s/.test(v) && !/^https?:\/\//.test(v) ? placeWords(fam, v) : v;
  if (Array.isArray(v)) return v.map((x) => words(fam, x, depth + 1));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SKIP_KEYS.has(k) && typeof x === 'string' ? x : words(fam, x, depth + 1);
    return out;
  }
  return v;
}

export function shapeForTrade<T extends Record<string, unknown>>(shape: { fam: Fam; walk: boolean }, view: T): T {
  let v: Record<string, unknown> = view;
  if (shape.walk) {
    v = { ...v };
    if (Array.isArray(v.checks)) v.checks = (v.checks as { key?: string }[]).filter((c) => !BOOKING_ONLY_CHECKS.has(String(c?.key)));
    if (Array.isArray(v.systems)) v.systems = (v.systems as { key?: string }[]).filter((c) => !BOOKING_ONLY_SYSTEMS.has(String(c?.key)));
  }
  if (WORD_FAMS.includes(shape.fam)) {
    v = words(shape.fam, v) as Record<string, unknown>;
    // the web report's own labels get the same words (added after the pass: patterns stay as written)
    v = { ...v, tradeWords: tradeWordPairs(shape.fam) };
  }
  return v as T;
}
