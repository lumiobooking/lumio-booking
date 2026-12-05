import { readFileSync } from 'fs';
import { join } from 'path';
import { ForbiddenException } from '@nestjs/common';
import { PosService } from './pos.service';

/**
 * rt301 — the owner's rule: deleting or voiding a bill takes a PIN EVERY time,
 * the owner and managers included. The default 0000 still has to be typed.
 * Only the payments hub, settling a card refund it already authorised, voids
 * without one (and that flag never comes from the API body).
 */
describe('rt301: a PIN for every bill delete / void', () => {
  const owner = { userId: 'owner1', tenantId: 't1', role: 'SALON_ADMIN', staffRole: null, staffCaps: [] } as never;
  function fakeThis(owners: { id: string; tenantId: string; approvalPinHash: string | null }[]) {
    return {
      prisma: {
        user: {
          findMany: jest.fn(async () => []),
          findFirst: jest.fn(async ({ where }: { where: { tenantId: string } }) => owners.find((o) => o.tenantId === where.tenantId && o.approvalPinHash === null) ?? null),
        },
        staffMember: { findMany: jest.fn(async () => []) },
      },
    };
  }
  const approve = (self: unknown, tenantId: string, pin: string | undefined, always: boolean) =>
    (PosService.prototype as unknown as { approverFor: (u: unknown, t: string, p?: string, o?: { always?: boolean }) => Promise<string> }).approverFor.call(self, owner, tenantId, pin, { always });

  it('the owner no longer skips it: no PIN → refused; 0000 typed → approved', async () => {
    const self = fakeThis([{ id: 'owner1', tenantId: 't1', approvalPinHash: null }]);
    await expect(approve(self, 't1', undefined, true)).rejects.toThrow(ForbiddenException);
    await expect(approve(self, 't1', '', true)).rejects.toThrow('APPROVAL_PIN_REQUIRED');
    await expect(approve(self, 't1', '0000', true)).resolves.toBe('owner1');
    // Other approvals (line voids, refunds…) keep their old behaviour.
    await expect(approve(self, 't1', undefined, false)).resolves.toBe('owner1');
  });

  it('a wrong PIN fails, and another salon\'s 0000 means nothing here', async () => {
    await expect(approve(fakeThis([{ id: 'owner1', tenantId: 't1', approvalPinHash: null }]), 't1', '1111', true)).rejects.toThrow('PIN không đúng');
    await expect(approve(fakeThis([{ id: 'ownerB', tenantId: 't2', approvalPinHash: null }]), 't1', '0000', true)).rejects.toThrow(ForbiddenException);
  });

  it('void, delete, bulk delete and the restaurant\'s cancel-bill all ask for it', () => {
    const pos = readFileSync(join(__dirname, 'pos.service.ts'), 'utf8');
    expect(pos).toMatch(/opts\.system \? user\.userId : await this\.approverFor\(user, tenantId, opts\.approvalPin, \{ always: true \}\)/);
    expect(pos).toMatch(/opts\.approvedBy \?\? await this\.approverFor\(user, tenantId, opts\.approvalPin, \{ always: true \}\)/);
    expect(pos).toMatch(/async removeOrders[\s\S]{0,900}approverFor\([\s\S]{0,160}\{ always: true \}\)/);
    const ctl = readFileSync(join(__dirname, 'pos.controller.ts'), 'utf8');
    expect(ctl).not.toMatch(/system:/);
    const rest = readFileSync(join(__dirname, '..', 'restaurant', 'restaurant.service.ts'), 'utf8');
    expect(rest).toMatch(/this\.approval\(user, tenantId, settings, dto\.approvalPin, true\)/);
    const hub = readFileSync(join(__dirname, '..', 'payments-hub', 'payment-orchestrator.service.ts'), 'utf8');
    expect(hub).toMatch(/voidOrder\(user, order!\.id, \{ system: true \}\)/);
  });

  it('the screens always show the PIN box for these', () => {
    const web = (p: string) => readFileSync(join(__dirname, '..', '..', '..', 'web', 'src', p), 'utf8');
    const drawer = web('components/orders/OrderDrawer.tsx');
    expect(drawer).toMatch(/dialog === 'void' && <VoidDialog d=\{d\} token=\{token\} vi=\{vi\} needPin /);
    expect(drawer).toMatch(/dialog === 'reopen' && <ReopenDialog d=\{d\} token=\{token\} vi=\{vi\} needPin /);
    expect(drawer).toMatch(/method: 'DELETE', token, body: \{ approvalPin: delPin \}/);
    expect(web('components/orders/DeleteBillsDialog.tsx')).toMatch(/approvalPin: pin/);
    expect(web('components/RestaurantTill.tsx')).toMatch(/VoidCheckModal[^\n]*needPin=\{!!floor\?\.settings\.voidNeedsApproval && \(check\.sentCount/);
  });
});
