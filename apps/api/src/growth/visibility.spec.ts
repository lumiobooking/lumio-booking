import {
  refineTrade, answerNames, cleanKeywords, coreName, defaultKeywords, gridPoints, gridSummary, isUs, namesFromAnswer, positionOf, readMapItems,
} from './visibility';
import { VisibilityService } from './visibility.service';

describe('rt447 visibility — pure parts', () => {
  it('keywords follow the trade, Vietnamese food gets Vietnamese searches', () => {
    expect(defaultKeywords('NAIL', 'Kim Nails')[0]).toBe('nail salon near me');
    expect(defaultKeywords('RESTAURANT', "Alysa's Pho and Banh Mi")).toEqual(['vietnamese restaurant near me', 'pho near me', 'banh mi near me']);
    expect(defaultKeywords('RESTAURANT', 'Steak House')).toEqual(['restaurant near me', 'food near me']);
  });

  it('the grid is 5×5, centred on the shop, 2.5 mi apart (5 miles each way)', () => {
    const g = gridPoints(48.47, -123.36);
    expect(g).toHaveLength(25);
    expect(g[12]).toEqual({ lat: 48.47, lng: -123.36 });
    const dKm = (g[13].lng - g[12].lng) * 111.32 * Math.cos((48.47 * Math.PI) / 180);
    expect(dKm).toBeCloseTo(2.5 * 1.609344, 1);
    expect(g[0].lat).toBeGreaterThan(48.47); // north-west first
  });

  it('finds the salon by place id first, else by its core name', () => {
    const list = readMapItems([
      { type: 'maps_search', rank_group: 2, title: 'Pho Halong', place_id: 'P2', rating: { value: 4.3, votes_count: 124 } },
      { type: 'maps_search', rank_group: 1, title: "Alysa's Pho and Banh Mi (Broadmead Location)", place_id: 'P1' },
    ]);
    expect(list.map((x) => x.name)).toEqual(["Alysa's Pho and Banh Mi (Broadmead Location)", 'Pho Halong']);
    expect(positionOf(list, { name: 'Other', placeId: 'P2' })).toBe(2);
    expect(positionOf(list, { name: "Alysa's Pho and Banh Mi", placeId: null })).toBe(1);
    expect(positionOf(list, { name: 'Pho Victoria', placeId: null })).toBeNull();
    expect(isUs({ name: 'Pho' }, { name: 'Pho Halong', placeId: null })).toBe(false); // too short to be a prefix match
    expect(coreName('Phở Hà Nội (Downtown)')).toBe('pho ha noi');
  });

  it('reads the names an AI listed and whether it named the salon', () => {
    const text = 'Here are some:\n1. **Pho 10** – great broth\n2. Nguyen\'s Vietnamese Restaurant: cosy\n3. [Bun Bo Hue Viet](http://x)\n- Pho Victoria (downtown)';
    expect(namesFromAnswer(text)).toEqual(['Pho 10', "Nguyen's Vietnamese Restaurant", 'Bun Bo Hue Viet', 'Pho Victoria']);
    expect(answerNames(text, "Alysa's Pho and Banh Mi (Broadmead Location)")).toBe(false);
    expect(answerNames(`${text}\n5. Alysa's Pho and Banh Mi`, "Alysa's Pho and Banh Mi (Broadmead Location)")).toBe(true);
  });

  it('the grid summary counts top-3 points and the rivals that lead, never the salon itself', () => {
    const s = gridSummary([
      { position: 1, top3: ['Us', 'Pho Halong', 'B'] },
      { position: 5, top3: ['Pho Halong', 'B', 'C'] },
      { position: null, top3: ['Pho Halong'] },
    ], 'Us');
    expect(s.top3).toBe(1);
    expect(s.competitors[0]).toEqual({ name: 'Pho Halong', top3: 3 });
    expect(s.competitors.some((c) => c.name === 'Us')).toBe(false);
  });

  it('owner keywords are cleaned and capped at 4', () => {
    expect(cleanKeywords([' Nail  Salon near me ', 'nail salon near me', '', 'a', 'b', 'c', 'd'])).toEqual(['nail salon near me', 'a', 'b', 'c']);
    expect(cleanKeywords('x')).toEqual([]);
  });
});

describe('rt447 visibility — one salon only', () => {
  it("reads and writes the signed-in salon's own settings row", async () => {
    const seen: string[] = [];
    const prisma = {
      setting: {
        findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return null; }),
        upsert: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(where.tenantId_key.tenantId); return {}; }),
      },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Kim Nails', businessType: 'SALON' })) },
      service: { findMany: jest.fn(async () => [{ name: 'Gel manicure' }]) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = new VisibilityService(prisma as never, { fetchProfile: async () => null } as never, audit as never, { get: async () => undefined } as never);
    await svc.setKeywords({ userId: 'u', role: 'SALON_ADMIN', tenantId: 'A' } as never, ['nails near me']);
    expect(new Set(seen)).toEqual(new Set(['A']));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'A', action: 'visibility.keywords' }));
  });
});

