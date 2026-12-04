import { proofQueue, REVIEW_EVERY, PROOF_FIRST_MS, PROOF_SHOW_MS, PROOF_GAP_MS } from './proof-queue';

const P = {
  visits: [
    { name: 'Lisa', service: 'Acrylic Full set', staff: 'Vivian' },
    { name: 'Mai', service: 'Gel Pedicure', staff: null },
    { name: 'Ann', service: 'Brows', staff: 'Nina' },
  ],
  review: { text: 'Great place, lovely staff', name: 'Kim' },
};

describe('rt282 booking-page popup queue', () => {
  it('rt284: one round names EVERY client once, the review between them', () => {
    const q = proofQueue(P, 'Lux Nail Spa', () => 0);
    expect(q.filter((x) => x.kind === 'visit')).toHaveLength(P.visits.length);
    expect(new Set(q.filter((x) => x.kind === 'visit').map((x) => x.title)).size).toBe(P.visits.length);
    expect(q[0].kind).toBe('visit');
    // rt287: bookings first — 3 clients, then one review.
    expect(q.map((x) => x.kind)).toEqual(['visit', 'visit', 'visit', 'review']);
    expect(REVIEW_EVERY).toBeGreaterThanOrEqual(4);
  });
  it('ten clients → a round of ten plus reviews (no cap of 2 or 4)', () => {
    const ten = { visits: Array.from({ length: 10 }, (_, i) => ({ name: `N${String.fromCharCode(65 + i)}x`, service: 'Pedicure', staff: null })), review: null };
    expect(proofQueue(ten, 'Lux')).toHaveLength(10);
  });
  it('only a review → it still shows', () => {
    expect(proofQueue({ visits: [], review: P.review }, 'Lux')).toHaveLength(1);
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
  it('rt284: quick rotation — first within 3 s, a new one every ≤ 8 s', () => {
    expect(PROOF_FIRST_MS).toBeLessThanOrEqual(3000);
    expect(PROOF_SHOW_MS + PROOF_GAP_MS).toBeLessThanOrEqual(8000);
  });
});

describe('rt286 past clients fill the round', () => {
  it('visits first, then clients, reviews spread between — ten people + reviews', () => {
    const q = proofQueue({ visits: [{ name: 'Ady', service: 'Spa Pedicure', staff: 'Vivian' }], review: null,
      reviews: [{ text: 'Great job always', name: 'Julia' }, { text: 'Lovely people', name: 'Kim' }],
      clients: Array.from({ length: 9 }, (_, i) => ({ name: `C${i}x`, returning: i % 2 === 0 })) }, 'Lux');
    expect(q.filter((x) => x.kind === 'visit')).toHaveLength(10);
    // rt287: one review per 4 clients — clients outnumber reviews.
    expect(q.filter((x) => x.kind === 'review')).toHaveLength(2);
    expect(q.slice(0, 4).every((x) => x.kind === 'visit')).toBe(true);
    expect(q[0].title).toMatch(/Ady booked Spa Pedicure/);
    expect(JSON.stringify(q)).toMatch(/returning client/);
    expect(JSON.stringify(q)).not.toMatch(/\bjust\b|ago/);
  });
});

describe('rt287 bookings outnumber reviews', () => {
  it('one client and five reviews → a round is client, review (not five reviews)', () => {
    const q = proofQueue({ visits: [{ name: 'Ady', service: 'Spa Pedicure', staff: 'Vivian' }], review: null,
      reviews: Array.from({ length: 5 }, (_, i) => ({ text: `Lovely visit ${i} here`, name: 'Kim' })) }, 'Lux');
    expect(q.map((x) => x.kind)).toEqual(['visit', 'review']);
  });
});
