import { POST_CAMPAIGN, postCode, taggedBooking, wasTagged } from './post-link';
import { planComments, defaultSettings } from './auto-comments';

describe('rt631 which post brought a booking', () => {
  const id = 'de96376c-f107-4032-97d3-22f838f1cdae';
  it('a post’s mark is short, steady, and never the whole id', () => {
    expect(postCode(id)).toBe('pde96376c'); expect(postCode(id)).toBe(postCode(id)); expect(postCode('')).toBe('');
  });
  it('the Lumio booking link carries the post and the network; what the link already had is kept', () => {
    const u = new URL(taggedBooking('https://lumiobooking.com/book/lumio-salon?ref=ABC', 'instagram', id)!);
    expect(u.pathname).toBe('/book/lumio-salon'); expect(u.searchParams.get('ref')).toBe('ABC');
    expect([u.searchParams.get('utm_source'), u.searchParams.get('utm_medium'), u.searchParams.get('utm_campaign'), u.searchParams.get('utm_content')]).toEqual(['instagram', 'social', POST_CAMPAIGN, 'pde96376c']);
    expect(new URL(taggedBooking('lumiobooking.com/book/x', 'facebook', id)!).searchParams.get('utm_source')).toBe('facebook');
  });
  it('a shop’s own booking site, or no link, is left alone', () => {
    expect(taggedBooking('https://my-salon.com/book', 'facebook', id)).toBe('https://my-salon.com/book');
    expect(taggedBooking(null, 'facebook', id)).toBeNull(); expect(taggedBooking('https://evil-lumiobooking.com/x', 'facebook', id)).toBe('https://evil-lumiobooking.com/x');
  });
  it('the comments under a post are written with that post’s link, one per network', () => {
    const settings = { ...defaultSettings(false), enabled: true };
    const facts = { bookingUrl: 'https://lumiobooking.com/book/lumio-salon', promo: null, phone: '(512) 5235123', address: null, website: null, salon: 'Lumio Salon' };
    const jobs = planComments({ settings, override: null, facts: facts as never, targets: [{ channel: 'facebook', id: 'f1' }, { channel: 'instagram', id: 'i1' }], postedAt: new Date('2026-12-24T00:00:00Z'), bookingFor: (ch) => taggedBooking(facts.bookingUrl, ch, id) });
    const fb = jobs.filter((j) => j.channel === 'facebook' && j.text.includes('lumiobooking.com')); const ig = jobs.filter((j) => j.channel === 'instagram' && j.text.includes('lumiobooking.com'));
    expect(fb.length).toBeGreaterThan(0); for (const j of fb) expect(j.text).toContain('utm_source=facebook'); for (const j of ig) expect(j.text).toContain('utm_source=instagram');
    expect(wasTagged(jobs, id)).toBe(true); expect(wasTagged(jobs, 'another-post-id')).toBe(false);
  });
  it('a post that went out before links were marked is not given a false zero', () => {
    expect(wasTagged([{ text: 'Book online: https://lumiobooking.com/book/lumio-salon' }], id)).toBe(false); expect(wasTagged(null, id)).toBe(false);
  });
});
