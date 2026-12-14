/**
 * rt407 — which booking link, if any, may go out for a salon. Many marketing
 * clients do not book through Lumio: the Lumio link must not reach their posts,
 * Google buttons or ads by default, and one choice turns it off.
 */
import { bookingLinkFor, bookingLinkProblems, cleanBookingLink, resolveBookingLink } from './booking-link';

const lumio = 'https://lumiobooking.com/book/lumio-salon';

describe('rt407 the booking link of a salon', () => {
  it('nothing chosen: the Lumio page only when the salon can really be booked there', () => {
    expect(resolveBookingLink(cleanBookingLink(null), lumio, true)).toMatchObject({ url: lumio, source: 'lumio', mode: 'auto' });
    expect(resolveBookingLink(cleanBookingLink(null), lumio, false)).toMatchObject({ url: null, source: 'off', mode: 'auto' });
  });
  it('off is off, whatever the salon has set up', () => {
    expect(resolveBookingLink(cleanBookingLink({ mode: 'off' }), lumio, true).url).toBeNull();
  });
  it('own uses the salon’s link, never the Lumio one', () => {
    const r = resolveBookingLink(cleanBookingLink({ mode: 'own', url: 'https://vagaro.com/x' }), lumio, true);
    expect(r).toMatchObject({ url: 'https://vagaro.com/x', source: 'own' });
    expect(resolveBookingLink(cleanBookingLink({ mode: 'own', url: '' }), lumio, true).url).toBeNull();
  });
  it('lumio forces the Lumio page even before a service is switched on', () => {
    expect(resolveBookingLink(cleanBookingLink({ mode: 'lumio' }), lumio, false).url).toBe(lumio);
  });
  it('cleans what is typed and refuses what is not a link', () => {
    expect(cleanBookingLink({ mode: 'own', url: ' vagaro.com/x ' })).toEqual({ mode: 'own', url: 'https://vagaro.com/x' });
    expect(cleanBookingLink({ mode: 'own', url: 'http://a.co/b' }).url).toBe('https://a.co/b');
    expect(cleanBookingLink({ mode: 'own', url: 'javascript:alert(1)' }).url).toBe('');
    expect(cleanBookingLink({ mode: 'weird' }).mode).toBe('auto');
    expect(bookingLinkProblems(cleanBookingLink({ mode: 'own', url: 'x y' }), 'x y')).toHaveLength(1);
    expect(bookingLinkProblems(cleanBookingLink({ mode: 'off' }), '')).toEqual([]);
  });
  it('reads one salon’s own setting and services', async () => {
    const asked: unknown[] = [];
    const prisma = {
      tenant: { findUnique: async (q: { where: { id: string } }) => { asked.push(q.where); return { slug: 'lumio-salon' }; } },
      setting: { findFirst: async (q: { where: { tenantId: string } }) => { asked.push(q.where); return q.where.tenantId === 't1' ? { value: { mode: 'off' } } : null; } },
      service: { count: async (q: { where: { tenantId: string } }) => { asked.push(q.where); return 4; } },
    };
    expect((await bookingLinkFor(prisma, 't1')).source).toBe('off');
    expect((await bookingLinkFor(prisma, 't2')).source).toBe('lumio');
    expect(JSON.stringify(asked)).not.toContain('undefined');
  });
  it('a store that cannot answer reads as "no link", never as a guess', async () => {
    expect((await bookingLinkFor({}, 't1')).url).toBeNull();
  });
});
