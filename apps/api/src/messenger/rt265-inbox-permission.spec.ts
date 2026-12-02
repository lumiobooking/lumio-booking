/**
 * rt265 — the owner's per-person "Xem tin nhắn" tick really decides the Inbox.
 * Nancy's Nails: a receptionist the owner did not give the Inbox still saw it —
 * the menu did not check the tick and the server let every staff login in.
 */
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { capabilitiesFor } from '../auth/capabilities';
import { canOpenInbox } from './chat-turns.service';
import { InboxAccessGuard, INBOX_OPEN_KEY } from './inbox-access.guard';

function ctx(user: unknown, open = false) {
  const handler = () => undefined;
  if (open) Reflect.defineMetadata(INBOX_OPEN_KEY, true, handler);
  return { getHandler: () => handler, getClass: () => class X {}, switchToHttp: () => ({ getRequest: () => ({ user }) }) } as never;
}
function guard(agents: Record<string, string[]> = {}) {
  const reads: string[] = [];
  const prisma = { messengerConnection: { findUnique: jest.fn(async ({ where }: { where: { tenantId: string } }) => { reads.push(where.tenantId); return { chatAgentIds: agents[where.tenantId] ?? [] }; }) } };
  return { g: new InboxAccessGuard(new Reflector(), prisma as never), reads };
}

describe('rt265 the rule', () => {
  it('the owner unticked "Xem tin nhắn" for a receptionist → no Inbox, even if listed in Chia turn', () => {
    const own = ['pos', 'calendar', 'bookings', 'customers'];
    expect(canOpenInbox('STAFF', 'RECEPTIONIST', own)).toBe(false);
    expect(canOpenInbox('STAFF', 'RECEPTIONIST', own, true)).toBe(false);
    expect(capabilitiesFor('STAFF' as never, 'RECEPTIONIST' as never, own)).not.toContain('inbox');
  });
  it('ticked → open, any role', () => {
    expect(canOpenInbox('STAFF', 'TECHNICIAN', ['inbox'])).toBe(true);
    expect(canOpenInbox('STAFF', 'RECEPTIONIST', ['pos', 'inbox'])).toBe(true);
  });
  it('no list of their own: the role preset (the front desk keeps the Inbox it always had)', () => {
    expect(capabilitiesFor('STAFF' as never, 'RECEPTIONIST' as never, null)).toContain('inbox');
    expect(canOpenInbox('STAFF', 'RECEPTIONIST', null)).toBe(true);
    expect(canOpenInbox('STAFF', 'TECHNICIAN', null)).toBe(false);
    expect(canOpenInbox('STAFF', 'TECHNICIAN', null, true)).toBe(true);
  });
});

describe('rt265 the server refuses, not only the menu', () => {
  it('a receptionist without the tick is refused', async () => {
    const { g } = guard();
    await expect(g.canActivate(ctx({ role: 'STAFF', staffRole: 'RECEPTIONIST', staffCaps: ['pos', 'calendar'], tenantId: 'nancy', userId: 'u1' }))).rejects.toThrow(ForbiddenException);
  });
  it('the owner, support, a ticked person and a preset receptionist pass', async () => {
    const { g } = guard();
    expect(await g.canActivate(ctx({ role: 'SALON_ADMIN', tenantId: 'nancy', userId: 'o' }))).toBe(true);
    expect(await g.canActivate(ctx({ role: 'STAFF', supportSession: true, staffCaps: [], tenantId: 'nancy', userId: 's' }))).toBe(true);
    expect(await g.canActivate(ctx({ role: 'STAFF', staffRole: 'TECHNICIAN', staffCaps: ['inbox'], tenantId: 'nancy', userId: 't' }))).toBe(true);
    expect(await g.canActivate(ctx({ role: 'STAFF', staffRole: 'RECEPTIONIST', staffCaps: null, tenantId: 'nancy', userId: 'r' }))).toBe(true);
  });
  it('the "should I show the Inbox?" question stays open to every staff login', async () => {
    const { g } = guard();
    expect(await g.canActivate(ctx({ role: 'STAFF', staffRole: 'RECEPTIONIST', staffCaps: [], tenantId: 'nancy', userId: 'u1' }, true))).toBe(true);
  });
  it('a technician listed in another salon\'s turn list is not let into this one', async () => {
    const { g, reads } = guard({ other: ['t1'] });
    await expect(g.canActivate(ctx({ role: 'STAFF', staffRole: 'TECHNICIAN', staffCaps: null, tenantId: 'nancy', userId: 't1' }))).rejects.toThrow(ForbiddenException);
    expect(reads).toEqual(['nancy']);
    const { g: g2 } = guard({ nancy: ['t1'] });
    expect(await g2.canActivate(ctx({ role: 'STAFF', staffRole: 'TECHNICIAN', staffCaps: null, tenantId: 'nancy', userId: 't1' }))).toBe(true);
  });
});
