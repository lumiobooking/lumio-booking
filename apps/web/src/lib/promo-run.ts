/** rt711 — what the promotion screens share. Pure (promo-run.spec.ts). */
export type PromoKind = 'gift' | 'percent' | 'card';
export type PromoPhase = 'draft' | 'waiting' | 'running' | 'stopped' | 'ended';
export interface PromoPostView { id: string; status: string; message: string; scheduledAt: string; image: string | null; video: string | null; drawing: boolean }
export interface PromoSlotView { day: string; time: string; made: boolean; post: PromoPostView | null }
export interface PromoRunView {
  id: string; kind: PromoKind; phase: PromoPhase; gift: string; percent: number; categoryId: string | null; categoryName: string | null;
  startDate: string; endDate: string; offer: string; offerVi: string; changeNote: string | null; sentAt: string | null; posts: PromoSlotView[];
}
export interface PromoIdea { kind: PromoKind; gift: string; percent: number; categoryId: string | null; endDate: string; text: string; textVi: string; note: string }
export interface PromoState {
  team: boolean; today: string; tz: string; lang: 'vi' | 'en' | 'fr'; food: boolean; run: PromoRunView | null; used: number | null; link: string | null;
  ideas?: PromoIdea[]; photos?: string[]; categories?: { id: string; name: string }[]; told?: { mail: boolean };
}
export interface PromoForm { gift: string; percent: string; categoryId: string; startDate: string; endDate: string }

const WD = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
export function dayName(ymd: string, today: string): string { return ymd === today ? 'Hôm nay' : `${WD[new Date(`${ymd}T12:00:00Z`).getUTCDay()]} ${dm(ymd)}`; }
/** "Từ hôm nay tới 10/01" */
export function spanText(start: string, end: string, today: string): string { return start <= today ? `Từ hôm nay tới ${dm(end)}` : `Từ ${dm(start)} tới ${dm(end)}`; }

export function formOf(r: PromoRunView): PromoForm { return { gift: r.gift, percent: String(r.percent || ''), categoryId: r.categoryId ?? '', startDate: r.startDate, endDate: r.endDate }; }
/** Did a field change since the posts were made? Then they are made again before anything is sent. */
export function changed(f: PromoForm, r: PromoRunView): boolean {
  const o = formOf(r);
  return (r.kind === 'gift' ? f.gift.trim() !== o.gift : Number(f.percent) !== r.percent) || (r.kind !== 'card' && f.categoryId !== o.categoryId) || f.startDate !== o.startDate || f.endDate !== o.endDate;
}
export function bodyOf(kind: PromoKind, f: PromoForm) { return { kind, gift: f.gift, percent: Number(f.percent) || 0, categoryId: f.categoryId || null, startDate: f.startDate, endDate: f.endDate }; }

/** Where the making stands: which post to ask for next, which to draw, and whether it can be sent. */
export function progress(r: PromoRunView): { next: number; drawing: string[]; ready: number; canSend: boolean } {
  const next = r.posts.findIndex((p) => !p.made); const drawing = r.posts.filter((p) => p.post?.drawing).map((p) => p.post!.id);
  const ready = r.posts.filter((p) => p.post && !p.post.drawing && (p.post.image || p.post.video)).length;
  return { next, drawing, ready, canSend: next < 0 && !drawing.length && ready > 0 };
}
/** What the staff paste in the owner's chat. */
export function ownerMessage(r: Pick<PromoRunView, 'offerVi' | 'startDate' | 'endDate'>, link: string, today: string): string {
  return `Chào anh/chị, Lumio làm sẵn khuyến mãi cho tiệm: ${r.offerVi}. ${spanText(r.startDate, r.endDate, today)}. Anh/chị mở link xem bài rồi bấm Đồng ý giúp em nhé:\n${link}`;
}
