/**
 * rt662 — link or phone is the salon's own switch. On: the real booking address is given, never an invented one.
 * Off: no address reaches the prompt, the phone is given, and the code attaches nothing after a booking.
 */
import { linkLines, linkToAttach, withBookingLink } from './booking-link';
import { cleanLink, defaultBrain, sanitizeBrain } from '../ai-brain/brain-settings';

describe('rt662 — link or phone', () => {
  it('new and old salons send links unless they switch it off; the switch survives a save', () => {
    expect(defaultBrain().booking.sendLinks).toBe(true);
    expect(sanitizeBrain({ booking: {} }, defaultBrain()).booking.sendLinks).toBe(true);
    expect(sanitizeBrain({ booking: { sendLinks: false } }, defaultBrain()).booking.sendLinks).toBe(false);
    expect(sanitizeBrain({ booking: { sendLinks: 'no' } }, defaultBrain()).booking.sendLinks).toBe(true);
  });

  it('on: the booking page\'s own address is in the prompt, and it is the only link allowed', () => {
    const l = linkLines(true, 'https://lumiobooking.com/b/lux-nails', '(512) 555-0147').join('\n');
    expect(l).toContain('https://lumiobooking.com/b/lux-nails');
    expect(l).toMatch(/never invent/i);
    expect(linkLines(true, null, '(512) 555-0147')).toEqual([]);
  });

  it('off: no address at all, a plain rule, and the salon\'s phone', () => {
    const l = linkLines(false, 'https://lumiobooking.com/b/lux-nails', '(512) 555-0147').join('\n');
    expect(l).not.toContain('http');
    expect(l).toMatch(/Never send any web address/);
    expect(l).toContain('(512) 555-0147');
    expect(linkLines(false, null, null).join('\n')).toMatch(/do not invent a phone number/);
  });

  it('the sales page and a salon with no brain are told nothing, as before', () => {
    expect(linkLines(null, 'https://x.test/b/a', '1')).toEqual([]);
    expect(linkToAttach(null, 'https://x.test/a/1')).toBe('https://x.test/a/1');
  });

  it('after a booking the code attaches the appointment link only when the salon sends links', () => {
    const url = 'https://lumiobooking.com/a/abc';
    expect(withBookingLink('You are all set!', linkToAttach(true, url))).toBe(`You are all set!\n${url}`);
    expect(withBookingLink('You are all set!', linkToAttach(false, url))).toBe('You are all set!');
  });
});

import { EMPTY_CORRECTION, wroteNothing } from './booking-guards';
import { wasCorrected } from './correction-guard';

describe('rt663 — tools ran and no words came', () => {
  it('is caught only when tools ran and the text is empty', () => {
    expect(wroteNothing('', 2)).toBe(true);
    expect(wroteNothing('   \n', 1)).toBe(true);
    expect(wroteNothing('', 0)).toBe(false);
    expect(wroteNothing('Sure, 2 PM works.', 3)).toBe(false);
  });
  it('the note asks for the read-back and is recognised as a correction', () => {
    expect(EMPTY_CORRECTION).toMatch(/service, the day and time, the name/);
    expect(wasCorrected([{ role: 'user', content: EMPTY_CORRECTION }])).toBe(true);
  });
});

describe('rt664 — the salon\'s own booking link', () => {
  it('is kept only when it is a plain https address', () => {
    expect(cleanLink(' https://luxnailspa.net/booking/ ')).toBe('https://luxnailspa.net/booking/');
    expect(cleanLink('http://luxnailspa.net/booking')).toBe('');
    expect(cleanLink('javascript:alert(1)')).toBe('');
    expect(cleanLink('https://a.com/x y')).toBe('');
    expect(cleanLink('luxnailspa.net')).toBe('');
    expect(cleanLink(42)).toBe('');
  });
  it('survives a save, and an old brain without it reads as empty', () => {
    expect(defaultBrain().booking.linkUrl).toBe('');
    expect(sanitizeBrain({ booking: { linkUrl: 'https://luxnailspa.net/booking/' } }, defaultBrain()).booking.linkUrl).toBe('https://luxnailspa.net/booking/');
    expect(sanitizeBrain({ booking: { linkUrl: 'not a link' } }, defaultBrain()).booking.linkUrl).toBe('');
    const kept = sanitizeBrain({ booking: { canCancel: true } }, sanitizeBrain({ booking: { linkUrl: 'https://luxnailspa.net/booking/' } }, defaultBrain()));
    expect(kept.booking.linkUrl).toBe('https://luxnailspa.net/booking/');
  });
});
