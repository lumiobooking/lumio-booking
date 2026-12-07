import type { Autonomy } from './agents';

/**
 * What "how much may this assistant do alone" actually changes (rt335).
 *
 * `level` is null when the salon's AI office is not open (the 'aiOffice'
 * switch is off — every salon until launch): then nothing here changes and
 * every module keeps the behaviour it had. Once the office is open, the
 * owner's choice decides, and the model's promise holds — nothing goes out in
 * public until it is approved, unless the owner said otherwise.
 *
 * Pure, so the rules are tested directly (autonomy.spec.ts).
 */

/** Mây — may a scheduled post go out now? */
export function postMayPublish(level: Autonomy | null, approvedAt: Date | string | null | undefined): boolean {
  if (level === null) return true; // office closed: the calendar runs as before
  if (level === 'ask') return !!approvedAt; // waits for the salon's yes
  return true; // 'small' / 'auto': goes out on schedule, the salon can still pull it
}

/**
 * Vy — the lowest star rating a drafted Google reply may post itself at, or
 * null when nothing may post itself. `current` is the salon's own setting
 * (at least 4), `approveFirst` its own "approve first" switch.
 */
export function reviewAutoMinStars(level: Autonomy | null, current: number, approveFirst: boolean): number | null {
  if (level === null) return approveFirst ? null : Math.max(4, current);
  if (level === 'ask') return null;
  if (level === 'small') return 5; // five-star thank-yous only
  return Math.max(4, current);
}

/**
 * Thư — a job the owner handed over, once drafted: into the tray to approve
 * ('ask'), or straight onto the team's board as a draft ('small' / 'auto').
 * A draft is never published by this — Mây's own rule still applies.
 */
export function assignmentNeedsApproval(level: Autonomy | null): boolean {
  return level === null || level === 'ask';
}
