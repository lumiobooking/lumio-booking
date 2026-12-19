import { designQuoteText, endShiftMinutes } from './design-photos';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { DesignsService } from './designs.service';
import { cleanDesignInput, cleanDesignSettings, defaultDesignSettings, designRange, storagePath, UNSURE } from './design-photos';

describe('rt469 — design photo menu (pure)', () => {
  it('nail, lash and hair start on with three levels; others off', () => {
    expect(defaultDesignSettings('NAIL').enabled).toBe(true);
    expect(defaultDesignSettings('NAIL').levels.map((l) => l.key)).toEqual(['simple', 'medium', 'full']);
    expect(defaultDesignSettings('LASH').levels).toHaveLength(3);
    expect(defaultDesignSettings('RESTAURANT').enabled).toBe(false);
    expect(defaultDesignSettings('MASSAGE').levels).toEqual([]);
  });

  it('cleans what an owner saves', () => {
    const s = cleanDesignSettings({ enabled: true, showPrices: true, levels: [
      { name: '  Đơn giản ', minCents: 1000, maxCents: 500, minutes: 999 },
      { name: '' },
      { key: 'unsure', name: 'Hmm', minCents: -5, maxCents: 300 },
      { name: 'Đơn giản', minCents: 0, maxCents: 0 },
    ] }, 'NAIL');
    expect(s.levels).toHaveLength(3);
    expect(s.levels[0]).toMatchObject({ key: 'don-gian', name: 'Đơn giản', minCents: 500, maxCents: 1000, minutes: 240 });
    expect(s.levels[1].key).not.toBe(UNSURE);
    expect(s.levels[1].minCents).toBe(0);
    expect(new Set(s.levels.map((l) => l.key)).size).toBe(3);
  });

  it('a missing setting is the trade default', () => {
    expect(cleanDesignSettings(null, 'NAIL')).toEqual(defaultDesignSettings('NAIL'));
  });

  it('the range: a level, or the whole span for "not sure"', () => {
    const s = defaultDesignSettings('NAIL');
    expect(designRange(s, 'medium')).toEqual({ minCents: 1500, maxCents: 2500, minutes: 20, name: 'Medium' });
    expect(designRange(s, UNSURE)).toMatchObject({ minCents: 500, maxCents: 5000, minutes: 0 });
    expect(designRange(s, 'nope')).toBeNull();
    expect(designRange({ ...s, showPrices: false }, 'medium')).toBeNull();
  });

  it('only this salon\'s own uploads are kept; at most three', () => {
    const p = 'https://cdn.x.com/t1/';
    const s = defaultDesignSettings('NAIL');
    const r = cleanDesignInput({
      photos: [`${p}a.jpg`, 'https://evil.com/t1/b.jpg', `https://cdn.x.com/t2/c.jpg`, `${p}../t2/x.jpg`, `${p}a.jpg`, `${p}d.png`, `${p}e.webp`, `${p}f.jpg`],
      level: 'medium', note: '  nude   base ',
    }, s, p);
    expect(r.photos).toEqual([`${p}a.jpg`, `${p}d.png`, `${p}e.webp`]);
    expect(r.level).toBe('medium');
    expect(r.note).toBe('nude base');
    expect(cleanDesignInput({ photos: [`${p}a.jpg`], level: 'x' }, s, p).level).toBeNull();
    expect(cleanDesignInput({ photos: [`${p}a.jpg`] }, s, '').photos).toEqual([]);
  });

  it('storage paths are only ever our own', () => {
    expect(storagePath('https://cdn.x.com/t1/a.jpg', 'https://cdn.x.com')).toBe('t1/a.jpg');
    expect(storagePath('https://other.com/t1/a.jpg', 'https://cdn.x.com')).toBeNull();
    expect(storagePath('https://cdn.x.com/t1/../a.jpg', 'https://cdn.x.com')).toBeNull();
  });
});

