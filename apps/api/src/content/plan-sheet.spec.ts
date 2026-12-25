import { cleanEntry, cleanSheet, emptyEntry, entryHasContent, entryForShop, isDayKey, mergeEntry, monthsCovering, shiftMonthKey, windowOf, monthGrid, ENTRY_LIMITS, swapEntries, ideaReady, ideaStatusOf, setClientDecision } from './plan-sheet';

const NOW = new Date('2026-09-15T10:00:00Z');

describe('a day key', () => {
  it('is YYYY-MM-DD and nothing looser', () => {
    expect(isDayKey('2026-09-15')).toBe(true);
    expect(isDayKey('2026-9-15')).toBe(false);
    expect(isDayKey('2026-09-32')).toBe(false);
    expect(isDayKey(undefined)).toBe(false);
  });
});

describe('cleaning an entry', () => {
  it('keeps only known pillars, formats and channels', () => {
    const e = cleanEntry({ pillar: 'Inspiration', format: 'video', air: ['facebook', 'myspace', 'facebook', 'tiktok'] }, '2026-09-15');
    expect(e.pillar).toBe('');           // case matters: ids, not labels
    expect(e.format).toBe('video');
    expect(e.air).toEqual(['facebook', 'tiktok']);
  });
  it('caps text so a pasted essay cannot become the sheet', () => {
    const e = cleanEntry({ detail: 'x'.repeat(9000), topic: ' Jelly French ' }, '2026-09-15');
    expect(e.detail).toHaveLength(ENTRY_LIMITS.detail);
    expect(e.topic).toBe('Jelly French');
  });
  it('reads junk as empty rather than throwing', () => {
    expect(cleanEntry('nope', '2026-09-15')).toEqual(emptyEntry('2026-09-15'));
    expect(entryHasContent(cleanEntry(null, '2026-09-15'))).toBe(false);
  });
});

describe('merging a patch', () => {
  const stored = mergeEntry(null, { topic: 'St Kilda Weekend Pedi', detail: 'long caption', air: ['facebook'] }, '2026-09-18', 'an@lumio', NOW);

  it('moves only the keys the client sent', () => {
    const next = mergeEntry(stored, { format: 'poster' }, '2026-09-18', 'binh@lumio', NOW);
    expect(next.detail).toBe('long caption');   // untouched by a save that did not carry it
    expect(next.format).toBe('poster');
    expect(next.updatedBy).toBe('binh@lumio');
  });
  it('treats postId: null as "unlink", not "leave alone"', () => {
    const linked = mergeEntry(stored, { postId: 'post_1' }, '2026-09-18', 'an@lumio', NOW);
    expect(linked.postId).toBe('post_1');
    expect(mergeEntry(linked, { postId: null }, '2026-09-18', 'an@lumio', NOW).postId).toBeNull();
    expect(mergeEntry(linked, { topic: 'x' }, '2026-09-18', 'an@lumio', NOW).postId).toBe('post_1');
  });
  it('ignores keys that are not columns', () => {
    const next = mergeEntry(stored, { day: '1999-01-01', updatedBy: 'hacker', role: 'admin' }, '2026-09-18', 'an@lumio', NOW);
    expect(next.day).toBe('2026-09-18');
    expect(next.updatedBy).toBe('an@lumio');
    expect((next as unknown as Record<string, unknown>).role).toBeUndefined();
  });
});

describe('a stored month', () => {
  it('drops empty slots and days filed under the wrong month', () => {
    const s = cleanSheet({
      '2026-09-15': { topic: 'a' },
      '2026-09-16': {},
      '2026-10-01': { topic: 'wrong month' },
      'garbage': { topic: 'x' },
    }, '2026-09');
    expect(Object.keys(s)).toEqual(['2026-09-15']);
  });
});

describe('the 35-day window', () => {
  it('spans two months at a month edge and one otherwise', () => {
    expect(monthsCovering('2026-09-14', 35)).toEqual(['2026-09', '2026-10']);
    expect(monthsCovering('2026-09-01', 28)).toEqual(['2026-09']);
    expect(monthsCovering('2026-12-28', 35)).toEqual(['2026-12', '2027-01']);
  });
  it('keeps only the days inside it', () => {
    const sheet = {
      '2026-09-13': cleanEntry({ topic: 'before' }, '2026-09-13'),
      '2026-09-14': cleanEntry({ topic: 'first' }, '2026-09-14'),
      '2026-10-18': cleanEntry({ topic: 'last' }, '2026-10-18'),
      '2026-10-19': cleanEntry({ topic: 'after' }, '2026-10-19'),
    };
    expect(Object.keys(windowOf(sheet, '2026-09-14', 35)).sort()).toEqual(['2026-09-14', '2026-10-18']);
  });
});

