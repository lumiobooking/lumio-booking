import { prebillText, moneyText, areaOf, peopleLines } from './check-logic';
import { slipControl, slipUserIds } from './slip-facts';

const money = (c: number) => moneyText(c, 'VND');
const at = (hm: string) => new Date(`2026-12-04T${hm}:00+07:00`);

describe('rt292 guest check: table, area, both names, reprint', () => {
  const base = { lang: 'vi' as const, business: 'Quán Mẫu', tables: '05', checkNumber: 128, at: '16:58 04/12', guests: 4, lines: [{ quantity: 2, name: 'Bò lúc lắc', amountCents: 370000 }], totalCents: 370000, money };
  it('first print: table + area, guests, times, server and cashier', () => {
    const t = prebillText({ ...base, count: 1, area: 'Sân vườn', openedAt: '15:20', server: 'Lan', cashier: 'Minh' });
    expect(t).toContain('[[HEAD:BÀN 05\tPHIẾU TẠM TÍNH\tBill #128 · 4 khách\tSân vườn]]');
    
    expect(t).toContain('[[ROW:Giờ vào: 15:20\tGiờ in: 16:58 04/12]]');
    expect(t).toMatch(/: Lan\tThu ng\S+: Minh\]\]/);
    expect(t).not.toContain('IN LẠI');
    for (const l of t.split('\n').filter((x) => !x.startsWith('[['))) expect(l.length).toBeLessThanOrEqual(32);
  });
  it('a reprint says so loudly', () => {
    expect(prebillText({ ...base, count: 2 })).toContain('*** IN LẠI LẦN 2 ***');
  });
  it('long names go on two lines, never past the paper', () => {
    const ls = peopleLines('Nguyễn Thị Lan Anh', 'Trần Văn Minh Tuấn', 'vi');
    expect(ls).toHaveLength(2);
    for (const l of ls) expect(l.length).toBeLessThanOrEqual(32);
  });
  it('an area only when every table of the bill is in it', () => {
    const areas = new Map<string, string | null>([['a', 'Sân vườn'], ['b', 'Sân vườn'], ['c', 'Lầu 1'], ['d', null]]);
    expect(areaOf(['a', 'b'], areas)).toBe('Sân vườn');
    expect(areaOf(['a', 'c'], areas)).toBeNull();
    expect(areaOf(['d'], areas)).toBeNull();
  });
});

describe('rt292 control facts come from the bill history, not from the cashier', () => {
  const rows = [
    { action: 'restaurant.prebill_printed', userId: 'u-lan', createdAt: at('16:41'), metadata: { count: 1, billCents: 593250 } },
    { action: 'restaurant.after_prebill_change', userId: 'u-lan', createdAt: at('16:50'), metadata: { what: 'edit Trà đá', lowered: true, name: 'Trà đá', quantity: 1, minusCents: 5000, reason: 'khách đổi ý', approvedBy: 'u-hung' } },
    { action: 'restaurant.after_prebill_change', userId: 'u-lan', createdAt: at('16:52'), metadata: { what: 'add 1 x Bia' } },
    { action: 'restaurant.item_voided', userId: 'u-lan', createdAt: at('16:20'), metadata: { name: 'Lẩu', quantity: 1, amountCents: 250000, reason: 'bếp hết', approvedBy: 'u-lan' } },
    { action: 'restaurant.prebill_printed', userId: 'u-minh', createdAt: at('16:58'), metadata: { count: 2, billCents: 588000 } },
    { action: 'restaurant.checks_merged', userId: 'u-lan', createdAt: at('16:10'), metadata: { from: 'x', fromNumber: 127 } },
  ];
  const names = new Map<string, string | null>([['u-lan', 'Lan'], ['u-minh', 'Minh'], ['u-hung', 'Hùng']]);
  it('who to look up', () => expect(slipUserIds(rows).sort()).toEqual(['u-hung', 'u-lan', 'u-minh']));
  it('reads every fact', () => {
    const c = slipControl(rows, names, 'Asia/Ho_Chi_Minh', { manualCents: 58275, paidCents: 524475, splitFrom: null });
    expect(c.prebills).toEqual([{ at: '16:41', by: 'Lan' }, { at: '16:58', by: 'Minh' }]);
    expect(c.printedCents).toBe(588000); // the LAST guest check
    expect(c.lowered).toEqual([{ name: 'Trà đá', quantity: 1, cents: 5000, reason: 'khách đổi ý', by: 'Lan', approver: 'Hùng' }]);
    expect(c.addedAfter).toBe(1);
    expect(c.voids).toEqual([{ name: 'Lẩu', quantity: 1, cents: 250000, reason: 'bếp hết', by: 'Lan', approver: null }]); // own approval is not an approver
    expect(c.mergedFrom).toEqual([127]);
    expect(c.paidCents).toBe(524475);
  });
});

describe('rt292 the facts are read for ONE bill of ONE restaurant', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, 'restaurant.service.ts'), 'utf8') as string;
  const body = src.slice(src.indexOf('private async slipFacts('), src.indexOf('private async tableNames('));
  it('every query is scoped by tenant (and the bill)', () => {
    expect(body).toMatch(/auditLog\.findMany\(\{\s*where: \{ tenantId, resourceType: 'table_check', resourceId: check\.id/);
    expect(body).toMatch(/tableCheck\.findFirst\(\{ where: \{ id: check\.splitFrom, tenantId \}/);
    expect(body).toMatch(/user\.findMany\(\{ where: \{ id: \{ in: ids \}, tenantId \}/);
    expect(src).toMatch(/restaurantTable\.findMany\(\{ where: \{ tenantId \}, select: \{ id: true, area: true \}/);
  });
  it('pay returns the slip', () => {
    expect(src).toMatch(/return \{ order, slip, (refund, )?check:/);
  });
});
