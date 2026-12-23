import { leaks, type PlaybookFacts } from './playbook';

// rt583: a salon in its first months on Lumio has almost only first visits on record.
const base = (m?: number) => ({
  byChannel: {}, booked: 76, visits: 51, returning: 4, newClients: 47, unknownShow: 0, noShow: 0,
  gbp: null, gbpPrev: null, salesPrevCents: null, spend: null, afterHours: 0, selfMoves: 0, waitNotified: 0, waitConverted: 0, tiktok: false,
  messengerThreads: 0, messengerReplies: 0, lumioMonths: m,
}) as unknown as PlaybookFacts;

describe('return leak on a new salon', () => {
  it('is not a problem yet in the first months on Lumio', () => {
    const r = leaks(base(2)).leaks.find((x) => x.key === 'return')!;
    expect(r.state).toBe('unknown');
    expect(r.sign).toContain('47 khách mới');
  });
  it('is a problem once the salon has been on Lumio long enough', () => {
    expect(leaks(base(4)).leaks.find((x) => x.key === 'return')!.state).toBe('warn');
    expect(leaks(base(undefined)).leaks.find((x) => x.key === 'return')!.state).toBe('warn');
  });
});
