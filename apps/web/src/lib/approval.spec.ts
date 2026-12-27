import { approvalQueue, leftText, needsApproval } from './approval';

const base = { status: 'draft', stage: 'writing', message: 'Fresh set', media: [{ url: 'x' }] };
describe('rt710 — which posts wait for a yes', () => {
  it('a draft with words and picture does; one still being drawn, at the designer, held, empty or already approved does not', () => {
    expect(needsApproval(base)).toBe(true); expect(needsApproval({ ...base, stage: 'ready' })).toBe(true);
    for (const o of [{ designing: true }, { stage: 'design' }, { held: { at: 'x' } }, { media: [] }, { message: ' ' }, { status: 'scheduled' }, { status: 'posted' }, { status: 'cancelled' }]) expect(needsApproval({ ...base, ...o })).toBe(false);
  });
  it('soonest first; what went by is kept apart', () => {
    const now = Date.parse('2027-01-07T00:00:00Z'); const at = (h: number) => new Date(now + h * 3_600_000).toISOString();
    const q = approvalQueue([{ ...base, id: 'c', scheduledAt: at(40) }, { ...base, id: 'a', scheduledAt: at(3) }, { ...base, id: 'm', scheduledAt: at(-5) }, { ...base, id: 'old', scheduledAt: at(-400) }], now);
    expect(q.ahead.map((p) => p.id)).toEqual(['a', 'c']); expect(q.missed.map((p) => p.id)).toEqual(['m']);
    expect(leftText(at(3), true, now)).toBe('còn 3 giờ'); expect(leftText(at(72), true, now)).toBe('còn 3 ngày'); expect(leftText(at(0.2), true, now)).toBe('còn dưới 1 giờ');
  });
});
