/** rt728 — the neighbours' programme as the booking page and the client account read it (the server decides again). */
export interface NeighborDeal { member?: boolean; ask: 'zip' | 'tick'; welcome: number; worthCents: number; double: boolean; fixDays: number; first: boolean; zips?: string[]; /** the repair in the words of a trade other than nails */ fixWords?: { vi: string; en: string } }
const key = (v: string) => { const x = v.toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^\d{9}$/.test(x) ? x.slice(0, 5) : x; };
/** Same area: Canada by the first three characters, elsewhere the whole code. */
export function isNear(zips: string[] | undefined, typed: string): boolean {
  const b = key(typed); if (b.length < 3) return false; const ca = /^[A-Z]\d[A-Z]/;
  return (zips ?? []).map(key).some((a) => (ca.test(a) && ca.test(b) ? a.slice(0, 3) === b.slice(0, 3) : a === b));
}
/** The perks, one short line each, in the client's language. */
export function neighborPerks(n: NeighborDeal, money: (c: number) => string, vi: boolean): string[] {
  const L = (v: string, e: string) => (vi ? v : e); const worth = n.worthCents > 0 ? ` (${money(n.worthCents)})` : '';
  return [
    n.welcome > 0 ? L(`Tặng ${n.welcome} điểm${worth} sau lần làm tới`, `${n.welcome} points${worth} after your next visit`) : '',
    n.double ? L('Điểm gấp đôi mỗi lần làm', 'Double points on every visit') : '',
    n.fixDays > 0 ? n.fixWords ? L(`${n.fixWords.vi.charAt(0).toUpperCase()}${n.fixWords.vi.slice(1)} trong ${n.fixDays} ngày`, `${n.fixWords.en} within ${n.fixDays} days`) : L(`Gãy một móng, sửa miễn phí trong ${n.fixDays} ngày`, `One broken nail fixed free within ${n.fixDays} days`) : '',
    n.first ? L('Có giờ trống, bạn được báo trước', 'First to hear when a time opens up') : '',
  ].filter(Boolean);
}
