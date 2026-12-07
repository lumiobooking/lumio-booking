import { prebillText, moneyText } from './check-logic';
import { payQrBlock, RestaurantService } from './restaurant.service';
import { escposBytes, styleRows } from '../print/print-devices.logic';
import { qrMatrix, vietQrPayload, withoutQrLines } from '../common/vietqr';

const bank = { bin: '970436', accountNo: '0123456789', accountName: 'PHO LUMIO' };

function check(payQr: ReturnType<typeof payQrBlock>) {
  return prebillText({
    lang: 'vi', business: 'Phở Lumio', tables: 'A7', checkNumber: 57, count: 1, at: '20/10 19:24',
    lines: [{ quantity: 2, name: 'Phở bò tái', amountCents: 130000 }, { quantity: 1, name: 'Trà đá', amountCents: 120000 }],
    payCode: 'LM57', payQr, totalCents: 250000, money: (c) => moneyText(c, 'VND'),
  });
}

describe('the VietQR printed on the guest check', () => {
  it('prints the exact amount and bill code as a QR, with the account under it', () => {
    const block = payQrBlock({ bank, printPayQr: true }, 250000, 'LM57', 'VND')!;
    expect(block.line).toBe(`[[QR:${vietQrPayload(bank, 250000, 'LM57')}]]`);
    const text = check(block);
    expect(text).toContain('[[QRTEXT:Quét mã để chuyển khoản\tSố tiền: 250.000 đ\tNội dung: LM57\tVietcombank · 0123456789');
    expect(text).toContain('Vietcombank · 0123456789');
    expect(text).toContain('Nội dung: LM57');
    expect(text).not.toContain('Chuyển khoản ghi nội dung');
  });

  it('is left out when switched off, without an account, or outside the đồng', () => {
    expect(payQrBlock({ bank, printPayQr: false }, 250000, 'LM57', 'VND')).toBeNull();
    expect(payQrBlock({ bank: null }, 250000, 'LM57', 'VND')).toBeNull();
    expect(payQrBlock({ bank }, 2500, 'LM57', 'USD')).toBeNull();
    expect(check(null)).toContain('Chuyển khoản ghi nội dung: LM57');
  });

  it('reaches the printer as a QR: drawn squares for Windows, a raster image for network printers', () => {
    const text = check(payQrBlock({ bank }, 250000, 'LM57', 'VND'));
    const rows = styleRows(text, null);
    const q = rows.find((r) => r.r === 'q')!;
    expect(q.t).toBe('');
    expect(q.m).toEqual(qrMatrix(vietQrPayload(bank, 250000, 'LM57')!).map((r) => r.map((d) => (d ? '1' : '0')).join('')));
    // The long QR line does not widen the bill (centred lines stay centred).
    // The transfer details ride with the QR, printed beside it.
    expect(q.x?.[0]).toBe('Quét mã để chuyển khoản');
    expect(rows.find((r) => r.t.includes('Chưa phải'))?.c).toBe(true);
    const raw = escposBytes(rows, { paper: 80 } as never);
    expect(raw.includes(Buffer.from([0x1d, 0x76, 0x30, 0x00]))).toBe(true);
    // The old plain-text agent gets the bill without the QR line.
    expect(withoutQrLines(text)).not.toContain('[[QR:');
    expect(withoutQrLines(text)).toContain('Vietcombank · 0123456789');
  });
});

describe('each restaurant prints its own account', () => {
  it('reads Payments and the till settings for the caller’s tenant only', async () => {
    const store: Record<string, unknown> = {
      'tA/restaurant_service': { bank: { bin: '970422', accountNo: '1111' } },
      'tB/restaurant_service': { bank: { bin: '970407', accountNo: '2222' } },
    };
    const pos: Record<string, unknown> = { tA: { bankAccount: bank, printPayQr: true }, tB: {} };
    const prisma = { setting: { findUnique: jest.fn(async (a: { where: { tenantId_key: { tenantId: string; key: string } } }) => {
      const v = store[`${a.where.tenantId_key.tenantId}/${a.where.tenantId_key.key}`];
      return v ? { value: v } : null;
    }) } };
    const settings = { getPosSettings: jest.fn(async (t: string) => pos[t] ?? {}) };
    const svc = new RestaurantService(prisma as never, {} as never, settings as never, {} as never);
    expect((await svc.getSettings('tA')).bank).toEqual(bank);
    expect((await svc.getSettings('tB')).bank).toEqual({ bin: '970407', accountNo: '2222', accountName: '' });
    expect((await svc.getSettings('tC')).bank).toBeNull();
    expect(settings.getPosSettings.mock.calls.map((c) => c[0])).toEqual(['tA', 'tB', 'tC']);
    for (const c of prisma.setting.findUnique.mock.calls) expect(['tA', 'tB', 'tC']).toContain(c[0].where.tenantId_key.tenantId);
  });
});

describe('the guest check reads well on 58/80 mm paper', () => {
  it('adds up a dish ordered in two rounds, wraps long names instead of cutting them, keeps lines on the paper', async () => {
    const { mergeForGuest } = await import('./restaurant.service');
    const lines = mergeForGuest([
      { quantity: 2, name: 'Gân bò hầm tiêu xanh', unitPriceCents: 99000, options: [] },
      { quantity: 1, name: 'Bò lúc lắc khoai tây chiên sốt tiêu đen', unitPriceCents: 119000, options: [] },
      { quantity: 1, name: 'Gân bò hầm tiêu xanh', unitPriceCents: 99000, options: [] },
    ]);
    expect(lines.map((l) => [l.name, l.quantity, l.amountCents])).toEqual([['Gân bò hầm tiêu xanh', 3, 297000], ['Bò lúc lắc khoai tây chiên sốt tiêu đen', 1, 119000]]);
    const text = prebillText({ lang: 'vi', business: 'Nẫu Chill Đêm', tables: 'S1', checkNumber: 10, count: 1, at: '05/11 20:14', guests: 4, server: 'Mai', lines, payQr: payQrBlock({ bank }, 416000, 'LM10', 'VND'), totalCents: 416000, money: (c) => moneyText(c, 'VND') });
    for (const l of text.split('\n').filter((x) => !x.startsWith('[['))) expect(l.length).toBeLessThanOrEqual(32);
    expect(text).toContain('[[HEAD:BÀN S1\tPHIẾU TẠM TÍNH\tBill #10 · 4 khách]]');
    
    expect(text).toContain('Phục vụ: Mai');
    expect(text).toContain('tây chiên sốt tiêu');
    expect(text).toContain('[[GRID:Gân bò hầm tiêu xanh\t3\tPhần\t99.000\t297.000]]');
    expect(text).toContain('[[ROW!:Tổng cộng:\t416.000]]');
    expect(text).toContain('Số tiền: 416.000 đ');
    expect(text).not.toContain('in lần 1');
    const rows = styleRows(text, null);
    expect(rows.find((r) => r.t.trim() === 'BÀN S1')?.x).toEqual(['PHIẾU TẠM TÍNH', 'Bill #10 · 4 khách']);
  });
});
