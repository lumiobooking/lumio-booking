/**
 * rt592 — the composed designs' sums: type that fits its box, the number that
 * leads a headline, colours, how many photos a layout takes.
 */
import { COMPOSES, fitBlock, isCompose, leadingNumber, photosFor, shade, tint } from './design-compose';

// a face where every character is 0.5 em wide
const measure = (t: string, px: number) => t.length * px * 0.5;

describe('rt592 composed designs', () => {
  it('sets a short headline at the largest size, on one line', () => {
    const f = fitBlock(measure, 'PHỞ BÒ', 1200, 3, 380, 110);
    expect(f.px).toBe(380);
    expect(f.lines).toEqual(['PHỞ BÒ']);
  });
  it('brings a long headline down until it fits the width and the line count', () => {
    const f = fitBlock(measure, 'ƯU ĐÃI MASSAGE ĐÁ NÓNG CHO KHÁCH MỚI THÁNG NÀY', 1000, 3, 380, 110);
    expect(f.lines.length).toBeLessThanOrEqual(3);
    for (const l of f.lines) expect(measure(l, f.px)).toBeLessThanOrEqual(1000);
    expect(f.px).toBeLessThan(380);
    expect(f.lines.join(' ')).toBe('ƯU ĐÃI MASSAGE ĐÁ NÓNG CHO KHÁCH MỚI THÁNG NÀY');
  });
  it('keeps the block inside the height it is given', () => {
    const f = fitBlock(measure, 'PHỞ BÒ ĐẶC BIỆT', 1016, 3, 380, 110, 620, 1.1);
    expect(f.lines.length * f.px * 1.1).toBeLessThanOrEqual(620);
  });
  it('never returns more lines than asked, even when the words cannot fit', () => {
    const f = fitBlock(measure, 'một hai ba bốn năm sáu bảy tám chín mười mười-một mười-hai', 200, 2, 100, 60);
    expect(f.px).toBe(60);
    expect(f.lines.length).toBeLessThanOrEqual(2);
  });
  it('finds the number that leads a headline', () => {
    expect(leadingNumber('3 câu hỏi trước khi tẩy trắng răng')).toEqual({ n: '3', rest: 'câu hỏi trước khi tẩy trắng răng' });
    expect(leadingNumber('12 mẫu nail Tết')).toEqual({ n: '12', rest: 'mẫu nail Tết' });
    expect(leadingNumber('Niềng răng có đau không')).toBeNull();
    expect(leadingNumber('2027')).toBeNull();
  });
  it('lightens and darkens a colour, and survives a bad one', () => {
    expect(tint('#000000', 1)).toBe('#ffffff');
    expect(shade('#ffffff', 1)).toBe('#000000');
    expect(tint('#804020', 0)).toBe('#804020');
    expect(tint('nope', 0.5)).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('knows every composition and how many photos it takes', () => {
    for (const c of COMPOSES) { expect(isCompose(c)).toBe(true); const p = photosFor(c); expect(p.min).toBeGreaterThanOrEqual(1); expect(p.max).toBeGreaterThanOrEqual(p.min); }
    expect(photosFor('grid').min).toBe(2);
    expect(isCompose('card')).toBe(false);
    expect(isCompose(undefined)).toBe(false);
  });
});

import { slipTitle } from './design-compose';
describe('rt600 — the order slip is headed in the shop\'s language', () => {
  it('Vietnamese for a shop in Việt Nam, French in Québec, English otherwise', () => {
    expect(slipTitle('vi')).toBe('PHIẾU GỌI MÓN'); expect(slipTitle('fr')).toBe('COMMANDE'); expect(slipTitle('en')).toBe('ORDER'); expect(slipTitle()).toBe('ORDER');
  });
});
