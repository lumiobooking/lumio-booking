import { readFileSync } from 'fs';
import { join } from 'path';
import { cleanLinks, linkLabel } from './stock-links';

describe('rt305 dish "Trừ kho" button', () => {
  const supplies = [{ id: 'beer', name: 'bia ken cao', unit: 'chai', stockQty: 5 }, { id: 'ice', name: 'đá', unit: 'túi', stockQty: 9 }];
  it('says what the dish takes', () => {
    expect(linkLabel([], supplies, true)).toEqual({ on: false, text: 'Trừ kho' });
    expect(linkLabel([{ supplyItemId: 'beer', qty: 1 }], supplies, true)).toEqual({ on: true, text: 'Trừ kho · 1 chai bia ken cao' });
    expect(linkLabel([{ supplyItemId: 'beer', qty: 2 }, { supplyItemId: 'ice', qty: 1 }], supplies, true).text).toBe('Trừ kho · 2 chai bia ken cao +1');
    // A supply since deleted is not shown as linked.
    expect(linkLabel([{ supplyItemId: 'gone', qty: 1 }], supplies, true).on).toBe(false);
    expect(cleanLinks([{ supplyItemId: 'beer', qty: '2' }, { supplyItemId: '', qty: 1 }])).toEqual([{ supplyItemId: 'beer', qty: 2 }]);
  });
  it('the menu row has the button and saves stockLinks', () => {
    const p = readFileSync(join(__dirname, '..', 'app', 'salon', 'menu', 'page.tsx'), 'utf8');
    expect(p).toMatch(/setStockFor\(it\)/);
    expect(p).toMatch(/body: \{ stockLinks \}/);
  });
});
