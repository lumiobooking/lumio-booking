import { mayNotify, ownerEmails, reviewEmail } from './review-notify';

describe('rt531 — the owner hears that the post is fixed', () => {
  it('writes only to the salon’s own owner accounts', () => {
    expect(ownerEmails([
      { email: 'Vy@AnSen.com', role: 'SALON_ADMIN' },
      { email: 'support@lumiobooking.com', role: 'SALON_ADMIN' },
      { email: 'tech@ansen.com', role: 'STAFF' },
      { email: 'old@ansen.com', role: 'SALON_ADMIN', isActive: false },
      { email: 'vy@ansen.com', role: 'SALON_ADMIN' },
    ])).toEqual(['vy@ansen.com']);
  });
  it('one email per half hour per salon', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    expect(mayNotify(null, now)).toBe(true);
    expect(mayNotify('2026-12-19T11:45:00Z', now)).toBe(false);
    expect(mayNotify('2026-12-19T11:29:00Z', now)).toBe(true);
  });
  it('carries the post, the team’s note and the link; escapes HTML', () => {
    const m = reviewEmail({ salon: 'An Sen', post: 'Gói <đá nóng>', note: 'Đã đổi giá $89', link: 'https://lumiobooking.com/plan/abc', vi: true });
    expect(m.subject).toBe('An Sen: bài đã sửa xong, mời anh/chị xem lại');
    expect(m.body).toContain('Đã đổi giá $89');
    expect(m.body).toContain('https://lumiobooking.com/plan/abc');
    expect(m.html).toContain('&lt;đá nóng&gt;');
    expect(m.html).not.toContain('<đá');
  });
});
