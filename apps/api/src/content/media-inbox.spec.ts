/**
 * rt647 — the shop owner's own door into the library ("Gửi ảnh, video cho Lumio").
 * What must hold: only the owner opens it; it reads and writes ONLY the token's tenant; a shop Lumio keeps no plan
 * for is told so and cannot upload; the view carries no file ids or reasons; the "before" tick survives.
 */
import { ForbiddenException } from '@nestjs/common';
import { PlanDraftService } from './plan-draft.service';
import { MediaInboxController } from './media-inbox.controller';
import { planDaysOf, slotFoldersFor, foldersFor, SLOT_DAY, SLOT_FOLDERS } from './plan-folders';
import { wantedFolders } from './plan-draft';

const owner = (tenantId: string) => ({ userId: 'u1', tenantId, role: 'SALON_ADMIN' }) as never;
const staff = (tenantId: string) => ({ userId: 'u2', tenantId, role: 'STAFF', staffRole: 'TECHNICIAN' }) as never;

const make = (o: { assets?: number } = {}) => {
  const wheres: Record<string, unknown>[] = [];
  const note = (w: unknown) => { wheres.push((w as { where: Record<string, unknown> }).where); };
  const prisma = {
    setting: { findFirst: jest.fn(async (a: { where: { key: string } }) => { note(a); return null; }) },
    scheduledPost: { findMany: jest.fn(async (a: unknown) => { note(a); return []; }) },
    autopilotAsset: { findMany: jest.fn(async (a: unknown) => { note(a); return []; }), count: jest.fn(async (a: unknown) => { note(a); return o.assets ?? 0; }) },
    tenant: { findUnique: jest.fn(async () => ({ name: 'Shop', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL' })) },
  };
  return { svc: new PlanDraftService(prisma as never, {} as never), wheres };
};

describe('rt647 — the shop inbox', () => {
  it('is the owner\'s only: a technician is turned away, on the view and on the upload gate', async () => {
    const { svc } = make({ assets: 3 });
    await expect(svc.inbox(staff('t1'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.inboxGate(staff('t1'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('a shop with no plan and no library is told so, and cannot upload', async () => {
    const { svc } = make();
    expect(await svc.inbox(owner('t1'))).toEqual({ open: false, asks: [], folders: [], faces: 0 });
    await expect(svc.inboxGate(owner('t1'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('never reads another tenant: every tenant-scoped query carries the token\'s tenant', async () => {
    const { svc, wheres } = make({ assets: 2 });
    const v = await svc.inbox(owner('tenant-A'));
    expect(v.open).toBe(true);
    const scoped = wheres.filter((w) => 'tenantId' in w);
    expect(scoped.length).toBeGreaterThan(3);
    expect(scoped.every((w) => w.tenantId === 'tenant-A')).toBe(true);
    expect(wheres.every((w) => 'tenantId' in w)).toBe(true);
  });

  it('shows the trade\'s folders with no file ids, items or reasons', async () => {
    const { svc } = make({ assets: 2 });
    const v = await svc.inbox(owner('t1'));
    expect(v.folders.map((f) => f.name)).toEqual(['Thành phẩm', 'Quá trình', 'Không gian', 'Đội ngũ', 'Sản phẩm', 'Khuyến mãi', 'Khách hàng']);
    for (const f of v.folders) expect(Object.keys(f).sort()).toEqual(['ask', 'clips', 'guide', 'key', 'name', 'photos', 'put', 'short', 'state']);
    // rt668: what to shoot is said without camera technique
    for (const f of v.folders) { expect(f.ask.length).toBeGreaterThan(10); expect(f.ask).not.toMatch(/góc|độ sáng|đủ sáng|giây|quay dọc|ống kính|nền sạch/i); }
  });

  it('the upload goes through the gate first, then the library\'s own door, with the user from the token', async () => {
    const order: string[] = [];
    const drafts = { inboxGate: jest.fn(async () => { order.push('gate'); }), inbox: jest.fn() };
    const bin = { addAssets: jest.fn(async () => { order.push('add'); return { added: 1 }; }) };
    const c = new MediaInboxController(drafts as never, bin as never);
    const u = owner('t9'); const body = { items: [{ url: 'https://x/y.jpg' }], folder: 'Thành phẩm', before: true };
    expect(await c.add(u, body)).toEqual({ added: 1 });
    expect(order).toEqual(['gate', 'add']);
    expect(bin.addAssets).toHaveBeenCalledWith(u, body);
    drafts.inboxGate.mockRejectedValueOnce(new ForbiddenException('x'));
    await expect(c.add(u, body)).rejects.toBeInstanceOf(ForbiddenException);
    expect(bin.addAssets).toHaveBeenCalledTimes(1);
  });
});

describe('rt647 — the plan and the folders read as one', () => {
  it('every one of the fifteen subjects feeds a folder, and every folder is fed', () => {
    for (const trade of ['NAIL', 'RESTAURANT', 'DENTAL', 'GARDEN']) {
      const defs = foldersFor(trade);
      const days = defs.flatMap((d) => planDaysOf(d.key, defs));
      expect(days.sort((a, b) => a - b)).toEqual(Object.values(SLOT_DAY).sort((a, b) => a - b));
      // a clinic's "Thiết bị" is nobody's first folder since its home-care tips moved to results: it only stands in (days 15, 19)
      for (const d of defs) expect([trade, d.key, planDaysOf(d.key, defs).length > 0]).toEqual([trade, d.key, !(trade === 'DENTAL' && d.key === 'product')]);
    }
  });
  it('a nail shop\'s finished work feeds days 3 · 7 · 9 · 15 · 25 · 29', () => {
    expect(planDaysOf('main', foldersFor('NAIL'))).toEqual([3, 7, 9, 15, 25, 29]);
    expect(planDaysOf('product', foldersFor('NAIL'))).toEqual([19]);
  });
  it('a clinic\'s home-care tips are drawn over a result, its machines second — other trades keep the product first', () => {
    expect(slotFoldersFor('home', foldersFor('DENTAL'))).toEqual({ first: 'main', alt: 'product' });
    expect(slotFoldersFor('home', foldersFor('NAIL'))).toEqual(SLOT_FOLDERS.home);
    expect(slotFoldersFor('home')).toEqual(SLOT_FOLDERS.home);
    const e = { pillar: 'education', topic: 'Chăm sóc sau khi tẩy trắng', detail: 'Chủ đề: Mẹo chăm sóc tại nhà · Mục tiêu: Giá trị hữu ích' };
    expect(wantedFolders(e, foldersFor('DENTAL'))).toEqual({ first: 'main', alt: 'product', strict: true });
    expect(wantedFolders(e, foldersFor('NAIL'))).toEqual({ first: 'product', alt: 'main', strict: true });
    expect(planDaysOf('product', foldersFor('DENTAL'))).toEqual([]);
  });
});
