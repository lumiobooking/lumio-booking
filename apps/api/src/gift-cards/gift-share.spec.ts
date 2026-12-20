import { cleanGiftMessage, giftPage, isShareToken, newShareToken } from './gift-share';
import { GiftCardsService } from './gift-cards.service';

const base = { code: 'GC-7K2P', initialCents: 10000, balanceCents: 6000, currency: 'USD', status: 'ACTIVE', purchaserName: 'Anna Tran', recipientName: 'Mai Nguyen', giftMessage: 'Happy birthday!\nEnjoy', expiresAt: null };

describe('rt532 — the gift page', () => {
  it('a token is unguessable and is not the code', () => {
    const t = newShareToken();
    expect(isShareToken(t)).toBe(true);
    expect(newShareToken()).not.toBe(t);
    expect(isShareToken('GC-7K2P')).toBe(false);
    expect(isShareToken('../../x')).toBe(false);
  });
  it('keeps the giver’s line breaks, drops control characters, bounds the length', () => {
    expect(cleanGiftMessage('  Hi  Mai\r\n\r\n\r\nLove,\u0007 Anna ')).toBe('Hi Mai\n\nLove, Anna');
    expect(cleanGiftMessage('   ')).toBeNull();
    expect(cleanGiftMessage('x'.repeat(400))!.length).toBe(300);
  });
  it('shows first names, the balance, and the code only while it can be spent', () => {
    const p = giftPage(base as never);
    expect(p).toMatchObject({ state: 'active', from: 'Anna', to: 'Mai', balanceCents: 6000, code: 'GC-7K2P', message: 'Happy birthday!\nEnjoy' });
    expect(giftPage({ ...base, status: 'VOID' } as never).code).toBeNull();
    expect(giftPage({ ...base, balanceCents: 0 } as never).state).toBe('used');
    expect(giftPage({ ...base, expiresAt: new Date('2020-01-01') } as never).state).toBe('expired');
    expect(JSON.stringify(p)).not.toContain('Tran');
  });
  it('the public page looks the card up by its token alone and never by code', async () => {
    const asked: unknown[] = [];
    const prisma = {
      giftCard: { findFirst: async (a: { where: unknown }) => { asked.push(a.where); return { ...base, tenantId: 'A', tenant: { name: 'An Sen', slug: 'an-sen', market: 'US' } }; } },
      setting: { findUnique: async () => null },
    };
    const svc = new GiftCardsService(prisma as never, {} as never, {} as never);
    const r = await svc.publicGift('abcdefghijklmnop');
    expect(asked[0]).toMatchObject({ shareToken: 'abcdefghijklmnop' });
    expect(r).toMatchObject({ salon: 'An Sen', slug: 'an-sen', vi: false, state: 'active' });
    await expect(svc.publicGift('GC-7K2P')).rejects.toThrow();
  });
});
