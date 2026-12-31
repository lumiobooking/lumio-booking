'use client';
/**
 * rt464 — "Ví của khách": everything the client holds at this salon, on their
 * record. The client never signs up: every booking with the same phone or
 * email adds up here, and it is exactly what they see on their own account
 * page or the salon icon on their phone. From here the owner gives or sells a
 * gift card (made out to this client, so it shows in their wallet at once) or
 * adds / removes points.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { apiFetch } from '../lib/api';
import { ui, formatPrice } from '../lib/ui';
import { CardExtra, typedMinor, useCardExtra } from './GiftCardExtra';

export type Wallet = {
  points: { enabled?: boolean; points: number; worthCents?: number; toNext?: number | null; nextRewardCents?: number | null };
  giftCards: { id: string; code: string; balanceCents: number; initialCents: number; currency: string; expiresAt: string | null; recipientName: string | null; createdAt: string }[];
  offers: { label: string; code: string; until: string | null }[];
  referral: { enabled: boolean; invited?: number; rewarded?: number; youGet?: number };
  linkedProfiles: number;
  app: { has: boolean; since: string | null };
  contact: string | null;
  /** rt486: phones and emails a merged profile brought. */
  otherContacts?: string[];
  accountUrl: string;
};
type Mode = null | 'give' | 'sell' | 'points';

