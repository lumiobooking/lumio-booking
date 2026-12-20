'use client';

import { useCallback, useEffect, useState, CSSProperties } from 'react';
import { fmtInTz } from '../lib/datetime';
import { useAuth } from '../lib/auth';
import { apiFetch } from '../lib/api';
import { useLang } from '../lib/i18n';
import { uiLocale } from '../lib/datetime';
import { UsageGateCard } from './UsageGateCard';
import { monthName, PaymentMethodCard, SmsLogCard, UsageHistoryCard, type PaymentInfo } from './BillingHistory';

interface Summary {
  periodStart: string;
  /** The billing month, "YYYY-MM" (UTC months). Absent on an older server. */
  period?: string;
  /** When the numbers were read. Absent on an older server. */
  asOf?: string;
  /** How the salon pays. Absent on an older server. */
  payment?: PaymentInfo | null;
  currency: string;
  daysElapsed: number;
  daysInMonth: number;
  plan: { name: string | null; monthlyCents: number };
  hotline: {
    enabled: boolean; monthlyCents: number;
    includedMinutes: number; usedMinutes: number; overageMinutes: number;
    overageCentsPerMin: number; overageCents: number; aiCalls: number;
    /** rt257: cost of the minutes over once prices start (this month not charged). */
    wouldBeCents?: number;
    monthlyListCents?: number;
    /** rt261: "YYYY-MM" this salon's AI Hotline is free until. */
    freeUntil?: string | null;
  };
  /** `wording` tells the screen WHICH sentence to print — see api billing/usage-rates.ts. */
  sms: {
    included: number; used: number; overage: number; overageCentsPer: number; overageCents: number;
    wording?: Wording; failed?: number; messages?: number;
    /** rt257 */
    wouldBeCents?: number;
    byKind?: { kind: string; texts: number; parts: number; unicode: number }[];
    /** rt262: on trial — texts stop at the allowance, never billed. */
    trialCap?: boolean;
  };
  /** The AI chatbot, once the salon is on a chat plan. Absent on an older server. */
  chat?: {
    enabled: boolean; included: number; used: number; overage: number;
    overageCentsPer: number; overageCents: number; monthlyCents: number;
    wording?: Wording;
    wouldBeCents?: number;
    /** The chat line is priced in the salon's MARKET currency, which can
     *  differ from the subscription's. Absent on an older server. */
    currency?: string;
    /** 'basic' | 'standard' | 'pro', or null for a negotiated deal. */
    tierId?: string | null;
    /** Replies left before overage starts; null when there is no allowance. */
    remaining?: number | null;
  };
  totals: { fixedCents: number; overageCents: number; grandTotalCents: number; projectedGrandTotalCents: number };
  /** rt257: "YYYY-MM" overage prices start from, when this month is before it. */
  usageStartsFrom?: string | null;
}
type Wording = 'priced' | 'free' | 'unset' | 'unlimited' | 'notYet';

/**
 * The stored amount, written out.
 *
 * It divided by 100 unconditionally, which is right for the dollar and wrong
 * for the đồng: the đồng has no subunit, so the stored number IS the amount
 * and a 390,000₫ chatbot plan printed as "3.900 ₫" — a hundredth of the real
 * price, on the invoice screen, to the person paying it. Ask the currency how
 * many decimals it has instead of assuming two. Same rule as lib/money.ts.
 */
const money = (c: number, cur = 'USD') => {
  const nf = new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: cur });
  const digits = nf.resolvedOptions().maximumFractionDigits ?? 2;
  const n = c || 0;
  return nf.format(digits === 0 ? Math.round(n) : n / 10 ** digits);
};

