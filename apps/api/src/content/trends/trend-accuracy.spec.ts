import { relevant, matchService, type TrendItem } from './trend-feed';
import { queriesOf } from '../trade-profile';

/**
 * rt393 — every trade, real-looking titles: what a local shop's customers
 * should see (keep) and what they complained about (drop).
 */
const yt = (title: string): TrendItem => ({ id: title, source: 'youtube', title, url: 'u', thumbUrl: null, count: 1, perDay: 1, growthPct: null, breakout: false, publishedAt: null, durationSec: null, via: null });
const ig = (caption: string): TrendItem => ({ ...yt(caption.split('\n')[0]), source: 'instagram', text: caption });
const kept = (trade: string, market: string, items: TrendItem[]) => relevant(items, trade, market).map((i) => i.title);

const CASES: { trade: string; market: string; keep: string[]; drop: string[] }[] = [
  { trade: 'NAIL', market: 'US',
    keep: ['Chrome french tips on short almond nails', 'Gel-X full set transformation at the salon', 'Christmas nail art: velvet red cat eye', 'Russian manicure step by step', 'Come to work with me at the nail salon 💅'],
    drop: ['Testing quality of press on nails #nails', 'Printer 💅 #nails #nailart', 'Nail art with dry spaghetti?', 'Once crazy idea turned into nail pens! #nails', 'This French Tip Nail Hack Is a TOTAL Game Changer', 'Do christmas nails with me! #christmasnails', 'The idea vs…😍 #nails', 'DIY gel nails at home in 10 minutes', 'Ombre hair balayage #hair'] },
  { trade: 'MASSAGE', market: 'AU',
    keep: ['Deep tissue back massage for stress relief', 'Hot stone massage — what to expect at your first visit', 'Thai massage stretches for tight hips', 'Head spa scalp massage ASMR at our studio'],
    drop: ['ASMR Foot Massage Gun for Deep Sleep', 'Satisfying Beard Hair Relaxing Massage', 'To the acupuncturists, chiropractors, massage therapists', 'TONGA 26 To', 'Best massager on Amazon finds', 'Physical therapy for knee pain'] },
  { trade: 'HAIR', market: 'US',
    keep: ['Balayage transformation from box dye', 'Curtain bangs haircut tutorial', 'Layered haircut for thick hair', 'Bob haircut 2026 trend'],
    drop: ['Rosemary oil for hair growth results', 'Cake with 12 layers', 'Turn up the volume', 'Lash extensions refill', 'Dry shampoo review'] },
  { trade: 'LASH', market: 'US',
    keep: ['Wispy lash extensions on hooded eyes', 'Lash lift and tint before and after', 'Volume lash mapping explained'],
    drop: ['Turn up the volume on this song', 'Hair extensions install', 'Best drugstore mascara', 'DIY cluster lashes at home', 'Magnetic lashes test'] },
  { trade: 'BROW', market: 'US',
    keep: ['Brow lamination before and after', 'Eyebrow threading for a natural arch', 'Microblading healed results'],
    drop: ['Car window tinting', 'Threading a needle trick', 'Brow pencil makeup tutorial'] },
  { trade: 'SPA', market: 'US',
    keep: ['Hydrafacial before and after', 'What a chemical peel really does', 'Esthetician day in the life — 6 facials', 'Microneedling at our spa'],
    drop: ['How to peel a banana fast', 'My night skincare routine', 'Pimple popping compilation', 'Sephora haul and dupes', 'Glow up challenge'] },
  { trade: 'RESTAURANT', market: 'US',
    keep: ['Chef plates our signature pho', 'Behind the kitchen at a family restaurant'],
    drop: ['Mukbang 10 burgers', 'Costco food court haul', "McDonald's secret menu hack", 'Meal prep for the week'] },
];

describe('rt393 trending samples, every trade', () => {
  for (const c of CASES) {
    it(`${c.trade}: keeps the shop's work, drops the rest`, () => {
      expect(kept(c.trade, c.market, c.keep.map(yt))).toEqual(c.keep);
      expect(kept(c.trade, c.market, c.drop.map(yt))).toEqual([]);
    });
  }
  it('Instagram: a caption of only hashtags and emoji says nothing; a caption that names the work does', () => {
    expect(kept('NAIL', 'US', [ig('✨✨\n#nails #nailart #nailsofinstagram')])).toEqual([]);
    expect(kept('NAIL', 'US', [ig('Velvet cat eye nails for the holidays ✨\n#nails')])).toHaveLength(1);
  });
  it('"You offer" names a service only on its own words', () => {
    expect(matchService('Chrome french tips on short almond nails', ['Gel Manicure', 'French Tip Add-on'])).toBe('French Tip Add-on');
    expect(matchService('Gel-X full set', ['Pedicure 45 mins'])).toBeNull();
  });
  it('Vietnamese service names: minutes and filler words match nothing', () => {
    expect(matchService('Gội đầu dưỡng sinh 30 phút thư giãn', ['Massage body 60 phút'])).toBeNull();
    expect(matchService('Gội đầu dưỡng sinh thảo dược', ['Gội đầu dưỡng sinh 60 phút'])).toBe('Gội đầu dưỡng sinh 60 phút');
  });
  it('a business profile\'s words match whole words only ("mi" is not inside "family", "spa" not inside "spaghetti")', () => {
    const q = queriesOf({ trade: { vi: 'tiệm mi', en: 'lash studio' }, dailySources: [], postTypes: [], habits: [], youtube: ['nối mi'], mustMatch: ['mi', 'spa'], hashtags: ['noimi'], google: [], generatedFrom: '', generatedAt: '' });
    const out = relevant(['Family trip vlog', 'Spaghetti carbonara', 'Nối mi volume tự nhiên', 'Head spa thư giãn'].map(yt), 'CUSTOM-x', 'VN', q).map((i) => i.title);
    expect(out).toEqual(['Nối mi volume tự nhiên', 'Head spa thư giãn']);
  });
  it('rt393e: the live US feed after the first refresh — toys, fails, press-on sizing and a Polish caption go', () => {
    const drop = ['Impatient Peel Off Nail Polish Fail vs Clean Peel, Gold Glitter & Bestie Nail Art!', 'Ranking The Best Needoh nails reveals and squish moments', 'She Uses a Coin to Get the Perfect Nail Fit'];
    expect(kept('NAIL', 'US', drop.map(yt))).toEqual([]);
    expect(kept('NAIL', 'US', [ig('🍃 JESIEŃ MA SWÓJ KOLOR… nails')])).toEqual([]);
    expect(kept('NAIL', 'US', [ig('builder gel on her natural nails 💞'), ig('Christmas nail inspooo🎄✨🎀')])).toHaveLength(2);
    expect(kept('NAIL', 'VN', [yt('Mẫu nail đẹp có đá cho mùa Noel')])).toHaveLength(1);
  });
});
