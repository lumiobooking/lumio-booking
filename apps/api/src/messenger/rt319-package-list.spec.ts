import { namesAndPricesOnly } from './package-list-guard';

describe('rt319 — a list of packages carries names and prices only', () => {
  it('the golden failure: features dropped, prices kept, an offer to explain one', () => {
    const reply = "Here are our main monthly marketing packages in USD: ▸ Social Care: $45/month, regular posts on Facebook, Instagram, TikTok and Shorts, plus a free salon audit ▸ Boost: $179/month, 10 posts and 5 videos, adds TikTok, AI Messenger and free Booking software ▸ Growth: $279/month, 14 posts and 10 videos, adds Google Maps optimization ▸ Scale: $379/month, 16 posts and 14 videos, adds AI Hotline, website and monthly strategy meeting Which one sounds closest to what your shop needs most, and what is your shop's name and city so the team can check your area?";
    const out = namesAndPricesOnly(reply, 'en');
    expect(out).toContain('▸ Social Care: $45/month');
    expect(out).toContain('▸ Scale: $379/month');
    expect(out).not.toMatch(/TikTok|AI Messenger|Hotline|posts/);
    expect(out.trim().endsWith('?')).toBe(true);
  });

  it('keeps a clean closing question', () => {
    const out = namesAndPricesOnly('Bên em có: ▸ Gói A 500k/tháng gồm 10 bài ▸ Gói B 900k/tháng gồm 20 bài ▸ Gói C 1.500.000đ/tháng gồm 30 bài.\nAnh/chị đang ưu tiên điều gì ạ?', 'vi');
    expect(out).toBe('Bên em có:\n▸ Gói A 500k/tháng\n▸ Gói B 900k/tháng\n▸ Gói C 1.500.000đ/tháng\nAnh/chị đang ưu tiên điều gì ạ?');
  });

  it('leaves one or two packages alone (that is a recommendation, explained from the documents)', () => {
    const t = '▸ Boost: $179/month, 10 posts ▸ Growth: $279/month, 14 posts. Which fits?';
    expect(namesAndPricesOnly(t, 'en')).toBe(t);
  });

  it('rt320: the points of ONE package (no prices) are left as written', () => {
    const t = 'Gói Growth gồm: ▸ 14 bài đăng Facebook, Instagram ▸ 10 video ▸ Tối ưu Google Maps ▸ Phần mềm POS. Anh/chị muốn đăng ký không ạ?';
    expect(namesAndPricesOnly(t, 'vi')).toBe(t);
  });
});
