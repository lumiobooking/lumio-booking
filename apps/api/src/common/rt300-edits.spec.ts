/**
 * rt300 — what could only be deleted and re-made can now be fixed in place:
 * a gift card's details (and its history is readable), a drawer in/out while
 * the shift is open, and a Calendar block. Each fix stays inside one salon,
 * is refused where it would rewrite money already settled, and is audited
 * old → new. Plus the kiosk's optional email: a typo never fails a check-in.
 */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { GiftCardsService } from '../gift-cards/gift-cards.service';
import { CashShiftsService } from '../pos/cash-shifts.service';
import { TimeOffService } from '../staff/time-off.service';
import { kioskEmail } from '../display/display.service';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const admin = (t: string) => ({ userId: `own-${t}`, tenantId: t, role: 'SALON_ADMIN', email: `${t}@x.test` } as never);

// ---------------------------------------------------------------- gift cards
describe('rt300 gift card edit + history', () => {
  function make() {
    const cards: Row[] = [
      { id: 'g1', tenantId: 'A', code: '000784', status: 'ACTIVE', balanceCents: 16935, initialCents: 33000, purchaserName: 'Linda', recipientName: 'Mai', recipientContact: null, note: null, expiresAt: null },
      { id: 'g2', tenantId: 'A', code: '000785', status: 'ACTIVE', balanceCents: 2825, initialCents: 17000, purchaserName: null, recipientName: null, recipientContact: null, note: null, expiresAt: null },
      { id: 'gB', tenantId: 'B', code: '000900', status: 'ACTIVE', balanceCents: 5000, initialCents: 5000, purchaserName: null, recipientName: null, recipientContact: null, note: null, expiresAt: null },
    ];
    const txs: Row[] = [
      { tenantId: 'A', giftCardId: 'g1', kind: 'ISSUE', amountCents: 33000, createdAt: new Date('2026-10-12'), createdByUserId: 'u1', orderId: null, note: null },
      { tenantId: 'A', giftCardId: 'g1', kind: 'REDEEM', amountCents: -9565, createdAt: new Date('2026-11-02'), createdByUserId: null, orderId: 'o412', note: null },
    ];
    const seen: string[] = [];
    const m = (r: Row, w: Row) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'not' in v ? r[k] !== v.not : r[k] === v));
    const prisma: Row = {
      giftCard: {
        findFirst: jest.fn(async ({ where }: Row) => { seen.push(where.tenantId); return cards.find((c) => m(c, where)) ?? null; }),
        updateMany: jest.fn(async ({ where, data }: Row) => { seen.push(where.tenantId); const c = cards.filter((x) => m(x, where)); c.forEach((x) => Object.assign(x, data)); return { count: c.length }; }),
      },
      giftCardTransaction: { findMany: jest.fn(async ({ where }: Row) => { seen.push(where.tenantId); return txs.filter((t) => m(t, where)); }) },
      user: { findMany: jest.fn(async ({ where }: Row) => { seen.push(where.tenantId); return [{ id: 'u1', firstName: 'Minh', email: 'm@x' }]; }) },
      order: { findMany: jest.fn(async ({ where }: Row) => { seen.push(where.tenantId); return [{ id: 'o412', orderNumber: 412 }]; }) },
      tenant: { findUnique: jest.fn(async () => ({ timezone: 'UTC' })) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const settings = { getBookingRules: jest.fn(async () => ({ currency: 'USD' })) };
    return { svc: new GiftCardsService(prisma as never, audit as never, settings as never), cards, audit, seen };
  }

  it('changes details and logs old → new; a code another card has is refused', async () => {
    const { svc, cards, audit, seen } = make();
    await svc.update(admin('A'), 'g1', { recipientName: 'Mai Nguyen', recipientContact: '(204) 228-1839', note: 'Quà sinh nhật' });
    expect(cards[0]).toMatchObject({ recipientName: 'Mai Nguyen', recipientContact: '(204) 228-1839', note: 'Quà sinh nhật' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'giftcard.updated', metadata: { changes: expect.objectContaining({ recipientName: { from: 'Mai', to: 'Mai Nguyen' } }) } }));
    await expect(svc.update(admin('A'), 'g1', { code: '000785' })).rejects.toBeInstanceOf(ConflictException);
    // The balance is never touched by a details edit.
    expect(cards[0].balanceCents).toBe(16935);
    expect(seen.every((t) => t === 'A')).toBe(true);
  });

  it("another salon can neither edit nor read a card's history", async () => {
    const { svc, cards } = make();
    await expect(svc.update(admin('B'), 'g1', { note: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.history(admin('B'), 'g1')).rejects.toBeInstanceOf(NotFoundException);
    expect(cards[0].note).toBeNull();
  });

  it('history names who sold it and which order used it', async () => {
    const { svc } = make();
    const h: Row[] = await svc.history(admin('A'), 'g1');
    expect(h).toEqual([
      expect.objectContaining({ kind: 'ISSUE', amountCents: 33000, by: 'Minh', orderNumber: null }),
      expect.objectContaining({ kind: 'REDEEM', amountCents: -9565, by: null, orderNumber: 412 }),
    ]);
  });
});

// ---------------------------------------------------------------- drawer in/out
describe('rt300 cash in/out edit (open shift only)', () => {
  function make() {
    const shifts: Row[] = [
      { id: 's1', tenantId: 'A', status: 'OPEN', openingCents: 10000, openedAt: new Date(), summary: null },
      { id: 's0', tenantId: 'A', status: 'CLOSED', openingCents: 10000, openedAt: new Date(), summary: null },
      { id: 'sB', tenantId: 'B', status: 'OPEN', openingCents: 0, openedAt: new Date(), summary: null },
    ];
    const moves: Row[] = [
      { id: 'm1', tenantId: 'A', shiftId: 's1', kind: 'OUT', amountCents: 2500, reason: 'Mua đá', categoryId: null, source: null, byName: 'Minh', createdAt: new Date() },
      { id: 'm0', tenantId: 'A', shiftId: 's0', kind: 'OUT', amountCents: 1000, reason: 'old', categoryId: null, source: null, byName: 'Minh', createdAt: new Date() },
      { id: 'mR', tenantId: 'A', shiftId: 's1', kind: 'OUT', amountCents: 700, reason: 'Hoàn tiền', categoryId: null, source: 'refund', byName: 'Minh', createdAt: new Date() },
    ];
    const cats: Row[] = [
      { id: 'c-out', tenantId: 'A', direction: 'OUT', name: 'Nguyên liệu', systemKey: null },
      { id: 'c-in', tenantId: 'A', direction: 'IN', name: 'Chủ đưa thêm', systemKey: null },
      { id: 'c-B', tenantId: 'B', direction: 'OUT', name: 'B stuff', systemKey: null },
    ];
    const need = (w: Row) => { if (!w || typeof w.tenantId !== 'string') throw new Error('query without tenantId'); };
    const m = (r: Row, w: Row) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? true : r[k] === v));
    const prisma: Row = {
      cashShift: { findFirst: jest.fn(async ({ where }: Row) => { need(where); return shifts.find((s) => m(s, where)) ?? null; }) },
      cashMovement: {
        findFirst: jest.fn(async ({ where, include }: Row) => { need(where); const x = moves.find((r) => m(r, where)); return x ? (include?.shift ? { ...x, shift: shifts.find((s) => s.id === x.shiftId) } : x) : null; }),
        findMany: jest.fn(async ({ where }: Row) => { need(where); return moves.filter((r) => m(r, where)); }),
        update: jest.fn(async ({ where, data }: Row) => { const x = moves.find((r) => r.id === where.id)!; Object.assign(x, data); return x; }),
      },
      cashCategory: { findFirst: jest.fn(async ({ where }: Row) => { need(where); return cats.find((c) => m(c, where)) ?? null; }) },
      order: { findMany: jest.fn(async ({ where }: Row) => { need(where); return []; }) },
      user: { findUnique: jest.fn(async () => ({ firstName: 'Lan' })) },
      tenant: { findUnique: jest.fn(async () => ({ timezone: 'UTC' })) },
      table: { findMany: jest.fn(async () => []) },
      tableCheck: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
      auditLog: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const settings = { getPosSettings: jest.fn(async () => ({ requireShift: false })) };
    return { svc: new CashShiftsService(prisma as never, settings as never, audit as never), moves, audit };
  }

  it('fixes amount, reason and category; audit keeps old → new; the summary uses the new figure', async () => {
    const { svc, moves, audit } = make();
    const r: Row = await svc.updateMovement(admin('A'), 'm1', { amountCents: 3200, reason: 'Mua đá + chanh', categoryId: 'c-out' });
    expect(moves[0]).toMatchObject({ amountCents: 3200, reason: 'Mua đá + chanh', categoryId: 'c-out', kind: 'OUT' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({
      action: 'pos.cash_movement_updated', resourceId: 's1',
      metadata: { movementId: 'm1', changes: { amountCents: { from: 2500, to: 3200 }, reason: { from: 'Mua đá', to: 'Mua đá + chanh' }, categoryId: { from: null, to: 'c-out' } } },
    }));
    const line = r.summary.movements.find((x: Row) => x.id === 'm1');
    expect(line.amountCents).toBe(3200);
  });

  it('a category for the other direction, or another salon\'s, is refused', async () => {
    const { svc, moves } = make();
    await expect(svc.updateMovement(admin('A'), 'm1', { categoryId: 'c-in' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.updateMovement(admin('A'), 'm1', { categoryId: 'c-B' })).rejects.toBeInstanceOf(BadRequestException);
    // Flipping to Thu with a Thu category is fine.
    await svc.updateMovement(admin('A'), 'm1', { kind: 'IN', categoryId: 'c-in' });
    expect(moves[0]).toMatchObject({ kind: 'IN', categoryId: 'c-in' });
  });

  it('a closed shift, a line the till wrote for a refund, and another salon are all refused', async () => {
    const { svc, moves, audit } = make();
    await expect(svc.updateMovement(admin('A'), 'm0', { amountCents: 1 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.updateMovement(admin('A'), 'mR', { amountCents: 1 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.updateMovement(admin('B'), 'm1', { amountCents: 1 })).rejects.toBeInstanceOf(NotFoundException);
    expect(moves.map((x) => x.amountCents)).toEqual([2500, 1000, 700]);
    expect(audit.log).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- calendar blocks
describe('rt300 calendar block edit', () => {
  const TZ = 'UTC';
  const NOW = new Date('2026-12-05T12:00:00Z');
  function make(bookings = 0) {
    const rows: Row[] = [
      { id: 'b1', tenantId: 'A', staffId: 'viv', status: 'APPROVED', startDate: '2026-12-06', endDate: '2026-12-06', startTime: '13:00', endTime: '15:00', reason: 'Đi học thêm', requestedByUserId: 'own-A', decidedByUserId: 'own-A' },
      { id: 'leave', tenantId: 'A', staffId: 'viv', status: 'APPROVED', startDate: '2026-12-20', endDate: '2026-12-21', startTime: null, endTime: null, reason: 'về quê', requestedByUserId: 'u-viv', decidedByUserId: 'own-A' },
    ];
    const staff: Row[] = [{ id: 'viv', tenantId: 'A', userId: null, firstName: 'Vivian', lastName: null }, { id: 'zoe', tenantId: 'B', userId: null, firstName: 'Zoe', lastName: null }];
    const seen: string[] = [];
    const match = (r: Row, where: Row) => Object.entries(where).every(([k, v]) => {
      if (k === 'status' && v && typeof v === 'object') return (v as Row).in.includes(r.status);
      if (k === 'startDate') return r.startDate <= (v as Row).lte;
      if (k === 'endDate') return r.endDate >= (v as Row).gte;
      if (k === 'id' && v && typeof v === 'object') return r.id !== (v as Row).not;
      return r[k] === v;
    });
    const prisma: Row = {
      tenant: { findUnique: async () => ({ timezone: TZ }) },
      staffMember: { findFirst: async ({ where }: Row) => { seen.push(where.tenantId); return staff.find((s) => s.tenantId === where.tenantId && s.id === where.id) ?? null; } },
      appointment: { count: jest.fn(async ({ where }: Row) => { seen.push(where.tenantId); return bookings; }) },
      timeOffRequest: {
        findMany: async ({ where }: Row) => { seen.push(where.tenantId); return rows.filter((r) => match(r, where)); },
        findFirst: async ({ where }: Row) => { seen.push(where.tenantId); return rows.find((r) => match(r, where)) ?? null; },
        updateMany: async ({ where, data }: Row) => { seen.push(where.tenantId); rows.filter((r) => match(r, where)).forEach((r) => Object.assign(r, data)); return { count: 1 }; },
      },
    };
    const audit = { log: jest.fn() };
    const push = { sendToTenant: jest.fn(async () => undefined), sendToUser: jest.fn(async () => 1) };
    return { svc: new TimeOffService(prisma as never, audit as never, push as never), rows, seen, audit };
  }

  it('moves the hours and the note; warns how many bookings sit in the new time', async () => {
    const { svc, rows, seen, audit } = make(2);
    const r: Row = await svc.editBlock(admin('A'), 'b1', { staffId: 'viv', startDate: '2026-12-06', endDate: '2026-12-06', startTime: '13:00', endTime: '16:00', reason: 'Đi học thêm' }, NOW);
    expect(rows[0]).toMatchObject({ endTime: '16:00', status: 'APPROVED' });
    expect(r.bookingsInside).toBe(2);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'timeoff.edited', resourceId: 'b1' }));
    expect(seen.every((t) => t === 'A')).toBe(true);
  });

  it('can become a whole-salon block; a technician\'s own leave is changed on the Staff page', async () => {
    const { svc, rows } = make();
    await svc.editBlock(admin('A'), 'b1', { staffId: null, startDate: '2026-12-07', endDate: '2026-12-07', reason: '' }, NOW);
    expect(rows[0]).toMatchObject({ staffId: null, startDate: '2026-12-07', startTime: null, endTime: null, reason: null });
    await expect(svc.editBlock(admin('A'), 'leave', { startDate: '2026-12-20', endDate: '2026-12-20' }, NOW)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('another salon cannot touch it, nor move it onto its own technician', async () => {
    const { svc, rows } = make();
    await expect(svc.editBlock(admin('B'), 'b1', { startDate: '2026-12-08', endDate: '2026-12-08' }, NOW)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.editBlock(admin('A'), 'b1', { staffId: 'zoe', startDate: '2026-12-08', endDate: '2026-12-08' }, NOW)).rejects.toBeInstanceOf(NotFoundException);
    expect(rows[0].startDate).toBe('2026-12-06');
  });
});

// ---------------------------------------------------------------- kiosk email
describe('rt300 kiosk email', () => {
  it('keeps a plausible email (lower-cased) and drops anything else', () => {
    expect(kioskEmail(' Lisa.Nguyen@Gmail.com ')).toBe('lisa.nguyen@gmail.com');
    expect(kioskEmail('lisa@gmail')).toBeUndefined();
    expect(kioskEmail('lisa gmail.com')).toBeUndefined();
    expect(kioskEmail('')).toBeUndefined();
    expect(kioskEmail(undefined)).toBeUndefined();
  });
});
