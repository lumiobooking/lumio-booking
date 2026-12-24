import { REELS_BY_TRADE, REEL_FORMATS, reelFormatFor } from './reel-formats';
import { designSpecFor } from './autopilot';
import { styleFor } from './design-style';

describe('rt618 which way a trade\'s reel is edited', () => {
  it('each trade leads with its own manner', () => {
    expect(reelFormatFor('NAIL')).toBe('reveal'); expect(reelFormatFor('restaurant')).toBe('beats'); expect(reelFormatFor('SPA')).toBe('editorial'); expect(reelFormatFor('DENTAL')).toBe('explain');
  });
  it('turns from reel to reel, so a feed is not one edit repeated (and a redo gives another)', () => {
    for (const t of Object.keys(REELS_BY_TRADE)) expect(reelFormatFor(t, 1)).not.toBe(reelFormatFor(t, 0));
    expect(reelFormatFor('NAIL', 3)).toBe(reelFormatFor('NAIL', 0)); expect(reelFormatFor('NAIL', -1)).toBe('beats');
  });
  it('a trade we do not know edits as a service does; every listed format exists', () => {
    expect(reelFormatFor('GARDEN')).toBe('explain'); expect(reelFormatFor(null)).toBe('explain');
    for (const l of Object.values(REELS_BY_TRADE)) for (const f of l) expect(REEL_FORMATS).toContain(f);
  });
  it('a reel\'s design says how it is edited; a photo post\'s does not', () => {
    const o = { headline: 'Chrome French', lang: 'en' as const, accent: '#112233', salon: 'Lumio Salon', link: 'x', style: styleFor('NAIL') };
    expect((designSpecFor({ kind: 'video', assetIds: ['a'] }, 0, o) as { reel?: string }).reel).toBe('reveal');
    expect((designSpecFor({ kind: 'slideshow', assetIds: ['a', 'b'] }, 1, o) as { reel?: string }).reel).toBe('editorial');
    expect((designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, o) as { reel?: string }).reel).toBeUndefined();
  });
});
