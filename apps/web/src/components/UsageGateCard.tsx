'use client';

/**
 * rt264 — usage beyond the plan runs only on paid credit.
 *
 * The salon sees here, in plain words: how much prepaid credit it has, what
 * overage it has used, what is paused right now and why, unpaid usage bills,
 * and a one-tap top-up (card / PayPal on file) or the pay page when none is
 * saved. Owner only — the API scopes every number to this salon.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { apiFetch, liveRead } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/i18n';

type Kind = 'sms' | 'minutes' | 'chat';
type Reason = 'unpaid' | 'no_credit' | 'trial' | 'cap' | 'no_price' | 'no_plan';
export interface UsageGateView {
  currency: string;
  exempt: boolean; trial: boolean; open: boolean;
  balanceCents: number; pendingCents: number; remainingCents: number;
  unpaid: { number: string; token: string; totalCents: number; currency: string; periodStart: string | null }[];
  blocked: { kind: Kind; reason: Reason; text: string }[];
  lines: Record<Kind, { included: number; used: number; over: number; centsPer: number; billable: boolean }>;
  autoTopUp: { enabled: boolean; amountCents: number };
  choices: number[];
  topups: { number: string; token: string; totalCents: number; currency: string; status: string; paidAt: string | null; provider: string | null; createdAt: string }[];
  hasPaymentMethod: boolean;
  paymentLabel: string | null;
}

type Lg = 'vi' | 'en';
const T = {
  title: { vi: 'Phí phát sinh — trả trước', en: 'Usage over the plan — prepaid' },
  intro: {
    vi: 'SMS, AI Hotline và Chatbot trong gói luôn chạy. Phần vượt gói chỉ chạy khi tiệm đã nạp tiền trước (hoặc đã thanh toán hoá đơn phát sinh). Hết tiền nạp thì phần vượt tự tạm dừng, không phát sinh nợ.',
    en: 'SMS, AI Hotline and chatbot inside your plan always work. Usage beyond the plan runs only on credit paid in advance. When the credit runs out, overage pauses — no surprise bill.',
  },
  balance: { vi: 'Tiền nạp còn', en: 'Credit left' },
  used: { vi: 'Phát sinh đã dùng (chưa lên hoá đơn)', en: 'Overage used (not yet invoiced)' },
  canUse: { vi: 'Còn dùng được cho phần vượt', en: 'Left for overage' },
  allOpen: { vi: '✓ Đang chạy bình thường', en: '✓ Running normally' },
  paused: { vi: '⏸ Đang tạm dừng', en: '⏸ Paused' },
  exempt: { vi: 'Tiệm được Lumio miễn phí phát sinh — không cần nạp.', en: 'Lumio covers this salon’s usage — nothing to prepay.' },
  open: { vi: 'Lumio cho phép tiệm dùng vượt gói và thanh toán cuối tháng.', en: 'Lumio lets this salon use overage and pay at month end.' },
  trial: { vi: 'Đang dùng thử: dừng ở mức của gói, không tính phí vượt.', en: 'On trial: stops at the plan allowance, no overage.' },
  unpaidTitle: { vi: 'Hoá đơn phát sinh chưa thanh toán', en: 'Unpaid usage invoices' },
  pay: { vi: 'Thanh toán', en: 'Pay' },
  topup: { vi: 'Nạp tiền trước', en: 'Prepay usage credit' },
  topupHint: { vi: 'Tiền nạp chỉ dùng cho SMS / phút AI Hotline / tin Chatbot vượt gói, trừ thẳng vào hoá đơn cuối tháng. Không mất đi — còn dư thì chuyển sang tháng sau.', en: 'Credit pays only for SMS / AI Hotline minutes / chatbot replies over the plan and is taken off the month-end invoice. Unused credit carries over.' },
  chargeTo: { vi: 'Trừ vào', en: 'Charged to' },
  noMethod: { vi: 'Tiệm chưa lưu thẻ / PayPal: bấm nạp sẽ mở trang thanh toán. Chuyển khoản (wire) thì báo Lumio xác nhận.', en: 'No card / PayPal saved: a top-up opens the pay page. Paying by wire? Lumio confirms it for you.' },
  auto: { vi: 'Tự nạp khi sắp hết', en: 'Top up automatically when low' },
  autoHint: { vi: 'Tự trừ thẻ / PayPal đã lưu khi tiền nạp còn dưới 20% — phần vượt không bị gián đoạn. Tối đa 10 lần/tháng.', en: 'Charges the saved card / PayPal when credit falls under 20%, so overage never pauses. At most 10 times a month.' },
  paid: { vi: '✓ Đã nạp', en: '✓ Credit added' },
  openPay: { vi: 'Mở trang thanh toán', en: 'Open the pay page' },
  history: { vi: 'Lần nạp gần đây', en: 'Recent top-ups' },
  waiting: { vi: 'chờ thanh toán', en: 'awaiting payment' },
  failed: { vi: 'Không trừ được tiền. Kiểm tra thẻ / PayPal hoặc mở trang thanh toán.', en: 'The charge did not go through. Check the card / PayPal or open the pay page.' },
  stillUnpaid: { vi: 'Vẫn còn hoá đơn phát sinh chưa thanh toán — phần vượt còn tạm dừng tới khi trả xong.', en: 'A usage invoice is still unpaid — overage stays paused until it is paid.' },
  banner: { vi: 'Phần vượt gói đang tạm dừng', en: 'Usage over the plan is paused' },
  bannerGo: { vi: 'Nạp tiền / thanh toán để mở lại →', en: 'Prepay / pay to resume →' },
  kind_sms: { vi: 'SMS', en: 'SMS' }, kind_minutes: { vi: 'AI Hotline', en: 'AI Hotline' }, kind_chat: { vi: 'Chatbot AI', en: 'AI chatbot' },
  r_unpaid: { vi: 'còn hoá đơn chưa trả', en: 'unpaid invoice' },
  r_no_credit: { vi: 'hết phần trong gói, chưa nạp tiền', en: 'plan used up, no credit' },
  r_no_plan: { vi: 'gói chưa gồm phần này — liên hệ Lumio để mở hoặc đổi gói', en: 'not included in the plan — contact Lumio to open it, or change plan' },
  r_no_price: { vi: 'hết phần trong gói — liên hệ Lumio để mở phần vượt hoặc nâng gói', en: 'plan used up — contact Lumio to open usage beyond the plan, or upgrade' },
  r_trial: { vi: 'hết phần dùng thử', en: 'trial allowance used' },
  r_cap: { vi: 'tới giới hạn tiệm đặt', en: 'salon limit reached' },
} as const;

const money = (c: number, cur = 'USD') => {
  try { return new Intl.NumberFormat(cur === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: cur, minimumFractionDigits: cur === 'VND' ? 0 : 2 }).format((cur === 'VND' ? c : c / 100)); }
  catch { return `${(c / 100).toFixed(2)} ${cur}`; }
};

export function UsageGateCard({ onChanged }: { onChanged?: () => void }) {
  const { token } = useAuth();
  const { lang } = useLang();
  const g: Lg = lang === 'vi' ? 'vi' : 'en';
  const t = (k: keyof typeof T) => T[k][g];
  const [v, setV] = useState<UsageGateView | null | undefined>(undefined);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try { setV(await apiFetch<UsageGateView>('/billing/usage-gate', { token })); } catch { setV(null); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (!v) return null;
  const cur = v.currency || 'USD';

  const topUp = async (amountCents: number) => {
    if (!token) return;
    setBusy(amountCents); setMsg(null);
    try {
      const r = await apiFetch<{ status: string; result: string; payUrl: string; unpaidUsageBills: number }>('/billing/usage-credit/top-up', { token, method: 'POST', body: { amountCents } });
      if (r.status === 'paid') setMsg({ ok: true, text: `${t('paid')} ${money(amountCents, cur)}.${r.unpaidUsageBills ? ' ' + t('stillUnpaid') : ''}` });
      else setMsg({ ok: false, text: r.result === 'failed' ? t('failed') : t('noMethod'), url: r.payUrl });
      liveRead(); await load(); onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(null); }
  };

  const saveAuto = async (enabled: boolean, amountCents: number) => {
    if (!token) return;
    try {
      await apiFetch('/billing/usage-gate/auto', { token, method: 'POST', body: { enabled, amountCents } });
      liveRead(); await load();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };

  const status = v.exempt ? t('exempt') : v.open ? t('open') : v.trial ? t('trial') : null;
  const isBlocked = v.blocked.length > 0;

  return (
    <div className="card noprint" style={{ ...card, borderColor: isBlocked ? '#f87171' : 'var(--line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>{t('title')}</h3>
        <span style={{ ...pill, background: isBlocked ? 'rgba(239,68,68,.15)' : 'rgba(34,197,94,.14)', color: isBlocked ? 'var(--cf87171)' : 'var(--c4ade80)' }}>
          {isBlocked ? t('paused') : t('allOpen')}
        </span>
      </div>
      <p style={{ margin: '6px 0 12px', fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.55 }}>{status ?? t('intro')}</p>

      {isBlocked && (
        <div style={alert}>
          {v.blocked.map((b) => (
            <div key={b.kind} style={{ fontSize: 14, lineHeight: 1.5 }}>⏸ <b>{t(`kind_${b.kind}` as keyof typeof T)}</b> — {t(`r_${b.reason}` as keyof typeof T)}</div>
          ))}
        </div>
      )}

      {!v.exempt && !v.trial && (
        <div style={tiles}>
          <Tile label={t('balance')} value={money(v.balanceCents, cur)} />
          <Tile label={t('used')} value={money(v.pendingCents, cur)} />
          <Tile label={t('canUse')} value={money(v.remainingCents, cur)} strong={v.remainingCents <= 0 && !v.open} />
        </div>
      )}

      {v.unpaid.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>{t('unpaidTitle')}</div>
          {v.unpaid.map((u) => (
            <div key={u.number} style={rowLine}>
              <span>{u.number}{u.periodStart ? ` · ${u.periodStart}` : ''}</span>
              <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <b>{money(u.totalCents, u.currency)}</b>
                <Link href={`/invoice/${u.token}`} style={btnSmall}>{t('pay')}</Link>
              </span>
            </div>
          ))}
        </div>
      )}

      {!v.exempt && !v.trial && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{t('topup')}</div>
          <p style={{ margin: '4px 0 8px', fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{t('topupHint')}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {v.choices.map((c) => (
              <button key={c} disabled={busy !== null} onClick={() => topUp(c)} style={btn}>{busy === c ? '…' : `+ ${money(c, cur)}`}</button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 6 }}>
            {v.hasPaymentMethod ? `${t('chargeTo')}: ${v.paymentLabel ?? 'card / PayPal'}` : t('noMethod')}
          </div>
          {msg && (
            <div style={{ marginTop: 8, fontSize: 13, color: msg.ok ? 'var(--c4ade80)' : 'var(--cfbbf24)' }}>
              {msg.text}{msg.url && <> {' '}<a href={msg.url} style={{ color: 'var(--ca5b4fc)' }}>{t('openPay')} →</a></>}
            </div>
          )}

          {v.hasPaymentMethod && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12, fontSize: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={v.autoTopUp.enabled} onChange={(e) => saveAuto(e.target.checked, v.autoTopUp.amountCents)} style={{ marginTop: 3 }} />
              <span>
                {t('auto')}{' '}
                <select value={v.autoTopUp.amountCents} onChange={(e) => saveAuto(v.autoTopUp.enabled, Number(e.target.value))} style={sel}>
                  {v.choices.map((c) => <option key={c} value={c}>{money(c, cur)}</option>)}
                </select>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{t('autoHint')}</span>
              </span>
            </label>
          )}

          {v.topups.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>{t('history')}</div>
              {v.topups.slice(0, 5).map((x) => (
                <div key={x.number} style={rowLine}>
                  <span>{x.number} · {(x.paidAt ?? x.createdAt).slice(0, 10)}</span>
                  <span>
                    <b>{money(x.totalCents, x.currency)}</b>{' '}
                    {x.status === 'PAID' ? '✓' : <Link href={`/invoice/${x.token}`} style={{ color: 'var(--cfbbf24)' }}>{t('waiting')}</Link>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** One red line on every salon-owner screen while overage is paused. */
