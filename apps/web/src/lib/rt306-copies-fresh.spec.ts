import { readFileSync } from 'fs';
import { join } from 'path';
import { receiptCopies } from './receipt';

/** rt306 — "2 liên" chosen in Settings prints 2 even when the till was opened before the change. */
describe('rt306 receipt copies follow the setting at print time', () => {
  it('2 liên → two tickets (guest, shop); 1 liên → one', () => {
    expect(receiptCopies('BILL', { copies: '2', language: 'vi' })).toHaveLength(2);
    expect(receiptCopies('BILL', { copies: '1' })).toHaveLength(1);
  });
  it('restaurant pay and the salon POS read the profile again right before printing', () => {
    const rt = readFileSync(join(__dirname, '..', 'components', 'RestaurantTill.tsx'), 'utf8');
    expect(rt).toMatch(/const prof = print \? \(await apiFetch<ReceiptProfile>\('\/pos\/receipt-profile'/);
    expect(rt).toMatch(/receiptCopies\(text \+ vat \+ invText, prof\.design, control\)/);
    const pos = readFileSync(join(__dirname, '..', 'app', 'salon', 'pos', 'page.tsx'), 'utf8');
    expect(pos).toMatch(/const fresh = kick \? await apiFetch<ReceiptProfile>\('\/pos\/receipt-profile'/);
  });
});