type Lg = 'en' | 'vi';
const T = {
  // Names every metered thing, because a customer who reads "SMS + AI Hotline"
  // and then finds a chatbot line below it has just been told, by us, that we
  // charge for something we did not mention.
  subtitle: {
    en: 'Exactly what you pay this month — your fixed plan fee plus any usage overage (SMS, AI Hotline and AI Chatbot replies). Updates in real time.',
    vi: 'Chính xác số tiền bạn phải trả tháng này — phí gói cố định cộng phí phát sinh (SMS, AI Hotline và tin chatbot AI). Cập nhật realtime.',
  },
  print: { en: 'Print / Save', vi: 'In / Lưu' },
  refresh: { en: 'Refresh', vi: 'Làm mới' },
  estTotal: { en: 'Estimated month-end total', vi: 'Dự kiến phải trả cuối tháng' },
  soFar: { en: 'Charged so far today', vi: 'Tạm tính đến hôm nay' },
  daysLeft: { en: 'days left', vi: 'ngày còn lại' },
  estNote: {
    en: 'This is a projection from your usage so far. The final amount is confirmed and billed at month end.',
    vi: 'Đây là con số dự phóng theo mức dùng hiện tại. Số tiền cuối cùng được chốt và tính vào cuối tháng.',
  },
  billFor: { en: 'Statement for', vi: 'Hoá đơn tháng' },
  fixed: { en: '1 · Fixed monthly fees', vi: '1 · Phí cố định hàng tháng' },
  plan: { en: 'Software plan', vi: 'Gói phần mềm' },
  hotlineSub: { en: 'AI Hotline (subscription)', vi: 'AI Hotline (thuê bao)' },
  perMo: { en: '/mo', vi: '/tháng' },
  overageTitle: { en: '2 · Usage charges — only the part over your allowance', vi: '2 · Phí phát sinh — chỉ tính phần vượt hạn mức' },
  sms: { en: 'SMS text messages', vi: 'Tin nhắn SMS' },
  aiMin: { en: 'AI Hotline minutes', vi: 'Phút gọi AI Hotline' },
  used: { en: 'used', vi: 'đã dùng' },
  included: { en: 'included', vi: 'trong gói' },
  over: { en: 'over', vi: 'vượt' },
  within: { en: 'Within plan — no extra charge', vi: 'Trong hạn mức — không phát sinh' },
  hotOff: { en: 'AI Hotline is not enabled', vi: 'AI Hotline chưa bật' },
  subFixed: { en: 'Subtotal — fixed', vi: 'Tạm tính — cố định' },
  subOver: { en: 'Subtotal — usage', vi: 'Tạm tính — phát sinh' },
  grandNow: { en: 'Total so far this month', vi: 'Tổng tạm tính tháng này' },
  grandProj: { en: 'Projected month-end total', vi: 'Dự kiến tổng cuối tháng' },
  howTitle: { en: 'How your charges are calculated', vi: 'Cách tính chi phí của bạn' },
  howPlan: {
    en: 'Your plan is a fixed monthly fee that already includes {sms} SMS and {min} AI Hotline minutes each month.',
    vi: 'Gói của bạn là phí cố định mỗi tháng, đã bao gồm sẵn {sms} SMS và {min} phút AI Hotline mỗi tháng.',
  },
  // One WHOLE sentence per state. The old template substituted a rate into
  // "is charged {rate}", and when no rate was set it printed the word "free" —
  // telling the salon in writing that going over costs nothing. A salon quotes
  // that sentence back when the invoice arrives, and it is right to.
  howSms: {
    en: 'SMS — counted in parts of 160 characters (70 if the text has emoji or accents), as the phone network bills them. Each part beyond your {sms} included is charged {rate}. Parts within the allowance are free.',
    vi: 'SMS — tính theo phần 160 ký tự (70 ký tự nếu tin có emoji hoặc chữ có dấu), đúng như nhà mạng tính. Mỗi phần vượt quá {sms} phần trong gói tính {rate}. Trong hạn mức không mất phí.',
  },
  howSmsFree: {
    en: 'SMS — your plan includes {sms}, and we do not charge you for going over.',
    vi: 'SMS — gói của bạn có sẵn {sms} tin, và phần vượt bên mình không tính tiền.',
  },
  howSmsUnset: {
    en: 'SMS — your plan includes {sms}. No price has been agreed for going over yet, so nothing over the allowance is being charged; we will tell you before that changes.',
    vi: 'SMS — gói của bạn có sẵn {sms} tin. Phần vượt hiện chưa có đơn giá nên chưa tính tiền; bên mình sẽ báo trước nếu có thay đổi.',
  },
  howMin: {
    en: 'AI Hotline — each minute beyond your {min} included is charged {rate}. Minutes within the allowance are free.',
    vi: 'AI Hotline — mỗi phút vượt quá {min} phút trong gói tính {rate}. Phút trong hạn mức không mất phí.',
  },
  howChat: {
    en: 'AI Chatbot — each reply beyond your {chat} included is charged {rate}. Replies within the allowance are free. Only replies the robot sent are counted; anything your staff typed is not.',
    vi: 'Chatbot AI — mỗi tin trả lời vượt quá {chat} tin trong gói tính {rate}. Tin trong hạn mức không mất phí. Chỉ tính tin do robot trả lời; tin nhân viên tự nhắn không tính.',
  },
  howBill: {
    en: 'Usage charges add up through the month and are billed together with your plan fee at month end — we email you an invoice with a payment link.',
    vi: 'Phí phát sinh được cộng dồn trong tháng và chốt cùng phí gói vào cuối tháng — chúng tôi gởi email hoá đơn kèm link thanh toán.',
  },
  howBillAuto: {
    en: 'Usage charges add up through the month and are charged automatically to your PayPal subscription at month end — you get a receipt by email, nothing to click.',
    vi: 'Phí phát sinh được cộng dồn trong tháng và tự trừ qua đăng ký PayPal của tiệm vào cuối tháng — bạn nhận biên nhận qua email, không cần bấm gì.',
  },
  asOf: { en: 'As of', vi: 'Số liệu lúc' },
  failed: { en: 'failed, not billed', vi: 'thất bại, không tính' },
  chat: { en: 'AI Chatbot replies', vi: 'Tin chatbot AI trả lời' },
  tierBasic: { en: 'Basic', vi: 'Cơ bản' },
  tierStandard: { en: 'Standard', vi: 'Tiêu chuẩn' },
  tierPro: { en: 'Pro', vi: 'Cao cấp' },
  tierCustom: { en: 'Agreed plan', vi: 'Gói thoả thuận' },
  left: { en: 'left this month', vi: 'còn lại tháng này' },
  chatSub: { en: 'AI Chatbot (subscription)', vi: 'Chatbot AI (thuê bao)' },
  chatOff: { en: 'AI Chatbot is not enabled', vi: 'Chatbot AI chưa bật' },
  notPriced: { en: 'not priced yet', vi: 'chưa có đơn giá' },
  noCharge: { en: 'not charged', vi: 'không tính phí' },
  perReply: { en: ' / reply', vi: ' / tin' },
  perSms: { en: ' / SMS part', vi: ' / phần SMS' },
  perMin: { en: ' / min', vi: ' / phút' },
  free: { en: 'free', vi: 'miễn phí' },
  unlimited: { en: 'unlimited', vi: 'không giới hạn' },
  loading: { en: 'Loading…', vi: 'Đang tải…' },
  // rt257 — the usage lines written as a sum the owner can redo by hand.
  sent: { en: 'Sent', vi: 'Đã gửi' },
  usedCap: { en: 'Used', vi: 'Đã dùng' },
  texts: { en: 'texts', vi: 'tin' },
  parts: { en: 'SMS parts', vi: 'phần SMS' },
  inPlan: { en: 'Included in your plan', vi: 'Gói có sẵn' },
  overBy: { en: 'Over the allowance', vi: 'Vượt hạn mức' },
  cost: { en: 'Cost', vi: 'Thành tiền' },
  partHint: {
    en: '1 part = up to 160 characters. A longer text counts as 2–3 parts (as the phone carrier bills it).',
    vi: '1 phần = tối đa 160 ký tự. Tin dài hơn tính 2–3 phần (nhà mạng tính tiền như vậy).',
  },
  notYetBadge: { en: 'Not charged this month', vi: 'Tháng này chưa tính' },
  notYetLine: {
    en: 'Usage over the allowance is charged from {date}. At this month\'s usage it would be {amt}.',
    vi: 'Phần vượt hạn mức bắt đầu tính từ {date}. Nếu tính theo mức dùng tháng này thì là {amt}.',
  },
  notYetHero: {
    en: 'This month you pay only the plan fee. Usage over the allowance starts being charged on {date} — at this month\'s usage that would add {amt}.',
    vi: 'Tháng này tiệm chỉ trả phí gói. Phần vượt hạn mức bắt đầu tính từ {date} — nếu dùng như tháng này sẽ cộng thêm {amt}.',
  },
  byKindTitle: { en: 'Which texts use the parts', vi: 'Loại tin nào tốn nhiều phần' },
  kindCol: { en: 'Kind of text', vi: 'Loại tin' },
  avgCol: { en: 'Parts per text', vi: 'Phần / tin' },
  byKindHint: {
    en: 'A text over 160 characters, or with emoji / special characters, uses more parts. Shorter templates cost less.',
    vi: 'Tin dài quá 160 ký tự, hoặc có emoji / ký tự đặc biệt, sẽ tốn nhiều phần hơn. Rút gọn mẫu tin sẽ tiết kiệm.',
  },
  failedLine: { en: 'texts failed — not charged', vi: 'tin gửi thất bại — không tính tiền' },
  minutes: { en: 'minutes', vi: 'phút' },
  calls: { en: 'calls', vi: 'cuộc gọi' },
  replies: { en: 'replies', vi: 'tin trả lời' },
  none: { en: 'No plan is assigned yet. Please contact Lumio support.', vi: 'Chưa có gói nào được gán. Vui lòng liên hệ Lumio để được hỗ trợ.' },
};

