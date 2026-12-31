/**
 * rt750 — A BOOKING THE DESK MADE WITH NO WAY TO REACH THE CLIENT.
 *
 * An Sen, 31/12/2026: a party of two stood on the calendar as "Cody" and nothing else. The desk had typed a first name and
 * saved; the salon allows that (someone at the counter needs no number), but nobody was asked, and the drawer stayed silent.
 * Now the form asks once before saving, and what is typed in one breath ("Cody 403 555 0142") lands in the right boxes. Pure.
 */
export interface Typed { firstName: string; lastName: string; phone: string }
const digitsOf = (s: string): string => s.replace(/\D/g, '');

/** The search box holds a name, a number, or both in either order. */
export function splitTyped(raw: string): Typed {
  const term = raw.trim().replace(/\s+/g, ' ');
  const run = (term.match(/\+?\(?\d[\d\s().-]*\d/g) ?? []).map((x) => x.trim()).filter((x) => digitsOf(x).length >= 7 && digitsOf(x).length <= 15).sort((a, b) => digitsOf(b).length - digitsOf(a).length)[0] ?? '';
  const name = (run ? term.replace(run, ' ') : term).replace(/^[\s,;:/-]+|[\s,;:/-]+$/g, '').replace(/\s+/g, ' ');
  // six digits is a number half typed, not a name
  if (!run && /^[+\d\s().-]+$/.test(term) && digitsOf(term).length >= 6) return { firstName: '', lastName: '', phone: term };
  const [first = '', ...rest] = name ? name.split(' ') : [];
  return { firstName: first, lastName: rest.join(' '), phone: run };
}

/** No number and no email, for someone who is not standing at the counter: worth one question. */
export function askForContact(o: { phone?: string | null; email?: string | null; hereNow: boolean; answered: boolean }): boolean {
  return !o.answered && !o.hereNow && digitsOf(o.phone ?? '').length < 7 && !/\S+@\S+/.test(o.email ?? '');
}
export const askContactText = (vi: boolean, onFile: boolean): string => (onFile
  ? (vi ? 'Hồ sơ khách này chưa có số điện thoại. Đặt xong, mở lịch và bấm "Thêm số".' : 'This client has no phone on file. After booking, open it and press "Add number".')
  : (vi ? 'Chưa có số điện thoại của khách. Không có số thì tiệm không gọi hay nhắc lịch được.' : 'No phone number yet. Without one the salon cannot call or remind this client.'));
export const skipContactText = (vi: boolean): string => (vi ? 'Khách không cho số, vẫn đặt' : 'No number given, book anyway');

export interface MadeView { at: string; by: string | null; contact: 'self' | 'party' | 'none' }
