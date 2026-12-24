import { GiftCardsService, listWhere } from './gift-cards.service';
import { UserRole } from '@prisma/client';

/**
 * rt616: on 21/12/2026 every gift card without a note vanished from the
 * salon's list (Nails5stars saw 2 of its cards). The filter that hides unpaid
 * online orders was written so that SQL dropped NULL notes too. These tests
 * read the filter the way the database does.
 */
describe('rt616 — a gift card with no note is on the salon\'s list', () => {
  type Card = { id: string; tenantId: string; note: string | null; status: string; createdAt: Date };
  // SQL three-valued logic for the shapes the filter uses: a comparison with NULL is unknown, NOT unknown is unknown, and a row is kept only when the whole thing is TRUE.
  const sql = (w: any, r: Card): boolean | null => {
    let out: boolean | null = true;
    const and = (a: boolean | null, b: boolean | null) => (a === false || b === false ? false : a === null || b === null ? null : true);
    const or = (a: boolean | null, b: boolean | null) => (a === true || b === true ? true : a === null || b === null ? null : false);
    for (const [k, v] of Object.entries(w as Record<string, any>)) {
      let t: boolean | null;
      if (k === 'OR') t = (v as any[]).map((x) => sql(x, r)).reduce(or, false as boolean | null);
      else if (k === 'NOT') { const inner = sql(v, r); t = inner === null ? null : !inner; }
      else if (v === null) t = (r as any)[k] === null;
      else if (typeof v === 'object' && 'startsWith' in v) t = (r as any)[k] === null ? null : String((r as any)[k]).startsWith(v.startsWith);
      else t = (r as any)[k] === v;
      out = and(out, t);
    }
    return out;
  };
  const at = new Date('2026-12-01T00:00:00Z');
  const cards: Card[] = [
    { id: 'no-note', tenantId: 'tenant-a', note: null, status: 'ACTIVE', createdAt: at },
    { id: 'with-note', tenantId: 'tenant-a', note: 'birthday', status: 'ACTIVE', createdAt: at },
    { id: 'used-up', tenantId: 'tenant-a', note: null, status: 'REDEEMED', createdAt: at },
    { id: 'unpaid-online', tenantId: 'tenant-a', note: 'online-pending: abc', status: 'VOID', createdAt: at },
    { id: 'other-salon', tenantId: 'tenant-b', note: null, status: 'ACTIVE', createdAt: at },
  ];
  const shown = (tenantId: string, status?: string) => cards.filter((c) => sql(listWhere(tenantId, status), c) === true).map((c) => c.id);

  it('the old filter really did hide them (this is the bug, kept as proof)', () => {
    const old = { tenantId: 'tenant-a', NOT: { note: { startsWith: 'online-pending:' } } };
    expect(cards.filter((c) => sql(old, c) === true).map((c) => c.id)).toEqual(['with-note']);
  });
  it('lists every card of the salon, with a note or without, and still keeps an unpaid online order off', () => {
    expect(shown('tenant-a')).toEqual(['no-note', 'with-note', 'used-up']);
  });
  it('the status filter still works on cards without a note', () => {
    expect(shown('tenant-a', 'ACTIVE')).toEqual(['no-note', 'with-note']); expect(shown('tenant-a', 'REDEEMED')).toEqual(['used-up']);
    expect(shown('tenant-a', 'VOID')).toEqual([]);
  });
  it('never lists another salon\'s card (tenant isolation)', () => {
    expect(shown('tenant-a')).not.toContain('other-salon'); expect(shown('tenant-b')).toEqual(['other-salon']);
  });
  it('the service asks the database with exactly this filter, for the signed-in salon', async () => {
    let asked: any = null;
    const svc = new GiftCardsService({ giftCard: { findMany: async (q: any) => { asked = q; return []; } } } as never, {} as never, {} as never);
    await svc.list({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: 'tenant-a' } as never);
    expect(asked.where).toEqual(listWhere('tenant-a')); expect(asked.where.tenantId).toBe('tenant-a');
  });
});
