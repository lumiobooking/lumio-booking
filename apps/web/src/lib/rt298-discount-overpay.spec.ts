import { controlBlock } from './restaurant-slip';
import { tillError } from './restaurant-till';

const money = (c: number) => `${Math.round(c).toLocaleString('vi-VN')} đ`;

describe('rt298 till: discount on the bill, money transferred too much', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../components/RestaurantTill.tsx'), 'utf8') as string;
  it('the bill has its own discount button (pos.discount) before the guest check', () => {
    expect(src).toMatch(/can\('pos\.discount'\) && check\.itemCount > 0 && \(\s*<BillDiscount/);
    expect(src).toContain('/restaurant/checks/${check.id}/discount');
  });
  it('the pay screen will not just close an overpaid bill', () => {
    expect(src).toMatch(/const overCents = Math\.max\(0, bankPaid - dueCents\)/);
    expect(src).toMatch(/disabled=\{busy \|\| short \|\| overNonCash \|\| overCents > 0\}/);
    expect(src).toContain("overpay: 'refund_cash'");
    expect(src).toContain('Bỏ giảm giá');
  });
  it('a discount typed at payment after a guest check offers to reprint it', () => {
    expect(src).toMatch(/manual > 0 && !!check\.preBilledAt && bankPaid === 0/);
    expect(src).toContain('moveToBill');
  });
  it('the counter copy lists the money given back', () => {
    const b = controlBlock({ prebills: [{ at: '19:00', by: 'Lan' }], lowered: [], addedAfter: 0, voids: [], manualCents: 54_900, printedCents: 1_118_000, paidCents: 1_063_100, mergedFrom: [], splitFrom: null, overpaidCents: 54_900 }, 'vi', 48, money, 'Minh');
    expect(b).toContain('[[ROW!:Chuyển dư:\t54.900 đ]]');
    expect(b).toContain('Đã trả lại tiền mặt · Minh');
  });
  it('the refusals read plainly', () => {
    expect(tillError('BANK_OVERPAID', true)).toContain('chuyển dư');
    expect(tillError('DISCOUNT_NOT_ALLOWED', true)).toContain('giảm giá');
  });
});
