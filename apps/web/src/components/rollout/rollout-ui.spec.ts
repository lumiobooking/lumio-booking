import { pileOf, shift, when, type MyLine } from './rollout-ui';

const T = '2027-01-01'; const s = (x: Partial<MyLine>): MyLine => ({ id: 'a', name: 'A', assigneeId: null, who: null, media: 'none', programs: 'none', all: 'none', lib: { photos: 0, videos: 0, waiting: 0 }, sent: true, picks: 0, last: null, said: null, change: false, denied: false, opened: null, since: null, noContact: false, phone: null, free: false, talkedToday: false, stage: 'none', mediaStage: 'none', programsStage: 'none', steps: [], did: 0, of: 11, next: null, stuck: null, moved: null, ...x });
const last = (at: string, dueOn: string | null = null) => ({ at, by: 'x', result: 'talk', dueOn });
describe('rt755 an employee\'s piles', () => {
  it('each shop is in the pile where the next step is', () => {
    expect(pileOf(s({}), T)).toBe('call'); expect(pileOf(s({ all: 'done', media: 'done', programs: 'done', stage: 'finish' }), T)).toBe('done'); expect(pileOf(s({ all: 'wait', media: 'done', programs: 'wait', stage: 'doing', next: 'Nhận hình' }), T)).toBe('doing'); expect(pileOf(s({ all: 'wait', media: 'wait', programs: 'done' }), T)).toBe('wait');
    expect(pileOf(s({ all: 'talk', media: 'talk', programs: 'talk', change: true, talkedToday: true }), T)).toBe('call'); // the owner answered: call again, today
    expect(pileOf(s({ last: last('2026-12-29T03:00:00Z', '2027-01-03') }), T)).toBe('later'); expect(pileOf(s({ last: last('2026-12-29T03:00:00Z', '2027-01-01') }), T)).toBe('call');
    expect(pileOf(s({ media: 'wait', last: last('2026-12-29T03:00:00Z') }), T)).toBe('call'); // the other part was never spoken of
  });
  it('says the time on the team\'s clock', () => { expect(when('2026-12-31T18:30:00Z', T)).toMatch(/^Hôm nay/); expect(when('2026-12-31T10:30:00Z', T)).toMatch(/^Hôm qua/); expect(when('2026-12-20T10:30:00Z', T)).toMatch(/^20\/12/); expect(shift('2027-01-01', -1)).toBe('2026-12-31'); });
});
