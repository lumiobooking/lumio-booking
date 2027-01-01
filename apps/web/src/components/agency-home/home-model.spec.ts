import type { TenantRow } from '../../app/agency/agency-model';
import type { Line } from '../rollout/rollout-ui';
import { byNeed, named, nextOf, shopLine, stepText } from './home-model';
import { todosOf, type TodayDo } from './home-todos';

const D = '2027-01-01'; const t = (x: Partial<TenantRow> = {}): TenantRow => ({ id: 'a', name: 'Bloom', slug: 'b', status: 'ACTIVE', createdAt: '', ...x });
const l = (x: Partial<Line> = {}): Line => ({ id: 'a', name: 'Bloom', assigneeId: 'u', who: 'Thảo', media: 'none', programs: 'none', all: 'none', lib: { photos: 0, videos: 0, waiting: 0 }, sent: true, picks: 0, last: null, said: null, change: false, denied: false, opened: null, since: null, noContact: false, ...x });
const term = (end: string, told = false) => ({ start: '2026-10-01', end, alertDays: 14, ...(told ? { renew: { state: 'told', by: 'x', at: '', forEnd: end } } : {}) }) as never;
const done = l({ media: 'done', programs: 'done', all: 'done' });

describe('rt756 one thing to do next', () => {
  it('the most urgent wins, and a shop with nothing waiting says so', () => {
    const busy = t({ awaitingApproval: 3, serviceTerm: term('2026-12-28') });
    expect(nextOf(busy, l({ denied: true }), null, D).next).toBe('Khách báo chưa ai liên hệ'); expect(nextOf(busy, l(), null, D)).toMatchObject({ tone: 'bad', next: expect.stringContaining('chưa báo gia hạn') });
    expect(nextOf(t({ awaitingApproval: 3 }), l(), null, D).next).toBe('3 bài chờ duyệt'); expect(nextOf(t(), l(), null, D).next).toBe('Cần gọi cho khách'); expect(nextOf(t(), l({ media: 'wait', programs: 'done', all: 'wait' }), null, D).next).toBe('Nhắc khách xác nhận'); expect(nextOf(t(), done, null, D)).toEqual({ next: 'Không có việc chờ', tone: 'quiet' });
  });
  it('a chosen list says what that list is about', () => { const busy = t({ awaitingApproval: 3, serviceTerm: term('2026-12-28') }); expect(nextOf(busy, l(), null, D, 'post').next).toBe('3 bài chờ duyệt'); expect(nextOf(busy, l(), null, D, 'rollout').next).toBe('Cần gọi cho khách'); });
  it('a shop is in every list it belongs to', () => {
    expect(shopLine(t({ awaitingApproval: 1, serviceTerm: term('2027-01-05') }), l({ who: null }), null, D).kinds).toEqual(['all', 'rollout', 'post', 'term', 'free']); expect(shopLine(t(), done, null, D).kinds).toEqual(['all']);
    expect(shopLine(t(), null, null, D).kinds).toEqual(['all']); // not in the rollout at all: nobody is asked to call it
  });
  it('names the part that is behind, finds a name without its accents, puts red first', () => {
    expect(stepText(l())).toBe('Chưa liên hệ'); expect(stepText(l({ media: 'done', programs: 'wait', all: 'wait' }))).toBe('Chương trình: chờ xác nhận'); expect(named('Tiệm Gội Đầu An', 'goi dau')).toBe(true); expect(named('Bloom', 'x')).toBe(false);
    const x = shopLine(t({ id: '1', name: 'Z', heldPosts: 1 }), done, null, D); const y = shopLine(t({ id: '2', name: 'A' }), done, null, D); expect([y, x].sort(byNeed).map((s) => s.id)).toEqual(['1', '2']);
  });
});
describe('rt756 what is waiting', () => {
  const go = {} as TodayDo; const none = { posts: [], starts: [], desk: [], notices: [], team: null, renew: { expired: 0, soon: 0 } };
  it('only what there is; and an employee never gets the boss\'s lines', () => {
    expect(todosOf(none, go, 0)).toEqual([]); const r = todosOf({ ...none, renew: { expired: 2, soon: 1 }, posts: [{ id: 'p', tenantId: 'a', salon: 'A', tz: 'UTC', scheduledAt: new Date(0).toISOString(), text: '', state: 'missed' }] }, go, 0);
    expect(r.map((x) => [x.key, x.n])).toEqual([['posts', 1], ['renew', 3]]);
  });
});
