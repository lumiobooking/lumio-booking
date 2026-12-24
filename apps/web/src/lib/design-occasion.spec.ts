import { OCCASIONS, OCCASION_LOOK, isOccasion, occasionAccent, sealSpot, sealWords, stream } from './design-occasion';
import { COMPOSES } from './design-compose';

describe('rt598 — the occasion dress', () => {
  it('every occasion has its colour and its seal words in both languages', () => {
    for (const k of OCCASIONS) { const l = OCCASION_LOOK[k]; expect(l.accent).toMatch(/^#[0-9A-F]{6}$/i); expect(l.en[1]).toBeTruthy(); expect(l.vi[1]).toBeTruthy(); }
  });
  it('the season\'s colour stands in for the shop\'s only when the post is for an occasion', () => {
    expect(occasionAccent('christmas', '#5B3FD9')).toBe(OCCASION_LOOK.christmas.accent);
    expect(occasionAccent(undefined, '#5B3FD9')).toBe('#5B3FD9');
    expect(occasionAccent('birthday', '#5B3FD9')).toBe('#5B3FD9');
    expect(isOccasion('tet')).toBe(true); expect(isOccasion('')).toBe(false);
  });
  it('the seal speaks the headline\'s language', () => {
    expect(sealWords('christmas', 'Christmas nails')).toEqual(['Merry', 'CHRISTMAS']);
    expect(sealWords('christmas', 'Móng Giáng sinh')).toEqual(['Giáng sinh', 'AN LÀNH']);
    expect(sealWords('tet', 'Móng Tết 2027')[1]).toBe('NĂM MỚI');
  });
  it('the seal always sits inside the frame, for every composition and both shapes', () => {
    for (const c of COMPOSES) for (const shape of ['feed', 'wide'] as const) for (const place of ['top', 'bottom'] as const) {
      const [x, y] = sealSpot(c, shape, place);
      expect(x).toBeGreaterThan(0.1); expect(x).toBeLessThan(0.92); expect(y).toBeGreaterThan(0.08); expect(y).toBeLessThan(0.85);
    }
  });
  it('on a wide cover it stays inside the band a phone keeps', () => {
    for (const c of COMPOSES) { const y = sealSpot(c, 'wide')[1] * 900; expect(y - 84).toBeGreaterThan(112); expect(y + 84).toBeLessThan(788); }
  });
  it('it drops below a subject that sits high and to the right (a face is not stamped over)', () => {
    expect(sealSpot('tag', 'feed', undefined, [0.7, 0.25])[1]).toBeGreaterThan(0.4);
    expect(sealSpot('tag', 'feed', undefined, [0.3, 0.7])).toEqual(sealSpot('tag', 'feed'));
  });
  it('the poster keeps it off its headline, top or bottom', () => {
    expect(sealSpot('poster', 'feed', 'top')[1]).toBeGreaterThan(0.5);
    expect(sealSpot('poster', 'feed', 'bottom')[1]).toBeLessThan(0.3);
  });
  it('the ornaments draw the same every time', () => {
    const a = stream(7); const b = stream(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('rt600 — the words a design adds itself are in the shop\'s language', () => {
  it('the seal follows the language the API set from the shop\'s market, whatever the headline looks like', () => {
    expect(sealWords('christmas', 'Móng Giáng sinh', 'en')).toEqual(['Merry', 'CHRISTMAS']);
    expect(sealWords('christmas', 'Christmas nails', 'vi')).toEqual(['Giáng sinh', 'AN LÀNH']);
    expect(sealWords('christmas', 'Ongles de Noël', 'fr')).toEqual(['Joyeux', 'NOËL']);
    expect(sealWords('valentine', 'x', 'fr')[1]).toBe('ST-VALENTIN');
  });
  it('every occasion has French words too (Québec)', () => { for (const k of OCCASIONS) expect(OCCASION_LOOK[k].fr[1]).toBeTruthy(); });
  it('a design queued before the language was recorded still reads it off the headline', () => {
    expect(sealWords('newyear', 'Chào năm mới')).toEqual(OCCASION_LOOK.newyear.vi);
    expect(sealWords('newyear', 'New Year looks', 'xx')).toEqual(OCCASION_LOOK.newyear.en);
  });
});