describe('rt449 keys are shown masked', () => {
  it('never shows a whole secret', () => {
    const { maskKey } = jest.requireActual('./visibility.service');
    expect(maskKey('AIzaSyD-1234567890FjOY')).toBe('AIza••••FjOY');
    expect(maskKey('short')).toBe('••••');
    expect(maskKey('5cxmuhavsqad1kbvxp', false)).toBe('5cxmuhavsqad1kbvxp');
  });
});

describe('rt452 the name decides a generic trade', () => {
  it('a nail spa is a nail salon', () => {
    expect(refineTrade('BEAUTY', 'Fremantle Nail Spa')).toBe('NAIL');
    expect(refineTrade('BEAUTY', 'Kin Lash Studio')).toBe('LASH');
    expect(refineTrade('RESTAURANT', 'Nail Cafe')).toBe('CAFE'); // rt537: never a nail salon; the name says café
    expect(refineTrade('BEAUTY', 'Glow Studio')).toBe('BEAUTY');
  });
});

describe('rt453 the shop pin comes from its place id when Google leaves latlng empty', () => {
  it('asks DataForSEO once, keeps the pin in this salon only, reuses it after', async () => {
    const saved: Record<string, unknown> = {};
    const prisma = {
      setting: {
        findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => {
          const v = saved[`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`];
          return v ? { value: v } : null;
        }),
        upsert: jest.fn(async ({ where, create }: { where: { tenantId_key: { tenantId: string; key: string } }; create: { value: unknown } }) => { saved[`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`] = create.value; return {}; }),
      },
    };
    const svc = new VisibilityService(prisma as never, {} as never, { log: jest.fn() } as never, { get: async () => undefined } as never);
    const post = jest.fn(async () => ({ tasks: [{ result: [{ items: [{ latitude: -32.05, longitude: 115.75 }] }] }] }));
    Object.assign(svc as unknown as Record<string, unknown>, { auth: 'x', post });
    const pinOf = (svc as unknown as { pinOf: (t: string, p: unknown) => Promise<unknown> }).pinOf.bind(svc);
    const prof = { lat: null, lng: null, placeId: 'P1', address: { country: 'AU' } };
    await expect(pinOf('A', prof)).resolves.toEqual({ lat: -32.05, lng: 115.75 });
    await expect(pinOf('A', prof)).resolves.toEqual({ lat: -32.05, lng: 115.75 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual(['/business_data/google/my_business_info/live', [{ keyword: 'place_id:P1', location_code: 2036, language_code: 'en' }]]);
    expect(Object.keys(saved)).toEqual(['A:visibility_pin']);
    await expect(pinOf('A', { lat: 1, lng: 2, placeId: 'P1', address: null })).resolves.toEqual({ lat: 1, lng: 2 });
  });
});

describe('rt527b: advice is not a salon name', () => {
  it('drops "Confirm the technician is licensed" style lines', () => {
    const text = "I can't browse live listings. Tips:\n1. Confirm the technician is licensed\n2. Check recent Google reviews\n3. Ask to see a portfolio of their lash work before booking";
    expect(namesFromAnswer(text)).toEqual([]);
    expect(namesFromAnswer('1. Ai Lashes\n2. Lash & Brow Bar')).toEqual(['Ai Lashes', 'Lash & Brow Bar']);
  });
});

import { defaultKeywords as dk553 } from './visibility';
describe('rt553 — a shop in Vietnam is measured with Vietnamese searches', () => {
  it('a Vietnamese café gets Vietnamese keywords, never "near me"', () => {
    const k = dk553('CAFE', 'Tiệm Trà Vườn Nắng', true);
    expect(k[0]).toBe('quán cà phê gần đây');
    expect(k.join(' ')).not.toMatch(/near me|coffee shop/);
  });
  it('every trade has Vietnamese keywords', () => {
    for (const t of ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'RESTAURANT', 'FAST_FOOD', 'DENTAL', 'GARDEN'] as const) {
      expect(dk553(t as never, '', true).join(' ')).not.toMatch(/near me/);
    }
  });
  it('a US café keeps English', () => {
    expect(dk553('CAFE', 'Happy Cafe', false)[0]).toBe('coffee shop near me');
  });
});

import { gridFor } from './visibility';
describe('rt557 — the area a shop is judged on', () => {
  it('5 miles in the US, 8 km in Vietnam, Canada and Australia', () => {
    expect(gridFor('US')).toEqual({ stepMi: 2.5, unit: 'mi' });
    expect(gridFor('VN').unit).toBe('km');
    expect(gridFor('VN').stepMi * 1.609344 * 2).toBeCloseTo(8, 5);
    expect(gridFor('AU').stepMi * 1.609344 * 2).toBeCloseTo(8, 5);
  });
});

describe('rt567 — inner Ho Chi Minh City covers 5 km', () => {
  it('a shop in District 10 gets points 2.5 km apart (5 km each way)', () => {
    const g = gridFor('VN', { lat: 10.7695, lng: 106.6614 });
    expect(g.unit).toBe('km');
    expect(g.stepMi * 1.609344 * 2).toBeCloseTo(5, 5);
  });
  it('outside the city (Đà Lạt) keeps 8 km', () => {
    expect(gridFor('VN', { lat: 11.94, lng: 108.44 }).stepMi * 1.609344 * 2).toBeCloseTo(8, 5);
  });
});