export function CustomerWalletCard({ token, customerId, name, currency, isOwner, vi, onChanged, startMode, onLoaded }: {
  token: string | null; customerId: string; name: string; currency: string; isOwner: boolean; vi: boolean; onChanged?: () => void;
  /** rt466: open straight on a form (the header's "Thẻ quà" button). */
  startMode?: 'give' | 'sell' | 'points';
  /** rt466: the page shows the same numbers at the top. */
  onLoaded?: (w: Wallet) => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [w, setW] = useState<Wallet | null>(null);
  const [mode, setMode] = useState<Mode>(startMode ?? null);
  const [amount, setAmount] = useState('');
  const [pay, setPay] = useState<'CASH' | 'CARD' | 'OTHER'>('CASH');
  const [forOther, setForOther] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [otherContact, setOtherContact] = useState('');
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const extra = useCardExtra(isOwner ? token : null, amount, currency);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    apiFetch<Wallet>(`/customer-wallet/${customerId}`, { token }).then((x) => { setW(x); onLoaded?.(x); }).catch(() => setW(null));
  }, [token, customerId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  const reset = () => { setMode(null); setAmount(''); setNote(''); setForOther(false); setOtherName(''); setOtherContact(''); };

  const submit = async () => {
    if (!token || !w) return;
    const n = mode === 'points' ? Number(amount) : typedMinor(amount, currency);
    setBusy(true); setMsg(null);
    try {
      if (mode === 'points') {
        if (!Number.isFinite(n) || n === 0) throw new Error(L('Nhập số điểm (âm để trừ).', 'Enter points (negative to remove).'));
        await apiFetch(`/customers/${customerId}/points`, { method: 'POST', token, body: { points: Math.round(n), reason: note || (vi ? 'Tiệm điều chỉnh' : 'Adjusted by salon') } });
        setMsg({ ok: true, text: L(`Đã ${n > 0 ? 'cộng' : 'trừ'} ${Math.abs(Math.round(n))} điểm.`, `${n > 0 ? 'Added' : 'Removed'} ${Math.abs(Math.round(n))} points.`) });
      } else {
        if (!Number.isFinite(n) || n <= 0) throw new Error(L('Nhập số tiền của thẻ.', 'Enter the card amount.'));
        const toOther = mode === 'sell' && forOther;
        if (!toOther && !w.contact) throw new Error(L('Khách chưa có số điện thoại hoặc email, nên thẻ sẽ không hiện trong ví của khách.', 'This client has no phone or email, so the card cannot show in their wallet.'));
        if (toOther && !otherContact.trim()) throw new Error(L('Nhập số điện thoại hoặc email của người nhận.', "Enter the recipient's phone or email."));
        const card = await apiFetch<{ code: string }>('/gift-cards', {
          method: 'POST', token,
          body: {
            amountCents: typedMinor(amount, currency),
            recordSale: mode === 'sell',
            ...(mode === 'sell' && extra.use ? { withBonus: true } : {}),
            ...(mode === 'sell' ? { paymentMethod: pay, purchaserName: name } : {}),
            recipientName: toOther ? (otherName.trim() || undefined) : name,
            recipientContact: toOther ? otherContact.trim() : w.contact,
            note: note || (mode === 'give' ? (vi ? 'Tiệm tặng' : 'Gift from the salon') : undefined),
          },
        });
        // rt465: one message to whoever holds the card, with the link to their wallet.
        let told = '';
        if (notify) {
          const r = await apiFetch<{ sent: boolean; to: string }>(`/customer-wallet/gift-card/${encodeURIComponent(card.code)}/notify`, { method: 'POST', token }).catch(() => null);
          told = r?.sent ? L(` Đã gửi tin báo tới ${r.to}.`, ` Message sent to ${r.to}.`) : L(' Chưa gửi được tin báo.', ' The message could not be sent.');
        }
        setMsg({ ok: true, text: (toOther
          ? L(`Đã bán thẻ ${card.code}. Thẻ nằm trong ví của người nhận (theo số/email đã nhập).`, `Sold card ${card.code}. It is in the recipient's wallet (by the phone/email given).`)
          : L(`Thẻ ${card.code} đã vào ví của khách. Khách xem ngay trong tài khoản hoặc icon tiệm trên điện thoại.`, `Card ${card.code} is in the client's wallet now, on their account page or the salon icon.`)) + told });
      }
      reset(); load(); onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  };

  if (!w) return null;
  const chip: CSSProperties = { background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '10px 12px', minWidth: 0 };
  const lbl: CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)' };
  const big: CSSProperties = { fontSize: 20, fontWeight: 700, color: 'var(--cf1f5f9)' };
  const btn = (on: boolean): CSSProperties => ({ ...ui.primaryBtn, ...(on ? {} : { background: 'transparent', color: 'var(--ccbd5e1)', border: '1px solid var(--c334155)' }) });
  const cardTotal = w.giftCards.reduce((a, g) => a + g.balanceCents, 0);

  return (
    <div style={{ ...ui.card, marginBottom: 18, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cf1f5f9)' }}>👛 {L('Ví của khách', "Client's wallet")}</div>
        <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
          {w.app.has ? L('📲 Đã lưu icon tiệm trên điện thoại', '📲 Has the salon icon on their phone') : L('Chưa lưu icon tiệm', 'No salon icon yet')}
          {w.linkedProfiles > 1 ? ` · ${L(`gộp ${w.linkedProfiles} hồ sơ cùng số/email`, `${w.linkedProfiles} profiles with the same phone/email`)}` : ''}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 8 }}>
        <div style={chip}>
          <div style={lbl}>{L('Điểm tích luỹ', 'Points')}</div>
          <div style={big}>{w.points.points}</div>
          {w.points.toNext != null && w.points.toNext > 0 && <div style={lbl}>{L(`còn ${w.points.toNext} điểm tới quà tiếp`, `${w.points.toNext} to next reward`)}</div>}
        </div>
        <div style={chip}>
          <div style={lbl}>{L('Thẻ quà còn tiền', 'Gift card balance')}</div>
          <div style={big}>{formatPrice(cardTotal, w.giftCards[0]?.currency ?? currency)}</div>
          <div style={lbl}>{w.giftCards.length} {L('thẻ', w.giftCards.length === 1 ? 'card' : 'cards')}</div>
        </div>
        <div style={chip}>
          <div style={lbl}>{L('Ưu đãi đang giữ', 'Offers held')}</div>
          <div style={big}>{w.offers.length}</div>
        </div>
        {w.referral.enabled && (
          <div style={chip}>
            <div style={lbl}>{L('Bạn đã giới thiệu', 'Friends invited')}</div>
            <div style={big}>{w.referral.invited ?? 0}</div>
            <div style={lbl}>{L(`${w.referral.rewarded ?? 0} đã đến làm`, `${w.referral.rewarded ?? 0} came in`)}</div>
          </div>
        )}
      </div>

      {(w.giftCards.length > 0 || w.offers.length > 0) && (
        <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
          {w.giftCards.map((g) => (
            <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--c1f2937)', paddingBottom: 4 }}>
              <span style={{ color: 'var(--ccbd5e1)' }}>🎁 <code>{g.code}</code>{g.expiresAt ? ` · ${L('hết hạn', 'expires')} ${new Date(g.expiresAt).toLocaleDateString()}` : ''}</span>
              <span style={{ fontWeight: 600 }}>{formatPrice(g.balanceCents, g.currency)} <span style={{ color: 'var(--c64748b)', fontWeight: 400 }}>/ {formatPrice(g.initialCents, g.currency)}</span></span>
            </div>
          ))}
          {w.offers.map((o) => (
            <div key={o.code} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--c1f2937)', paddingBottom: 4 }}>
              <span style={{ color: 'var(--ccbd5e1)' }}>🏷️ {o.label}</span>
              <span style={{ color: 'var(--c94a3b8)' }}><code>{o.code}</code>{o.until ? ` · ${L('tới', 'until')} ${new Date(o.until).toLocaleDateString()}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={btn(mode === 'give')} onClick={() => { setMsg(null); setMode(mode === 'give' ? null : 'give'); }}>🎁 {L('Tặng thẻ quà', 'Give a gift card')}</button>
        <button type="button" style={btn(mode === 'sell')} onClick={() => { setMsg(null); setMode(mode === 'sell' ? null : 'sell'); }}>💳 {L('Bán thẻ quà', 'Sell a gift card')}</button>
        {isOwner && <button type="button" style={btn(mode === 'points')} onClick={() => { setMsg(null); setMode(mode === 'points' ? null : 'points'); }}>⭐ {L('Cộng / trừ điểm', 'Add / remove points')}</button>}
      </div>

      {mode && (
        <div style={{ display: 'grid', gap: 10, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: 12 }}>
          {mode === 'sell' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={btn(!forOther)} onClick={() => setForOther(false)}>{L('Cho chính khách', 'For this client')}</button>
              <button type="button" style={btn(forOther)} onClick={() => setForOther(true)}>{L('Khách mua tặng người khác', 'A gift for someone else')}</button>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 10 }}>
            <label>
              <span style={ui.label}>{mode === 'points' ? L('Số điểm (âm để trừ)', 'Points (negative removes)') : L('Số tiền', 'Amount')}</span>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={mode === 'points' || currency.toUpperCase() !== 'VND' ? '50' : '500.000'} style={ui.input} />
            </label>
            {mode === 'sell' && (
              <label>
                <span style={ui.label}>{L('Khách trả bằng', 'Paid by')}</span>
                <select value={pay} onChange={(e) => setPay(e.target.value as 'CASH' | 'CARD' | 'OTHER')} style={ui.input}>
                  <option value="CASH">{L('Tiền mặt', 'Cash')}</option>
                  <option value="CARD">{L('Thẻ', 'Card')}</option>
                  <option value="OTHER">{L('Khác', 'Other')}</option>
                </select>
              </label>
            )}
            {mode === 'sell' && extra.percent > 0 && <div style={{ gridColumn: '1 / -1' }}><CardExtra x={extra} currency={currency} vi={vi} /></div>}
            {mode === 'sell' && forOther && (
              <>
                <label><span style={ui.label}>{L('Tên người nhận', 'Recipient name')}</span><input value={otherName} onChange={(e) => setOtherName(e.target.value)} style={ui.input} /></label>
                <label><span style={ui.label}>{L('SĐT hoặc email người nhận', 'Recipient phone or email')}</span><input value={otherContact} onChange={(e) => setOtherContact(e.target.value)} style={ui.input} /></label>
              </>
            )}
            <label>
              <span style={ui.label}>{mode === 'points' ? L('Lý do', 'Reason') : L('Ghi chú (tuỳ chọn)', 'Note (optional)')}</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === 'give' ? L('VD: Quà sinh nhật', 'e.g. Birthday gift') : ''} style={ui.input} />
            </label>
          </div>
          {mode !== 'points' && !(mode === 'sell' && forOther) && (
            <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
              {w.contact ? L(`Thẻ gắn với ${w.contact}: khách thấy ngay trong ví, dùng khi đặt lịch hoặc tính tiền.`, `Made out to ${w.contact}: it shows in the client's wallet right away.`) : L('Khách chưa có số điện thoại/email.', 'No phone or email on file.')}
              {mode === 'give' ? L(' Thẻ tặng không tính vào doanh thu.', ' A gift card given is not counted as revenue.') : L(' Tiền bán thẻ được ghi vào doanh thu.', ' The sale is recorded as revenue.')}
            </div>
          )}
          {mode !== 'points' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ccbd5e1)' }}>
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              {L('Gửi tin báo cho người nhận (SMS hoặc email, kèm link xem thẻ)', 'Tell the recipient (SMS or email, with a link to the card)')}
            </label>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} onClick={submit} style={ui.primaryBtn}>{busy ? '…' : mode === 'points' ? L('Lưu điểm', 'Save points') : mode === 'give' ? L('Tặng thẻ', 'Give card') : L('Bán thẻ', 'Sell card')}</button>
            <button type="button" onClick={reset} style={btn(false)}>{L('Huỷ', 'Cancel')}</button>
          </div>
        </div>
      )}
      {msg && <div style={{ fontSize: 13, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</div>}
    </div>
  );
}
