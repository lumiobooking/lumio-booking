/** rt750 — "Cody" and nothing else: the desk is asked once, and what is typed lands in the right box. */
import { PHONE_MODES, askContactText, askForContact, phoneModeOf, phoneModePatch, skipContactText, splitTyped } from './desk-contact';

describe('rt750 what was typed in one breath', () => {
  it.each([
    ['Cody', 'Cody', '', ''], ['Cody Miller', 'Cody', 'Miller', ''], ['Cody 403 555 0142', 'Cody', '', '403 555 0142'], ['403-555-0142 Cody Miller', 'Cody', 'Miller', '403-555-0142'],
    ['Cody Miller - (403) 555-0142', 'Cody', 'Miller', '(403) 555-0142'], ['+1 403 555 0142', '', '', '+1 403 555 0142'], ['0909123456', '', '', '0909123456'], ['403555', '', '', '403555'], ['Guest 2', 'Guest', '2', ''], ['  ', '', '', ''],
  ])('%s', (typed, firstName, lastName, phone) => { expect(splitTyped(typed)).toEqual({ firstName, lastName, phone }); });
});
describe('rt750 the one question', () => {
  const o = { phone: '', email: '', hereNow: false, answered: false };
  it('no number and no email: asked, once', () => { expect(askForContact(o)).toBe(true); expect(askForContact({ ...o, answered: true })).toBe(false); });
  it('a number, an email, or someone at the counter: not asked', () => { expect(askForContact({ ...o, phone: '403 555 0142' })).toBe(false); expect(askForContact({ ...o, email: 'a@b.co' })).toBe(false); expect(askForContact({ ...o, hereNow: true })).toBe(false); });
  it('each language on its own', () => { for (const f of [true, false]) { expect(askContactText(false, f)).not.toMatch(/[à-ỹđ]/i); expect(askContactText(true, f)).toMatch(/số điện thoại/); } expect(skipContactText(false)).not.toMatch(/[à-ỹđ]/i); });
});
describe('rt752 each salon chooses', () => {
  const o = { phone: '', email: '', hereNow: false, answered: false };
  it('nothing set: remind, as before; off says nothing; required keeps the older switch', () => { expect(phoneModeOf(undefined)).toBe('ask'); expect(phoneModeOf({ askPhoneDesk: false })).toBe('off'); expect(phoneModeOf({ requirePhoneDesk: true, askPhoneDesk: false })).toBe('require'); expect(askForContact({ ...o, mode: 'off' })).toBe(false); expect(askForContact({ ...o, mode: 'ask' })).toBe(true); });
  it('what is saved reads back the same', () => { for (const m of PHONE_MODES) { expect(phoneModeOf(phoneModePatch(m.key))).toBe(m.key); expect(m.en + m.enHint).not.toMatch(/[à-ỹđ]/i); } });
});