export function UsageGateBanner() {
  const { token, user } = useAuth();
  const { lang } = useLang();
  const g: Lg = lang === 'vi' ? 'vi' : 'en';
  const [blocked, setBlocked] = useState<UsageGateView['blocked']>([]);
  const owner = (user as { role?: string } | null)?.role === 'SALON_ADMIN';
  useEffect(() => {
    if (!token || !owner) return;
    let gone = false;
    const KEY = 'lumio_usage_gate';
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) { const c = JSON.parse(raw) as { at: number; b: UsageGateView['blocked'] }; if (Date.now() - c.at < 5 * 60_000) { setBlocked(c.b); return; } }
    } catch { /* storage may be blocked */ }
    apiFetch<UsageGateView>('/billing/usage-gate', { token })
      .then((v) => { if (gone) return; setBlocked(v.blocked); try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), b: v.blocked })); } catch { /* ignore */ } })
      .catch(() => undefined);
    return () => { gone = true; };
  }, [token, owner]);
  if (!blocked.length) return null;
  const kinds = blocked.map((b) => T[`kind_${b.kind}` as keyof typeof T][g]).join(', ');
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', background: 'rgba(239,68,68,.12)', border: '1px solid #f87171', color: 'var(--ce2e8f0)', borderRadius: 10, padding: '8px 12px', marginBottom: 14, fontSize: 14 }}>
      <span>⏸ <b>{T.banner[g]}</b>: {kinds}</span>
      <Link href="/salon/billing?tab=usage" style={{ color: 'var(--cfca5a5)', fontWeight: 600 }}>{T.bannerGo[g]}</Link>
    </div>
  );
}

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ background: 'var(--c0b1220, rgba(15,23,42,.5))', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', minWidth: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: strong ? 'var(--cf87171)' : 'var(--ce2e8f0)' }}>{value}</div>
    </div>
  );
}

const card: CSSProperties = { background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 14, padding: '16px 18px', margin: '12px 0 16px' };
const pill: CSSProperties = { fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999 };
const alert: CSSProperties = { background: 'rgba(239,68,68,.10)', border: '1px solid rgba(248,113,113,.5)', borderRadius: 10, padding: '8px 12px', marginBottom: 12 };
const tiles: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 10 };
const rowLine: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '5px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' };
const btn: CSSProperties = { background: '#4f46e5', color: '#fff', border: 0, borderRadius: 8, padding: '8px 14px', fontWeight: 600, fontSize: 14, cursor: 'pointer' };
const btnSmall: CSSProperties = { background: '#4f46e5', color: '#fff', borderRadius: 7, padding: '4px 10px', fontWeight: 600, fontSize: 12, textDecoration: 'none' };
const sel: CSSProperties = { background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', border: '1px solid var(--line)', borderRadius: 6, padding: '2px 6px', fontSize: 13 };
