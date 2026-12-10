import { relevant, queriesFor, type TrendItem } from './trend-feed';
import { RESTAURANT_NOISE, cleanTrendLens, lensFingerprint, lensQueries, lensScope, lensTenantOf, mayTryLens, wantsTrendLens } from './trend-lens';

const yt = (title: string): TrendItem => ({ id: title, source: 'youtube', title, url: 'https://youtu.be/x', via: 'q' } as unknown as TrendItem);

/** The eight samples a tuna-and-seafood restaurant was actually shown (10/12/2026). */
const SHOWN = [
  'Rice Noodles Made Fresh | Chinese Street Food',
  'Street Food Live Streaming Mochi 2026',
  'Chinese Street food Live Streaming Mochi 2026',
  'Pakistan Street Fast Food Live | Fresh Food',
  'Tandoori Paneer Tikka Masala Cheese Burst Pizza',
  'Amrapali Dubey favourite food Daal bhaat chokha',
  'Love you papa | the most viral video by food vlogger',
  'Restaurant style Matar paneer recipe',
];

const lens = cleanTrendLens({
  focus: { en: 'ocean tuna and seafood restaurant', vi: 'nhà hàng cá ngừ đại dương và hải sản' },
  youtube: ['tuna sashimi restaurant', 'bluefin tuna cutting chef', 'seafood restaurant plating', 'extra', 'extra two', 'six'],
  mustMatch: ['tuna', 'sashimi', 'seafood', 'cá ngừ', 'hải sản', 'bluefin', 'food', 'restaurant'],
  hashtags: ['#tunasashimi', 'seafoodrestaurant'],
})!;

describe('rt396 a restaurant sees its own kind of kitchen', () => {
  it('only the wide food trades ask for a lens', () => {
    expect(wantsTrendLens('RESTAURANT')).toBe(true);
    expect(wantsTrendLens('fast_food')).toBe(true);
    expect(wantsTrendLens('NAIL')).toBe(false);
    expect(wantsTrendLens(null)).toBe(false);
  });

  it('a lens never keeps the words that mean "any food at all"', () => {
    expect(lens.mustMatch).toEqual(['tuna', 'sashimi', 'seafood', 'cá ngừ', 'hải sản', 'bluefin']);
    expect(lens.youtube).toHaveLength(5);
    expect(lens.hashtags).toEqual(['tunasashimi', 'seafoodrestaurant']);
  });

  it('too little to search with is no lens', () => {
    expect(cleanTrendLens({ focus: null })).toBeNull();
    expect(cleanTrendLens({ focus: { en: 'food' }, youtube: ['a restaurant'], mustMatch: ['food', 'restaurant', 'recipe'] })).toBeNull();
  });

  it('none of the eight samples the tuna restaurant was shown survives its lens', () => {
    const q = lensQueries(lens, queriesFor('RESTAURANT', 'VN'));
    expect(relevant(SHOWN.map(yt), 'RESTAURANT', 'VN', q)).toEqual([]);
    expect(q.youtube).toHaveLength(3);
  });

  it('its own kind of video does', () => {
    const q = lensQueries(lens, queriesFor('RESTAURANT', 'US'));
    const kept = relevant([
      yt('Chef cuts a 200kg bluefin tuna at the restaurant'),
      yt('Tuna sashimi platter plating'),
      yt('Seafood tower for the weekend service'),
      yt('Tuna sashimi street food stall in Osaka'),
      yt('Easy tuna recipe at home'),
    ], 'RESTAURANT', 'US', q).map((x) => x.title);
    expect(kept).toEqual(['Chef cuts a 200kg bluefin tuna at the restaurant', 'Tuna sashimi platter plating', 'Seafood tower for the weekend service']);
  });

  it('a Vietnamese word is matched whole, not inside another word', () => {
    const q = lensQueries(lens, queriesFor('RESTAURANT', 'VN'));
    expect(q.mustMatch.test('Mổ cá ngừ đại dương tại bàn')).toBe(true);
    expect(q.mustMatch.test('Scandinavian design')).toBe(false);
  });

  it('a restaurant without a lens no longer gets stalls, streams and home recipes either', () => {
    expect(relevant(SHOWN.map(yt), 'RESTAURANT', 'US')).toEqual([]);
    expect(relevant([yt('Chef plating a signature dish at our restaurant')], 'RESTAURANT', 'US')).toHaveLength(1);
    expect(RESTAURANT_NOISE.test('Street Food Live Streaming')).toBe(true);
  });

  it('a lens scope belongs to one tenant', () => {
    const s = lensScope('t-1', 'vn');
    expect(s).toBe('LENS-t-1:VN');
    expect(lensTenantOf(s)).toBe('t-1');
    expect(lensTenantOf('RESTAURANT:VN')).toBeNull();
    expect(lensTenantOf('CUSTOM-t-1:VN')).toBeNull();
    expect(lensScope('t-2', 'VN')).not.toBe(s);
  });

  it('a miss waits a week, unless the menu changed', () => {
    const now = new Date('2026-12-10T00:00:00Z');
    const fp = lensFingerprint('Cá Ngừ', 'hải sản', ['sashimi']);
    expect(mayTryLens(null, fp, now)).toBe(true);
    expect(mayTryLens({ missAt: '2026-12-08T00:00:00Z', generatedFrom: fp }, fp, now)).toBe(false);
    expect(mayTryLens({ missAt: '2026-12-01T00:00:00Z', generatedFrom: fp }, fp, now)).toBe(true);
    expect(mayTryLens({ missAt: '2026-12-09T00:00:00Z', generatedFrom: fp }, lensFingerprint('Cá Ngừ', 'hải sản', ['sashimi', 'lẩu']), now)).toBe(true);
  });
});