/** Itemized month-to-date cost breakdown. Rendered inside the Billing page. */
export function UsageCostsPanel() {
  const { token } = useAuth();
  const { lang } = useLang();
  const g = (lang === 'vi' ? 'vi' : 'en') as Lg;
  const t = (k: keyof typeof T) => T[k][g];
  const [sum, setSum] = useState<Summary | null | undefined>(undefined);
  const [logMonth, setLogMonth] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try { setSum(await apiFetch<Summary>('/billing/usage-summary', { token })); }
    catch { setSum(null); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (sum === undefined) return <p style={{ color: 'var(--c94a3b8)' }}>{t('loading')}</p>;
  if (!sum || !sum.plan) return <p style={{ color: 'var(--c94a3b8)', maxWidth: 620 }}>{t('none')}</p>;

  const cur = sum.currency || 'USD';
  // Billing months are UTC months. Naming one through the salon's timezone
  // turned "1 Oct 00:00 UTC" into 30 September in Texas, so an October bill
  // was headed "September 2026".
  const period = sum.period ?? sum.periodStart.slice(0, 7);
  const month = monthName(period);
  const asOf = sum.asOf ? fmtInTz(sum.asOf, { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const daysLeft = Math.max(0, sum.daysInMonth - sum.daysElapsed);

  // A rate of zero and a rate nobody has set are DIFFERENT, and only the
  // server knows which this is (see api billing/usage-rates.ts). An older
  // server that sends no `wording` is read as the safe case: say nothing is
  // charged, never that overage is free for ever.
  const smsWording = sum.sms.wording ?? (sum.sms.overageCentsPer > 0 ? 'priced' : 'unset');
  const rateLabel = (cents: number, unit: string, wording: string, curOverride?: string) =>
    (wording === 'priced' || wording === 'notYet') && cents > 0 ? money(cents, curOverride ?? cur) + unit
      : wording === 'free' ? t('noCharge')
        : t('notPriced');
  const smsRate = rateLabel(sum.sms.overageCentsPer, t('perSms'), smsWording);
  const minRate = rateLabel(sum.hotline.overageCentsPerMin, t('perMin'), sum.hotline.overageCentsPerMin > 0 ? 'priced' : 'unset');
  const fill = (s: string, m: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => m[k] ?? '');

  const chatWording = sum.chat?.wording ?? ((sum.chat?.overageCentsPer ?? 0) > 0 ? 'priced' : 'unset');
  // The chatbot's own currency when the server sends one; the invoice's
  // otherwise, which is what every older server means.
  const chatCur = sum.chat?.currency || cur;
  const chatRate = rateLabel(sum.chat?.overageCentsPer ?? 0, t('perReply'), chatWording, chatCur);
  const tierName = sum.chat?.tierId === 'basic' ? t('tierBasic')
    : sum.chat?.tierId === 'standard' ? t('tierStandard')
      : sum.chat?.tierId === 'pro' ? t('tierPro')
        : t('tierCustom');
  const chatIncLabel = (sum.chat?.included ?? 0) > 0 ? String(sum.chat!.included) : t('unlimited');
  const smsIncLabel = sum.sms.included > 0 ? String(sum.sms.included) : t('unlimited');
  const minIncLabel = sum.hotline.includedMinutes > 0 ? String(sum.hotline.includedMinutes) : t('unlimited');
  // rt257: a month before overage prices start — say so plainly, with what it WOULD cost.
  const startDate = sum.usageStartsFrom ? new Date(`${sum.usageStartsFrom}-01T12:00:00Z`).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : null;
  const wouldBe = (sum.sms.wouldBeCents ?? 0) + (sum.hotline.wouldBeCents ?? 0) + (sum.chat?.wouldBeCents ?? 0)
    + (startDate && sum.hotline.enabled ? (sum.hotline.monthlyListCents ?? 0) : 0);
  const n = (v: number) => new Intl.NumberFormat(uiLocale()).format(v);
  const smsTexts = typeof sum.sms.messages === 'number' ? sum.sms.messages : sum.sms.used;

  return (
    <section className="stmt" style={{ maxWidth: 780, color: 'var(--ce2e8f0)' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          aside, header { display: none !important; }
          main { padding: 0 !important; }
          .stmt .noprint { display: none !important; }
          .stmt .card { background: #fff !important; color: var(--c0f172a) !important; border: 1px solid var(--ce2e8f0) !important; box-shadow: none !important; }
          .stmt .muted { color: var(--c475569) !important; }
          .stmt .hero { background: #f1f5ff !important; color: var(--c0f172a) !important; border: 1px solid var(--cc7d2fe) !important; }
          .stmt .heavy { color: #4f46e5 !important; }
        }
      ` }} />

      <div className="noprint" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 4 }}>
        <p className="muted" style={{ color: 'var(--c94a3b8)', margin: 0, fontSize: 14, maxWidth: 540 }}>{t('subtitle')}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={load} style={btnGhost}>↻ {t('refresh')}</button>
          <button onClick={() => window.print()} style={btnGhost}>🖨 {t('print')}</button>
        </div>
      </div>

      {/* rt264: overage runs only on paid credit — what is paused, credit, top-up. */}
      <UsageGateCard onChanged={load} />

      {/* HERO — projected month-end total */}
      <div className="hero card" style={hero}>
        <div style={{ fontSize: 13, color: 'var(--cc7d2fe)', fontWeight: 600 }} className="muted">{t('estTotal')}</div>
        <div className="heavy" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.05, margin: '4px 0 6px' }}>
          {money(sum.totals.projectedGrandTotalCents, cur)}
        </div>
        <div style={{ fontSize: 14, color: 'var(--ccbd5e1)' }} className="muted">
          {t('soFar')}: <strong style={{ color: 'var(--ce2e8f0)' }} className="heavy">{money(sum.totals.grandTotalCents, cur)}</strong>
          {' · '}{daysLeft} {t('daysLeft')} ({month})
        </div>
        {asOf && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }} className="muted">{t('asOf')} {asOf}</div>}
        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 8 }} className="muted">{t('estNote')}</div>
        {startDate && (
          <div style={notYetBox}>{fill(t('notYetHero'), { date: startDate, amt: money(wouldBe, cur) })}</div>
        )}
      </div>

      {/* ITEMIZED STATEMENT */}
      <div className="card" style={card}>
        <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginBottom: 2 }} className="muted">{t('billFor')}</div>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 2 }}>{month}</div>
        {asOf && <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 14 }} className="muted">{t('asOf')} {asOf}</div>}

        <div style={sectionHead}>{t('fixed')}</div>
        <Row label={`${t('plan')}${sum.plan.name ? ` — ${sum.plan.name}` : ''}`} amount={`${money(sum.plan.monthlyCents, cur)}${t('perMo')}`} />
        {sum.hotline.enabled && sum.hotline.monthlyCents > 0 && (
          <Row label={t('hotlineSub')} amount={`${money(sum.hotline.monthlyCents, cur)}${t('perMo')}`} />
        )}
        {!!sum.chat?.enabled && sum.chat.monthlyCents > 0 && (
          <Row label={t('chatSub')} amount={`${money(sum.chat.monthlyCents, chatCur)}${t('perMo')}`} />
        )}
        <Row label={t('subFixed')} amount={money(sum.totals.fixedCents, cur)} subtotal />

        <div style={{ ...sectionHead, marginTop: 20 }}>{t('overageTitle')}</div>

        <Meter
          title={t('sms')}
          amount={money(sum.sms.overageCents, cur)}
          over={sum.sms.overage}
          notYet={sum.sms.wording === 'notYet'}
          wouldBe={money(sum.sms.wouldBeCents ?? 0, cur)}
          t={t}
          lines={[
            [t('sent'), smsTexts === sum.sms.used ? `${n(sum.sms.used)} ${t('parts')}` : `${n(smsTexts)} ${t('texts')} = ${n(sum.sms.used)} ${t('parts')}`],
            [t('inPlan'), `${smsIncLabel === t('unlimited') ? smsIncLabel : n(sum.sms.included)} ${t('parts')}`],
            ...(sum.sms.included > 0 ? [[t('overBy'), sum.sms.overage > 0 ? `${n(sum.sms.overage)} ${t('parts')} × ${smsRate}` : '0'] as [string, string]] : []),
          ]}
          hint={sum.sms.trialCap
            ? (g === 'vi'
              ? `Đang dùng thử: dùng hết ${n(sum.sms.included)} phần SMS thì hệ thống tạm ngừng gửi SMS tới hết tháng — không tính tiền vượt. Nâng cấp gói để gửi tiếp. ${t('partHint')}`
              : `On trial: once the ${n(sum.sms.included)} SMS parts are used, texts pause until next month — never billed. Upgrade to keep sending. ${t('partHint')}`)
            : t('partHint')}
          foot={sum.sms.failed ? `${n(sum.sms.failed)} ${t('failedLine')}` : undefined}
        >
          {!!sum.sms.byKind?.length && sum.sms.used > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--c818cf8)', fontWeight: 600 }}>{t('byKindTitle')}</summary>
              <div style={{ overflowX: 'auto', marginTop: 6 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ color: 'var(--c94a3b8)', textAlign: 'left' }}>
                      <th style={th}>{t('kindCol')}</th><th style={thR}>{t('texts')}</th><th style={thR}>{t('parts')}</th><th style={thR}>{t('avgCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sum.sms.byKind.map((k) => (
                      <tr key={k.kind} style={{ borderTop: '1px solid var(--c1f2937)' }}>
                        <td style={td}>{kindLabel(k.kind, g)}</td>
                        <td style={tdR}>{n(k.texts)}</td>
                        <td style={tdR}>{n(k.parts)}</td>
                        <td style={{ ...tdR, color: k.texts && k.parts / k.texts >= 1.5 ? 'var(--cfca5a5)' : undefined }}>{k.texts ? (k.parts / k.texts).toFixed(1) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 6 }} className="muted">{t('byKindHint')}</div>
            </details>
          )}
        </Meter>

        {sum.hotline.enabled ? (
          <Meter
            title={t('aiMin')}
            amount={money(sum.hotline.overageCents, cur)}
            over={sum.hotline.overageMinutes}
            notYet={!!startDate || !!sum.hotline.freeUntil}
            wouldBe={money(sum.hotline.wouldBeCents ?? 0, cur)}
            t={t}
            lines={[
              [t('usedCap'), `${n(sum.hotline.usedMinutes)} ${t('minutes')} · ${n(sum.hotline.aiCalls)} ${t('calls')}`],
              [t('inPlan'), `${minIncLabel === t('unlimited') ? minIncLabel : n(sum.hotline.includedMinutes)} ${t('minutes')}`],
              ...(sum.hotline.includedMinutes > 0 ? [[t('overBy'), sum.hotline.overageMinutes > 0 ? `${n(sum.hotline.overageMinutes)} ${t('minutes')} × ${minRate}` : '0'] as [string, string]] : []),
            ]}
            hint={sum.hotline.freeUntil ? (g === 'vi'
              ? `AI Hotline miễn phí tới hết tháng trước ${sum.hotline.freeUntil}. Từ ${sum.hotline.freeUntil}: ${money(sum.hotline.monthlyListCents ?? 0, cur)}/tháng${sum.hotline.includedMinutes > 0 ? `, gồm ${n(sum.hotline.includedMinutes)} phút` : ''}, phút vượt ${minRate}.`
              : `AI Hotline is free until ${sum.hotline.freeUntil}. From then: ${money(sum.hotline.monthlyListCents ?? 0, cur)}/month${sum.hotline.includedMinutes > 0 ? ` with ${n(sum.hotline.includedMinutes)} minutes` : ''}, extra minutes ${minRate}.`) : undefined}
          />
        ) : (
          <div style={{ ...rowWrap, color: 'var(--c64748b)', fontSize: 14 }} className="muted">{t('hotOff')}</div>
        )}

        {/* The chatbot. Absent entirely on an older server, and shown as "not
            enabled" for a salon that has not bought it — never as a zero row,
            which reads as "you are paying for something you do not have". */}
        {sum.chat ? (sum.chat.enabled ? (
          <Meter
            title={`${t('chat')} · ${tierName}`}
            amount={money(sum.chat.overageCents, chatCur)}
            over={sum.chat.overage}
            notYet={sum.chat.wording === 'notYet'}
            wouldBe={money(sum.chat.wouldBeCents ?? 0, chatCur)}
            t={t}
            lines={[
              [t('usedCap'), `${n(sum.chat.used)} ${t('replies')}`],
              [t('inPlan'), `${chatIncLabel === t('unlimited') ? chatIncLabel : n(sum.chat.included)} ${t('replies')}${typeof sum.chat.remaining === 'number' ? ` · ${n(sum.chat.remaining)} ${t('left')}` : ''}`],
              ...(sum.chat.included > 0 ? [[t('overBy'), sum.chat.overage > 0 ? `${n(sum.chat.overage)} ${t('replies')} × ${chatRate}` : '0'] as [string, string]] : []),
            ]}
          />
        ) : (
          <div style={{ ...rowWrap, color: 'var(--c64748b)', fontSize: 14 }} className="muted">{t('chatOff')}</div>
        )) : null}

        <Row label={t('subOver')} amount={money(sum.totals.overageCents, cur)} subtotal />

        <div style={{ borderTop: '2px solid var(--c334155)', marginTop: 14, paddingTop: 12 }}>
          <Row label={t('grandNow')} amount={money(sum.totals.grandTotalCents, cur)} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>{t('grandProj')}</span>
            <span className="heavy" style={{ fontSize: 26, fontWeight: 700, color: 'var(--c818cf8)' }}>{money(sum.totals.projectedGrandTotalCents, cur)}</span>
          </div>
        </div>
      </div>

      {/* HOW IT'S CALCULATED */}
      <div className="card" style={{ ...card, background: 'var(--c0f172a)' }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>💡 {t('howTitle')}</div>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, color: 'var(--ccbd5e1)' }} className="muted">
          <li>{fill(t('howPlan'), { sms: smsIncLabel, min: minIncLabel })}</li>
          <li>{fill(t(smsWording === 'free' ? 'howSmsFree' : smsWording === 'unset' ? 'howSmsUnset' : 'howSms'), { sms: smsIncLabel, rate: smsRate })}</li>
          {startDate && <li>{fill(t('notYetLine'), { date: startDate, amt: money(wouldBe, cur) })}</li>}
          {sum.hotline.enabled && <li>{fill(t('howMin'), { min: minIncLabel, rate: minRate })}</li>}
          {sum.chat?.enabled && <li>{fill(t('howChat'), { chat: chatIncLabel, rate: chatRate })}</li>}
          <li>{t(sum.payment?.autoUsage && sum.payment.provider === 'paypal' ? 'howBillAuto' : 'howBill')}</li>
        </ul>
      </div>

      {/* HOW THE SALON PAYS · THE LAST MONTHS · EVERY SMS AND ITS FATE */}
      <div className="noprint">
        <PaymentMethodCard pay={sum.payment} lang={g} onPortal={async () => {
          try { const r = await apiFetch<{ url: string }>('/billing/portal', { method: 'POST', token }); window.location.href = r.url; } catch { /* no Stripe customer: the button is only shown for Stripe */ }
        }} />
        <UsageHistoryCard token={token ?? ''} lang={g} onPickMonth={setLogMonth} />
        <SmsLogCard token={token ?? ''} lang={g} month={logMonth ?? period} />
      </div>
    </section>
  );
}

function Row({ label, amount, subtotal }: { label: string; amount: string; subtotal?: boolean }) {
  return (
    <div style={{ ...rowWrap, borderTop: subtotal ? '1px solid var(--c334155)' : 'none', marginTop: subtotal ? 8 : 0, paddingTop: subtotal ? 10 : 8 }}>
      <span style={{ fontSize: 14, color: subtotal ? 'var(--ce2e8f0)' : 'var(--ccbd5e1)', fontWeight: subtotal ? 700 : 500 }} className={subtotal ? '' : 'muted'}>{label}</span>
      <span style={{ fontSize: 15, fontWeight: subtotal ? 800 : 600 }}>{amount}</span>
    </div>
  );
}

/**
 * rt257 — one metered item written as a sum the owner can redo by hand:
 * used · included · over × price = cost. A month before overage prices start
 * shows the cost it WOULD be, struck through, and says it is not charged.
 */
function Meter({ title, lines, amount, over, notYet, wouldBe, hint, foot, t, children }: {
  title: string; lines: [string, string][]; amount: string; over: number; notYet: boolean; wouldBe: string;
  hint?: string; foot?: string; t: (k: keyof typeof T) => string; children?: React.ReactNode;
}) {
  return (
    <div style={{ padding: '12px 0', borderTop: '1px solid var(--c1f2937)' }}>
      <div style={{ ...rowWrap, padding: 0, alignItems: 'baseline' }}>
        <span style={{ fontSize: 15, color: 'var(--ce2e8f0)', fontWeight: 700 }}>{title}</span>
        <span style={{ textAlign: 'right' }}>
          {over <= 0
            ? <span style={{ fontSize: 13, color: 'var(--c4ade80)', fontWeight: 600 }}>{t('within')}</span>
            : notYet
              ? <span><s style={{ fontSize: 13, color: 'var(--c94a3b8)', marginRight: 6 }}>{wouldBe}</s><span style={{ fontSize: 13, color: 'var(--c4ade80)', fontWeight: 600 }}>{t('notYetBadge')}</span></span>
              : <span style={{ fontSize: 16, fontWeight: 700 }}>{amount}</span>}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)', columnGap: 14, rowGap: 3, marginTop: 6, fontSize: 14 }}>
        {lines.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <span style={{ color: 'var(--c94a3b8)' }} className="muted">{k}</span>
            <span style={{ color: 'var(--ce2e8f0)', fontWeight: 500, minWidth: 0 }}>{v}</span>
          </div>
        ))}
        {over > 0 && (
          <>
            <span style={{ color: 'var(--c94a3b8)' }} className="muted">{t('cost')}</span>
            <span style={{ fontWeight: 700, color: notYet ? 'var(--c94a3b8)' : 'var(--cfca5a5)' }}>{notYet ? `${wouldBe} — ${t('notYetBadge').toLowerCase()}` : amount}</span>
          </>
        )}
      </div>
      {hint && <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 6 }} className="muted">{hint}</div>}
      {foot && <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 2 }} className="muted">{foot}</div>}
      {children}
    </div>
  );
}

/** rt257: what a kind of text is, in the owner's words. */
function kindLabel(kind: string, g: Lg): string {
  const vi = g === 'vi';
  const m: Record<string, [string, string]> = {
    appointment: ['Booking confirmations & reminders', 'Xác nhận & nhắc lịch hẹn'],
    campaign: ['Promotions / campaigns', 'Khuyến mãi / chiến dịch'],
    campaign_test: ['Campaign tests', 'Gửi thử chiến dịch'],
    rebooking: ['Come-back invitations', 'Mời khách quay lại'],
    review_request: ['Review requests', 'Xin đánh giá'],
    feedback_request: ['Feedback requests', 'Xin góp ý sau dịch vụ'],
    feedback_google_link: ['Google review links', 'Gửi link đánh giá Google'],
    feedback_case: ['Feedback follow-ups', 'Xử lý góp ý'],
    google_review: ['Google review links', 'Gửi link đánh giá Google'],
    walk_in: ['Walk-in updates', 'Báo khách walk-in'],
    waitlist: ['Waitlist', 'Danh sách chờ'],
    client_form_link: ['Client form links', 'Gửi phiếu khách hàng'],
    voice: ['Sent by AI Hotline', 'AI Hotline gửi'],
    invoice: ['Invoices', 'Hoá đơn'],
    sales_lead: ['Lead follow-ups', 'Theo dõi khách tiềm năng'],
    marketing_report: ['Marketing reports', 'Báo cáo marketing'],
    marketing_report_sent: ['Marketing reports', 'Báo cáo marketing'],
    other: ['Other', 'Khác'],
  };
  const hit = m[kind];
  return hit ? hit[vi ? 1 : 0] : kind;
}

const th: CSSProperties = { padding: '4px 6px', fontWeight: 600 };
const thR: CSSProperties = { ...th, textAlign: 'right' };
const td: CSSProperties = { padding: '5px 6px' };
const tdR: CSSProperties = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
const notYetBox: CSSProperties = { marginTop: 10, padding: '8px 12px', borderRadius: 10, background: 'rgba(34,197,94,0.10)', border: '1px solid rgba(34,197,94,0.35)', color: 'var(--ce2e8f0)', fontSize: 13 };

const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--c1f2937)', borderRadius: 14, padding: 20, marginTop: 16 };
const hero: CSSProperties = { background: 'linear-gradient(150deg, var(--c1e1b4b), var(--c111827))', border: '1px solid var(--c3730a3)', borderRadius: 16, padding: '20px 22px', marginTop: 4 };
const sectionHead: CSSProperties = { fontSize: 12, color: 'var(--c818cf8)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 };
const rowWrap: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 0' };
const btnGhost: CSSProperties = { padding: '8px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' };
