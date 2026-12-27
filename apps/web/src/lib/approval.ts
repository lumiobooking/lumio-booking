/**
 * rt710 — which posts wait for a person's "Duyệt", in the order they are due. A draft with its words and its picture,
 * nothing being drawn, no client request open and not handed to a designer is finished work: it only needs a yes, and
 * without one it does not go out. Pure.
 */
export interface ApprovalPost { id: string; status: string; stage?: string | null; message?: string | null; media?: { url: string }[] | null; designing?: boolean; held?: unknown; scheduledAt: string; /** rt711: waits for the shop's owner to agree to its promotion */ promoWait?: boolean }

export function needsApproval(p: Omit<ApprovalPost, 'id' | 'scheduledAt'>): boolean {
  return p.status === 'draft' && !p.promoWait && p.stage !== 'design' && !p.held && !p.designing && Boolean(p.message?.trim()) && Boolean(p.media?.length);
}

/** The ones still ahead, soonest first, then the ones whose hour went by (they need a new time first). */
export function approvalQueue<T extends ApprovalPost>(posts: readonly T[], now = Date.now()): { ahead: T[]; missed: T[] } {
  const mine = posts.filter(needsApproval).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)); const at = (p: T) => new Date(p.scheduledAt).getTime();
  return { ahead: mine.filter((p) => at(p) > now), missed: mine.filter((p) => at(p) <= now && now - at(p) <= 7 * 86_400_000) };
}

/** Hours until a post is due (never below 0), for "còn 5 giờ". */
export const hoursLeft = (iso: string, now = Date.now()): number => Math.max(0, Math.round((new Date(iso).getTime() - now) / 3_600_000));
/** "còn 5 giờ" · "còn 3 ngày" · "còn dưới 1 giờ". */
export function leftText(iso: string, vi = true, now = Date.now()): string {
  const h = hoursLeft(iso, now);
  if (h < 1) return vi ? 'còn dưới 1 giờ' : 'under 1 hour left';
  if (h < 48) return vi ? `còn ${h} giờ` : `${h} h left`;
  return vi ? `còn ${Math.round(h / 24)} ngày` : `${Math.round(h / 24)} days left`;
}
