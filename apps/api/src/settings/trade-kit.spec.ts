import { BEAUTY, fitOf, keyFor, kitOf, KITS, splitKey } from './trade-kit';

const f = (trade: string, ...names: (string | [string, string])[]) => { const x = fitOf(names.map((n) => (Array.isArray(n) ? { name: n[0], cat: n[1] } : { name: n })), trade); return [x.sets, x.today, x.pedi && x.hands]; };
describe('rt732 which service an offer goes with, trade by trade', () => {
  it('hair: the treatment with a color, the styling with a cut, the pair needs both', () => {
    expect(f('HAIR', 'Root Touch Up')).toEqual([true, false, false]); expect(f('HAIR', "Women's Haircut")).toEqual([false, true, false]); expect(f('HAIR', 'Cut', 'Balayage')).toEqual([true, true, true]); expect(f('HAIR', 'Cut & Color')).toEqual([true, true, true]); expect(f('HAIR', 'Nhuộm tóc', 'Cắt nữ')).toEqual([true, true, true]);
  });
  it('lash, spa, massage', () => {
    expect(f('LASH', ['Classic', 'Lash Extension'])).toEqual([true, true, false]); expect(f('LASH', 'Hybrid Full Set', 'Brow Lamination')).toEqual([true, true, true]); expect(f('LASH', 'Refill 2 weeks')).toEqual([false, false, false]);
    expect(f('SPA', 'Hydrating Facial')).toEqual([true, true, false]); expect(f('SPA', 'Hydrating Facial', '60 min Massage')).toEqual([true, true, true]);
    expect(f('MASSAGE', 'Swedish 60 min')).toEqual([true, true, false]); expect(f('MASSAGE', 'Foot massage')).toEqual([true, true, false]); expect(f('MASSAGE', 'Deep Tissue 60', 'Foot Reflexology')).toEqual([true, true, true]);
  });
  it('a salon with several trades: one trade never takes another one\'s line', () => {
    for (const nail of ['Acrylic Full Set', 'Color change polish', 'Gel Pedicure', 'Spa Pedicure with scrub', 'Đắp bột', 'Cắt da tay']) for (const t of BEAUTY.filter((x) => x !== 'NAIL')) expect([nail, t, ...f(t, nail)]).toEqual([nail, t, false, false, false]);
    for (const other of [['Classic Full Set', 'Eyelash'], ['Hair extension', 'Hair'], ['Tạo dáng chân mày', 'Mi']] as [string, string][]) expect(f('NAIL', other)).toEqual([false, false, false]);
    expect(f('NAIL', 'Gel X Full Set', 'Spa Pedicure')).toEqual([true, true, true]);
  });
  it('keys of a second trade read back; the words of nails never reach another trade', () => {
    expect(splitKey(keyFor('off', 'HAIR'))).toEqual({ base: 'off', trade: 'HAIR' }); expect(splitKey('off')).toEqual({ base: 'off', trade: null }); expect(splitKey('soon')).toEqual({ base: 'soon', trade: null }); expect(splitKey('trynail')).toEqual({ base: 'try', trade: 'NAIL' });
    for (const t of BEAUTY) if (t !== 'NAIL') { const { match: _m, ...words } = KITS[t]; expect([t, /nail|móng|pedi/i.test(JSON.stringify(words))]).toEqual([t, false]); }
    expect(kitOf('RESTAURANT')).toBe(KITS.NAIL);
  });
});
