/**
 * rt358 — "Sẵn sàng nhận booking": can a customer actually book this salon?
 *
 * The 08/12 scan found 42 of 96 salons with no service on the booking page
 * (nobody can book at all), 26 with services but no technician on file, and
 * services set to 0 minutes. Booking volume looked low; the cause was set-up,
 * not traffic. This puts that on the agency list, one chip per salon, so the
 * team fixes the salons that cannot take a booking before anything else.
 *
 * rt393h (09/12): 0-minute services and no technicians on file are the salon's
 * choice, not a fault — only "no service online" is flagged now.
 *
 * Counted the way the booking page shows them (bookings.publicServices /
 * publicStaff): an active, non-walk-in service; an active staff member who
 * takes appointments. Pure, so the rule is tested directly.
 */

export type ReadyState = 'ready' | 'no_services' | 'no_staff' | 'zero_minutes' | 'restaurant';

export interface ReadyCounts {
  /** Active services a customer can pick online (walk-in-only excluded). */
  services: number;
  /** Of those, how many are set to 0 minutes (they cannot hold a slot). */
  zeroMinutes: number;
  /** Active staff who take appointments. */
  staff: number;
}

export interface BookingReady extends ReadyCounts {
  state: ReadyState;
  /** In the team's words, what to fix first. Empty when ready. */
  fix: string;
}

export function bookingReady(c: ReadyCounts, restaurant: boolean): BookingReady {
  if (restaurant) return { ...c, state: 'restaurant', fix: '' };
  if (c.services <= 0) return { ...c, state: 'no_services', fix: 'Chưa có dịch vụ nào trên trang đặt lịch — khách không đặt được.' };
  // rt393h: many salons choose not to show a length, a price or their
  // technicians. That is a choice, not a fault: a 0-minute service books on
  // the default length and a booking with no technician comes in pending for
  // the salon to assign. Only a menu with nothing to book is flagged.
  return { ...c, state: 'ready', fix: '' };
}

/** Worst first, for "Cần làm trước" sorting and the filter. */
export const READY_RANK: Record<ReadyState, number> = { no_services: 0, zero_minutes: 1, no_staff: 2, ready: 3, restaurant: 4 };
