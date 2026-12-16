import { industryText } from '../common/industry-words';
/**
 * rt355: who picked the technician on a booking.
 *
 * 'customer' — the customer chose that person (on the booking link, the
 *   salon's site, in chat or on the phone), or the desk ticked "khách yêu cầu
 *   thợ này". The salon should not move them without asking.
 * 'shop'     — "any technician": the rotation or the desk placed them. The
 *   salon can move them freely and the customer is simply told.
 */
export type StaffPick = 'customer' | 'shop';

/** Channels where the person booking is the customer themself. */
const DESK = new Set(['admin', 'walkin']);

export function staffPickAtCreate(input: { source: string | null | undefined; preferredStaffId?: string | null; staffId?: string | null; staffRequested?: boolean | null }): StaffPick {
  if (input.staffRequested) return 'customer';
  if (input.preferredStaffId) return DESK.has(String(input.source ?? '')) ? 'shop' : 'customer';
  // A chat or phone booking that names a technician: the customer asked for them.
  if (input.staffId && !DESK.has(String(input.source ?? ''))) return 'customer';
  return 'shop';
}

/**
 * What to show: the customer's pick still holds ('chosen'), the customer
 * picked someone but another tech now has it ('changed'), the shop placed
 * them ('shop'), or nobody yet ('pending').
 */
export type StaffPickView = 'chosen' | 'changed' | 'shop' | 'pending';

export function staffPickView(b: { staffPick?: string | null; preferredStaffId?: string | null; assignedStaffId?: string | null; source?: string | null }): StaffPickView {
  if (!b.assignedStaffId) return 'pending';
  const pick = b.staffPick === 'customer' || b.staffPick === 'shop'
    ? b.staffPick
    : (b.preferredStaffId && !DESK.has(String(b.source ?? '')) ? 'customer' : 'shop');
  if (pick === 'shop') return 'shop';
  return !b.preferredStaffId || b.preferredStaffId === b.assignedStaffId ? 'chosen' : 'changed';
}

/** The words a customer reads next to the technician's name (confirmation, SMS, email). */
export function staffPickWords(view: StaffPickView, lang: 'vi' | 'en', industry?: string): string {
  return industry ? industryText(pickWords(view, lang), industry) : pickWords(view, lang);
}
function pickWords(view: StaffPickView, lang: 'vi' | 'en'): string {
  const vi = lang === 'vi';
  if (view === 'chosen') return vi ? 'bạn chọn' : 'your choice';
  if (view === 'changed') return vi ? 'tiệm đổi thợ, đã báo bạn' : 'changed by the salon';
  if (view === 'shop') return vi ? 'tiệm xếp' : 'assigned by the salon';
  return vi ? 'tiệm đang xếp thợ' : 'the salon is assigning a technician';
}
