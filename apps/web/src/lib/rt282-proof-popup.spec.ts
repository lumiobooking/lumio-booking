import { proofQueue, PROOF_MAX, PROOF_FIRST_MS, PROOF_SHOW_MS, PROOF_GAP_MS } from './proof-queue';

const P = {
  visits: [
    { name: 'Lisa', service: 'Acrylic Full set', staff: 'Vivian' },
    { name: 'Mai', service: 'Gel Pedicure', staff: null },
    { name: 'Ann', service: 'Brows', staff: 'Nina' },
  ],
  review: { text: 'Great place, lovely staff', name: 'Kim' },
};

describe('rt282 booking-page popup queue', () => {
  it('client, review, then more clients — at most PROOF_MAX, review once', () => {
    const q = proofQueue(P, 'Lux Nail Spa', () => 0);
    expect(q).toHaveLength(Math.min(PROOF_MAX, P.visits.length + 1));
    expect(q.filter((x) => x.kind === 'review')).toHaveLength(1);
    expect(new Set(q.filter((x) => x.kind === 'visit').map((x) => x.title)).size).toBe(q.filter((x) => x.kind === 'visit').length);
    expect(q[0].kind).toBe('visit');
    expect(q[0].title).toMatch(/ booked /);
    expect(q[1].kind).toBe('review');
    expect(q[1].sub).toContain('Kim');
  });
  it('no review → only different clients', () => {
    const q = proofQueue({ ...P, review: null }, 'Lux', () => 0.5);
    expect(q).toHaveLength(3);
    expect(new Set(q.map((x) => x.title)).size).toBe(3);
  });
  it('never a time, a count or the word "just"', () => {
    const all = JSON.stringify(proofQueue(P, 'Lux'));
    expect(all).not.toMatch(/\bjust\b|ago|this week|\d+ booking/i);
  });
  it('order is shuffled per visit (different random → different first client)', () => {
    const a = proofQueue({ ...P, review: null }, 'Lux', () => 0)[0].title;
    const b = proofQueue({ ...P, review: null }, 'Lux', () => 0.99)[0].title;
    expect(a).not.toBe(b);
  });
  it('nothing to say → no popup', () => {
    expect(proofQueue({ visits: [], review: null }, 'Lux')).toEqual([]);
    expect(proofQueue(null, 'Lux')).toEqual([]);
  });
  it('rt283: quick — first within 3 s, each short, never more than 4', () => {
    expect(PROOF_FIRST_MS).toBeLessThanOrEqual(3000);
    expect(PROOF_SHOW_MS).toBeLessThanOrEqual(5000);
    expect(PROOF_GAP_MS).toBeLessThanOrEqual(6000);
    expect(PROOF_MAX).toBeLessThanOrEqual(4);
  });
});
