/**
 * rt634 — FINDING A FILE IN THE LIBRARY. The team types what it remembers ("pedicure", "mat tien", "video") and the
 * list keeps the files whose description, kind, folder or reason says so. Accents and case do not matter (a phone
 * keyboard often drops them); every word typed must be found. Nothing is sent anywhere: the list is already on the page.
 * Pure.
 */
export const plain = (s: string): string => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export function binMatch(q: string, a: { subject?: string | null; mediaType?: string; flags?: string[]; reason?: string | null }, kindLabel = ''): boolean {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = plain([a.subject, kindLabel, a.reason, ...(a.flags ?? []), a.mediaType === 'video' ? 'video clip' : 'anh photo hinh'].filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
}
