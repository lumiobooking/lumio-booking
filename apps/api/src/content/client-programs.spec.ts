import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { defaultsFor, programsFor, viewOf } from './client-programs';
import { ClientProgramsService } from './client-programs.service';

describe('client programs (rt562)', () => {
  it('is off by default — the client sees nothing until the team switches it on', () => {
    const cfg = programsFor(null, 'NAIL', false);
    expect(cfg.enabled).toBe(false);
    expect(cfg.rows.length).toBeGreaterThan(5);
    expect(viewOf(cfg)).toBeNull();
    expect(viewOf({ ...cfg, enabled: true })?.rows.length).toBe(cfg.rows.length);
  });

  it('writes each trade in its own words', () => {
    const txt = (k: string, vnd = false) => JSON.stringify(defaultsFor(k, vnd));
    expect(txt('NAIL')).toMatch(/nail/i);
    expect(txt('NAIL', true)).toMatch(/móng/);
    for (const k of ['MASSAGE', 'SPA', 'CAFE', 'RESTAURANT', 'DENTAL', 'SERVICE']) expect(txt(k)).not.toMatch(/móng|gel|pedicure/i);
    expect(txt('LASH')).toMatch(/mi/);
    expect(txt('CAFE')).toMatch(/ly/);
  });

  it('a Vietnamese shop reads đồng, never dollars', () => {
    const s = JSON.stringify(defaultsFor('CAFE', true));
    expect(s).toMatch(/đ/);
    expect(s).not.toMatch(/\$/);
  });

  it('never offers a gift for a Google review (Google policy)', () => {
    for (const k of ['NAIL', 'LASH', 'HAIR', 'MASSAGE', 'CAFE', 'RESTAURANT', 'DENTAL', 'SERVICE']) {
      expect(JSON.stringify(defaultsFor(k, false))).not.toMatch(/đánh giá|review/i);
    }
  });

  it('hidden rows stay off the link', () => {
    const cfg = programsFor({ enabled: true, rows: [{ name: 'A', offer: 'x', why: 'y', on: true }, { name: 'B', offer: 'x', why: 'y', on: false }] }, 'NAIL', false);
    expect(viewOf(cfg)?.rows.map((r) => r.name)).toEqual(['A']);
  });

  describe('service', () => {
    const store = new Map<string, unknown>();
    const prisma: any = {
      tenant: { findUnique: async ({ where }: any) => ({ market: where.id === 't-vn' ? 'VN' : 'US', businessType: where.id === 't-vn' ? 'RESTAURANT' : 'SALON' }) },
      setting: {
        findFirst: async ({ where }: any) => (store.has(`${where.tenantId}:${where.key}`) ? { value: store.get(`${where.tenantId}:${where.key}`) } : where.key === 'industry' && where.tenantId === 't-vn' ? { value: { key: 'CAFE' } } : null),
        upsert: async ({ where, create }: any) => { store.set(`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`, create.value); },
      },
      auditLog: { create: async () => undefined },
    };
    const svc = new ClientProgramsService(prisma);
    const team = (tenantId: string): any => ({ userId: 'u1', email: 'a@lumio', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
    const owner = (tenantId: string): any => ({ userId: 'o1', email: 'o@x', role: UserRole.SALON_ADMIN, tenantId });

    it('the salon owner cannot edit; the team can', async () => {
      await expect(svc.saveForUser(owner('t-us'), { enabled: true })).rejects.toBeInstanceOf(ForbiddenException);
      const r = await svc.saveForUser(team('t-us'), { enabled: true });
      expect(r.config.enabled).toBe(true);
    });

    it('one salon switching on never shows on another salon\'s link', async () => {
      await svc.saveForUser(team('t-us'), { enabled: true });
      expect((await svc.viewForLink('t-us')).programs).not.toBeNull();
      expect((await svc.viewForLink('t-vn')).programs).toBeNull();
    });

    it('reset brings back the trade\'s own set in its own money', async () => {
      const r = await svc.saveForUser(team('t-vn'), { reset: true, enabled: false });
      expect(r.trade).toBe('CAFE');
      expect(JSON.stringify(r.config.rows)).not.toMatch(/\$/);
    });
  });
});

describe('client programs wording by market (rt566)', () => {
  it('US/CA/AU owners read the trade words in English', () => {
    const us = defaultsFor('NAIL', false);
    const names = us.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['New client', 'Membership', 'Punch card', 'Gift card online', 'Holiday gift card', 'Birthday']));
    const all = JSON.stringify(us);
    expect(all).toMatch(/checkout/);
    expect(all).toMatch(/10am–2pm/);
    expect(all).not.toMatch(/Zalo/);
  });
  it('Vietnam keeps plain Vietnamese', () => {
    const vn = defaultsFor('NAIL', true).map((r) => r.name);
    expect(vn).toContain('Khách mới đến thử');
    expect(vn).not.toContain('New client');
  });
});

describe('Vietnam spa / gội đầu (rt568)', () => {
  it('a spa in Vietnam reads Sài Gòn offers in đồng, with Zalo and no nail words', () => {
    const s = JSON.stringify(defaultsFor('SPA', true));
    expect(s).toMatch(/gội/);
    expect(s).toMatch(/Zalo/);
    expect(s).not.toMatch(/\$|móng|nail|gel|pedicure/i);
  });
  it('a spa in the US keeps the US set', () => {
    expect(JSON.stringify(defaultsFor('SPA', false))).not.toMatch(/Zalo/);
  });
});
