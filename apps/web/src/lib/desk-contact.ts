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

/** rt752: what this salon wants when its own staff book without a number (Settings → Booking rules). */
export type PhoneMode = 'off' | 'ask' | 'require';
export const phoneModeOf = (r: { requirePhoneDesk?: boolean; askPhoneDesk?: boolean } | null | undefined): PhoneMode => (r?.requirePhoneDesk === true ? 'require' : r?.askPhoneDesk === false ? 'off' : 'ask');
export const phoneModePatch = (m: PhoneMode): { requirePhoneDesk: boolean; askPhoneDesk: boolean } => ({ requirePhoneDesk: m === 'require', askPhoneDesk: m !== 'off' });
export const PHONE_MODES: { key: PhoneMode; vi: string; en: string; viHint: string; enHint: string }[] = [
  { key: 'off', vi: 'Tắt nhắc', en: 'Off', viHint: 'Chỉ cần tên khách. Phần mềm không nhắc gì.', enHint: 'A name is enough. No reminder is shown.' },
  { key: 'ask', vi: 'Nhắc', en: 'Remind', viHint: 'Hỏi lại một lần khi chưa có số và email, vẫn đặt được. Trang Lịch hiện các lịch chưa có số.', enHint: 'Asks once when there is no phone or email; staff can still book. The calendar lists bookings with no number.' },
  { key: 'require', vi: 'Bắt buộc', en: 'Required', viHint: 'Khách mới phải có số điện thoại mới lưu được lịch.', enHint: 'A new client needs a phone number before the booking can be saved.' },
];

/** No number and no email, for someone who is not standing at the counter: worth one question. */
export function askForContact(o: { phone?: string | null; email?: string | null; hereNow: boolean; answered: boolean; mode?: PhoneMode }): boolean {
  return o.mode !== 'off' && !o.answered && !o.hereNow && digitsOf(o.phone ?? '').length < 7 && !/\S+@\S+/.test(o.email ?? '');
}
export const askContactText = (vi: boolean, onFile: boolean): string => (onFile
  ? (vi ? 'Hồ sơ khách này chưa có số điện thoại. Đặt xong, mở lịch và bấm "Thêm số".' : 'This client has no phone on file. After booking, open it and press "Add number".')
  : (vi ? 'Chưa có số điện thoại của khách. Không có số thì tiệm không gọi hay nhắc lịch được.' : 'No phone number yet. Without one the salon cannot call or remind this client.'));
export const skipContactText = (vi: boolean): string => (vi ? 'Khách không cho số, vẫn đặt' : 'No number given, book anyway');

export interface MadeView { at: string; by: string | null; contact: 'self' | 'party' | 'none'; remind?: boolean }
