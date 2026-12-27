import { bodyOf, changed, dayName, formOf, ownerMessage, progress, spanText, type PromoRunView } from './promo-run';

const post = (o = {}) => ({ id: 'p', status: 'draft', message: 'm', scheduledAt: '', image: 'https://x/a.jpg', video: null, drawing: false, ...o });
const run = (o: Partial<PromoRunView> = {}): PromoRunView => ({ id: 'r', kind: 'gift', phase: 'draft', gift: 'Free art', percent: 0, categoryId: null, categoryName: null, startDate: '2026-12-27', endDate: '2027-01-10', offer: 'Free art', offerVi: 'Tặng vẽ móng', changeNote: null, sentAt: null, posts: [], ...o });

describe('rt711 — the promotion window', () => {
  it('makes the posts one after another and lets it be sent only when every picture is there', () => {
    expect(progress(run({ posts: [{ day: '', time: '', made: true, post: post() }, { day: '', time: '', made: false, post: null }] }))).toMatchObject({ next: 1, canSend: false });
    expect(progress(run({ posts: [{ day: '', time: '', made: true, post: post({ drawing: true }) }] }))).toMatchObject({ next: -1, drawing: ['p'], canSend: false });
    expect(progress(run({ posts: [{ day: '', time: '', made: true, post: post({ image: null }) }] })).canSend).toBe(false);
    expect(progress(run({ posts: [{ day: '', time: '', made: true, post: post() }, { day: '', time: '', made: true, post: post({ image: null }) }] })).canSend).toBe(true);
  });
  it('a changed field means the posts are made again; an untouched form does not', () => {
    const r = run(); expect(changed(formOf(r), r)).toBe(false); expect(changed({ ...formOf(r), gift: 'Free art ' }, r)).toBe(false);
    for (const f of [{ gift: 'Free dip' }, { endDate: '2027-01-12' }, { startDate: '2026-12-28' }, { categoryId: 'x' }]) expect(changed({ ...formOf(r), ...f }, r)).toBe(true);
    const p = run({ kind: 'percent', percent: 10 }); expect(changed({ ...formOf(p), percent: '15' }, p)).toBe(true); expect(bodyOf('percent', { ...formOf(p), percent: '15' })).toMatchObject({ percent: 15, categoryId: null });
  });
  it('says the day the way people do', () => {
    expect(dayName('2026-12-27', '2026-12-27')).toBe('Hôm nay'); expect(dayName('2027-01-02', '2026-12-27')).toBe('Thứ bảy 02/01'); expect(spanText('2026-12-27', '2027-01-10', '2026-12-27')).toBe('Từ hôm nay tới 10/01');
    expect(ownerMessage(run(), 'https://x/y', '2026-12-27')).toMatch(/Tặng vẽ móng\. Từ hôm nay tới 10\/01\..*\nhttps:\/\/x\/y$/s);
  });
});
