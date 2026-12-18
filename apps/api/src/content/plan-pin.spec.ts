import { ForbiddenException, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PostReviewService } from './post-review.service';
import { PlanPinGuard } from './plan-pin.guard';
import { DEFAULT_PIN, PIN_KEY, cleanPin, newPinRow, pinMatches } from './plan-pin';

/** rt494 — the client's plan link asks for a PIN: 0000 until the team sets one. */
type Row = Record<string, unknown>;
function world() {
  const settings: Row[] = [];
  const audits: Row[] = [];
  const prisma = {
    setting: {
      findFirst: async ({ where }: { where: Row }) => settings.find((s) => Object.entries(where).every(([k, v]) => (k === 'value'
        ? (s.value as Row)?.[(v as { path: string[] }).path[0]] === (v as { equals: unknown }).equals
        : s[k] === v))) ?? null,
      create: async ({ data }: { data: Row }) => { const r = { id: `s${settings.length + 1}`, ...data }; settings.push(r); return r; },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => { const r = settings.find((s) => s.id === where.id)!; Object.assign(r, data); return r; },
    },
    auditLog: { create: async ({ data }: { data: Row }) => { audits.push(data); return data; } },
  };
  return { svc: new PostReviewService(prisma as never), settings, audits };
}
const team = (tenantId: string) => ({ userId: 'u-team', role: 'SALON_ADMIN', tenantId, supportSession: true }) as never;
const owner = (tenantId: string) => ({ userId: 'u-owner', role: 'SALON_ADMIN', tenantId }) as never;
const tokenOf = (url: string) => url.split('/plan/')[1];
const A = 'tenant-aaaa-0001'; const B = 'tenant-bbbb-0002';

function ctx(token: string, key?: string, skip = false) {
  const handler = () => undefined;
  return {
    reflector: { getAllAndOverride: () => skip } as unknown as Reflector,
    ec: { getHandler: () => handler, getClass: () => Object, switchToHttp: () => ({ getRequest: () => ({ params: { token }, headers: key ? { 'x-plan-key': key } : {}, query: {} }) }) } as never,
  };
}

describe('plan link PIN', () => {
  it('cleans PINs: 4–8 digits only', () => {
    expect(cleanPin(' 12 34 ')).toBe('1234');
    expect(cleanPin('123')).toBeNull();
    expect(cleanPin('abcd')).toBeNull();
    expect(cleanPin('123456789')).toBeNull();
    expect(pinMatches(null, DEFAULT_PIN)).toBe(true);
    expect(pinMatches(newPinRow('2468'), '0000')).toBe(false);
    expect(pinMatches(newPinRow('2468'), '2468')).toBe(true);
  });

  it('opens with 0000 by default, and the key opens the link', async () => {
    const { svc } = world();
    const t = tokenOf((await svc.ensureLink(team(A))).url);
    expect(await svc.unlock(t, '1111')).toBeNull();
    const r = await svc.unlock(t, '0000');
    expect(r?.key).toBeTruthy();
    expect(await svc.keyOk(A, t, r!.key)).toBe(true);
  });

  it('a PIN the team sets replaces 0000, is never stored in clear, and kills old keys', async () => {
    const { svc, settings, audits } = world();
    const t = tokenOf((await svc.ensureLink(team(A))).url);
    const old = (await svc.unlock(t, '0000'))!.key;
    await svc.setPin(team(A), '2468');
    expect(JSON.stringify(settings.find((s) => s.key === PIN_KEY)?.value)).not.toContain('2468');
    expect(await svc.unlock(t, '0000')).toBeNull();
    expect(await svc.keyOk(A, t, old)).toBe(false);
    const fresh = (await svc.unlock(t, '2468'))!.key;
    expect(await svc.keyOk(A, t, fresh)).toBe(true);
    expect(audits.some((a) => a.action === 'content.plan_link_pin_set' && a.tenantId === A)).toBe(true);
    // Back to the default.
    expect((await svc.setPin(team(A), '')).custom).toBe(false);
    expect(await svc.unlock(t, '0000')).not.toBeNull();
  });

  it('only the Lumio team sets or reads the PIN, and only 4–8 digits', async () => {
    const { svc } = world();
    await expect(svc.setPin(owner(A), '1234')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.pinFor(owner(A))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.setPin(team(A), '12a4')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('one salon\'s PIN and key never open another salon\'s link', async () => {
    const { svc } = world();
    const ta = tokenOf((await svc.ensureLink(team(A))).url);
    const tb = tokenOf((await svc.ensureLink(team(B))).url);
    await svc.setPin(team(A), '5555');
    expect(await svc.unlock(tb, '5555')).toBeNull(); // B still on 0000
    const keyA = (await svc.unlock(ta, '5555'))!.key;
    expect(await svc.keyOk(B, tb, keyA)).toBe(false);
  });

  it('a revoked link takes its keys with it', async () => {
    const { svc } = world();
    const t = tokenOf((await svc.ensureLink(team(A))).url);
    const key = (await svc.unlock(t, '0000'))!.key;
    await svc.revokeLink(team(A));
    expect(await svc.keyOk(A, t, key)).toBe(false);
    expect(await svc.unlock(t, '0000')).toBeNull();
  });

  it('the guard refuses a live link without the key, lets the PIN route and dead links through', async () => {
    const { svc } = world();
    const t = tokenOf((await svc.ensureLink(team(A))).url);
    const no = ctx(t);
    await expect(new PlanPinGuard(no.reflector, svc).canActivate(no.ec)).rejects.toBeInstanceOf(UnauthorizedException);
    const key = (await svc.unlock(t, '0000'))!.key;
    const yes = ctx(t, key);
    expect(await new PlanPinGuard(yes.reflector, svc).canActivate(yes.ec)).toBe(true);
    const skip = ctx(t, undefined, true);
    expect(await new PlanPinGuard(skip.reflector, svc).canActivate(skip.ec)).toBe(true);
    const dead = ctx('AAAAAAAAAAAAAAAA');
    expect(await new PlanPinGuard(dead.reflector, svc).canActivate(dead.ec)).toBe(true);
  });
});
