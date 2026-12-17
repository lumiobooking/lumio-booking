import { buildSystems, type SystemFacts } from './systems';

const base: SystemFacts = {
  booked: 67, byChannel: { gmap: 58, lumiolink: 7, facebook: 1, instagram: 1 }, calls: 0, callsBooked: 0, noShow: 0,
  salesCents: null, tickets: 0, reviews: 3, reviewReplies: 3, gbpConnected: true, mapTop3: { top3: 3, of: 25, keyword: 'nail salon near me' },
  googleAds: false, metaAds: false, websites: 0, posts: 12, postViews: 4800, messengerThreads: 0, messengerReplies: 0,
  customers: 1200, newProfiles: 40, sms: 210, emails: 35, depositOn: false, loyaltyOn: true, loyaltyClients: 18,
  referralOn: false, referred: 0, giftCards: 0, giftCardCents: 0, staff: 6,
};

describe('rt457 the systems Lumio runs for the salon', () => {
  it('has the 17 systems, in the order of the agency table', () => {
    const r = buildSystems(base);
    expect(r.map((x) => x.name)).toEqual(['Google Maps (tìm tiệm gần đây)', 'Quảng cáo Google', 'Quảng cáo Facebook & Instagram', 'Website', 'Nội dung, thiết kế, video', 'Đặt lịch online 24/7', 'Tổng đài AI', 'AI trả lời tin nhắn', 'Sổ khách hàng', 'Tin nhắn SMS & email', 'Đặt cọc', 'Máy tính tiền', 'Tích điểm', 'Giới thiệu bạn bè', 'Thẻ quà tặng', 'Đánh giá Google', 'Quản lý nhân viên, ca làm']);
  });
  it('every result is an outcome, never a post count', () => {
    const r = buildSystems(base);
    expect(r.find((x) => x.key === 'maps')!.result).toBe('58 lịch hẹn từ Google Maps / tìm kiếm · top 3 ở 3/25 điểm quanh tiệm (“nail salon near me”)');
    expect(r.find((x) => x.key === 'content')!.result).toBe('4,800 lượt xem · 2 lịch hẹn từ mạng xã hội');
    expect(r.some((x) => /\bbài\b/.test(x.result))).toBe(false);
  });
  it('says plainly what is off', () => {
    const r = buildSystems(base);
    expect(r.find((x) => x.key === 'hotline')).toMatchObject({ state: 'off', result: 'Chưa bật tổng đài AI' });
    expect(r.find((x) => x.key === 'pos')).toMatchObject({ state: 'off', result: 'Tiệm chưa tính tiền trên Lumio' });
    expect(r.find((x) => x.key === 'loyalty')).toMatchObject({ state: 'on', result: '18 khách được cộng hoặc đổi điểm' });
  });
});
