// Automated marketing campaigns (win-back, reactivation, birthday). Stored as
// JSON in the `settings` table — no schema migration needed. OFF by default so a
// salon must opt in before any marketing message is sent. SMS only ever goes to
// customers who gave explicit consent (smsConsent); email goes to customers who
// have an email on file. Messages support %placeholders%:
//   %customer_name% %salon_name% %salon_contact% %booking_link%
export const CAMPAIGN_SETTINGS_KEY = 'campaign_settings';

/**
 * The incentive attached to a campaign. Without one, a win-back message is just
 * a reminder — and "enjoy a little something on us" with nothing behind it is
 * worse than silence, because the customer arrives expecting a gift the front
 * desk has never heard of. One shared code per campaign: the salon reads it off
 * the ticket and the till applies it.
 */
export interface CampaignOffer {
  enabled: boolean;
  kind: 'percent' | 'amount' | 'gift'; // % off · fixed $ off · a free extra
  value: number; // percent (1–90) or cents (for 'amount'); ignored for 'gift'
  gift: string; // what the customer gets when kind = 'gift'
  code: string; // shared code shown in the message and typed at the till
  expiryDays: number; // how long the message says the offer lasts (0 = no expiry line)
}

export const DEFAULT_OFFER: CampaignOffer = { enabled: false, kind: 'percent', value: 15, gift: '', code: '', expiryDays: 21 };

/** rt753: the money and the language of the salon's customers. Left out = dollars and English, as before. */
export interface OfferSay { locale: string; currency: string }
const isVi = (s?: OfferSay) => !!s?.locale.startsWith('vi');
/** "50.000đ" for a salon that bills in đồng, "$10" for one in dollars. */
export const offerMoney = (minor: number, s: OfferSay): string => (s.currency.toUpperCase() === 'VND' ? `${Math.round(Math.max(0, minor)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ` : `$${(Math.max(0, minor) / 100).toFixed(0)}`);

/** Short teaser for the subject line — what makes someone open the email at all. */
export function offerTeaser(o?: CampaignOffer | null, s?: OfferSay): string {
  if (!o?.enabled) return '';
  if (isVi(s)) return o.kind === 'gift' ? 'có quà cho bạn' : o.kind === 'amount' ? `tặng bạn ${offerMoney(o.value, s!)}` : `giảm ${Math.max(0, Math.min(90, o.value))}% cho bạn`;
  if (s?.currency === 'VND' && o.kind === 'amount') return `${offerMoney(o.value, s)} off inside`;
  if (o.kind === 'gift') return 'a gift inside';
  if (o.kind === 'amount') return `$${(Math.max(0, o.value) / 100).toFixed(0)} off inside`;
  return `${Math.max(0, Math.min(90, o.value))}% off inside`;
}

/** Human wording for the offer, used for the %offer% placeholder. */
export function offerLabel(o?: CampaignOffer | null, s?: OfferSay): string {
  if (!o?.enabled) return '';
  if (isVi(s) && o.kind !== 'gift') return o.kind === 'amount' ? `giảm ${offerMoney(o.value, s!)} cho lần tới` : `giảm ${Math.max(0, Math.min(90, o.value))}% cho lần tới`;
  if (s?.currency === 'VND' && o.kind === 'amount') return `${offerMoney(o.value, s)} off your next visit`;
  if (o.kind === 'gift') return (o.gift || '').trim();
  if (o.kind === 'amount') return `$${(Math.max(0, o.value) / 100).toFixed(2)} off your next visit`;
  return `${Math.max(0, Math.min(90, o.value))}% off your next visit`;
}

export interface CampaignMessage {
  enabled: boolean;
  email: boolean;
  sms: boolean;
  subject: string; // email subject
  body: string; // email body (plain text / light HTML)
  smsBody: string; // SMS text (keep short; STOP wording auto-respected)
  offer?: CampaignOffer;
}

export interface LapsedCampaign extends CampaignMessage {
  daysSince: number; // fire when the last completed visit was exactly this many days ago
}

export interface CampaignSettings {
  sendHour: number; // tenant-local hour (0–23) to dispatch (best-effort)
  winBack: LapsedCampaign;
  reactivation: LapsedCampaign;
  birthday: CampaignMessage;
  /** Asked (chat or hotline) but never booked. daysSince = days after they asked. See asked-not-booked.ts. */
  askedNotBooked: LapsedCampaign;
  /** rt726: the day after a visit: thank you, and what waits for them next time (customer-account/waiting.ts). */
  thanks: LapsedCampaign;
}

