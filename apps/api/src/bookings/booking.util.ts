import { AppointmentStatus } from '@prisma/client';

/**
 * Appointment statuses that occupy a staff member's time and therefore conflict
 * with a new booking in the same slot. CANCELLED / REJECTED / COMPLETED /
 * NO_SHOW do not block a slot; ARRIVED (checked in) does.
 */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.ASSIGNED,
  AppointmentStatus.ACCEPTED,
  AppointmentStatus.CONFIRMED,
  // Checked in: the customer is in the salon and her time is taken.
  AppointmentStatus.ARRIVED,
];

/**
 * rt560 — PAID AHEAD STILL HOLDS THE CHAIR.
 *
 * Some desks check a visit out at the till before it happens (the client
 * prepays). That booking is COMPLETED, yet the client still comes at that time,
 * so the slot must stay taken: Nancy's Nails got an online booking on top of a
 * prepaid one. Query with HOLDING_STATUSES and keep the rows holdsTime() keeps:
 * COMPLETED holds its time only when it was completed before it started (a
 * visit that finished early frees the rest of its time, as before).
 */
export const HOLDING_STATUSES: AppointmentStatus[] = [...BLOCKING_STATUSES, AppointmentStatus.COMPLETED];

export function holdsTime(a: { status: AppointmentStatus | string; startTime: Date; completedAt?: Date | null }): boolean {
  if (a.status !== AppointmentStatus.COMPLETED) return true;
  return !!a.completedAt && a.completedAt.getTime() < a.startTime.getTime();
}

/** Select fields holdsTime() needs; spread into a Prisma select. */
export const HOLD_SELECT = { status: true, startTime: true, completedAt: true } as const;

type FindModel = {
  findFirst: (args: any) => Promise<any>;
  findMany?: (args: any) => Promise<any[]>;
};

/**
 * The first booking that holds a technician's time in a window: a live one
 * (BLOCKING_STATUSES), else a prepaid COMPLETED one. `where` must not set status.
 */
export async function firstHolding<T = any>(model: FindModel, args: { where: Record<string, unknown>; select?: Record<string, unknown>; orderBy?: unknown }): Promise<T | null> {
  const live = await model.findFirst({ ...args, where: { ...args.where, status: { in: BLOCKING_STATUSES } } });
  if (live) return live as T;
  if (typeof model.findMany !== 'function') return null;
  const done = await model.findMany({
    ...args,
    where: { ...args.where, status: AppointmentStatus.COMPLETED },
    ...(args.select ? { select: { ...args.select, ...HOLD_SELECT } } : {}),
  }).catch(() => [] as any[]);
  return ((Array.isArray(done) ? done : []).find((r) => r?.status === AppointmentStatus.COMPLETED && holdsTime(r)) as T) ?? null;
}

/**
 * Technicians named on a booking's extra service lines (stored in the addons
 * JSON). In a group they work at the same time as the booking's own
 * technician, so they are busy for that window too.
 */
export function lineStaffIds(addons: unknown, except?: string | null): string[] {
  if (!Array.isArray(addons)) return [];
  const ids = new Set<string>();
  for (const l of addons as { kind?: string; staffMemberId?: string | null }[]) {
    if (l && l.kind === 'service' && l.staffMemberId && l.staffMemberId !== except) ids.add(l.staffMemberId);
  }
  return [...ids];
}

/** Adds whole minutes to a date and returns a new Date. */
export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/**
 * Two half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap iff
 * aStart < bEnd AND bStart < aEnd. Back-to-back bookings (one ends exactly when
 * the next starts) do NOT overlap.
 */
export function rangesOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/** Parses an ISO date-time string; throws a typed error on invalid input. */
export function parseStartTime(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid startTime');
  }
  return d;
}
/** Detect whether an online booking came from a phone or a computer, via User-Agent. */
export function deviceSource(ua?: string | null): 'mobile' | 'web' {
  return ua && /Mobi|Android|iPhone|iPad|iPod|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua) ? 'mobile' : 'web';
}

/**
 * A wall-clock time in a given IANA timezone as a UTC instant.
 * "2026-07-30" + "16:00" in America/Chicago -> 2026-07-30T21:00:00Z.
 * DST-safe: the offset is derived for that specific date, not assumed.
 */
export function wallTimeToUtc(dateStr: string, hm: string, tz: string): Date {
  const [h, m] = hm.split(':').map((x) => parseInt(x, 10));
  const guess = new Date(`${dateStr}T${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}:00Z`);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(guess);
    const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const asUtc = Date.UTC(num('year'), num('month') - 1, num('day'), num('hour') % 24, num('minute'), num('second'));
    return new Date(guess.getTime() - (asUtc - guess.getTime()));
  } catch {
    return guess; // unknown timezone -> treat the wall clock as UTC
  }
}


// ---------------------------------------------------------------------------
// Who does the second and third service of one visit
// ---------------------------------------------------------------------------

/**
 * A customer books a manicure and a pedicure with Tuấn. The line-item
 * assigner used to give the pedicure to somebody else ON PURPOSE — "prefer a
 * specialist not yet used on this visit, so specialists spread across the
 * services" — and the shop saw a two-technician booking for one person who
 * asked for one technician. The old rule was written for a group; it ran on
 * everyone.
 *
 * The rule now: ONE PERSON, ONE CHAIR. The services of a single visit happen
 * one after another on the same chair, so the technician already on the visit
 * (chosen by the customer, or picked by the engine for the first service)
 * does every service they are able to do. Another technician steps in only
 * when the first genuinely cannot do that service. A GROUP (partySize > 1)
 * is different — several people served at once — and there the services are
 * still spread across free technicians.
 */
export type LineTechPlan =
  /** The line already names a technician; leave it. */
  | 'keep'
  /** Same technician as the rest of the visit. */
  | 'primary'
  /** Somebody else — the visit's technician cannot do this service, or it is a group. */
  | 'other'
  /** Leave it blank for a person to decide (manual mode, and the primary cannot do it). */
  | 'leave';

export function planLineTechnician(
  line: { staffMemberId?: string | null },
  ctx: {
    partySize: number;
    /** The technician on the visit's first service, if any. */
    primaryStaffId: string | null;
    /** Whether that technician is able to do THIS line's service. */
    primaryCanDo: boolean;
    /** May the engine pick somebody else on its own? (auto assignment mode) */
    fillGaps: boolean;
  },
): LineTechPlan {
  if (line.staffMemberId) return 'keep';
  const group = (ctx.partySize ?? 1) > 1;
  if (!group && ctx.primaryStaffId && ctx.primaryCanDo) return 'primary';
  return ctx.fillGaps ? 'other' : 'leave';
}
