import { readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException } from '@nestjs/common';
import { cleanStockLinks, consumeForSale, restoreForRef, usageOf } from './stock-links';
import { MenuService } from '../menu/menu.service';

/**
 * rt305 — selling takes supplies out of the Kho vật tư by itself, a voided
 * bill puts them back once, the owner hears when one runs low, and one salon's
 * dishes can never touch another salon's stock.
 */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function fakeDb() {
  const items: Row[] = [
    { id: 'beer', tenantId: 'A', name: 'bia ken cao', unit: 'chai', stockQty: 12, lowStockThreshold: 10, isActive: true },
    { id: 'fish', tenantId: 'A', name: 'cá ngừ', unit: 'phần', stockQty: 1, lowStockThreshold: 0, isActive: true },
    { id: 'beerB', tenantId: 'B', name: 'bia B', unit: 'chai', stockQty: 50, lowStockThreshold: 5, isActive: true },
  ];
  const moves: Row[] = [];
  const tenants: string[] = [];
  const db = {
    supplyItem: {
      findMany: async ({ where }: Row) => { tenants.push(where.tenantId); return items.filter((i) => i.tenantId === where.tenantId && where.id.in.includes(i.id)); },
      updateMany: async ({ where, data }: Row) => {
        tenants.push(where.tenantId);
        const hit = items.filter((i) => i.id === where.id && i.tenantId === where.tenantId && (where.stockQty === undefined || i.stockQty === where.stockQty));
        for (const i of hit) i.stockQty = typeof data.stockQty === 'number' ? data.stockQty : i.stockQty + data.stockQty.increment;
        return { count: hit.length };
      },
    },
    supplyMovement: {
      findMany: async ({ where }: Row) => { tenants.push(where.tenantId); return moves.filter((m) => m.tenantId === where.tenantId && m.ref === where.ref); },
      create: async ({ data }: Row) => { moves.push(data); return data; },
    },
  };
  return { db, items, moves, tenants };
}

