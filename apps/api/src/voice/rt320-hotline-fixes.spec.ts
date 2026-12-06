import { looksLikeRobocall } from './call-limits';

describe('rt320 — the hotline does not hang up on customers who mention automation', () => {
  it.each([
    'Hi, I got an automated message about my appointment tomorrow, can I move it?',
    'Is this a robocall? I want to book a pedicure',
    'em nhận được tin nhắn tự động của tiệm, cho em dời lịch',
    'chị trúng thưởng giveaway của tiệm, muốn đặt lịch làm móng',
  ])('a customer: %s', (t) => expect(looksLikeRobocall(t, 0)).toBe(false));

  it.each([
    'This is an automated message regarding your business listing',
    'You are receiving a recorded call from the warranty department',
    'Đây là cuộc gọi tự động từ ngân hàng, bấm phím 1 để gặp nhân viên',
    'Chúc mừng quý khách đã trúng thưởng một chiếc xe máy',
  ])('a recording: %s', (t) => expect(looksLikeRobocall(t, 0)).toBe(true));
});
