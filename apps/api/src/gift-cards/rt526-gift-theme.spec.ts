import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GiftCardsService } from './gift-cards.service';
import { cleanGiftTheme, GIFT_THEME_KEY } from './gift-card-theme';
import { AuthenticatedUser } from '../common/tenant/tenant-context';

const a: AuthenticatedUser = { userId: 'u-a', email: 'a@a.test', role: UserRole.SALON_ADMIN, tenantId: 'tenant-a' };
const b: AuthenticatedUser = { userId: 'u-b', email: 'b@b.test', role: UserRole.SALON_ADMIN, tenantId: 'tenant-b' };
const staffA: AuthenticatedUser = { userId: 's-a', email: 's@a.test', role: UserRole.STAFF, tenantId: 'tenant-a' };

function make() {
  const rows = new Map<string, unknown>();
  const k = (w: any) => `${w.tenantId_key.tenantId}|${w.tenantId_key.key}`;
  const prisma: any = {
    setting: {
      findUnique: jest.fn(async ({ where }: any) => (rows.has(k(where)) ? { value: rows.get(k(where)) } : null)),
      upsert: jest.fn(async ({ where, update, create }: any) => { rows.set(k(where), rows.has(k(where)) ? update.value : create.value); return {}; }),
    },
  };
  const audit = { log: jest.fn(async () => undefined) };
  return { svc: new GiftCardsService(prisma, audit as any, {} as any), audit, rows };
}

describe('rt526 gift card theme', () => {
  it('cleans unknown values to noir', () => {
    expect(cleanGiftTheme('rose')).toBe('rose');
    expect(cleanGiftTheme({ theme: 'emer' })).toBe('emer');
    expect(cleanGiftTheme('<script>')).toBe('noir');
    expect(cleanGiftTheme(null)).toBe('noir');
  });

  it('defaults to noir, saves per tenant and audits', async () => {
    const { svc, audit, rows } = make();
    expect(await svc.theme(a)).toEqual({ theme: 'noir' });
    await svc.setTheme(a, 'champ');
    expect(rows.get(`tenant-a|${GIFT_THEME_KEY}`)).toEqual({ theme: 'champ' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a', action: 'giftcard.theme_updated' }));
  });

  it("one salon's choice never changes another's", async () => {
    const { svc } = make();
    await svc.setTheme(a, 'rose');
    expect(await svc.theme(b)).toEqual({ theme: 'noir' });
    await svc.setTheme(b, 'emer');
    expect(await svc.theme(a)).toEqual({ theme: 'rose' });
  });

  it('staff cannot change the design', async () => {
    const { svc } = make();
    await expect(svc.setTheme(staffA, 'rose')).rejects.toBeInstanceOf(ForbiddenException);
    expect(await svc.theme(staffA)).toEqual({ theme: 'noir' });
  });
});
