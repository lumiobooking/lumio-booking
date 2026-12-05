/**
 * rt300 — the kiosk's optional email step, Calendar block editing, and the
 * in-place edit buttons (gift card, drawer in/out) wired to the right calls.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { EMAIL_ENDS, emailOk, withEnding } from './checkin-email';
import { blockEditBody, blockToForm, type CalBlock } from './cal-blocks';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('kiosk email step', () => {
  it('a tapped ending replaces whatever followed the @', () => {
    expect(EMAIL_ENDS).toEqual(['@gmail.com', '@yahoo.com', '@hotmail.com', '@icloud.com', '@outlook.com']);
    expect(withEnding('lisa.nguyen', '@gmail.com')).toBe('lisa.nguyen@gmail.com');
    expect(withEnding('lisa@gmai', '@yahoo.com')).toBe('lisa@yahoo.com');
    expect(withEnding(' li sa ', '@icloud.com')).toBe('lisa@icloud.com');
    expect(emailOk('lisa@gmail.com')).toBe(true);
    expect(emailOk('lisa@gmail')).toBe(false);
  });

  it('the page: optional step on the device keyboard, Skip, sent only when valid, asked once', () => {
    const p = src('app/checkin/page.tsx');
    expect(p).toMatch(/'name' \| 'email' \| 'birthday'/);
    expect(p).toMatch(/type="email" inputMode="email"/);
    expect(p).toMatch(/>Skip</);
    expect(p).toMatch(/emailAsked && emailOk\(email\)/);
    expect(p).toMatch(/lookup\?\.askEmail === true/);
    // A page file may only export the page.
    expect(p).not.toMatch(/^export (function|const) (?!default)/m);
  });
});

describe('calendar block edit', () => {
  const b: CalBlock = { id: 'b1', staffId: 'viv', wholeSalon: false, name: 'Vivian', startDate: '2026-12-06', endDate: '2026-12-06', startTime: '13:00', endTime: '15:00', reason: 'Đi học thêm', byOwner: true };
  it('opens on the block as it is', () => {
    expect(blockToForm(b)).toEqual({ who: 'viv', kind: 'hours', date: '2026-12-06', endDate: '2026-12-06', from: '13:00', to: '15:00', reason: 'Đi học thêm' });
    expect(blockToForm({ ...b, staffId: null, startTime: null, endTime: null, endDate: '2026-12-08', reason: null }).kind).toBe('days');
  });
  it('a PATCH says whole salon and an emptied note outright', () => {
    const r = blockEditBody({ who: 'ALL', kind: 'day', date: '2026-12-07', endDate: '2026-12-07', from: '', to: '', reason: '' });
    expect(r).toEqual({ ok: true, body: { staffId: null, reason: '', startDate: '2026-12-07', endDate: '2026-12-07' } });
    expect(blockEditBody({ who: 'viv', kind: 'hours', date: '2026-12-06', endDate: '2026-12-06', from: '15:00', to: '13:00', reason: '' }).ok).toBe(false);
  });
  it('the sheet edits with PATCH and only blocks the salon made', () => {
    const p = src('app/salon/calendar/BlockTimeSheet.tsx');
    expect(p).toMatch(/method: 'PATCH'/);
    expect(p).toMatch(/b\.byOwner[\s\S]{0,120}startEdit\(b\)/);
  });
});

describe('edit buttons', () => {
  it('drawer in/out: PATCH, hidden for lines the till wrote', () => {
    const p = src('components/CashShiftPanel.tsx');
    expect(p).toMatch(/\/pos\/shifts\/current\/movements\/\$\{ed\.id\}`, \{ method: 'PATCH'/);
    expect(p).toMatch(/\{!m\.source && \(/);
  });
  it('gift card: details PATCH, balance adjust with a reason, history', () => {
    const p = src('app/salon/gift-cards/page.tsx');
    expect(p).toMatch(/method: 'PATCH'/);
    expect(p).toMatch(/\/history`/);
    expect(p).toMatch(/\/adjust`/);
  });
});
