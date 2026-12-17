import { clientWork } from './client-work';

describe('rt474 — machine work in plain words', () => {
  it('never shows a code; merges the same work; drops housekeeping', () => {
    const r = clientWork([
      { action: 'site_articles.written', n: 4, last: '2026-12-16T02:15:49Z' },
      { action: 'site_articles.write_now', n: 1, last: '2026-12-14T12:00:00Z' },
      { action: 'site_articles.settings', n: 2, last: '2026-12-14T12:24:30Z' },
      { action: 'site_articles.plan_reset', n: 2, last: '2026-12-14T12:37:38Z' },
      { action: 'site_articles.something_new', n: 1, last: '2026-12-14T12:37:38Z' },
      { action: 'ads.proposal_saved', n: 1, last: '2026-12-14T09:20:50Z' },
    ]);
    expect(r).toEqual([
      { label: 'Viết bài cho website', n: 5, last: '2026-12-16' },
      { label: 'Lập đề xuất quảng cáo cho tiệm', n: 1, last: '2026-12-14' },
    ]);
    expect(r.some((x) => /_|\./.test(x.label))).toBe(false);
  });
});
