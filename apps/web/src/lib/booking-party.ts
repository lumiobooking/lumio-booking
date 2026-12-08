/**
 * rt355: a party booked together, and who picked each technician — the same
 * words on the calendar card, the booking drawer, the confirmation page.
 *
 * The person who booked for the party is the first booking of the group
 * (earliest created); everyone else "came with" them. The whole party shows
 * ONE source: the server writes the booker's source on every member
 * (BookingsService.createForTenant), and history was aligned by migration.
 */
export interface PartyMember { id: string; groupId?: string | null; createdAt?: string | null; startTime: string; status?: string; customer?: { firstName: string; lastName?: string | null } | null }
export interface PartyInfo { pos: number; size: number; lead: boolean; leadName: string; leadFirst: string; leadId: string; memberIds: string[] }

const GONE = new Set(['CANCELLED', 'REJECTED']);
const nameOf = (m: PartyMember) => (m.customer ? `${m.customer.firstName}${m.customer.lastName ? ` ${m.customer.lastName}` : ''}`.trim() : '') || '—';

/** id → party info, for every booking that belongs to a party of 2 or more. */
export function partyIndex(all: PartyMember[]): Map<string, PartyInfo> {
  const groups = new Map<string, PartyMember[]>();
  for (const b of all) {
    if (!b.groupId || GONE.has(String(b.status ?? ''))) continue;
    const g = groups.get(b.groupId) ?? [];
    g.push(b);
    groups.set(b.groupId, g);
  }
  const out = new Map<string, PartyInfo>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((x, y) => (Date.parse(x.createdAt ?? '') || 0) - (Date.parse(y.createdAt ?? '') || 0) || x.id.localeCompare(y.id));
    const lead = g[0];
    g.forEach((m, i) => out.set(m.id, { pos: i + 1, size: g.length, lead: i === 0, leadName: nameOf(lead), leadFirst: (lead.customer?.firstName ?? '').trim() || nameOf(lead), leadId: lead.id, memberIds: g.map((x) => x.id) }));
  }
  return out;
}

/** "Nhóm 1/3" */
export function partyTag(p: PartyInfo, vi: boolean): string {
  return `${vi ? 'Nhóm' : 'Party'} ${p.pos}/${p.size}`;
}

/** "người đặt" / "đi cùng Ngọc Anh" */
export function partyRole(p: PartyInfo, vi: boolean): string {
  const first = p.leadFirst || p.leadName;
  return p.lead ? (vi ? 'người đặt' : 'booked it') : (vi ? `đi cùng ${first}` : `with ${first}`);
}

export type StaffPickView = 'chosen' | 'changed' | 'shop' | 'pending';
const DESK = new Set(['admin', 'walkin']);

/** Same rule as the API's bookings/staff-pick.ts staffPickView. */
export function staffPickView(b: { staffPick?: string | null; preferredStaffId?: string | null; preferredStaff?: { id: string } | null; assignedStaffId?: string | null; assignedStaff?: { id: string } | null; source?: string | null }): StaffPickView {
  const assigned = b.assignedStaffId ?? b.assignedStaff?.id ?? null;
  const preferred = b.preferredStaffId ?? b.preferredStaff?.id ?? null;
  if (!assigned) return 'pending';
  const pick = b.staffPick === 'customer' || b.staffPick === 'shop' ? b.staffPick : (preferred && !DESK.has(String(b.source ?? '')) ? 'customer' : 'shop');
  if (pick === 'shop') return 'shop';
  return !preferred || preferred === assigned ? 'chosen' : 'changed';
}

/** Desk wording: "Khách chọn Lan" / "Khách muốn Lan · đang Mai" / "Tiệm xếp Mai". */
export function staffPickDesk(v: StaffPickView, vi: boolean, tech: string, wanted?: string): string {
  if (v === 'chosen') return vi ? `Khách chọn ${tech}` : `Client chose ${tech}`;
  if (v === 'changed') return vi ? `Khách muốn ${wanted || '?'} · đang ${tech}` : `Wanted ${wanted || '?'} · now ${tech}`;
  if (v === 'shop') return vi ? `Tiệm xếp ${tech}` : `Placed with ${tech}`;
  return vi ? 'Chưa xếp thợ' : 'No tech yet';
}

/** Customer wording next to the technician's name. */
export function staffPickCustomer(v: StaffPickView, vi: boolean): string {
  if (v === 'chosen') return vi ? 'Bạn đã chọn' : 'Your choice';
  if (v === 'changed') return vi ? 'Tiệm đổi thợ' : 'Changed by the salon';
  if (v === 'shop') return vi ? 'Tiệm xếp cho bạn' : 'Assigned by the salon';
  return vi ? 'Tiệm đang xếp thợ' : 'The salon is assigning a technician';
}