// ----------------------------------------------------------------- service

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function make(opts: { apptTenant?: string; assigned?: string | null; myStaffId?: string } = {}) {
  const appts: Row[] = [
    { id: 'a1', tenantId: opts.apptTenant ?? 'tA', status: AppointmentStatus.CONFIRMED, startTime: new Date(Date.now() + 86400_000), priceCents: 6200, currency: 'USD', assignedStaffId: opts.assigned ?? 's1', assignedStaff: { firstName: 'Lisa' }, tenant: { name: 'A' } },
  ];
  const designs: Row[] = [];
  const db: Row = {
    tenant: { findUnique: jest.fn(async () => ({ businessType: 'SALON', currency: 'USD' })) },
    setting: { findUnique: jest.fn(async () => null), upsert: jest.fn(async () => ({})) },
    staffMember: { findFirst: jest.fn(async ({ where }: Row) => (where.userId === 'u-tech' ? { id: opts.myStaffId ?? 's2' } : null)) },
    appointment: {
      findUnique: jest.fn(async ({ where }: Row) => appts.find((a) => a.id === where.id) ?? null),
      findFirst: jest.fn(async ({ where }: Row) => appts.find((a) => a.id === where.id && a.tenantId === where.tenantId) ?? null),
    },
    appointmentDesign: {
      findFirst: jest.fn(async ({ where }: Row) => designs.find((d) => d.appointmentId === where.appointmentId && d.tenantId === where.tenantId) ?? null),
      upsert: jest.fn(async ({ where, create, update }: Row) => {
        let d = designs.find((x) => x.appointmentId === where.appointmentId);
        if (!d) { d = { ...create }; designs.push(d); } else Object.assign(d, Object.fromEntries(Object.entries(update).filter(([, v]) => !(v && typeof v === 'object' && 'increment' in (v as object)))));
        return d;
      }),
      updateMany: jest.fn(async ({ where, data }: Row) => {
        const hit = designs.filter((d) => d.appointmentId === where.appointmentId && d.tenantId === where.tenantId);
        hit.forEach((d) => Object.assign(d, data));
        return { count: hit.length };
      }),
      findMany: jest.fn(async () => []),
    },
  };
  const uploads: Row = { publicBase: jest.fn(async () => 'https://cdn.x.com'), uploadDataUrl: jest.fn(async (t: string) => `https://cdn.x.com/${t}/new.jpg`), deletePaths: jest.fn(async () => ({ deleted: 0, failed: 0 })) };
  const bookings: Row = { appointmentIdFromToken: (t: string) => (t === 'good' ? 'a1' : null) };
  const audit: Row = { log: jest.fn(async () => undefined) };
  const svc = new DesignsService({ ...db } as never, audit, uploads, bookings);
  return { svc, db, designs, uploads, audit };
}

const owner = (tenantId: string) => ({ userId: 'u-own', role: UserRole.SALON_ADMIN, tenantId } as never);
const tech = { userId: 'u-tech', role: UserRole.STAFF, tenantId: 'tA', staffRole: 'TECHNICIAN' } as never;

