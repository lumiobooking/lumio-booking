import { ForbiddenException } from '@nestjs/common';
import { TeamOnlyGuard, isLumioTeam } from './team-only.guard';

/** rt495 — the plan & report document: Lumio team only, hidden from the salon's own accounts. */
const ctx = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as never;

describe('plan & report: Lumio team only', () => {
  it('the salon owner and staff are refused', () => {
    expect(() => new TeamOnlyGuard().canActivate(ctx({ role: 'SALON_ADMIN', tenantId: 't1' }))).toThrow(ForbiddenException);
    expect(() => new TeamOnlyGuard().canActivate(ctx({ role: 'STAFF', tenantId: 't1' }))).toThrow(ForbiddenException);
    expect(() => new TeamOnlyGuard().canActivate(ctx(undefined))).toThrow(ForbiddenException);
  });

  it('Super Admin and a support account with marketing get in', () => {
    expect(new TeamOnlyGuard().canActivate(ctx({ role: 'SUPER_ADMIN' }))).toBe(true);
    expect(isLumioTeam({ role: 'SALON_ADMIN' as never, supportSession: true, supportLevel: 'content' })).toBe(true);
    expect(isLumioTeam({ role: 'SALON_ADMIN' as never, supportSession: true, supportLevel: 'full' })).toBe(true);
    expect(isLumioTeam({ role: 'SALON_ADMIN' as never, supportSession: true, supportCaps: ['marketing'] })).toBe(true);
  });

  it('a support account without the marketing permission is refused', () => {
    expect(isLumioTeam({ role: 'SALON_ADMIN' as never, supportSession: true, supportCaps: ['calendar'] })).toBe(false);
  });
});
