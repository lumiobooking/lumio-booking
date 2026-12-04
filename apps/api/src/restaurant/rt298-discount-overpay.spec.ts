import { UserRole } from '@prisma/client';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { RestaurantService } from './restaurant.service';
import { overpaidCents } from './bank-fold';
import { prebillText, moneyText } from './check-logic';

/**
 * rt298 — the guest paid the guest check's QR, then a discount was given at
 * payment: the till closed the bill for less and the difference vanished.
 * Now: the discount can go on the bill before the guest check (and its QR);
 * and when the bank got more than the bill, the cashier must give it back in
 * cash (out of the drawer, logged) or take the discount off.
 */
describe('rt298 discount on the bill and money transferred too much', () => {
  function make(opts: { bankPaid?: number; discount?: number; preBilled?: boolean; shift?: boolean } = {}) {
    const check: any = { id: 'c1', tenantId: 't1', number: 7, tableIds: [], status: 'OPEN', guests: 2, bankPaidCents: opts.bankPaid ?? 0, discountCents: opts.discount ?? 0, discountNote: null,
      preBilledAt: opts.preBilled ? new Date() : null, preBillCount: opts.preBilled ? 1 : 0, changedAfterPrebill: false, customerId: null, note: null, openedAt: new Date(), splitFrom: null, serverName: null,
      lines: [{ id: 'l1', tenantId: 't1', checkId: 'c1', state: 'SENT', quantity: 1, unitPriceCents: 1_118_000, name: 'Lẩu', options: [], note: null }] };
    const prisma: any = {
      tableCheck: {
        findFirst: jest.fn(async (a: any) => (a.where.id === 'c1' && a.where.tenantId === 't1' ? { ...check, lines: check.lines.map((l: any) => ({ ...l })) } : null)),
        updateMany: jest.fn(async (a: any) => { if (a.where.tenantId !== 't1') return { count: 0 }; Object.assign(check, a.data); return { count: 1 }; }),
        findMany: jest.fn(async () => []),
      },
      restaurantTable: { findMany: jest.fn(async () => []) },
      setting: { findUnique: jest.fn(async () => null) },
      tenant: { findUnique: jest.fn(async () => ({ timezone: 'Asia/Ho_Chi_Minh' })) },
      customer: { findFirst: jest.fn(async () => null) },
      user: { findFirst: jest.fn(async () => ({ firstName: 'Minh' })), findUnique: jest.fn(async () => ({ firstName: 'Minh' })), findMany: jest.fn(async () => []) },
      tableCheckLine: { findMany: jest.fn(async () => []) },
      cashShift: { findFirst: jest.fn(async (a: any) => (opts.shift !== false && a.where.tenantId === 't1' ? { id: 's1' } : null)) },
      cashMovement: { create: jest.fn(async (a: any) => a.data) },
      auditLog: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const pos = { createOrder: jest.fn(async () => ({ id: 'o1', orderNumber: 9, status: 'PAID' })) };
    const settings = { getBookingRules: jest.fn(async () => ({ currency: 'VND' })), receiptProfile: jest.fn(async () => null) };
    const svc = new RestaurantService(prisma, audit as never, settings as never, pos as never, undefined as never);
    (svc as any).getCheck = jest.fn(async () => ({}));
    return { svc, pos, audit, prisma, check };
  }
  const admin = (t: string) => ({ userId: 'u1', role: UserRole.SALON_ADMIN, tenantId: t } as never);
  const waiter = { userId: 'u2', role: UserRole.STAFF, staffRole: 'WAITER', tenantId: 't1' } as never;

  it('overpaid is what the bank got beyond the bill, never negative', () => {
    expect(overpaidCents(1_118_000, 1_063_100)).toBe(54_900);
    expect(overpaidCents(500_000, 1_063_100)).toBe(0);
  });

  it('a discount on the bill is on the guest check, and its total is what the QR asks', () => {
    const t = prebillText({ lang: 'vi', business: 'Quán', tables: 'Bàn 1', checkNumber: 7, count: 1, at: '19:00 04/12',
      lines: [{ quantity: 1, name: 'Lẩu', amountCents: 1_118_000 }], subtotalCents: 1_118_000,
      manual: { cents: 54_900, note: 'Khách quen' }, totalCents: 1_063_100, money: (c) => moneyText(c, 'VND') });
    expect(t).toContain('[[ROW:Chiết khấu (Khách quen):\t-54.900]]');
    expect(t).toContain('[[ROW!:Tổng cộng:\t1.063.100]]');
  });

  it('setting the discount needs the discount right, is saved on the bill and logged', async () => {
    const { svc, prisma, audit } = make();
    await expect(svc.setDiscount(waiter, 'c1', { cents: 50_000 })).rejects.toBeInstanceOf(ForbiddenException);
    await svc.setDiscount(admin('t1'), 'c1', { cents: 54_900, note: '  Khách   quen ' });
    expect(prisma.tableCheck.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1', tenantId: 't1', status: 'OPEN' }, data: expect.objectContaining({ discountCents: 54_900, discountNote: 'Khách quen' }) }));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 't1', action: 'restaurant.check_discount' }));
  });

  it('after a guest check: the bill is marked changed and the control block can list it', async () => {
    const { svc, audit, check } = make({ preBilled: true });
    await svc.setDiscount(admin('t1'), 'c1', { cents: 54_900 });
    expect(check.changedAfterPrebill).toBe(true);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'restaurant.after_prebill_change', metadata: expect.objectContaining({ lowered: true, minusCents: 54_900 }) }));
  });

  it('another restaurant cannot discount this bill', async () => {
    const { svc } = make();
    await expect(svc.setDiscount(admin('t2'), 'c1', { cents: 1 })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the bill is rung up with its own discount', async () => {
    const { svc, pos } = make({ discount: 54_900 });
    await svc.pay(admin('t1'), 'c1', { tenders: [{ method: 'CASH' as never, amountCents: 1_063_100 }] });
    const dto = (pos.createOrder.mock.calls[0] as any[])[1];
    expect(dto.manualDiscountCents).toBe(54_900);
  });

  it('bank got more than the bill: refused until the cashier chooses', async () => {
    const { svc, pos } = make({ bankPaid: 1_118_000 });
    await expect(svc.pay(admin('t1'), 'c1', { tenders: [{ method: 'VIETQR' as never, amountCents: 1_063_100 }], manualDiscountCents: 54_900 })).rejects.toBeInstanceOf(ConflictException);
    expect(pos.createOrder).not.toHaveBeenCalled();
  });

  it('"give it back in cash": the bank pays the bill, the difference leaves the drawer, logged', async () => {
    const { svc, pos, prisma, audit } = make({ bankPaid: 1_118_000 });
    const r: any = await svc.pay(admin('t1'), 'c1', { tenders: [{ method: 'VIETQR' as never, amountCents: 1_063_100 }], manualDiscountCents: 54_900, overpay: 'refund_cash' });
    const dto = (pos.createOrder.mock.calls[0] as any[])[1];
    expect(dto.tenders).toEqual([{ method: 'VIETQR', amountCents: 1_063_100 }]);
    expect(prisma.cashMovement.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tenantId: 't1', shiftId: 's1', kind: 'OUT', amountCents: 54_900, source: 'overpay' }) });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 't1', action: 'restaurant.bank_overpaid_refunded', metadata: expect.objectContaining({ amountCents: 54_900 }) }));
    expect(r.refund).toEqual({ cents: 54_900, shift: true });
  });
});
