import { readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CashShiftsService } from './cash-shifts.service';

/**
 * rt303 — the opening float typed wrong (840 for 840.000) is fixed while the
 * shift is open, with a reason and an owner/manager PIN typed every time.
 * Stays in one salon; logged old → new; "should hold" follows.
 */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const admin = (t: string) => ({ userId: `own-${t}`, tenantId: t, role: 'SALON_ADMIN', staffRole: null, staffCaps: [] } as never);

function make() {
  const shifts: Row[] = [
    { id: 's1', tenantId: 'A', status: 'OPEN', openingCents: 840, openedAt: new Date(), openedByName: 'Lan', openNote: null, summary: null },
    { id: 'sB', tenantId: 'B', status: 'OPEN', openingCents: 500000, openedAt: new Date(), openedByName: 'Zoe', openNote: null, summary: null },
  ];
  const owners: Row[] = [{ id: 'own-A', tenantId: 'A', role: 'SALON_ADMIN', approvalPinHash: null }, { id: 'own-B', tenantId: 'B', role: 'SALON_ADMIN', approvalPinHash: null }];
  const need = (w: Row) => { if (!w || typeof w.tenantId !== 'string') throw new Error('query without tenantId'); };
  const prisma: Row = {
    cashShift: {
      findFirst: jest.fn(async ({ where }: Row) => { need(where); return shifts.find((s) => s.tenantId === where.tenantId && s.status === where.status) ?? null; }),
      updateMany: jest.fn(async ({ where, data }: Row) => { need(where); const s = shifts.filter((x) => x.id === where.id && x.tenantId === where.tenantId && x.status === where.status); s.forEach((x) => Object.assign(x, data)); return { count: s.length }; }),
    },
    cashMovement: { findMany: jest.fn(async ({ where }: Row) => { need(where); return []; }) },
    order: { findMany: jest.fn(async ({ where }: Row) => { need(where); return []; }) },
    user: {
      findMany: jest.fn(async () => []),
      findFirst: jest.fn(async ({ where }: Row) => owners.find((o) => o.tenantId === where.tenantId && o.approvalPinHash === null) ?? null),
    },
    staffMember: { findMany: jest.fn(async () => []) },
    tenant: { findUnique: jest.fn(async () => ({ timezone: 'UTC' })) },
    table: { findMany: jest.fn(async () => []) },
    tableCheck: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
    auditLog: { findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
  };
  const audit = { log: jest.fn(async () => undefined) };
  const settings = { getPosSettings: jest.fn(async () => ({ requireShift: false })) };
  return { svc: new CashShiftsService(prisma as never, settings as never, audit as never), shifts, audit };
}

describe('rt303 fixing the opening float', () => {
  it('with a reason and the PIN: saved, logged old → new, "should hold" follows', async () => {
    const { svc, shifts, audit } = make();
    const r: Row = await svc.updateOpening(admin('A'), { openingCents: 840000, reason: 'gõ thiếu số 0', approvalPin: '0000' });
    expect(shifts[0].openingCents).toBe(840000);
    expect(shifts[1].openingCents).toBe(500000);
    expect(r.summary.expectedCashCents).toBe(840000);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'A', action: 'pos.shift_opening_updated', metadata: expect.objectContaining({ fromCents: 840, toCents: 840000, reason: 'gõ thiếu số 0', approvedByUserId: 'own-A' }) }));
  });

  it('the owner too must type the PIN; a reason is required; nothing changes otherwise', async () => {
    const { svc, shifts, audit } = make();
    await expect(svc.updateOpening(admin('A'), { openingCents: 840000, reason: 'x' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.updateOpening(admin('A'), { openingCents: 840000, reason: '  ', approvalPin: '0000' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.updateOpening(admin('A'), { openingCents: -5, reason: 'x', approvalPin: '0000' })).rejects.toBeInstanceOf(BadRequestException);
    expect(shifts[0].openingCents).toBe(840);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('screens: the edit sits by "Tiền đầu ca", and a too-small VND float is flagged when opening', () => {
    const p = readFileSync(join(__dirname, '..', '..', '..', 'web', 'src', 'components', 'CashShiftPanel.tsx'), 'utf8');
    expect(p).toMatch(/'\/pos\/shifts\/current\/opening', \{ method: 'PATCH'/);
    expect(p).toMatch(/tinyFloat\(opening, currency\)/);
  });
});
