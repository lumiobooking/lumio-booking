import { TAG_LIMIT, channelCaption, channelCaptions, reflow, splitPost, topicTags } from './channel-caption';
import { DIVIDER } from './post-kit';

const shop = { name: 'Lumio Salon', city: 'Austin', phone: '(512) 5235123', address: '5900 Balcones Drive STE 100, Austin, TX 78731', instagram: 'lumio_bk', website: 'lumioagency.com' };
const ctx = { industry: 'NAIL', market: 'US', shop };
// a real post of 2 January 2027, as the system stored it
const REAL = `Fresh start for your feet this January. Our row of sleek white pedicure chairs, the cream-leather massage chairs and the navy-and-gold station are all set for your next visit. Book your appointment online and let us take care of you. 💅\n\n${DIVIDER}\n📍 5900 Balcones Drive STE 100, Austin, TX 78731\n📞 (512) 5235123\n📷 @lumio_bk\n🌐 lumioagency.com\n\n#lumiosalon #austin #austinnailart #nailart #nailsofinstagram #naildesign #nailinspo #chromenails #nailsoftiktok #nailtech`;
const tagsOf = (t: string) => t.match(/#[\p{L}\p{N}_]+/gu) ?? [];

describe('rt679 one stored post, a text for each channel', () => {
  it('takes the stored post apart', () => {
    const p = splitPost(REAL);
    expect(p.body.startsWith('Fresh start')).toBe(true);
    expect(p.body).not.toContain('#');
    expect(p.contact).toHaveLength(4);
    expect(p.tags).toHaveLength(10);
  });

  it('lays one paragraph out as hook, body, invitation — and leaves a writer\'s own paragraphs alone', () => {
    const r = reflow(splitPost(REAL).body).split('\n\n');
    expect(r[0]).toBe('Fresh start for your feet this January.');
    expect(r[2]).toBe('Book your appointment online and let us take care of you. 💅');
    expect(r).toHaveLength(3);
    const own = 'Line one.\n\nLine two. Line three.';
    expect(reflow(own)).toBe(own);
    expect(reflow('Holiday Red and Green Nails\nFestive red and green nail art. Each design is hand-painted. Book your festive set online today 🎄').split('\n\n')[0]).toBe('Holiday Red and Green Nails');
  });

  it('hashtags follow the post: a pedicure post is tagged pedicure, in the shop\'s city, never chrome nails', () => {
    const t = topicTags(splitPost(REAL).body, ctx);
    expect(t.slice(0, 5)).toEqual(['#austinpedicure', '#austinnailsalon', '#pedicure', '#nailsalon', '#lumiosalon']);
    expect(t.join(' ')).not.toMatch(/chrome|nailsoftiktok/);
  });

  it('Instagram carries at most five hashtags, Facebook three, Google none', () => {
    const c = channelCaptions(REAL, ctx);
    expect(tagsOf(c.instagram)).toHaveLength(5);
    expect(tagsOf(c.facebook)).toEqual(['#austinpedicure', '#austinnailsalon', '#lumiosalon']);
    expect(tagsOf(c.tiktok).length).toBeGreaterThanOrEqual(3);
    expect(tagsOf(c.tiktok).length).toBeLessThanOrEqual(TAG_LIMIT.tiktok);
    expect(tagsOf(c.google)).toHaveLength(0);
  });

  it('each channel keeps only the contact lines that belong there', () => {
    const c = channelCaptions(REAL, ctx);
    expect(c.facebook).toContain('📞 (512) 5235123');
    expect(c.facebook).not.toContain('@lumio_bk');          // the Instagram handle is not a Facebook line
    expect(c.instagram).toContain('📍 5900 Balcones Drive');
    expect(c.instagram).not.toMatch(/📞|🌐|@lumio_bk/);
    expect(c.tiktok).not.toMatch(/📞|📍|🌐|\(512\)/);
    expect(c.google).not.toMatch(/\(512\)|@|#|📞/);        // Google rejects phone numbers in a post
    expect(c.tiktok.split('\n\n')[0].length).toBeLessThanOrEqual(150);
    expect(c.google).not.toMatch(/\p{Extended_Pictographic}/u);
    const t = channelCaption('tiktok', 'Holiday Red and Green Nails\nFestive red and green nail art. Book your festive set online today 🎄', ctx);
    expect(t.startsWith('Holiday Red and Green Nails. Festive')).toBe(true);
  });

  it('hashtags a person chose are kept in their order and only trimmed', () => {
    const mine = `New winter menu is here. Come taste it. Book a table tonight.\n\n#phoaustin #winterMenu #austineats #lumiokitchen #noodles #soup #extra`;
    const c = channelCaptions(mine, { industry: 'RESTAURANT', market: 'US', shop: { name: 'Lumio Kitchen', city: 'Austin' } });
    expect(tagsOf(c.instagram)).toEqual(['#phoaustin', '#winterMenu', '#austineats', '#lumiokitchen', '#noodles']);
    expect(tagsOf(c.facebook)).toHaveLength(3);
  });

  it('a Vietnamese shop gets Vietnamese tags, another trade its own, and one shop\'s facts never reach another\'s text', () => {
    const vn = channelCaption('instagram', 'Nối mi volume cho mắt to tròn. Thợ làm trong 90 phút. Đặt lịch qua tin nhắn nhé.', { industry: 'LASH', market: 'VN', shop: { name: 'Annie Beauty Room', city: 'Đà Nẵng' } });
    expect(tagsOf(vn).slice(0, 3)).toEqual(['#danangnoimi', '#noimi', '#anniebeautyroom']);
    expect(tagsOf(vn).length).toBeLessThanOrEqual(5);
    const a = channelCaption('facebook', REAL, ctx);
    const b = channelCaption('facebook', splitPost(REAL).body, { industry: 'NAIL', market: 'US', shop: { name: 'Rose Nails', city: 'Dallas' } });
    expect(b).toContain('#dallaspedicure'); expect(b).toContain('#rosenails'); expect(b).not.toContain('#austinpedicure');
    expect(a).not.toContain('rosenails');
  });

  it('is stable: the same stored post gives the same text, and a text with no words is passed through', () => {
    expect(channelCaption('facebook', REAL, ctx)).toBe(channelCaption('facebook', REAL, ctx));
    expect(channelCaption('instagram', '', ctx)).toBe('');
  });
});
