'use client';

/**
 * rt546 — THE SALON'S GIFT CARD SHOP. A customer picks an amount (with the
 * salon's holiday bonus, "pay $100, get $115"), writes who it is for, and pays
 * in the salon's own online provider. The card is turned on only after our
 * server has checked the payment with the provider; then the buyer gets the
 * gift page link to send. Customer-facing: English; Vietnamese for a salon that sells in đồng (rt753).
 */
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { formatPrice } from '../../../lib/money';
import { payOnline } from '../../../lib/deposit-checkout';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

interface Shop {
  open: boolean; salonName: string; currency?: string; message?: string; bonusPercent?: number;
  amounts?: { payCents: number; valueCents: number }[];
}

const C = { ink: '#1c1917', sub: '#57534e', muted: '#78716c', line: '#e7e5e4', bg: '#f6f3ee', card: '#ffffff', accent: '#9a3412' };

export default function GiftShopPage() {
  return <Suspense fallback={null}><GiftShop /></Suspense>;
}

function GiftShop() {
  const slug = String(useParams()?.slug ?? '');
  const q = useSearchParams();
  const base = `${API_URL}/public/salons/${encodeURIComponent(slug)}`;
  const [shop, setShop] = useState<Shop | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [f, setF] = useState({ buyerName: '', buyerEmail: '', recipientName: '', recipientContact: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    fetch(`${base}/gift-shop`).then((r) => r.json()).then((j: Shop) => { setShop(j); if (j.amounts?.length) setPick(j.amounts[Math.min(1, j.amounts.length - 1)].payCents); }).catch(() => setShop({ open: false, salonName: '' }));
  }, [base, slug]);

  // Back from a provider's own page (?o=order): ask our server once more.
  useEffect(() => {
    const o = q?.get('o');
    if (!o || !slug) return;
    fetch(`${base}/gift-shop/orders/${encodeURIComponent(o)}/online-confirm`, { method: 'POST' }).then((r) => r.json()).then((j) => { if (j?.ok && j.url) setDone(j.url); }).catch(() => undefined);
  }, [q, base, slug]);

  async function buy() {
    if (!pick) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`${base}/gift-shop/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ amountCents: pick, ...f }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.orderId) { setErr(vi ? 'Chưa tạo được đơn. Bạn vui lòng thử lại.' : String(j?.message ?? 'Could not start your order. Please try again.')); return; }
      const paid = await payOnline(`${base}/gift-shop/orders/${j.orderId}/online-checkout`, `${base}/gift-shop/orders/${j.orderId}/online-confirm`);
      if (!paid) { setErr(vi ? 'Thanh toán chưa hoàn tất, tiệm chưa thu tiền. Bạn có thể thử lại.' : 'The payment was not completed. Nothing was charged for the gift card — you can try again.'); return; }
      const c = await fetch(`${base}/gift-shop/orders/${j.orderId}/online-confirm`, { method: 'POST' }).then((x) => x.json()).catch(() => null);
      setDone(c?.url ?? '');
    } finally { setBusy(false); }
  }

  const cur = shop?.currency || 'USD';
  const money = (c: number) => formatPrice(c, cur); const vi = cur.toUpperCase() === 'VND'; const L = (v: string, e: string) => (vi ? v : e);
  const wrap: React.CSSProperties = { minHeight: '100vh', background: C.bg, color: C.ink, fontFamily: 'system-ui, -apple-system, sans-serif', paddingBlock: '32px 48px', paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' };
  const box: React.CSSProperties = { maxWidth: 520, margin: '0 auto', background: C.card, border: `1px solid ${C.line}`, borderRadius: 16, padding: '22px 20px' };
  const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, borderRadius: 10, border: `1px solid ${C.line}`, padding: '10px 12px', fontSize: 15, fontFamily: 'inherit', color: C.ink, background: '#fff' };
  const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: C.sub, margin: '12px 0 5px' };

  if (!shop) return <main style={wrap}><p style={{ textAlign: 'center', color: C.muted }}>…</p></main>;
  if (!shop.open) return <main style={wrap}><div style={box}><h1 style={{ fontSize: 22, margin: 0 }}>{shop.salonName || 'Gift cards'}</h1><p style={{ color: C.sub }}>Gift cards are not sold online here yet. Please ask the salon.</p></div></main>;

  if (done !== null) {
    return (
      <main style={wrap}>
        <div style={box}>
          <h1 style={{ fontSize: 22, margin: '0 0 6px' }}>{L('Cảm ơn bạn', 'Thank you! 🎁')}</h1>
          <p style={{ color: C.sub, lineHeight: 1.5 }}>{L(`Thẻ quà của ${shop.salonName} đã sẵn sàng. Bạn gửi link này cho người nhận: trong đó có thẻ, lời chúc và cách đặt lịch.`, `Your gift card from ${shop.salonName} is ready. Send this link to the person it is for — it shows the card, your message and how to book.`)}</p>
          {done && (
            <>
              <div style={{ ...input, minHeight: 0, wordBreak: 'break-all', background: '#fafaf9' }}>{done}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(done).catch(() => undefined); }} style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: `1px solid ${C.line}`, background: '#fff', fontWeight: 600, cursor: 'pointer' }}>Copy link</button>
                <a href={done} style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, background: C.ink, color: '#fff', fontWeight: 600, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{L('Mở thẻ quà', 'Open the gift')}</a>
              </div>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main style={wrap}>
      <div style={box}>
        <div style={{ fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase', color: C.muted, fontWeight: 600 }}>{L('Thẻ quà', 'Gift card')}</div>
        <h1 style={{ fontSize: 24, margin: '4px 0 6px' }}>{shop.salonName}</h1>
        {shop.message && <p style={{ margin: '0 0 6px', color: C.sub }}>{shop.message}</p>}
        {(shop.bonusPercent ?? 0) > 0 && <p style={{ margin: '0 0 6px', color: C.accent, fontWeight: 600 }}>{L(`Tặng thêm ${shop.bonusPercent}% trên mỗi thẻ, trong thời gian có hạn.`, `Bonus ${shop.bonusPercent}% on every card — limited time.`)}</p>}

        <div role="radiogroup" aria-label="Amount" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: 8, marginTop: 12 }}>
          {shop.amounts!.map((a) => {
            const on = pick === a.payCents;
            return (
              <button key={a.payCents} type="button" role="radio" aria-checked={on} onClick={() => setPick(a.payCents)}
                style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 12, cursor: 'pointer', border: `2px solid ${on ? C.ink : C.line}`, background: on ? '#fafaf9' : '#fff', fontFamily: 'inherit' }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: C.ink }}>{money(a.valueCents)}</div>
                <div style={{ fontSize: 13, color: C.sub }}>{a.valueCents > a.payCents ? L(`Bạn trả ${money(a.payCents)}`, `You pay ${money(a.payCents)}`) : L('Giá trị thẻ', 'Gift card value')}</div>
              </button>
            );
          })}
        </div>

        <label style={label}>{L('Tên của bạn', 'Your name')}</label>
        <input style={input} value={f.buyerName} onChange={(e) => setF({ ...f, buyerName: e.target.value })} autoComplete="name" />
        <label style={label}>{L('Email của bạn (để nhận biên nhận)', 'Your email (for the receipt)')}</label>
        <input style={input} type="email" value={f.buyerEmail} onChange={(e) => setF({ ...f, buyerEmail: e.target.value })} autoComplete="email" />
        <label style={label}>{L('Tặng cho ai? (không bắt buộc)', 'Who is it for? (optional)')}</label>
        <input style={input} value={f.recipientName} onChange={(e) => setF({ ...f, recipientName: e.target.value })} />
        <label style={label}>{L('Số điện thoại hoặc email người nhận (không bắt buộc, thẻ sẽ hiện trong tài khoản của họ tại tiệm)', 'Their phone or email (optional — the card shows in their account with the salon)')}</label>
        <input style={input} value={f.recipientContact} onChange={(e) => setF({ ...f, recipientContact: e.target.value })} />
        <label style={label}>{L('Lời chúc (không bắt buộc)', 'Your message (optional)')}</label>
        <textarea style={{ ...input, minHeight: 80, resize: 'vertical' }} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />

        {err && <p style={{ color: '#b91c1c', fontSize: 14, margin: '12px 0 0' }}>{err}</p>}
        <button type="button" disabled={busy || !pick} onClick={() => void buy()}
          style={{ width: '100%', minHeight: 50, marginTop: 16, borderRadius: 12, border: 0, background: C.ink, color: '#fff', fontSize: 16, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? L('Đang mở thanh toán…', 'Opening payment…') : `${L('Thanh toán', 'Pay')} ${pick ? money(pick) : ''}`}
        </button>
        <p style={{ fontSize: 12, color: C.muted, marginTop: 10, lineHeight: 1.5 }}>{L('Thanh toán qua cổng thanh toán của tiệm. Thẻ dùng được ngay khi thanh toán xong.', 'Paid securely through the salon’s card processor. The card is ready the moment the payment goes through.')}</p>
      </div>
    </main>
  );
}
