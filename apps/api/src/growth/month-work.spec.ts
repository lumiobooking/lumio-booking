import { headline, workGroups, workTotal, type MonthWorkInput } from './month-work';

const empty: MonthWorkInput = {
  posts: { total: 0, byLumio: 0, views: null, byPlatform: {}, samples: [] },
  articles: { total: 0, samples: [] }, reviewReplies: { total: 0, samples: [] }, newReviews: 0,
  aiCalls: { total: 0, booked: 0 }, aiMessages: { replies: 0, threads: 0 }, reminders: { sms: 0, emails: 0 },
  ads: null, team: { total: 0, samples: [] },
};

describe('rt476 month work', () => {
  it('counts the work the system did, not only hand-written log lines', () => {
    const g = workGroups({
      ...empty,
      posts: { total: 12, byLumio: 12, views: 3400, byPlatform: { facebook: 6, instagram: 6 }, samples: [{ text: 'Gel X mùa Noel', href: 'https://fb.com/p/1' }] },
      reviewReplies: { total: 5, samples: [] }, newReviews: 6,
      aiCalls: { total: 60, booked: 14 }, reminders: { sms: 40, emails: 0 },
      team: { total: 1, samples: [{ text: 'Quyền quản lý Google Business Profile' }] },
    });
    expect(g.map((x) => x.key)).toEqual(['content', 'google', 'care', 'team']);
    expect(workTotal(g)).toBe(12 + 5 + 100 + 1);
    expect(g[0].lines).toEqual(expect.arrayContaining([{ label: 'Facebook', n: 6 }, { label: 'Lượt xem', n: '3,400' }]));
    expect(g[0].samples[0].href).toBe('https://fb.com/p/1');
  });
  it('shows nothing for work that did not happen — no empty groups, no zeros', () => {
    expect(workGroups(empty)).toEqual([]);
    expect(workTotal([])).toBe(0);
  });
  it('ads count bookings, not work', () => {
    const g = workGroups({ ...empty, ads: { spendCents: 30000, bookings: 9 } });
    expect(g[0].key).toBe('ads');
    expect(workTotal(g)).toBe(0);
  });
  it('headline compares with the same days of last month and never promises', () => {
    const h = headline({ month: '2026-12', booked: 83, calls: 60, directions: 125, reviews: 6, posts: 12 }, { month: '2026-11', booked: 42, calls: 47, directions: 90, reviews: 3, posts: 4 }, true);
    expect(h).toContain('83 lịch hẹn mới');
    expect(h).toContain('tăng 98%');
    expect(h).not.toMatch(/cam kết|đảm bảo/);
  });
});