describe('rt305 dishes take supplies when the bill is paid', () => {
  it('links are cleaned: whole numbers, one row per supply, at most 6', () => {
    expect(cleanStockLinks([{ supplyItemId: 'a', qty: 1 }, { supplyItemId: 'a', qty: 2.4 }, { supplyItemId: 'b', qty: 0 }, { qty: 3 }, 'x'])).toEqual([{ supplyItemId: 'a', qty: 3 }]);
    expect(cleanStockLinks(Array.from({ length: 9 }, (_, i) => ({ supplyItemId: `s${i}`, qty: 1 })))).toHaveLength(6);
    expect([...usageOf([{ quantity: 3, links: [{ supplyItemId: 'beer', qty: 1 }] }, { quantity: 2, links: [{ supplyItemId: 'beer', qty: 2 }, { supplyItemId: 'fish', qty: 1 }] }])]).toEqual([['beer', 7], ['fish', 2]]);
  });

  it('paying takes stock out, logs it against the bill, never below 0, and reports what just ran low', async () => {
    const { db, items, moves } = fakeDb();
    const low = await consumeForSale(db as never, 'A', 'u1', [
      { quantity: 3, links: [{ supplyItemId: 'beer', qty: 1 }] },
      { quantity: 2, links: [{ supplyItemId: 'fish', qty: 1 }] },
    ], 'order:o1', 'Bán · Bill #12 · Bàn 5');
    expect(items.find((i) => i.id === 'beer')!.stockQty).toBe(9);
    expect(items.find((i) => i.id === 'fish')!.stockQty).toBe(0);
    expect(moves).toEqual([
      expect.objectContaining({ tenantId: 'A', supplyItemId: 'beer', delta: -3, reason: 'USE', ref: 'order:o1', note: 'Bán · Bill #12 · Bàn 5' }),
      expect.objectContaining({ tenantId: 'A', supplyItemId: 'fish', delta: -1, reason: 'USE', ref: 'order:o1', note: expect.stringContaining('thiếu 1') }),
    ]);
    // Both just reached their warning level (beer 12 → 9, warn at 10; fish 1 → 0, warn at 0).
    expect(low.map((l) => l.name)).toEqual(['bia ken cao', 'cá ngừ']);
    // Already low before this bill: not reported again.
    expect(await consumeForSale(db as never, 'A', 'u1', [{ quantity: 1, links: [{ supplyItemId: 'beer', qty: 1 }] }], 'order:o9', 'Bán')).toEqual([]);
  });

  it('a voided bill puts back exactly what was taken, only once', async () => {
    const { db, items } = fakeDb();
    await consumeForSale(db as never, 'A', 'u1', [{ quantity: 2, links: [{ supplyItemId: 'beer', qty: 1 }, { supplyItemId: 'fish', qty: 3 }] }], 'order:o2', 'Bán');
    expect(items.map((i) => i.stockQty)).toEqual([10, 0, 50]);
    expect(await restoreForRef(db as never, 'A', 'order:o2', 'u1', 'Trả kho')).toBe(2);
    expect(items.map((i) => i.stockQty)).toEqual([12, 1, 50]);
    expect(await restoreForRef(db as never, 'A', 'order:o2', 'u1', 'Trả kho')).toBe(0);
    expect(items.map((i) => i.stockQty)).toEqual([12, 1, 50]);
  });

  it("one salon's dish never touches another salon's stock, nor puts back its bill", async () => {
    const { db, items, moves, tenants } = fakeDb();
    await consumeForSale(db as never, 'A', 'u1', [{ quantity: 5, links: [{ supplyItemId: 'beerB', qty: 1 }] }], 'order:o3', 'Bán');
    expect(items.find((i) => i.id === 'beerB')!.stockQty).toBe(50);
    expect(moves).toHaveLength(0);
    await consumeForSale(db as never, 'B', 'u2', [{ quantity: 1, links: [{ supplyItemId: 'beerB', qty: 1 }] }], 'order:o4', 'Bán');
    expect(await restoreForRef(db as never, 'A', 'order:o4', 'u1', 'x')).toBe(0);
    expect(items.find((i) => i.id === 'beerB')!.stockQty).toBe(49);
    expect(tenants.every((t) => t === 'A' || t === 'B')).toBe(true);
  });

  it("saving a dish refuses another salon's supply", async () => {
    const prisma: Row = {
      menuItem: { findFirst: async () => ({ id: 'm1', tenantId: 'A', priceCents: 23000 }), updateMany: jest.fn(async () => ({ count: 1 })) },
      supplyItem: { findMany: async ({ where }: Row) => [{ id: 'beer', tenantId: 'A' }, { id: 'beerB', tenantId: 'B' }].filter((s) => s.tenantId === where.tenantId && where.id.in.includes(s.id)) },
    };
    const svc = new MenuService(prisma as never, { log: async () => undefined } as never);
    const user = { userId: 'own', tenantId: 'A', role: 'SALON_ADMIN' } as never;
    await expect(svc.update(user, 'm1', { stockLinks: [{ supplyItemId: 'beerB', qty: 1 }] })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.menuItem.updateMany).not.toHaveBeenCalled();
    await svc.update(user, 'm1', { stockLinks: [{ supplyItemId: 'beer', qty: 1 }] });
    expect(prisma.menuItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'm1', tenantId: 'A' }, data: expect.objectContaining({ stockLinks: [{ supplyItemId: 'beer', qty: 1 }] }) }));
  });

  it('wired in: paying a table bill takes stock; void, full refund and delete put it back; the guest never sees the links', () => {
    const rest = readFileSync(join(__dirname, '..', 'restaurant', 'restaurant.service.ts'), 'utf8');
    expect(rest).toMatch(/await this\.takeSupplies\(tenantId, user\.userId, live, order,/);
    const pos = readFileSync(join(__dirname, '..', 'pos', 'pos.service.ts'), 'utf8');
    expect(pos.match(/await this\.suppliesBack\(tx, tenantId, id, user\.userId, order\.orderNumber\)/g)).toHaveLength(3);
    const pub = readFileSync(join(__dirname, '..', 'public', 'public-salon.controller.ts'), 'utf8');
    expect(pub).toMatch(/select: \{ id: true, name: true, category: true, priceCents: true, description: true, imageUrl: true \}/);
  });
});
