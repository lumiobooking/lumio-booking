import { GrowthService } from './growth.service';
import { planCoverage, tradeFromMenu } from './trade-coverage';

describe('rt515 planCoverage — the plan writes itself only for a trade it knows', () => {
  it.each(['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA'])('%s is covered', (t) => {
    expect(planCoverage(t).ok).toBe(true);
  });
  it('an unclear beauty shop asks the team to pick the trade', () => {
    const g = planCoverage('BEAUTY');
    expect(g.ok).toBe(false);
    if (!g.ok) { expect(g.reason).toBe('unclear'); expect(g.vi).toMatch(/Ngành nghề/); }
  });
  it.each(['SERVICE', 'REAL_ESTATE', '', 'INSURANCE'])('%s is not written by the system', (t) => {
    const g = planCoverage(t);
    expect(g.ok).toBe(false);
    if (!g.ok) { expect(g.reason).toBe('uncovered'); expect(g.vi).toMatch(/KHÔNG tự viết Plan/); expect(g.vi).not.toMatch(/móng|nail|mẫu/i); }
  });
});

describe('rt730 a beauty salon whose name does not say what it does', () => {
  const menu = (o: Record<string, [string | null, number]>) => Object.entries(o).flatMap(([name, [cat, n]]) => Array.from({ length: n }, (_, i) => ({ name: `${name} ${i}`, cat })));
  const saigon = menu({ 'Gel Pedicure': ['Foot care', 7], 'Vitamin E Lemon': ['Special pedicure', 12], 'Pink & White': ['Artificial nails', 7], 'French Manicure': ['Dip powder', 14], 'Kids polish change': ['Kids services', 5], Lip: ['Waxing', 13], Hybrid: ['Eyelash extension', 5], '30 MINS HEADSPA': ['Head spa', 2], '90 MINS FACIAL': ['Facial', 2] });
  it('half of the menu says it', () => { expect(tradeFromMenu(saigon)).toBe('NAIL'); expect(tradeFromMenu(menu({ 'Classic full set': ['Lash', 6], Facial: [null, 2] }))).toBe('LASH'); });
  it('a real mix, or too short a menu, still waits for a person', () => { expect(tradeFromMenu(menu({ Manicure: [null, 4], 'Classic lash': [null, 4], Haircut: [null, 4] }))).toBeNull(); expect(tradeFromMenu(menu({ Manicure: [null, 3] }))).toBeNull(); expect(tradeFromMenu([])).toBeNull(); });
  it('the plan reads the menu of that salon only, and only when it has to', async () => {
    const asked: string[] = []; const db = { service: { findMany: async ({ where }: { where: { tenantId: string } }) => { asked.push(where.tenantId); return where.tenantId === 'A' ? saigon.map((x) => ({ name: x.name, category: { name: x.cat } })) : []; } } };
    const svc = new GrowthService(db as never) as unknown as { tradeOfShop(t: string, tr: object, ind: unknown): Promise<string> };
    const shop = { businessType: 'SALON', name: 'Saigon Spa & Tattoo' };
    expect(await svc.tradeOfShop('A', shop, null)).toBe('NAIL'); expect(await svc.tradeOfShop('B', shop, null)).toBe('BEAUTY'); expect(asked).toEqual(['A', 'B']);
    expect(await svc.tradeOfShop('A', { businessType: 'SALON', name: 'Hoa Nails' }, null)).toBe('NAIL'); expect(await svc.tradeOfShop('A', shop, { key: 'SPA' })).toBe('SPA'); expect(asked).toEqual(['A', 'B', 'A']); // rt737: a spa's menu says whether it is a head-wash shop
  });
});
