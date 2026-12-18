import { contactKey, keysOf, mergedContacts, nameKey } from './contact-keys';

describe('rt486 — one client, more than one phone or email', () => {
  it('a phone is its last 9 digits however typed; an email is lower case', () => {
    expect(contactKey('+1 (086) 554-2803')).toBe('p:865542803');
    expect(contactKey('0865542803')).toBe('p:865542803');
    expect(contactKey('MaiQuynh@Gmail.com ')).toBe('e:maiquynh@gmail.com');
    expect(contactKey('12')).toBeNull();
    expect(contactKey('not an email@')).toBeNull();
  });

  it('a merge keeps the removed profile\'s phone and email, never the kept ones twice', () => {
    const into = { phone: '+10865542803', email: null, otherContacts: [] };
    const from = { phone: '+11232456789', email: 'maiquynh@gmail.com', otherContacts: ['p:999888777'] };
    // the kept profile has no email, so it takes the email itself; the old phone is kept aside
    expect(mergedContacts(into, from)).toEqual(['p:999888777', 'p:232456789']);
    const both = { phone: '+11232456789', email: 'other@x.com', otherContacts: [] };
    expect(mergedContacts(both, from)).toEqual(['p:999888777', 'e:maiquynh@gmail.com']);
  });

  it('a profile\'s keys are its phone, its email and what it carries', () => {
    expect(keysOf({ phone: '0865542803', email: 'a@b.co', otherContacts: ['p:232456789'] })).toEqual(['p:865542803', 'e:a@b.co', 'p:232456789']);
  });

  it('names match without accents, case or extra spaces', () => {
    expect(nameKey('Lê Thị Mai', 'Quỳnh')).toBe(nameKey('le thi  mai quynh', null));
    expect(nameKey('Đào', 'Linh')).toBe('dao linh');
  });
});
