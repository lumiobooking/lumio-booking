import { GiftShopService } from './gift-shop.service';
import { cleanOrder, cleanSale, readPending, pendingNote, valueFor } from '../gift-cards/gift-shop';

describe('rt546 — gift cards sold online', () => {
  it('a $100 card with a 15% bonus holds $115; amounts and bonus are kept sane', () => {
    expect(valueFor(10000, 15)).toBe(11500);
    expect(valueFor(5000, 0)).toBe(5000);
    const s = cleanSale({ enabled: true, amounts: [10000, 10000, 100, 5000], bonusPercent: 90 });
    expect(s.amounts).toEqual([5000, 10000]);
    expect(s.bonusPercent).toBe(50);
  });

  it('an order must pick a listed amount and give a name and an email', () => {
    const sale = cleanSale({ enabled: true, amounts: [10000] });
    expect(() => cleanOrder({ amountCents: 7700, buyerName: 'A', buyerEmail: 'a@b.co' }, sale)).toThrow(/amounts/);
    expect(() => cleanOrder({ amountCents: 10000, buyerName: '', buyerEmail: 'a@b.co' }, sale)).toThrow(/name/);
    expect(() => cleanOrder({ amountCents: 10000, buyerName: 'A', buyerEmail: 'nope' }, sale)).toThrow(/email/);
    expect(readPending(pendingNote(10000, 'a@b.co'))).toEqual({ paidCents: 10000, buyerEmail: 'a@b.co' });
  });

  const make = (approved: boolean) => {
    const cards: any[] = [{ id: 'g1', tenantId: 'tA', status: 'VOID', note: pendingNote(10000, 'a@b.co'), currency: 'USD', initialCents: 11500, shareToken: null, purchaserName: 'A' }];
    const payments: any[] = [];
    const giftCard = {
      findFirst: jest.fn(async ({ where }: any) => cards.find((c) => c.id === where.id && c.tenantId === where.tenantId) ?? null),
      updateMany: jest.fn(async ({ where, data }: any) => { const c = cards.find((x) => x.id === where.id && x.tenantId === where.tenantId && x.status === where.status); if (!c) return { count: 0 }; Object.assign(c, data); return { count: 1 }; }),
    };
    const tx = { giftCard, giftCardTransaction: { create: jest.fn() }, payment: { create: jest.fn(async (a: any) => payments.push(a)) } };
    const prisma: any = { giftCard, $transaction: async (fn: any) => fn(tx) };
    const hub: any = { onlineLookup: jest.fn(async () => ({ approved, amountCents: 10000, provider: 'helcim' })) };
    const svc = new GiftShopService(prisma, {} as never, hub, {} as never);
    return { svc, cards, payments, hub };
  };

  it('the card is turned on only after the provider confirms, once', async () => {
    const { svc, cards, payments } = make(true);
    const r = await svc.confirm('tA', 'g1');
    expect(r.ok).toBe(true);
    expect(cards[0].status).toBe('ACTIVE');
    expect(cards[0].balanceCents).toBe(11500);
    expect(payments).toHaveLength(1);
    await svc.confirm('tA', 'g1');
    expect(payments).toHaveLength(1);
  });

  it('unpaid stays off, and another salon cannot reach the order', async () => {
    const { svc, cards } = make(false);
    expect((await svc.confirm('tA', 'g1')).ok).toBe(false);
    expect(cards[0].status).toBe('VOID');
    await expect(svc.confirm('tB', 'g1')).rejects.toThrow(/not found/);
  });
});
