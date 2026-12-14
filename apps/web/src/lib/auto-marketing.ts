/**
 * rt411 — "Marketing tự động": the one sum the page does itself.
 * Days of an agreed ad plan still ahead, counting today. 0 = a draft, a plan
 * that has ended, or one with no usable dates.
 */
export function daysLeft(p: { status: string; input?: { startDay?: string; days?: number } | null }, today: string): number {
  const start = String(p.input?.startDay ?? ''), days = Number(p.input?.days);
  if (p.status === 'draft' || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(today) || !(days > 0)) return 0;
  const ms = (k: string) => Date.parse(`${k}T00:00:00Z`);
  const end = ms(start) + (days - 1) * 86_400_000;
  if (ms(today) > end) return 0;
  return Math.round((end - Math.max(ms(today), ms(start))) / 86_400_000) + 1;
}
