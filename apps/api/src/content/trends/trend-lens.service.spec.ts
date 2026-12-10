import 'reflect-metadata';

const chat = jest.fn();
jest.mock('../../common/llm', () => ({ chat: (...a: unknown[]) => chat(...a) }));

import { TrendFeedService } from './trend-feed.service';
import { TREND_LENS_KEY } from './trend-lens';

/** A tiny settings table, keyed like the real one: (tenantId, key). */
function db(tenants: Record<string, { name: string; businessType: string; market: string }>) {
  const settings: { id: string; tenantId: string; key: string; value: unknown }[] = [];
  const asked: { tenantId?: string; key?: string }[] = [];
  const prisma = {
    tenant: { findUnique: jest.fn(async (a: { where: { id: string } }) => tenants[a.where.id] ?? null) },
    setting: {
      findFirst: jest.fn(async (a: { where: { tenantId: string; key: string } }) => { asked.push(a.where); return settings.find((s) => s.tenantId === a.where.tenantId && s.key === a.where.key) ?? null; }),
      create: jest.fn(async (a: { data: { tenantId: string; key: string; value: unknown } }) => { settings.push({ id: `s${settings.length}`, ...a.data }); return {}; }),
      update: jest.fn(async (a: { where: { id: string }; data: { value: unknown } }) => { const r = settings.find((s) => s.id === a.where.id); if (r) r.value = a.data.value; return {}; }),
    },
    menuItem: { findMany: jest.fn(async (a: { where: { tenantId: string } }) => (a.where.tenantId === 'tuna' ? [{ name: 'Sashimi cá ngừ', category: 'Cá ngừ' }, { name: 'Lẩu hải sản', category: 'Lẩu' }] : [])) },
    service: { findMany: jest.fn(async () => []) },
  };
  return { prisma, settings, asked };
}
const answer = (o: unknown) => ({ ok: true, reply: { content: [{ type: 'text', text: JSON.stringify(o) }] } });
const LENS = { focus: { en: 'ocean tuna and seafood restaurant', vi: 'nhà hàng cá ngừ đại dương' }, youtube: ['tuna sashimi restaurant', 'bluefin tuna cutting chef', 'seafood restaurant plating'], mustMatch: ['tuna', 'sashimi', 'seafood', 'cá ngừ', 'hải sản'], hashtags: ['tunasashimi'] };
const scopeFor = (s: TrendFeedService, id: string, industry: string) =>
  (s as unknown as { scopeFor: (t: string, c: unknown) => Promise<string> }).scopeFor(id, { industry, tradeProfile: null, region: { market: 'VN' } });

describe('rt396 a restaurant\'s lens is written once and is its own', () => {
  beforeEach(() => chat.mockReset());
  const T = { tuna: { name: 'Cá Ngừ Đại Dương', businessType: 'RESTAURANT', market: 'VN' }, pho: { name: 'Phở Hà', businessType: 'RESTAURANT', market: 'VN' }, nail: { name: 'Q Nails', businessType: 'NAIL', market: 'US' } };

  it('is written from the menu, stored under the tenant, and not asked for twice', async () => {
    const { prisma, settings } = db(T);
    chat.mockResolvedValue(answer(LENS));
    const s = new TrendFeedService(prisma as never, {} as never);
    const lens = await s.ensureLens('tuna');
    expect(lens?.focus.en).toMatch(/tuna/);
    expect(String(chat.mock.calls[0][0].messages[0].content)).toMatch(/Sashimi cá ngừ/);
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({ tenantId: 'tuna', key: TREND_LENS_KEY });
    await s.ensureLens('tuna');
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it('one restaurant\'s lens never changes what another restaurant reads', async () => {
    const { prisma, asked } = db(T);
    chat.mockResolvedValue(answer(LENS));
    const s = new TrendFeedService(prisma as never, {} as never);
    await s.ensureLens('tuna');
    expect(await scopeFor(s, 'tuna', 'RESTAURANT')).toBe('LENS-tuna:VN');
    expect(await scopeFor(s, 'pho', 'RESTAURANT')).toBe('RESTAURANT:VN');
    // every settings read named the tenant it was for
    expect(asked.every((w) => typeof w.tenantId === 'string' && w.tenantId.length > 0)).toBe(true);
  });

  it('a nail salon is never given one', async () => {
    const { prisma, settings } = db(T);
    const s = new TrendFeedService(prisma as never, {} as never);
    expect(await s.ensureLens('nail')).toBeNull();
    expect(chat).not.toHaveBeenCalled();
    expect(settings).toHaveLength(0);
    expect(await scopeFor(s, 'nail', 'NAIL')).toBe('NAIL:VN');
  });

  it('an answer that cannot say what the place serves is remembered, not repeated every hour', async () => {
    const { prisma, settings } = db(T);
    chat.mockResolvedValue(answer({ focus: null }));
    const s = new TrendFeedService(prisma as never, {} as never);
    expect(await s.ensureLens('pho')).toBeNull();
    expect(settings[0].value).toMatchObject({ missAt: expect.any(String) });
    await s.ensureLens('pho');
    expect(chat).toHaveBeenCalledTimes(1);
    expect(await scopeFor(s, 'pho', 'RESTAURANT')).toBe('RESTAURANT:VN');
  });

  it('a model outage records nothing, so the next tick may ask again', async () => {
    const { prisma, settings } = db(T);
    chat.mockResolvedValue({ ok: false, kind: 'overloaded' });
    const s = new TrendFeedService(prisma as never, {} as never);
    expect(await s.ensureLens('tuna')).toBeNull();
    expect(settings).toHaveLength(0);
  });

  it('the judge is told which kitchen it is choosing for', async () => {
    const { prisma } = db(T);
    chat.mockResolvedValue(answer(LENS));
    const s = new TrendFeedService(prisma as never, {} as never);
    await s.ensureLens('tuna');
    chat.mockResolvedValue(answer({ keep: [0] }));
    const item = (title: string, i: number) => ({ id: String(i), source: 'youtube', title, url: 'u' }) as never;
    const out = await s.judge('LENS-tuna:VN', [item('Tuna sashimi plating', 0), item('Paneer tikka', 1)]);
    expect(out).toHaveLength(1);
    const asked = String(chat.mock.calls[1][0].messages[0].content);
    expect(asked).toMatch(/ocean tuna and seafood restaurant/);
    expect(asked).toMatch(/Drop other cuisines/);
  });
});