describe('what the shop sees of a slot', () => {
  it('is the post-to-be and nothing about how it was made', () => {
    const e = mergeEntry(null, { topic: 't', detail: 'd', mediaUrl: 'https://drive.google.com/x', air: ['facebook'], pillar: 'promotion', format: 'poster' }, '2026-09-18', 'an@lumio', NOW);
    const s = entryForShop(e);
    expect(Object.keys(s).sort()).toEqual(['air', 'client', 'day', 'detail', 'format', 'pillar', 'postId', 'topic', 'updatedAt']); // + the salon's own answer (13/11/2026)
    expect(JSON.stringify(s)).not.toContain('drive.google.com');
    expect(JSON.stringify(s)).not.toContain('an@lumio');
  });
});

describe('a month as a calendar grid', () => {
  it('runs from the Monday before the 1st to the Sunday after the last day', () => {
    expect(monthGrid('2026-09')).toEqual({ from: '2026-08-31', days: 35, first: '2026-09-01', last: '2026-09-30' });   // Sept 1st is a Tuesday
    expect(monthGrid('2026-11')).toEqual({ from: '2026-10-26', days: 42, first: '2026-11-01', last: '2026-11-30' });   // Nov 1st is a Sunday: six rows
    expect(monthGrid('2027-02')).toEqual({ from: '2027-02-01', days: 28, first: '2027-02-01', last: '2027-02-28' });   // a Monday-start February: four rows
  });
});

describe('stepping a month', () => {
  it('walks over the turn of the year in both directions', () => {
    expect(shiftMonthKey('2026-09', 1)).toBe('2026-10');
    expect(shiftMonthKey('2026-11', 1)).toBe('2026-12');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2027-01', -1)).toBe('2026-12');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2026-06', 0)).toBe('2026-06');
    expect(shiftMonthKey('2026-12', 13)).toBe('2028-01');
  });

  it('every month it lands on is a calendar the sheet can draw', () => {
    for (let n = -12; n <= 6; n += 1) {
      const key = shiftMonthKey('2026-09', n);
      const g = monthGrid(key);
      expect([28, 35, 42]).toContain(g.days);
      expect(g.first).toBe(`${key}-01`);
      expect(monthsCovering(g.from, g.days)).toContain(key);
    }
  });
});

describe('moving a slot to another day', () => {
  const now = new Date('2026-09-20T10:00:00Z');
  const slot = (day: string, topic: string) => ({ ...cleanEntry({ topic, air: ['facebook'], pillar: 'cta' }, day) });

  it('moves onto an empty day and leaves the old day empty', () => {
    const r = swapEntries(slot('2026-09-06', 'banh mi'), null, '2026-09-06', '2026-09-09', 'an@lumio', now);
    expect(r.from).toBeNull();
    expect(r.to).toMatchObject({ day: '2026-09-09', topic: 'banh mi', pillar: 'cta', air: ['facebook'], updatedBy: 'an@lumio' });
  });

  it('trades places with a planned day instead of overwriting it', () => {
    const r = swapEntries(slot('2026-09-06', 'A'), slot('2026-09-08', 'B'), '2026-09-06', '2026-09-08', 'an', now);
    expect(r.from).toMatchObject({ day: '2026-09-06', topic: 'B' });
    expect(r.to).toMatchObject({ day: '2026-09-08', topic: 'A' });
  });

  it('crosses a month and keeps the linked post', () => {
    const r = swapEntries({ ...slot('2026-09-30', 'A'), postId: 'p1' }, null, '2026-09-30', '2026-10-02', 'an', now);
    expect(r.to).toMatchObject({ day: '2026-10-02', postId: 'p1' });
  });
});

