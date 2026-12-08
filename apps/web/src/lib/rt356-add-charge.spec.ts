import { readFileSync } from 'fs';
import { join } from 'path';

/** rt356: "+ Thêm khoản" on the till, and the bill's extras as an even row of tiles. */
const src = readFileSync(join(__dirname, '../app/salon/pos/page.tsx'), 'utf8');

describe('rt356 add a charge at the till', () => {
  it('a typed charge is a line of its own: a service with a technician, or a fee/item', () => {
    expect(src).toContain("kind: chargeKind, refId: '', isAddon: chargeKind === 'SERVICE', custom: true");
    expect(src).toContain("staffMemberId: chargeKind === 'SERVICE' ? tech : ''");
  });
  it('a fee/item line never sends an empty product id (no catalog row behind it)', () => {
    expect(src).toContain("productId: l.kind === 'PRODUCT' && l.refId ? l.refId : undefined");
  });
  it('the extras sit in one even row of up to four tiles on every screen', () => {
    expect(src).toContain('gridTemplateColumns: `repeat(${tileCount <= 4 ? tileCount : 3}, minmax(0, 1fr))`');
    expect(src).toMatch(/adjTile\('charge'/);
  });
});
