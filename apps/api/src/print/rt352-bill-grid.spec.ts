import { agentScript } from './agent-scripts';
import { escposBytes, monoLines, plain, styleRows } from './print-devices.logic';
import { dishUnit, prebillText, moneyText } from '../restaurant/check-logic';

const text = [
  '           NẪU CHILL ĐÊM',
  '         HÓA ĐƠN BÁN HÀNG',
  '[[ROW:Ngày: 07/12/2026\tSố: 231]]',
  '[[GRID!:Mặt hàng\tSL\tĐVT\tGiá\tT tiền]]',
  '[[GRID:Lươn nướng muối ớt kiểu Nghệ An\t1\tPhần\t139.000\t139.000]]',
  '[[ROW+:Tổng:\t139.000]]',
].join('\n');

describe('rt352c dotted rules between the sections', () => {
  it('a row of dots is a rule; the agent draws it dotted', () => {
    expect(styleRows('Quán\n' + '.'.repeat(48) + '\nx', null)[1]).toMatchObject({ r: 's' });
    expect(agentScript()).toContain("if ($text.Trim().StartsWith('.')) {");
  });
});

describe('rt352 the paid bill like a HÓA ĐƠN BÁN HÀNG', () => {
  const rows = styleRows(text, null);
  it('dish lines become ruled-table rows; the header is bold; Tổng is large', () => {
    const head = rows.find((r) => r.t === 'Mặt hàng')!;
    expect(head).toMatchObject({ r: 'b', g: ['SL', 'ĐVT', 'Giá', 'T tiền'] });
    const dish = rows.find((r) => r.t.startsWith('Lươn'))!;
    expect(dish).toMatchObject({ r: 'n', g: ['1', 'Phần', '139.000', '139.000'] });
    expect(dish.k).toBeUndefined();
    const total = rows.find((r) => r.t === 'Tổng:')!;
    expect(total).toMatchObject({ r: 't', a: '139.000' });
    expect(rows.find((r) => r.t.trim() === 'HÓA ĐƠN BÁN HÀNG')).toMatchObject({ r: 't', z: 1.3 });
    expect(rows[0]).toMatchObject({ r: 't' });
    expect(rows[0].z).toBeUndefined();
  });
  it('a monospace printer gets the table between bars, inside the paper, the amount on the first line', () => {
    for (const cols of [48, 32]) {
      const dish = monoLines(rows.find((r) => r.t.startsWith('Lươn'))!, cols);
      for (const l of dish) expect(l.length).toBe(cols);
      expect(dish[0]).toContain('139.000');
      expect(dish[dish.length - 1]).toMatch(/^\+-+\+/);
      const head = monoLines(rows.find((r) => r.t === 'Mặt hàng')!, cols);
      expect(head[0]).toMatch(/^\+-+\+/);
    }
    const bytes = escposBytes(rows, { paper: 80 } as never).toString('latin1');
    expect(bytes).toContain(plain('Luon nuong'));
  });
  it('the agent draws the grid and stays plain ASCII', () => {
    const ps = agentScript();
    expect(ps).toContain('if ($row.g) {');
    // rt352b: names break into even lines; titles shrink to stay on one line.
    expect(ps).toContain('function Balance-Lines');
    expect(ps).toContain('$text = Balance-Lines $g $text $gfont');
    expect(ps).toContain('if ($row.z) { $tz = [single]$row.z }');
    expect([...ps].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });
  it('the guest check uses the same ruled table', () => {
    const t = prebillText({ lang: 'vi', business: 'Quán', tables: 'A3', checkNumber: 9, count: 1, at: '19:00', lines: [{ quantity: 2, name: 'Bia Tiger', amountCents: 50000, options: [] }, { quantity: 1, name: 'Phở bò', amountCents: 85000, options: ['Lớn'] }], totalCents: 135000, money: (c) => moneyText(c, 'VND') });
    expect(t).toContain('[[GRID!:Mặt hàng\tSL\tĐVT\tGiá\tT tiền]]');
    expect(t).toContain('[[GRID:Bia Tiger\t2\tLon\t25.000\t50.000]]');
    expect(t).toContain('[[GRID:Phở bò (Lớn)\t1\tPhần\t85.000\t85.000]]');
  });
  it('units read from the dish name, never a drink unit for a dish cooked with one', () => {
    expect(['Bia Tiger', 'Coca lon', 'Nước suối', 'Trà đá', 'Cà phê sữa', 'Gà hấp bia', 'Cá tra kho', 'Canh chua', 'Phí phục vụ 5%'].map((n) => dishUnit(n)))
      .toEqual(['Lon', 'Lon', 'Chai', 'Ly', 'Ly', 'Phần', 'Phần', 'Phần', '']);
  });
});
