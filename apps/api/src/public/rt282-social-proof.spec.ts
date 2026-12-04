import { firstNameOf, pickReview, pickReviews, pickVisits, PROOF_VISITS } from './social-proof';

const d = (s: string) => new Date(s);

describe('rt282 booking-page popup: first names only, real visits, no counts', () => {
  it('keeps a first name, drops surnames, titles and non-names', () => {
    expect(firstNameOf('LISA nguyen')).toBe('Lisa');
    expect(firstNameOf('Chị Lan')).toBe('Lan');
    expect(firstNameOf('Mai T.')).toBe('Mai');
    expect(firstNameOf('Walk-in')).toBeNull();
    expect(firstNameOf('Guest')).toBeNull();
    expect(firstNameOf('8305550142')).toBeNull();
    expect(firstNameOf('lisa@gmail.com')).toBeNull();
    expect(firstNameOf('')).toBeNull();
    expect(firstNameOf('A')).toBeNull();
  });

  it('newest first, one per person, at most ten, never a phone or email', () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({ at: d(`2026-11-${10 + i}T10:00:00Z`), name: `Name${String.fromCharCode(65 + i)}x`, service: 'Gel Pedicure', staff: 'Nina Tran' }));
    rows.push({ at: d('2026-11-30T10:00:00Z'), name: 'Lisa Nguyen', service: 'Acrylic Full set', staff: null });
    rows.push({ at: d('2026-11-29T10:00:00Z'), name: 'lisa', service: 'Pedicure', staff: null });
    rows.push({ at: d('2026-11-28T10:00:00Z'), name: '(830) 555-0142', service: 'Pedicure', staff: null });
    const out = pickVisits(rows);
    expect(out).toHaveLength(PROOF_VISITS);
    expect(out[0]).toEqual({ name: 'Lisa', service: 'Acrylic Full set', staff: null });
    expect(out.filter((v) => v.name === 'Lisa')).toHaveLength(1);
    expect(out[1].staff).toBe('Nina');
    expect(JSON.stringify(out)).not.toMatch(/555|Nguyen|Tran/);
  });

  it('a review is quoted only when 5★, with words, under a year old', () => {
    const now = d('2026-12-04T00:00:00Z').getTime();
    expect(pickReview([{ stars: 4, text: 'Great place, lovely staff', name: 'Ann', at: d('2026-11-01') }], now)).toBeNull();
    expect(pickReview([{ stars: 5, text: 'ok', name: 'Ann', at: d('2026-11-01') }], now)).toBeNull();
    expect(pickReview([{ stars: 5, text: 'Great place, lovely staff', name: 'Ann', at: d('2025-01-01') }], now)).toBeNull();
    const r = pickReview([
      { stars: 5, text: 'Older but lovely visit here', name: 'Bo', at: d('2026-10-01') },
      { stars: 5, text: 'Great place, lovely staff and very clean', name: 'Ann Lee', at: d('2026-11-20') },
    ], now);
    expect(r).toEqual({ text: 'Great place, lovely staff and very clean', name: 'Ann' });
  });

  it('a long review is cut to one line at a word', () => {
    const now = d('2026-12-04T00:00:00Z').getTime();
    const long = 'Amazing service from start to finish, the nail tech was so careful and patient and the salon was spotless and calm the whole time I was there';
    const r = pickReview([{ stars: 5, text: long, name: 'Kim', at: d('2026-11-20') }], now)!;
    expect(r.text.length).toBeLessThanOrEqual(111);
    expect(r.text.endsWith('…')).toBe(true);
  });
});

describe('rt282 /proof stays inside one salon', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, 'public-salon.controller.ts'), 'utf8') as string;
  const body = src.slice(src.indexOf("@Get(':slug/proof')"), src.indexOf('/** The absolute URL of this controller'));
  it('every query is scoped to the tenant resolved from the slug', () => {
    expect(body).toMatch(/lookupOpenTenant\(slug\)/);
    const queries = body.match(/\.findMany\(\{\s*where: \{ tenantId: tenant\.id/g) ?? [];
    // appointments, walk-ins, reviews, paid tickets, + the names for those tickets (rt285)
    expect(queries).toHaveLength(6);
    expect(body).not.toMatch(/phone|email|lastName/);
  });
  it('honours the owner switch', () => {
    expect(body).toMatch(/proofPopup === false\) return \{ visits: \[\], review: null, reviews: \[\] \}/);
  });
});

describe('rt285 more real things to say', () => {
  it('up to five 5★ reviews, newest first, first names only', () => {
    const now = new Date('2026-12-04T00:00:00Z').getTime();
    const rows = Array.from({ length: 8 }, (_, i) => ({ stars: 5, text: `Lovely visit number ${i}, very clean`, name: `Kim Lee`, at: new Date(Date.UTC(2026, 10, 1 + i)) }));
    const out = pickReviews(rows, now);
    expect(out).toHaveLength(5);
    expect(out[0].text).toContain('number 7');
    expect(out.every((r) => r.name === 'Kim')).toBe(true);
  });
});