describe('rt469 — design photos, scoped to one salon and one appointment', () => {
  it('a bad link reads nothing', async () => {
    const { svc } = make();
    await expect(svc.publicGet('bad')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rt517: the client sends photos and a note — a level from an old page is ignored', async () => {
    const { svc, designs, audit } = make();
    const r = await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg', 'https://cdn.x.com/tB/p2.jpg'], level: 'medium', note: 'nude' });
    expect(r.design?.photos).toEqual(['https://cdn.x.com/tA/p1.jpg']);
    expect(designs[0]).toMatchObject({ tenantId: 'tA', appointmentId: 'a1', level: null, priceMinCents: null, priceMaxCents: null, extraMinutes: 0, seenAt: null });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tA', action: 'design.sent' }));
  });

  it('a photo is stored in the appointment\'s own salon folder', async () => {
    const { svc, uploads } = make();
    await svc.publicPhoto('good', 'data:image/png;base64,AAAA');
    expect(uploads.uploadDataUrl).toHaveBeenCalledWith('tA', expect.any(String));
  });

  it('another salon cannot read or mark it', async () => {
    const { svc } = make();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    await expect(svc.get(owner('tB'), 'a1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.markSeen(owner('tB'), 'a1')).rejects.toBeInstanceOf(NotFoundException);
    expect(await svc.get(owner('tA'), 'a1')).toMatchObject({ photos: ['https://cdn.x.com/tA/p1.jpg'] });
  });

  it('a technician sees only her own appointment', async () => {
    const other = make({ assigned: 's1', myStaffId: 's2' });
    await other.svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    await expect(other.svc.get(tech, 'a1')).rejects.toBeInstanceOf(ForbiddenException);
    const mine = make({ assigned: 's2', myStaffId: 's2' });
    await mine.svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    await mine.svc.markSeen(tech, 'a1');
    expect(mine.designs[0].seenBy).toBe('u-tech');
  });

  it('sending again asks the tech to look again', async () => {
    const { svc, designs } = make();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    await svc.markSeen(owner('tA'), 'a1');
    expect(designs[0].seenAt).toBeTruthy();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p2.jpg'] });
    expect(designs[0].seenAt).toBeNull();
  });

  it('the calendar list is filtered by tenant (and by tech)', async () => {
    const { svc, db } = make({ assigned: 's2', myStaffId: 's2' });
    await svc.list(tech);
    const where = db.appointmentDesign.findMany.mock.calls[0][0].where;
    expect(where.tenantId).toBe('tA');
    expect(where.appointment).toMatchObject({ tenantId: 'tA', assignedStaffId: 's2' });
  });
});

describe('rt517 — the salon picks the level', () => {
  function withEnd() {
    const m = make({ assigned: 's2', myStaffId: 's2' });
    const start = new Date(Date.now() + 86400_000);
    const appt: Row = { id: 'a1', tenantId: 'tA', status: AppointmentStatus.CONFIRMED, startTime: start, endTime: new Date(start.getTime() + 60 * 60_000), assignedStaffId: 's2', currency: 'USD', customer: { firstName: 'Lisa', phone: '+15125550100' }, assignedStaff: { firstName: 'Kim' }, tenant: { name: 'Amy Nails', timezone: 'America/Chicago', market: 'US' }, priceCents: 6200, addons: [{ kind: 'service', name: 'Chrome', priceCents: 1000, durationMinutes: 10 }] };
    m.db.appointment.findFirst = jest.fn(async ({ where }: Row) => (where.id === 'a1' && where.tenantId === 'tA' ? appt : where.id === undefined ? null : null));
    m.db.appointment.updateMany = jest.fn(async ({ data }: Row) => { Object.assign(appt, data); return { count: 1 }; });
    return { ...m, appt };
  }

  it('picks a level: the time goes on the appointment, the range on the design', async () => {
    const { svc, designs, appt } = withEnd();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    const end0 = new Date(appt.endTime).getTime();
    const r = await svc.setLevel(tech, 'a1', { level: 'full' });
    expect(designs[0]).toMatchObject({ level: 'full', levelBy: 'salon', priceMinCents: 3000, priceMaxCents: 5000, minutesApplied: 40 });
    expect(new Date(appt.endTime).getTime() - end0).toBe(40 * 60_000);
    expect(r.shiftMinutes).toBe(40);
    // the level is a line on the visit, priced at the low end, and the visit's price follows
    expect(appt.addons).toEqual([expect.objectContaining({ name: 'Chrome' }), expect.objectContaining({ kind: 'design', name: 'Design · Full art', priceCents: 3000, durationMinutes: 40, rangeMaxCents: 5000 })]);
    expect(appt.priceCents).toBe(9200);
    // a smaller level moves the end back by the difference, not again from scratch
    await svc.setLevel(tech, 'a1', { level: 'simple' });
    expect(new Date(appt.endTime).getTime() - end0).toBe(10 * 60_000);
    expect(appt.addons.filter((l: Row) => l.kind === 'design')).toHaveLength(1);
    expect(appt.priceCents).toBe(6700);
    // taking the level off puts the time back
    await svc.setLevel(tech, 'a1', { level: null });
    expect(new Date(appt.endTime).getTime()).toBe(end0);
    expect(appt.priceCents).toBe(6200);
    expect(appt.addons).toEqual([expect.objectContaining({ name: 'Chrome' })]);
    expect(designs[0]).toMatchObject({ level: null, levelBy: null, minutesApplied: 0 });
  });

  it('the client sees the level only once the salon picked it', async () => {
    const { svc } = withEnd();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'], level: 'medium' });
    expect((await svc.publicGet('good')).design).toMatchObject({ level: null, priceMinCents: null });
    await svc.setLevel(tech, 'a1', { level: 'medium' });
    expect((await svc.publicGet('good')).design).toMatchObject({ level: 'medium', priceMinCents: 1500, priceMaxCents: 2500 });
  });

  it('another salon cannot pick a level, and an unknown level is refused', async () => {
    const { svc } = withEnd();
    await svc.publicSave('good', { photos: ['https://cdn.x.com/tA/p1.jpg'] });
    await expect(svc.setLevel(owner('tB'), 'a1', { level: 'full' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.setLevel(tech, 'a1', { level: 'gold' })).rejects.toThrow('Unknown level');
  });

  it('the quote text keeps prices private when the salon does', () => {
    const base = { salon: 'Amy Nails', first: 'Lisa', tech: 'Kim', level: 'Full art', minCents: 3000, maxCents: 5000, minutes: 40, currency: 'USD', when: 'Sat 12/20, 2:00 PM', vi: false };
    expect(designQuoteText({ ...base, showPrice: true })).toContain('$30–$50');
    expect(designQuoteText({ ...base, showPrice: false })).not.toContain('$');
    expect(designQuoteText({ ...base, showPrice: true, vi: true })).toContain('Kim đã xem mẫu');
    expect(endShiftMinutes(40, 10)).toBe(-30);
  });
});

describe('rt471 — only trades where a client brings a picture', () => {
  it('massage, spa, restaurants never get it, even if it was stored as on', () => {
    for (const t of ['MASSAGE', 'SPA', 'DENTAL', 'RESTAURANT', 'CAFE', 'SERVICE']) {
      expect(cleanDesignSettings({ enabled: true, showPrices: true, levels: [{ name: 'X', minCents: 0, maxCents: 100 }] }, t)).toEqual({ enabled: false, showPrices: true, levels: [] });
    }
    for (const t of ['NAIL', 'LASH', 'HAIR']) expect(cleanDesignSettings(null, t).enabled).toBe(true);
  });

  it('a massage salon\'s booking page shows no "send a design" card, and the owner cannot switch it on', async () => {
    const { svc, db } = make();
    db.tenant.findUnique = jest.fn(async () => ({ businessType: 'SALON', currency: 'USD' }));
    db.setting.findUnique = jest.fn(async ({ where }: Row) => (where.tenantId_key.key === 'industry' ? { value: { key: 'MASSAGE' } } : where.tenantId_key.key === 'design_photos' ? { value: { enabled: true, levels: [{ name: 'X' }] } } : null));
    const g = await svc.publicGet('good');
    expect(g.enabled).toBe(false);
    expect(g.open).toBe(false);
    await expect(svc.saveSettings(owner('tA'), { enabled: true })).rejects.toThrow('only for nail');
  });
});

describe('rt472 — the design menu before booking', () => {
  it('a nail salon says it takes designs and the fee span; an unknown salon says nothing', async () => {
    const { svc, db } = make();
    db.tenant.findFirst = jest.fn(async ({ where }: Row) => (where.slug === 'vyvy' ? { id: 'tA', currency: 'USD' } : null));
    expect(await svc.publicMenu('vyvy')).toEqual({ enabled: true, currency: 'USD', minCents: 500, maxCents: 5000 });
    expect(await svc.publicMenu('nope')).toEqual({ enabled: false });
  });
  it('a massage salon never says it', async () => {
    const { svc, db } = make();
    db.tenant.findFirst = jest.fn(async () => ({ id: 'tA', currency: 'USD' }));
    db.setting.findUnique = jest.fn(async ({ where }: Row) => (where.tenantId_key.key === 'industry' ? { value: { key: 'MASSAGE' } } : null));
    expect(await svc.publicMenu('x')).toEqual({ enabled: false });
  });
});

describe('rt473 — the menu never asks the tenant row for a currency (it has none)', () => {
  it('selects only the id, and reads the currency from the salon settings', async () => {
    const { svc, db } = make();
    db.tenant.findFirst = jest.fn(async () => ({ id: 'tA' }));
    db.setting.findUnique = jest.fn(async ({ where }: Row) => (where.tenantId_key.key === 'booking_rules' ? { value: { currency: 'aud' } } : null));
    const r = await svc.publicMenu('fremantle');
    expect(db.tenant.findFirst.mock.calls[0][0].select).toEqual({ id: true });
    expect(r).toMatchObject({ enabled: true, currency: 'AUD' });
  });
});
