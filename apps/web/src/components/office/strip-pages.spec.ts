import { stripPageFor } from './strip-pages';

describe('rt329 AI strip — where it may appear', () => {
  it('calendar, inbox and posts only', () => {
    expect(stripPageFor('/salon/calendar')).toBe('calendar');
    expect(stripPageFor('/salon/inbox?thread=1')).toBe('inbox');
    expect(stripPageFor('/salon/approve-posts')).toBe('posts');
    expect(stripPageFor('/salon/content')).toBe('posts');
  });
  it('never on the till or anywhere else', () => {
    for (const p of ['/salon/pos', '/salon/pos/shifts', '/salon/orders', '/salon', '/salon/front-desk', '/salon/calendar/x', '/book/abc']) {
      expect(stripPageFor(p)).toBeNull();
    }
  });
});
