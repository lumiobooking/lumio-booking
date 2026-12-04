import { buildReceiptText, receiptCopies, DEFAULT_RECEIPT_DESIGN } from './receipt';
import { controlBlock, discountNote, type SlipControl } from './restaurant-slip';

const money = (c: number) => `${Math.round(c).toLocaleString('vi-VN')} đ`;
const shop = { name: 'Quán Mẫu', address: '1 Lê Lợi', phone: '0281234567', website: '', logoUrl: '' };
const design = { ...DEFAULT_RECEIPT_DESIGN, language: 'vi' as const, copies: '2' as const };

describe('rt292 paid bill: table and staff on both copies, control on liên 2 only', () => {
  const text = buildReceiptText({
    orderNumber: 231, when: '04/12/2026 17:05', lines: [{ qty: 2, name: 'Bò lúc lắc', amountCents: 370000 }],
    subtotal: 582750, discount: 58275, total: 524475, paid: [{ method: 'CASH', cents: 300000 }, { method: 'TRANSFER', cents: 224475 }],
    table: { label: 'Bàn 05', area: 'Sân vườn', checkNumber: 128, guests: 4, openedAt: '15:20', closedAt: '17:05', server: 'Lan', cashier: 'Minh' },
    discountNote: discountNote({ name: 'KM sinh nhật', percent: 10 }, 0, 'Minh', 'vi', money), payCode: 'LM128',
  }, shop, design, money);
  it('the head', () => {
    expect(text).toContain('[[HEAD:BÀN 05\tPHIẾU TÍNH TIỀN\tSố 231 · Bill bàn #128\tSân vườn]]');
    
    expect(text).toContain('[[ROW:Giờ vào: 15:20\tGiờ ra: 17:05]]');
    expect(text).toContain('[[ROW!:Tên hàng\tĐ.Giá\tSL\tT.Tiền]]');
    expect(text).toContain('[[ROW:Bò lúc lắc\t185.000\t2\t370.000]]');
    expect(text).toContain('[[ROW:Phục vụ: Lan\tThu ngân: Minh]]');
    expect(text).toContain('[[ROW:Chiết khấu (KM sinh nhật 10%):\t-58.275]]');
    expect(text).toContain('[[ROW:Chuyển khoản (LM128):\t224.475]]');
    expect(text).toContain('[[ROW:Tiền mặt:\t300.000]]');
    for (const l of text.split('\n').filter((x) => !x.startsWith('[['))) expect(l.length).toBeLessThanOrEqual(48);
  });
  const c: SlipControl = {
    prebills: [{ at: '16:41', by: 'Lan' }, { at: '16:58', by: 'Minh' }],
    lowered: [{ name: 'Trà đá', quantity: 1, cents: 5000, reason: 'khách đổi ý', by: 'Lan', approver: 'Hùng' }], addedAfter: 0,
    voids: [], manualCents: 0, printedCents: 588000, paidCents: 524475, mergedFrom: [127], splitFrom: null,
  };
  it('the control block', () => {
    const b = controlBlock(c, 'vi', 48, money, 'Minh');
    expect(b).toContain('KIỂM SOÁT');
    expect(b).toContain('[[ROW:In tạm tính:\t2 lần]]');
    expect(b).toContain('16:41 Lan · 16:58 Minh');
    expect(b).toContain('[[ROW:Bớt sau tạm tính:\t1]]');
    expect(b).toContain('Lý do: khách đổi ý · Duyệt: Hùng');
    expect(b).toContain('[[ROW:Huỷ món đã gửi bếp:\t0]]');
    expect(b).toContain('[[ROW!:Chênh lệch:\t-63.525 đ]]');
    expect(b).toContain('Gộp từ bill #127');
    expect(b).toContain('Thu ngân ký');
    for (const l of controlBlock(c, 'vi', 32, money, 'Minh').split('\n').filter((x) => !x.startsWith('[[ROW'))) expect(l.length).toBeLessThanOrEqual(32);
  });
  it('liên 2 carries it, liên 1 never', () => {
    const [one, two] = receiptCopies(text, design, controlBlock(c, 'vi', 48, money, 'Minh'));
    expect(one).not.toContain('KIỂM SOÁT');
    expect(one).toContain('Liên 1');
    expect(two).toContain('KIỂM SOÁT');
    expect(two.indexOf('KIỂM SOÁT')).toBeLessThan(two.indexOf('Liên 2'));
  });
});
