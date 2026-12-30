/**
 * rt739 — THE PLAN IS THERE, THE PICTURES COME LATER.
 *
 * A shop's month is planned before it sends anything. The daily sweep then wrote drafts with words and no picture, and
 * nothing ever came back to them: a day that has a post is not drafted again, so a shop that sent forty photos on the
 * 5th still had empty posts on the 6th until a person pressed a button on each one.
 *
 * The rules of "a file arrived → the machine goes back to the empty days", kept pure here:
 *  • it looks only at shops whose library changed — a quiet night costs one query and no AI;
 *  • it waits until the shop has stopped sending and the files are read, so a post is not made from the first photo of
 *    thirty;
 *  • it fills only a draft nobody has taken over: no picture, no design under way, still in "writing";
 *  • the post keeps its id, its hour and any words a person has changed;
 *  • nearest day first, at most FILL_A_PASS a pass and FILL_A_DAY a day per shop.
 */
/** how often the clock looks */
export const FILL_EVERY_MIN = 10;
/** nothing new for this long = the shop has finished sending */
export const QUIET_MIN = 5;
/** a file still unread after this long no longer holds the others up */
export const READ_WAIT_MIN = 30;
export const FILL_A_PASS = 4;
export const FILL_A_DAY = 14;
/** a post this close to its hour is a person's to finish */
export const FILL_LEAD_MIN = 120;

/** Is this batch still coming in or being read? Pure. */
export function stillArriving(files: { createdAt: Date | string; readAt: Date | string | null }[], now: Date): boolean {
  return files.some((f) => {
    const age = (now.getTime() - new Date(f.createdAt).getTime()) / 60_000;
    return age < QUIET_MIN || (!f.readAt && age < READ_WAIT_MIN);
  });
}

export interface BarePost { status: string; stage?: string | null; media?: unknown; designState?: string | null; writerName?: string | null; designerName?: string | null; scheduledAt?: Date | string | null }
/** A post the machine may go back to: words only, nobody's name on it, nothing drawn or being drawn. Pure. */
export function mayFill(p: BarePost, now: Date): boolean {
  if (p.status !== 'draft' || (p.stage && p.stage !== 'writing')) return false;
  if (Array.isArray(p.media) && p.media.length) return false;
  if (p.designState || p.writerName || p.designerName || !p.scheduledAt) return false;
  return new Date(p.scheduledAt).getTime() > now.getTime() + FILL_LEAD_MIN * 60_000;
}

/** Were the words changed by a person after the machine wrote them? The machine finishes a draft within a minute or two. Pure. */
export function wordsTouched(p: { createdAt?: Date | string | null; updatedAt?: Date | string | null }): boolean {
  if (!p.createdAt || !p.updatedAt) return true;
  return new Date(p.updatedAt).getTime() - new Date(p.createdAt).getTime() > 5 * 60_000;
}

/** "HH:mm" of a moment on the shop's own clock. Pure. */
export function hourIn(at: Date | string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(at));
}
