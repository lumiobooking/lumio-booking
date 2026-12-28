/**
 * rt727 — a time that was cancelled, and who of the waiting list hears about it
 * first. Pure: the service reads one salon's rows and sends.
 */
export const TELL_AT_MOST = 3;
/** Too close to its hour, nobody can still come. */
export const NOTICE_MINUTES = 60;
export interface Freed { day: string; startTime: Date; serviceId: string | null }
export interface Waiting { id: string; serviceId: string | null; preferredDate: string | null; createdAt: Date; /** rt728: a neighbour of the salon */ near?: boolean }

/** Neighbours before everyone else; then oldest first; those who asked for that very day before those who named none. A day already over is nobody's. */
export function whoHears(freed: Freed, list: Waiting[], now: Date): string[] {
  if (freed.startTime.getTime() < now.getTime() + NOTICE_MINUTES * 60_000) return [];
  const fits = list.filter((w) => (!w.preferredDate || w.preferredDate === freed.day) && (!w.serviceId || !freed.serviceId || w.serviceId === freed.serviceId));
  return fits.sort((a, b) => Number(!a.near) - Number(!b.near) || Number(!a.preferredDate) - Number(!b.preferredDate) || a.createdAt.getTime() - b.createdAt.getTime()).slice(0, TELL_AT_MOST).map((w) => w.id);
}
