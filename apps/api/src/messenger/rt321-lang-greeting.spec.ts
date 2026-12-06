import { replyLanguageOff } from './reply-lang-check';
import { greetingDefault } from './greeting-default';

describe('rt321 — the reply is in the customer\'s language', () => {
  it('the golden failure: a Vietnamese answer to an English question', () => {
    expect(replyLanguageOff('Dạ, phần mềm đặt lịch của bên em bắt đầu từ $29/tháng ạ, gồm đặt lịch online 24/7, lịch hẹn, POS tính tiền cơ bản và nhắc hẹn qua email.', 'en')).toBe(true);
  });
  it('an English reply that names a Vietnamese package or shop is fine', () => {
    expect(replyLanguageOff('Our Gói Growth Map plan is $279 per month and includes Google Maps work. Would you like the details?', 'en')).toBe(false);
    expect(replyLanguageOff('Welcome to Tiệm Phở Ánh! We open at 9 AM every day. What would you like to order?', 'en')).toBe(false);
  });
  it('an English answer to a Vietnamese customer is caught; a short line is left alone', () => {
    expect(replyLanguageOff('Sure, we open at 9 AM and close at 6 PM every day. Would you like to book a time?', 'vi')).toBe(true);
    expect(replyLanguageOff('Dạ bên em mở cửa 9 giờ sáng đến 6 giờ chiều mỗi ngày ạ.', 'vi')).toBe(false);
    expect(replyLanguageOff('OK, see you!', 'vi')).toBe(false);
    expect(replyLanguageOff('anything at all here in english words', null)).toBe(false);
  });
});

describe('rt321 — the default hello speaks the salon\'s language', () => {
  it('Vietnamese shop, booking', () => {
    const g = greetingDefault({ vi: true, mode: 'booking', agentName: null, shop: 'Glow Nails', bizIntro: null });
    expect(g).toContain('Glow Nails');
    expect(g).toMatch(/anh\/chị/);
    expect(replyLanguageOff(g, 'vi')).toBe(false);
  });
  it('Vietnamese shop, sales, with an agent name', () => {
    expect(greetingDefault({ vi: true, mode: 'sales', agentName: 'Trang', shop: 'Lumio', bizIntro: null })).toContain('em là Trang bên Lumio');
  });
  it('English shop keeps the English hello', () => {
    expect(greetingDefault({ vi: false, mode: 'booking', agentName: null, shop: 'Lux Nail Spa', bizIntro: null })).toBe('Hi! 👋 Welcome to Lux Nail Spa. I can book your appointment right here — which service would you like?');
  });
});

import { trimWindow, WINDOW_TURNS, DISTILL_BATCH } from './history-window';
describe('rt321b — long conversations are summarised in batches', () => {
  const turns = (n: number) => Array.from({ length: n }, (_, i) => i);
  it('nothing is cut until the window is 20 + 6', () => {
    expect(trimWindow(turns(WINDOW_TURNS + DISTILL_BATCH)).dropped).toEqual([]);
  });
  it('then it is cut back to 20 in one go, the oldest first', () => {
    const r = trimWindow(turns(WINDOW_TURNS + DISTILL_BATCH + 1));
    expect(r.next.length).toBe(WINDOW_TURNS);
    expect(r.dropped).toEqual(turns(DISTILL_BATCH + 1));
  });
  it('over a long chat: one summary per seven turns instead of one per turn', () => {
    let hist: number[] = []; let calls = 0;
    for (let i = 0; i < 100; i++) { const r = trimWindow([...hist, i]); hist = r.next; if (r.dropped.length) calls += 1; }
    expect(calls).toBeLessThanOrEqual(12);
    expect(hist[hist.length - 1]).toBe(99);
  });
});