export const DEFAULT_CAMPAIGN_SETTINGS: CampaignSettings = {
  sendHour: 10,
  winBack: {
    enabled: false,
    email: true,
    sms: false,
    daysSince: 45,
    subject: 'Your nails are due, %customer_name%%offer_subject%',
    body:
      'Hi %customer_name%,\n\nIt has been about six weeks since your last visit to %salon_name% — right about when most sets are ready for a refresh. Here is something to make the next one nicer:\n\n%offer_block%Mornings midweek are our quietest if you prefer a calm room. Your chair is waiting whenever you are.\n\nSee you soon,\n%salon_name% · %salon_contact%',
    smsBody:
      '%salon_name%: Hi %customer_name%, your set is about due for a refresh. %offer_sms%Book: %booking_link% Reply STOP to opt out.',
    offer: { enabled: false, kind: 'gift', value: 0, gift: 'a free nail-art accent on us', code: '', expiryDays: 21 },
  },
  reactivation: {
    enabled: false,
    email: true,
    sms: false,
    daysSince: 120,
    subject: '%customer_name%, come back to %salon_name%%offer_subject%',
    body:
      'Hi %customer_name%,\n\nIt has been a few months since we last looked after you at %salon_name%. We would love to have you back — and we saved something for you:\n\n%offer_block%Nothing has changed about the part you liked: same technicians, same care, same clean room. Pick any time that suits you and we take it from there.\n\nWarmly,\n%salon_name% · %salon_contact%',
    smsBody:
      '%salon_name%: %customer_name%, we would love to have you back. %offer_sms%Book: %booking_link% Reply STOP to opt out.',
    offer: { enabled: false, kind: 'percent', value: 20, gift: '', code: '', expiryDays: 21 },
  },
  birthday: {
    enabled: false,
    email: true,
    sms: false,
    subject: 'Happy birthday, %customer_name% 🎉%offer_subject%',
    body:
      'Happy birthday, %customer_name%!\n\nEveryone at %salon_name% hopes today is a good one — and that someone else is doing the cooking. We have a little something for you:\n\n%offer_block%Come in whenever suits you this month and let us spoil you a little.\n\nWith love,\nThe team at %salon_name% · %salon_contact%',
    smsBody:
      'Happy birthday from %salon_name%, %customer_name%! 🎉 %offer_sms%Book: %booking_link% Reply STOP to opt out.',
    offer: { enabled: false, kind: 'gift', value: 0, gift: 'a free birthday add-on — nail art or a 10-minute hand massage', code: '', expiryDays: 30 },
  },
  askedNotBooked: {
    enabled: false,
    email: true,
    sms: false,
    daysSince: 2,
    subject: 'Still thinking about it, %customer_name%?%offer_subject%',
    body:
      'Hi %customer_name%,\n\nThanks for reaching out to %salon_name% the other day. If you are still deciding, the easiest way is to pick a time that suits you online — it takes a minute and you will get a confirmation straight away.\n\n%offer_block%Any question at all, just reply to this email or give us a call.\n\nSee you soon,\n%salon_name% · %salon_contact%',
    smsBody:
      '%salon_name%: Hi %customer_name%, thanks for reaching out! %offer_sms%Pick a time here: %booking_link% Reply STOP to opt out.',
    offer: { enabled: false, kind: 'percent', value: 10, gift: '', code: '', expiryDays: 14 },
  },
  thanks: {
    enabled: false,
    email: true,
    sms: false,
    daysSince: 1,
    subject: 'Thank you for coming in, %customer_name%',
    body:
      'Hi %customer_name%,\n\nThank you for coming to see us at %salon_name%. If anything is not quite right, call us and we will take care of it.\n\nSee you soon,\n%salon_name% · %salon_contact%',
    smsBody:
      '%salon_name%: Thank you for coming in, %customer_name%. Book your next visit: %booking_link% Reply STOP to opt out.',
    offer: { enabled: false, kind: 'percent', value: 10, gift: '', code: '', expiryDays: 14 },
  },
};

