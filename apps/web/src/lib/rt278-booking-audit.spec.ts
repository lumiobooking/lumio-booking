import * as fs from 'fs';
import * as path from 'path';

/**
 * rt278 — the public booking page and the API must agree on how long a
 * service with no length set lasts, or the page offers times the server
 * refuses (Allure: 58 of 58 services at 0 min).
 */
const root = path.resolve(__dirname, '../../../..');
const page = fs.readFileSync(path.join(root, 'apps/web/src/app/book/[slug]/page.tsx'), 'utf8');
const api = fs.readFileSync(path.join(root, 'apps/api/src/bookings/bookings.service.ts'), 'utf8');

describe('rt278 booking page ↔ API rules', () => {
  it('unset service length is the same number on both sides', () => {
    const web = Number(/const UNSET_SERVICE_MINUTES = (\d+)/.exec(page)?.[1]);
    const srv = Number(/export const DEFAULT_SERVICE_MINUTES = (\d+)/.exec(api)?.[1]);
    expect(web).toBeGreaterThan(0);
    expect(web).toBe(srv);
  });
  it('the page applies it to the main service line', () => {
    expect(page).toMatch(/s\.durationMinutes > 0 \? s\.durationMinutes : \(s\.id === serviceId \? UNSET_SERVICE_MINUTES : 0\)/);
  });
});

describe('rt280 contact boxes: autofill on the customer\'s phone, nothing remembered on the salon device', () => {
  it('no contact box hard-codes autoComplete="off" any more', () => {
    expect(page).not.toMatch(/name="lb-(first|last|phone|email)" autoComplete="off"/);
  });
  it('uses the standard tokens, switched off only on a shared device', () => {
    for (const t of ['given-name', 'family-name', 'tel', 'email']) expect(page).toContain(`autoComplete={ac('${t}')}`);
    expect(page).toMatch(/function isSharedDevice\(\)/);
    expect(page).toMatch(/localStorage\.getItem\('lumio_auth'\)/);
    expect(page).toMatch(/kiosk'\) === '1'/);
  });
});
