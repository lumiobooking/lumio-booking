import { barLift, PROOF_GAP_ABOVE_BAR } from './proof-place';

const el = (top: number, position = 'static', parent: any = null) => { const o: any = { top, position, parentElement: parent }; o.getBoundingClientRect = () => ({ top: o.top }); return o; };

describe('rt291 the phone popup sits just above the checkout bar, never over the salon header', () => {
  it('10 px above the bar, whatever its height', () => {
    const bar = el(700);
    const doc = { querySelector: () => bar, defaultView: { getComputedStyle: (e: any) => ({ position: e.position }) } };
    expect(barLift(doc as any, 844)).toBe(844 - 700 + PROOF_GAP_ABOVE_BAR);
    bar.top = 620; // "Just me / Me + friends" row makes the bar taller
    expect(barLift(doc as any, 844)).toBe(844 - 620 + PROOF_GAP_ABOVE_BAR);
  });
  it('no bar, or a bar off screen → the caller uses its default', () => {
    expect(barLift({ querySelector: () => null } as any, 844)).toBeNull();
    expect(barLift({ querySelector: () => el(900), defaultView: { getComputedStyle: () => ({ position: 'static' }) } } as any, 844)).toBeNull();
  });
  it('the popup is not pinned to the top on a phone any more', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../app/book/[slug]/ProofPopup.tsx'), 'utf8') as string;
    expect(src).not.toMatch(/top: 'calc\(78px/);
    expect(src).toMatch(/bottom: lift \?\?/);
  });
});

describe('rt291 service rows are even', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../app/book/[slug]/page.tsx'), 'utf8') as string;
  it('price and "Show more" share one line', () => {
    expect(src).toMatch(/<span style=\{rowMetaLine\}>\s*\{meta\}/);
    expect(src).toMatch(/marginLeft: 'auto'/);
  });
  it('one picture column: a service without a picture keeps the room when others have one', () => {
    expect(src).toMatch(/const anyPhoto = useMemo/);
    expect(src).toMatch(/keepRoom=\{anyPhoto\}/);
    expect(src).toMatch(/if \(!keepRoom\) return null;/);
  });
});