describe("the client's answer on a day of the plan (13/11/2026)", () => {
  const now = new Date('2026-11-13T02:00:00Z');
  const base = mergeEntry(null, { topic: 'Black Friday gift card', detail: 'Buy $100, get $15', air: ['facebook'], pillar: 'promotion' }, '2026-11-27', 'team@lumio', now);

  it('a day written before this feature has no answer and reads as waiting — nothing stored changes', () => {
    const old = cleanEntry({ topic: 'Old day', detail: '', air: [], postId: null }, '2026-11-20');
    expect(old.client).toBeUndefined();
    expect(ideaStatusOf(old)).toBe('wait');
    expect(JSON.stringify(cleanEntry(JSON.parse(JSON.stringify(old)), '2026-11-20'))).toBe(JSON.stringify(old));
  });
  it('an approval survives a save / read round trip and reads as "making"', () => {
    const ok = setClientDecision(base, 'approved', 'Chị Hằng', 'ignored', now);
    const back = cleanSheet({ '2026-11-27': JSON.parse(JSON.stringify(ok)) }, '2026-11')['2026-11-27'];
    expect(back.client).toEqual({ state: 'approved', by: 'Chị Hằng', at: now.toISOString(), note: '' });
    expect(ideaStatusOf(back)).toBe('making');
    // The team did not edit: its by-line and time stay.
    expect(back.updatedBy).toBe('team@lumio');
  });
  it('a change request keeps the note and reads as held', () => {
    const c = setClientDecision(base, 'change', 'Chị Hằng', 'tiệm nghỉ thứ Sáu', now);
    expect(c.client?.note).toBe('tiệm nghỉ thứ Sáu');
    expect(ideaStatusOf(c)).toBe('held');
  });
  it('the team changing what the client read puts the day back to waiting', () => {
    const ok = setClientDecision(base, 'approved', 'Chị Hằng', '', now);
    expect(mergeEntry(ok, { topic: 'Black Friday: buy 1 get 1' }, '2026-11-27', 'team@lumio', now).client).toBeUndefined();
    expect(mergeEntry(ok, { air: ['facebook', 'instagram'] }, '2026-11-27', 'team@lumio', now).client).toBeUndefined();
  });
  it('linking the post, pasting a media link or re-saving the same words keeps the approval', () => {
    const ok = setClientDecision(base, 'approved', 'Chị Hằng', '', now);
    expect(mergeEntry(ok, { postId: 'post-1' }, '2026-11-27', 'team@lumio', now).client?.state).toBe('approved');
    expect(mergeEntry(ok, { mediaUrl: 'https://drive.example/x' }, '2026-11-27', 'team@lumio', now).client?.state).toBe('approved');
    expect(mergeEntry(ok, { topic: 'Black Friday gift card' }, '2026-11-27', 'team@lumio', now).client?.state).toBe('approved');
  });
  it('the team cannot write an approval itself, and junk is dropped', () => {
    expect(mergeEntry(base, { client: { state: 'approved', by: 'me', at: 'x', note: '' } }, '2026-11-27', 'team@lumio', now).client).toBeUndefined();
    expect(cleanEntry({ topic: 'x', client: { state: 'yes' } }, '2026-11-27').client).toBeUndefined();
  });
  it('the shop view carries the answer but still no Drive link or by-line', () => {
    const s = entryForShop(setClientDecision({ ...base, mediaUrl: 'https://drive.example/x' }, 'approved', 'Chị Hằng', '', now));
    expect(s.client?.state).toBe('approved');
    expect(JSON.stringify(s)).not.toContain('drive.example');
    expect(s).not.toHaveProperty('updatedBy');
  });
  it('a day with only a colour chip is not put to the client', () => {
    expect(ideaReady(cleanEntry({ pillar: 'promotion' }, '2026-11-27'))).toBe(false);
    expect(ideaReady(base)).toBe(true);
  });
});

import { followsRoute } from './plan-sheet';
describe('rt624 one planner: a shop on the route gets its posts from the plan', () => {
  const routeDay = { topic: 'Chọn dáng móng', detail: 'Chủ đề: Chủ đề tương tác · Mục tiêu: Tương tác\nCần thể hiện:\n- …' };
  it('a sheet holding a day the route wrote is on the route', () => { expect(followsRoute([{ '2026-12-25': routeDay }])).toBe(true); expect(followsRoute([{}, { '2027-01-05': routeDay }])).toBe(true); });
  it('a sheet of the team’s own notes, of linked posts only, or no sheet at all, is not', () => {
    expect(followsRoute([{ '2026-12-08': { topic: 'Step into December', detail: '', postId: 'p1' } }])).toBe(false);
    expect(followsRoute([{ '2026-12-09': { topic: 'Ý của team', detail: 'Chụp bộ móng đỏ' } }])).toBe(false);
    expect(followsRoute([])).toBe(false); expect(followsRoute([null, 'x', 3])).toBe(false);
  });
});

describe('rt644 the plan days still waiting on a post', () => {
  const { daysWaiting } = require('./plan-sheet');
  const sheet = { '2026-12-24': { topic: 'Đã qua' }, '2026-12-25': { topic: 'Hôm nay' }, '2026-12-30': { topic: 'Có bài', postId: 'p1' }, '2027-01-10': { topic: 'Trong 21 ngày' }, '2027-01-20': { topic: 'Ngoài 21 ngày' }, '2027-01-02': { topic: '  ' }, note: 'x' };
  it('counts today and the next three weeks, only days with a subject and no post', () => {
    expect(daysWaiting([sheet], '2026-12-25')).toBe(2); expect(daysWaiting([sheet, { '2027-01-05': { topic: 'Tháng sau' } }], '2026-12-25')).toBe(3);
  });
  it('an empty or broken sheet counts nothing', () => { expect(daysWaiting([], '2026-12-25')).toBe(0); expect(daysWaiting([null, 'x', 5], '2026-12-25')).toBe(0); });
});
