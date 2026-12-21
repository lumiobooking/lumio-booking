import { AppointmentStatus } from '@prisma/client';
import { holdsTime, HOLDING_STATUSES, BLOCKING_STATUSES } from './booking.util';

/** rt560 — a visit checked out before it starts still holds the technician's time. */
describe('holdsTime (rt560)', () => {
  const start = new Date('2026-12-22T18:30:00Z');
  it('live statuses always hold', () => {
    for (const s of BLOCKING_STATUSES) expect(holdsTime({ status: s, startTime: start })).toBe(true);
  });
  it('COMPLETED before it started (prepaid) holds', () => {
    expect(holdsTime({ status: AppointmentStatus.COMPLETED, startTime: start, completedAt: new Date('2026-11-29T03:28:00Z') })).toBe(true);
  });
  it('COMPLETED during or after the visit frees the time', () => {
    expect(holdsTime({ status: AppointmentStatus.COMPLETED, startTime: start, completedAt: new Date('2026-12-22T18:50:00Z') })).toBe(false);
    expect(holdsTime({ status: AppointmentStatus.COMPLETED, startTime: start, completedAt: null })).toBe(false);
  });
  it('queries include COMPLETED so the filter can see prepaid visits', () => {
    expect(HOLDING_STATUSES).toContain(AppointmentStatus.COMPLETED);
    expect(BLOCKING_STATUSES).not.toContain(AppointmentStatus.COMPLETED);
  });
});