type Words = Pick<CampaignMessage, 'subject' | 'body' | 'smsBody'>;
const SIGN = '%salon_name% · %salon_contact%'; const BOOK = 'Book: %booking_link% Reply STOP to opt out.';
/** The letters as a salon in Vietnam sends them, until they write their own. */
const VI: Partial<Record<CampaignKey, Words>> = {
  thanks: { subject: 'Cảm ơn %customer_name% đã ghé tiệm', body: `Chào %customer_name%,\n\nCảm ơn bạn đã đến %salon_name%. Nếu có điều gì chưa ưng ý, bạn gọi cho tiệm để được hỗ trợ nhé.\n\nHẹn gặp lại bạn,\n${SIGN}`, smsBody: '%salon_name%: Cảm ơn %customer_name% đã ghé tiệm. Đặt lịch lần tới: %booking_link%' },
  winBack: { subject: 'Đã đến lúc gặp lại, %customer_name%%offer_subject%', body: `Chào %customer_name%,\n\nĐã một thời gian kể từ lần gần nhất bạn đến %salon_name%.\n\n%offer_block%Bạn chọn giờ phù hợp trên trang đặt lịch, chỉ mất một phút.\n\nHẹn gặp lại bạn,\n${SIGN}`, smsBody: '%salon_name%: Chào %customer_name%, đã đến lúc gặp lại. %offer_sms%Đặt lịch: %booking_link%' },
  reactivation: { subject: '%customer_name%, %salon_name% mời bạn quay lại%offer_subject%', body: `Chào %customer_name%,\n\nĐã vài tháng %salon_name% chưa được đón bạn. Rất mong được gặp lại.\n\n%offer_block%Bạn chọn giờ phù hợp trên trang đặt lịch, phần còn lại để chúng tôi lo.\n\nThân mến,\n${SIGN}`, smsBody: '%salon_name%: %customer_name%, rất mong gặp lại bạn. %offer_sms%Đặt lịch: %booking_link%' },
  birthday: { subject: 'Chúc mừng sinh nhật %customer_name%%offer_subject%', body: `Chúc mừng sinh nhật %customer_name%!\n\n%salon_name% chúc bạn một ngày thật vui bên những người thân yêu.\n\n%offer_block%Bạn ghé lúc nào thuận tiện trong tháng này nhé.\n\nThân mến,\n${SIGN}`, smsBody: '%salon_name% chúc mừng sinh nhật %customer_name%! %offer_sms%Đặt lịch: %booking_link%' },
  askedNotBooked: { subject: 'Bạn còn phân vân không, %customer_name%?%offer_subject%', body: `Chào %customer_name%,\n\nCảm ơn bạn đã hỏi %salon_name% hôm trước. Nếu bạn còn cân nhắc, cách nhanh nhất là chọn một giờ phù hợp trên trang đặt lịch, bạn sẽ nhận xác nhận ngay.\n\n%offer_block%Có câu hỏi nào, bạn trả lời thư này hoặc gọi cho chúng tôi.\n\nHẹn gặp bạn,\n${SIGN}`, smsBody: '%salon_name%: Chào %customer_name%, cảm ơn bạn đã hỏi. %offer_sms%Chọn giờ: %booking_link%' },
};
const dear = (subject: string, line: string, close = 'See you soon'): Words => ({ subject, body: `Hi %customer_name%,\n\n${line}\n\n%offer_block%Pick any time that suits you online. It takes a minute.\n\n${close},\n${SIGN}`, smsBody: `%salon_name%: Hi %customer_name%, it has been a while. %offer_sms%${BOOK}` });
/** rt732: "Your nails are due" is a nail salon's letter. The others have their own. */
const BACK: Record<string, Words> = {
  HAIR: dear('Time for your roots, %customer_name%?%offer_subject%', 'It has been a while since your last visit to %salon_name%, right about when color starts to grow out and a cut loses its shape.'),
  LASH: dear('Miss your lashes, %customer_name%?%offer_subject%', 'It has been a few weeks since your last visit to %salon_name%. If your lashes have grown out, we would be glad to do a fresh set.'),
  SPA: dear('Time for your skin, %customer_name%?%offer_subject%', 'It has been a while since your last visit to %salon_name%. A regular facial keeps the results you liked.'),
  MASSAGE: dear('Feeling tight again, %customer_name%?%offer_subject%', 'It has been a while since your last session at %salon_name%. If your neck and shoulders are asking for it, we have a time for you.'),
  RESTAURANT: { ...dear('Your table is waiting, %customer_name%%offer_subject%', 'It has been a while since you ate with us at %salon_name%, and we would love to have you back.'), body: `Hi %customer_name%,\n\nIt has been a while since you ate with us at %salon_name%, and we would love to have you back.\n\n%offer_block%Pick a day and we will save you a table.\n\nSee you soon,\n${SIGN}` },
};
/** A reminder with no gift: a clinic’s check-up, a service’s check-in. */
const LATER: Record<string, Words> = {
  DENTAL: { subject: '%customer_name%, time for your check-up', body: `Hi %customer_name%,\n\nIt has been about six months since your last visit to %salon_name%. Regular check-ups help find small problems early.\n\nPick a time that suits you online. If you have seen another dentist since, please ignore this note.\n\nWarmly,\n${SIGN}`, smsBody: `%salon_name%: Hi %customer_name%, your check-up is due. ${BOOK}` },
  SERVICE: { subject: 'How is everything, %customer_name%?', body: `Hi %customer_name%,\n\nIt has been about six months since %salon_name% last worked with you. We hope everything is still going well.\n\nIf something needs attention, pick a time online or reply to this email.\n\nWarmly,\n${SIGN}`, smsBody: `%salon_name%: Hi %customer_name%, is everything still going well? ${BOOK}` },
  REAL_ESTATE: { subject: 'How is everything, %customer_name%?', body: `Hi %customer_name%,\n\nIt has been about six months since we last spoke at %salon_name%. We hope all is well at home.\n\nIf you have a question about your home or the market, reply to this email or pick a time online.\n\nWarmly,\n${SIGN}`, smsBody: `%salon_name%: Hi %customer_name%, any questions about your home or the market? ${BOOK}` },
};
const LATER_VI: Record<string, Words> = {
  DENTAL: { subject: '%customer_name%, đã đến kỳ khám định kỳ', body: `Chào %customer_name%,\n\nĐã khoảng sáu tháng kể từ lần khám gần nhất tại %salon_name%. Khám đều giúp phát hiện sớm những vấn đề nhỏ.\n\nBạn chọn giờ phù hợp trên trang đặt lịch. Nếu bạn đã khám ở nơi khác, xin bỏ qua thư này.\n\nThân mến,\n${SIGN}`, smsBody: '%salon_name%: Chào %customer_name%, đã đến kỳ khám định kỳ. Đặt lịch: %booking_link%' },
};
LATER_VI.SERVICE = LATER_VI.REAL_ESTATE = { subject: 'Mọi thứ vẫn ổn chứ, %customer_name%?', body: `Chào %customer_name%,\n\nĐã khoảng sáu tháng kể từ lần gần nhất %salon_name% làm việc cùng bạn. Mong mọi thứ vẫn tốt.\n\nNếu cần hỗ trợ điều gì, bạn chọn giờ trên trang đặt lịch hoặc trả lời thư này.\n\nThân mến,\n${SIGN}`, smsBody: '%salon_name%: Chào %customer_name%, mọi thứ vẫn ổn chứ? Đặt lịch: %booking_link%' };
/** A default nobody changed is sent in the clients' language and in the words of the salon's trade; what a salon wrote stays as written. */
export function letterWords<T extends CampaignMessage>(key: CampaignKey, msg: T, locale: string, trade = 'NAIL'): T {
  const vi = locale.startsWith('vi'); const t = trade === 'FAST_FOOD' || trade === 'CAFE' ? 'RESTAURANT' : trade;
  const own = key === 'winBack' && !vi ? BACK[t] : key === 'reactivation' ? (vi ? LATER_VI : LATER)[t] : undefined; const to = own ?? (vi ? VI[key] : undefined); if (!to) return msg;
  const d = DEFAULT_CAMPAIGN_SETTINGS[key]; const out = { ...msg };
  for (const k of ['subject', 'body', 'smsBody'] as const) if (msg[k] === d[k]) out[k] = to[k];
  return out;
}
export const thanksWords = (msg: LapsedCampaign, locale: string): LapsedCampaign => letterWords('thanks', msg, locale);
/** Nobody hears "thank you" twice in this many days, however often they come. */
export const THANKS_GAP_DAYS = 14;

export type CampaignKey = 'winBack' | 'reactivation' | 'birthday' | 'askedNotBooked' | 'thanks';
export const CAMPAIGN_KEYS: CampaignKey[] = ['winBack', 'reactivation', 'birthday', 'askedNotBooked', 'thanks'];

/** relatedType stored on the notification log, used for dedup + stats. */
export const campaignRelatedType = (key: CampaignKey) => `campaign:${key}`;
