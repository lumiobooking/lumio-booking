import { proofQueue, PROOF_MAX, PROOF_FIRST_MS, PROOF_SHOW_MS } from './proof-queue';

const P = {
  visits: [
    { name: 'Lisa', service: 'Acrylic Full set', staff: 'Vivian' },
    { name: 'Mai', service: 'Gel Pedicure', staff: null },
    { name: 'Ann', service: 'Brows', staff: 'Nina' },
  ],
  review: { text: 'Great place, lovely staff', name: 'Kim' },
};

describe('rt282 booking-page popup queue', () => {
  it('at most two popups a visit: one client, then the review', () => {
    const q = proofQueue(P, 'Lux Nail Spa', () => 0);
    expect(q).toHaveLength(PROOF_MAX);
    expect(q[0].kind).toBe('visit');
    expect(q[0].title).toMatch(/ booked /);
    expect(q[1].kind).toBe('review');
    expect(q[1].sub).toContain('Kim');
  });
  it('no review → two different clients', () => {
    const q = proofQueue({ ...P, review: null }, 'Lux', () => 0.5);
    expect(q).toHaveLength(2);
    expect(q[0].title).not.toBe(q[1].title);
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
  it('waits before the first and does not linger', () => {
    expect(PROOF_FIRST_MS).toBeGreaterThanOrEqual(5000);
    expect(PROOF_SHOW_MS).toBeLessThanOrEqual(6000);
  });
});
