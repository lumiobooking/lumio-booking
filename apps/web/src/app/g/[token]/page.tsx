'use client';

/**
 * rt532 — THE GIFT PAGE. What someone opens when a friend bought them a gift
 * card: the salon's card, who it is from, what they wrote, the balance, and
 * one button to book. Opened by an unguessable token (never by the code), so
 * the link can be forwarded without handing over anything but this one card.
 * Customer-facing: English unless the salon trades in Vietnam.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '../../../lib/api';
import { formatPrice } from '../../../lib/money';
import { GiftCardFace, asGiftTheme } from '../../../components/GiftCardFace';

interface Gift {
  salon: string; slug: string; vi: boolean; theme: string;
  state: 'active' | 'used' | 'void' | 'expired';
  from: string | null; to: string | null; message: string | null;
  amountCents: number; balanceCents: number; currency: string; code: string | null; expiresAt: string | null;
}

export default function GiftPage() {
  const tok = String(useParams()?.token ?? '');
  const [g, setG] = useState<Gift | null>(null);
  const [err, setErr] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!tok) return;
    apiFetch<Gift>(`/public/gift/${encodeURIComponent(tok)}`).then(setG).catch(() => setErr(true));
  }, [tok]);

  const wrap = { minHeight: '100vh', background: '#f6f3ee', color: '#1c1917', display: 'flex', justifyContent: 'center', paddingBlock: '32px 48px', paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))', fontFamily: 'Georgia, "Times New Roman", serif' } as const;
  if (err) return <main style={wrap}><p style={{ marginTop: 80, fontFamily: 'system-ui, sans-serif' }}>This gift link is not valid any more. Please ask the salon for help.</p></main>;
  if (!g) return <main style={wrap}><p style={{ marginTop: 80, fontFamily: 'system-ui, sans-serif', color: '#78716c' }}>…</p></main>;

  const L = (v: string, e: string) => (g.vi ? v : e);
  const exp = g.expiresAt ? new Date(g.expiresAt).toLocaleDateString(g.vi ? 'vi-VN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : null;
  const stateLine = g.state === 'used' ? L('Thẻ này đã dùng hết.', 'This card has been fully used.')
    : g.state === 'void' ? L('Thẻ này không còn hiệu lực.', 'This card is no longer valid.')
    : g.state === 'expired' ? L('Thẻ này đã hết hạn.', 'This card has expired.') : null;

  async function copy() {
    if (!g?.code) return;
    try { await navigator.clipboard.writeText(g.code); setCopied(true); } catch { setCopied(false); }
  }

  return (
    <main style={wrap}>
      <div style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'stretch', textAlign: 'center' }}>
        <div style={{ fontSize: 13, letterSpacing: '.18em', textTransform: 'uppercase', color: '#78716c', fontFamily: 'system-ui, sans-serif' }}>
          {g.to ? L(`Dành cho ${g.to}`, `For ${g.to}`) : L('Một món quà cho bạn', 'A gift for you')}
        </div>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 400, lineHeight: 1.2 }}>
          {g.from ? L(`${g.from} tặng bạn một ngày ở ${g.salon}`, `${g.from} sent you a treat at ${g.salon}`) : L(`Một ngày ở ${g.salon}`, `A treat at ${g.salon}`)}
        </h1>
        <GiftCardFace theme={asGiftTheme(g.theme)} shop={g.salon} amount={formatPrice(g.state === 'active' ? g.balanceCents : g.amountCents, g.currency)}
          label={g.state === 'active' && g.balanceCents < g.amountCents ? L('Số dư', 'Balance') : L('Giá trị', 'Value')}
          code={g.code} vi={g.vi} dim={g.state !== 'active'} sub={g.to ? L(`Tặng ${g.to}`, `For ${g.to}`) : null} />
        {g.message && (
          <blockquote style={{ margin: 0, padding: '18px 20px', background: '#fffdf8', border: '1px solid #e7e0d4', borderRadius: 14, fontSize: 18, lineHeight: 1.55, fontStyle: 'italic', whiteSpace: 'pre-line' }}>
            “{g.message}”
            {g.from && <div style={{ fontStyle: 'normal', fontSize: 14, color: '#78716c', marginTop: 10, fontFamily: 'system-ui, sans-serif' }}>— {g.from}</div>}
          </blockquote>
        )}
        {stateLine ? (
          <p style={{ margin: 0, fontFamily: 'system-ui, sans-serif', color: '#78716c' }}>{stateLine}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontFamily: 'system-ui, sans-serif' }}>
            <a href={`/book/${g.slug}`} style={{ display: 'block', padding: '15px 18px', borderRadius: 12, background: '#1c1917', color: '#fff', textDecoration: 'none', fontWeight: 600, fontSize: 16 }}>
              {L('Đặt lịch', 'Book your visit')}
            </a>
            {g.code && (
              <button type="button" onClick={() => void copy()} style={{ padding: '12px 18px', borderRadius: 12, border: '1px solid #d6d3d1', background: 'transparent', color: 'inherit', fontSize: 15, cursor: 'pointer' }}>
                {copied ? L('Đã chép mã thẻ', 'Card code copied') : L(`Mã thẻ ${g.code} · chép`, `Card code ${g.code} · copy`)}
              </button>
            )}
            <p style={{ margin: 0, fontSize: 13, color: '#78716c', lineHeight: 1.5 }}>
              {L('Đưa mã thẻ khi thanh toán ở tiệm.', 'Show the card code when you pay at the salon.')}
              {exp ? ` ${L('Hạn dùng', 'Valid until')} ${exp}.` : ''}
              {' '}<a href={`/c/${g.slug}`} style={{ color: 'inherit' }}>{L('Xem trong tài khoản của bạn', 'Keep it in your account')}</a>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
