import { styleRows, monoLines, escposBytes } from './print-devices.logic';
import { prebillText, moneyText } from '../restaurant/check-logic';
import { agentScript } from './agent-scripts';

const text = prebillText({
  lang: 'vi', business: 'Nẫu Chill Đêm', address: '12 Lê Lợi', phone: '0901234567', tables: 'Bàn 1', checkNumber: 694, count: 1, at: '17:01 04/12',
  openedAt: '17:01', guests: 1, server: 'Lan', cashier: 'Minh',
  lines: [{ quantity: 1, name: 'Khăn lạnh', amountCents: 3000 }, { quantity: 2, name: 'Gỏi bò An Nhơn phố đặc biệt', amountCents: 298000 }],
  totalCents: 301000, money: (c) => moneyText(c, 'VND'),
});

describe('rt294 the bill in columns, like restaurant bills', () => {
  it('a table already named "Bàn 1" is not printed "BÀN BÀN 1"', () => {
    expect(text).toContain('BÀN 1');
    expect(text).not.toMatch(/BÀN BÀN/);
  });
  it('the dishes become a ruled table: name | qty | unit | price | amount (rt352)', () => {
    const rows = styleRows(text, null);
    const dish = rows.find((r) => r.t === 'Gỏi bò An Nhơn phố đặc biệt')!;
    expect(dish.g).toEqual(['2', 'Phần', '149.000', '298.000']);
    const head = rows.find((r) => r.t === 'Mặt hàng')!;
    expect(head.r).toBe('b');
    expect(head.g).toEqual(['SL', 'ĐVT', 'Giá', 'T tiền']);
    const times = rows.find((r) => r.t === 'Giờ vào: 17:01')!;
    expect(times.a).toBe('Giờ in: 17:01 04/12');
    const total = rows.find((r) => r.t.startsWith('Tổng cộng'))!;
    expect(total.r).toBe('b');
    expect(total.a).toBe('301.000');
    // The shop name and the title are still centred and large.
    // rt295: the table in a box with the title beside it.
    expect(rows.find((r) => r.t.trim() === 'BÀN 1')?.x).toEqual(['PHIẾU TẠM TÍNH', 'Bill #694 · 1 khách']);
  });
  it('a monospace (network) printer gets the columns padded, on the paper', () => {
    const dish = { r: 'n' as const, t: 'Gỏi bò An Nhơn phố đặc biệt', k: ['149.000', '2', '298.000'] };
    const wide = monoLines(dish, 48);
    expect(wide[0]).toMatch(/149\.000\s+2\s+298\.000$/);
    for (const l of wide) expect(l.length).toBeLessThanOrEqual(48);
    const narrow = monoLines(dish, 32);
    expect(narrow[narrow.length - 1]).toMatch(/149\.000\s+2\s+298\.000$/);
    for (const l of narrow) expect(l.length).toBeLessThanOrEqual(32);
    expect(monoLines({ r: 'n', t: 'Phục vụ: Lan', a: 'Thu ngân: Minh' }, 32)[0]).toMatch(/^Phục vụ: Lan\s+Thu ngân: Minh$/);
    expect(escposBytes(styleRows(text, null), { paper: 80 } as never).length).toBeGreaterThan(100);
  });
  it('the Windows agent draws the columns', () => {
    const s = agentScript();
    expect(s).toContain('if ($row.k) {');
    expect(s).toContain("MeasureString('0.000.000', $fB)");
  });
});
