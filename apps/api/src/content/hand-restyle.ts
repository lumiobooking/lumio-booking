/**
 * rt743 — DRAFTS ALREADY WAITING ARE DRAWN AGAIN IN THE HAND-MADE SHEETS.
 *
 * A post is designed once, up to two weeks ahead, so a better set of sheets would only be seen two weeks later. The CEO
 * (30/12/2026): "các mẫu thủ công vừa làm bạn nhớ áp dụng vào hệ thống để edit cho các dự án". So the machine goes back
 * to its own waiting drafts, a few at a time, nearest first — and only to those nobody has laid a hand on:
 *   - still a draft (nothing on the calendar, nothing a shop has approved), at least two days off;
 *   - drawn by the machine from a photo, in one of the older looks; its picture is still the one the machine put there;
 *   - no look picked, corrected or asked for by a person, no designer's template, no agreed promotion.
 * rt766: and, once more, those whose finished picture wears a look the machine no longer chooses (QUIET), or shows one photo twice.
 * Once each. The words, the photos and the day stay; the old picture stays on the post until the new one is drawn.
 */
import { isHand } from './design-topics';
import { autoLook } from './design-recipes';
import { woreMark } from './reel-topics';

export const RESTYLE_A_PASS = 3;
/** the whole platform, a day: each costs three drawings and one look by the picking model */
export const RESTYLE_A_DAY = 120;
/** one shop, a day: the picking model looks at ten posts a shop a day, and new drafts need their share */
export const RESTYLE_SHOP_DAY = 4;
export const RESTYLE_MIN_HOURS = 48;
export const RESTYLE_MAX_DAYS = 16;
export const RESTYLE_ACTION = 'content.plan_restyled';

/** Nobody has it in hand: a plain draft, two days off or more, not with the shop and not with a designer. */
function stillWaiting(r: { status?: unknown; stage?: unknown; designState?: unknown; scheduledAt?: unknown; approvedAt?: unknown; reviewRequestedAt?: unknown; designerName?: unknown }, now: Date): boolean {
  if (r.status !== 'draft' || r.designState !== 'done' || r.approvedAt || r.reviewRequestedAt || r.stage === 'ready' || String(r.designerName ?? '').trim()) return false;
  const at = new Date(r.scheduledAt as string).getTime(); return Number.isFinite(at) && at >= now.getTime() + RESTYLE_MIN_HOURS * 3_600_000 && at <= now.getTime() + RESTYLE_MAX_DAYS * 86_400_000;
}

/** May the machine draw this waiting draft again on its own? Pure. */
export function mayRestyle(p: unknown, now: Date): boolean {
  const r = (p && typeof p === 'object' ? p : {}) as { status?: unknown; stage?: unknown; designState?: unknown; scheduledAt?: unknown; approvedAt?: unknown; reviewRequestedAt?: unknown; writerName?: unknown; designerName?: unknown; media?: unknown; designSpec?: unknown };
  const s = (r.designSpec && typeof r.designSpec === 'object' ? r.designSpec : {}) as Record<string, unknown>;
  if (!stillWaiting(r, now)) return false;
  const opts = Array.isArray(s.options) ? (s.options as { recipe?: unknown; template?: unknown }[]) : []; const drawn = Array.isArray(s.rendered) ? s.rendered : [];
  const k = Number.isInteger(s.chosen) ? Number(s.chosen) : 0;
  // rt766: what it wears would not be chosen today; `look` marks a design made since, so none is drawn again for this twice
  const outworn = !s.look && typeof opts[k]?.recipe === 'string' && !autoLook(String(opts[k].recipe), Array.isArray(s.assetIds) && s.assetIds.length ? s.assetIds.length : 1);
  if (outworn ? Number(s.redo ?? 0) !== Number(s.hand ?? 0) : s.hand || s.redo) return false;
  if (s.kind !== 'photo' || s.template || s.text || s.ba || s.promo || s.fixes || Number.isInteger(s.pin) || s.pickedBy === 'team') return false;
  if (!opts.length || opts.some((o) => o?.template)) return false;
  if (!outworn && opts.some((o) => isHand(o?.recipe))) return false; // it was already offered the new sheets
  // the picture on the post is the machine's own, not one a person put in its place
  const cover = (Array.isArray(r.media) ? (r.media as { url?: unknown }[]) : [])[0]?.url; return typeof cover === 'string' && !!cover && cover === drawn[k];
}

/* ---- rt745: the reels, and the posts given up on ---- */
export const RESTYLE_REEL_ACTION = 'content.plan_restyled_reel';
/** a reel is filmed in a browser, in real time: two each time the page has nothing else to do */
export const REELS_A_PASS = 2;
export const REELS_A_DAY = 60;
export const REELS_SHOP_DAY = 2;

/** May this waiting reel be filmed again? The same rules as a photo post; who touched it last is asked of the audit log.
 * rt762: a reel designed before there were templates for its subject or day (`tv`) is filmed once more, also one the machine
 * already went back to for the hand-made pieces (hand 1, its one redo being the machine's own).
 * rt763: and one made with the first twenty-six when it wears the very template of an earlier waiting reel of its shop (`twin`):
 * the library has others now. One made since (`tv` 2) is left alone. Pure. */
export function mayRestyleReel(p: unknown, now: Date, twin = false): boolean {
  const r = (p && typeof p === 'object' ? p : {}) as Parameters<typeof stillWaiting>[0] & { designSpec?: unknown; media?: unknown };
  const s = (r.designSpec && typeof r.designSpec === 'object' ? r.designSpec : {}) as Record<string, unknown>;
  if (!stillWaiting(r, now) || s.kind !== 'reel' || !s.cut || s.cut === 'spoken' || (s.tv && !(twin && s.tv === 1)) || !((Number(s.hand ?? 0) === Number(s.redo ?? 0) && Number(s.hand ?? 0) <= 1) || (Number(s.hand) === 2 && Number(s.redo ?? 0) <= 2)) || s.promo || s.fixes || Number.isInteger(s.pin) || s.pickedBy === 'team') return false;
  const m = (Array.isArray(r.media) ? r.media : []) as { kind?: unknown; url?: unknown }[]; return m.length === 1 && m[0]?.kind === 'video' && !!m[0].url;
}

/** rt763: waiting reels in a template that an earlier one of the same shop wears (rows by date). The first keeps it. Pure. */
export function twinReels(rows: readonly { id?: unknown; tenantId?: unknown; designSpec?: unknown }[]): Set<string> {
  const seen = new Set<string>(); const twins = new Set<string>();
  for (const r of rows) { const m = woreMark(r.designSpec); if (!m?.startsWith('tpl:')) continue; const k = `${String(r.tenantId)}|${m}`; if (seen.has(k)) twins.add(String(r.id)); else seen.add(k); }
  return twins;
}

export const RETRY_A_PASS = 10;
/** A post the machine was to draw and gave up on, not yet given its second chance. Pure. */
export function mayRetry(spec: unknown): boolean {
  const s = (spec && typeof spec === 'object' ? spec : {}) as { kind?: unknown; assetIds?: unknown; again?: unknown };
  return (s.kind === 'photo' || s.kind === 'reel') && !s.again && Array.isArray(s.assetIds) && s.assetIds.length > 0;
}
