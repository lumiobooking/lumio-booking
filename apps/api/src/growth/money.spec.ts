import { growthMoney, isVnd } from './money';
import { offerVi } from './retention';

describe('rt548 — growth money in the shop currency', () => {
  it('dollars as before', () => {
    expect(growthMoney(12_345, 'US')).toBe('$123');
    expect(growthMoney(12_345, null, 'ads')).toBe('$123');
  });
  it('đồng: POS amounts are whole đồng, ad spend arrives × 100', () => {
    expect(isVnd('VN')).toBe(true);
    expect(isVnd('VND')).toBe(true);
    expect(growthMoney(1_250_000, 'VN')).toBe('1.250.000đ');
    expect(growthMoney(450_000_000, 'VN', 'ads')).toBe('4.500.000đ');
  });
  it('a VN offer reads đồng, never "$"', () => {
    expect(offerVi({ enabled: true, kind: 'amount', value: 20_000 }, 'x', 'VND')).toBe('Giảm 20.000đ lần tới');
    expect(offerVi({ enabled: true, kind: 'amount', value: 500 }, 'x', 'USD')).toBe('Giảm $5 lần tới');
  });
});
