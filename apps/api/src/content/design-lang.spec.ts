import { captionLanguage, designSpecFor } from './autopilot';
import { styleFor } from './design-style';

/** rt600: where the shop is decides the language of everything on its designs. */
describe('rt600 — a design speaks the language of the shop\'s market', () => {
  const spec = (lang: 'vi' | 'en' | 'fr') => designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { headline: 'x', lang, accent: '#5B3FD9', salon: 'S', link: 'l', style: styleFor('NAIL_SALON') });
  it('a shop in the US, Australia or English Canada gets English; in Việt Nam Vietnamese; in Québec French', () => {
    expect(captionLanguage('auto', { market: 'US' })).toBe('en');
    expect(captionLanguage('auto', { market: 'AU' })).toBe('en');
    expect(captionLanguage('auto', { market: 'CA', region: 'ON' })).toBe('en');
    expect(captionLanguage('auto', { market: 'VN' })).toBe('vi');
    expect(captionLanguage('auto', { market: 'CA', region: 'QC' })).toBe('fr');
  });
  // rt620 (owner's rule): Vietnamese cannot be hand-picked outside Vietnam — the market decides; the other picks still hold
  it('a hand pick holds, except Vietnamese outside Vietnam', () => { expect(captionLanguage('vi', { market: 'US' })).toBe('en'); expect(captionLanguage('fr', { market: 'US' })).toBe('fr'); expect(captionLanguage('en', { market: 'VN' })).toBe('en'); });
  it('the design records that language, and its booking line is in it', () => {
    expect(spec('en')).toMatchObject({ lang: 'en', sub: 'Book your nails' });
    expect(spec('vi')).toMatchObject({ lang: 'vi', sub: 'Đặt lịch làm móng' });
    expect(spec('fr')).toMatchObject({ lang: 'fr', sub: 'Réservez vos ongles' });
  });
  it('no trade has a booking line missing in any of the three languages', () => {
    for (const k of ['NAIL_SALON', 'RESTAURANT', 'CAFE', 'DENTAL', 'SPA', 'MASSAGE', 'HAIR_SALON', '']) { const c = styleFor(k).cta; expect(c.vi && c.en && c.fr).toBeTruthy(); }
  });
});
