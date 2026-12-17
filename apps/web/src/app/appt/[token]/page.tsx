'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { DesignPhotoCard } from '@/components/DesignPhotoCard';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

interface Summary {
  salon: string; slug: string; service: string; customer: string;
  date: string; time: string; status: string; confirmed: boolean; canAct: boolean;
  referral?: { link: string; message: string; referrerPoints: number; refereePoints: number } | null;
  /** Money paid on the visit, and the salon's refund rule (deposit-policy). */
  deposit?: { paidCents: number; currency: string; refundHours: number; refundable: boolean; deadline: string } | null;
}

const money = (cents: number, cur: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD' }).format(cents / 100); } catch { return `$${(cents / 100).toFixed(2)}`; } };

export default function ApptPage() {
  const params = useParams();
  const token = String(params?.token ?? '');
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'confirmed' | 'cancelled' | null>(null);

  const load = useCallback(() => {
    fetch(`${API_URL}/public/appt/${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setS)
      .catch(() => setErr('This link has expired or is invalid.'));
  }, [token]);
  useEffect(() => { if (token) load(); }, [token, load]);

  async function act(kind: 'confirm' | 'cancel') {
    if (kind === 'cancel') {
      const d = s?.deposit;
      const lines = ['Cancel this appointment? This cannot be undone.'];
      if (d) lines.push(d.refundable
        ? `Your ${money(d.paidCents, d.currency)} payment will be refunded to your card.`
        : `It is less than ${d.refundHours} hours before your appointment: your ${money(d.paidCents, d.currency)} deposit will NOT be refunded.`);
      if (!confirm(lines.join('\n\n'))) return;
    }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`${API_URL}/public/appt/${encodeURIComponent(token)}/${kind}`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || 'Something went wrong');
      setDone(kind === 'confirm' ? 'confirmed' : 'cancelled');
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(false); }
  }

  return (
    <div style={wrap}>
      <div style={card}>
        {err && !s ? (
          <p style={{ color: 'var(--c64748b)', textAlign: 'center' }}>{err}</p>
        ) : !s ? (
          <p style={{ color: 'var(--c94a3b8)', textAlign: 'center' }}>Loading…</p>
        ) : (
          <>
            <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, color: 'var(--c0f172a)' }}>{s.salon}</div>

            {done === 'confirmed' ? (
              <Banner emoji="✅" title="See you then!" text="Your appointment is confirmed. Thank you." />
            ) : done === 'cancelled' ? (
              <Banner emoji="🗓️" title="Appointment cancelled" text="Thanks for letting us know. Book again anytime." />
            ) : (
              <p style={{ color: 'var(--c64748b)', fontSize: 14, textAlign: 'center', margin: '6px 0 18px' }}>Hi {s.customer}, here are your appointment details:</p>
            )}

            <div style={{ background: 'var(--cf8fafc)', border: '1px solid var(--ce2e8f0)', borderRadius: 12, padding: 16, margin: '8px 0 18px' }}>
              <Row label="Service" value={s.service} />
              <Row label="Date" value={s.date} />
              <Row label="Time" value={s.time} />
              <Row label="Status" value={s.confirmed ? 'Confirmed' : s.status} />
              {s.deposit && <Row label="Paid" value={money(s.deposit.paidCents, s.deposit.currency)} />}
            </div>
            {s.deposit && !done && s.canAct && (
              <p style={{ fontSize: 12, lineHeight: 1.55, textAlign: 'center', margin: '-6px 0 16px', color: s.deposit.refundable ? '#166534' : '#9a3412' }}>
                {s.deposit.refundable
                  ? `Free cancellation until ${s.deposit.deadline} — your payment goes back to your card.`
                  : `Cancelling now: the deposit is not refunded (the salon asks for ${s.deposit.refundHours} hours' notice).`}
              </p>
            )}

            {!done && s.canAct && (
              <>
                <button onClick={() => act('confirm')} disabled={busy} style={{ ...btn, background: '#16a34a', color: '#fff' }}>
                  {busy ? 'Please wait…' : '✓ Confirm my appointment'}
                </button>
                <a href={`/book/${encodeURIComponent(s.slug)}`} style={{ ...btn, background: '#eef2ff', color: '#4338ca', textDecoration: 'none', display: 'block', textAlign: 'center' }}>
                  Reschedule (book a new time)
                </a>
                <button onClick={() => act('cancel')} disabled={busy} style={{ ...btn, background: '#fff', color: '#dc2626', border: '1px solid var(--cfca5a5)' }}>
                  Cancel appointment
                </button>
              </>
            )}
            {!done && !s.canAct && (
              <p style={{ color: 'var(--c94a3b8)', fontSize: 13, textAlign: 'center' }}>This appointment can no longer be changed online. Please call the salon.</p>
            )}
            {err && <p style={{ color: '#dc2626', fontSize: 13, textAlign: 'center', marginTop: 10 }}>{err}</p>}

            {/* rt469: forgot to send a design when booking? Same card as the booking page. */}
            {done !== 'cancelled' && <div style={{ marginTop: 14 }}><DesignPhotoCard token={token} accent="#4338ca" /></div>}

            {s.referral && <ReferCard r={s.referral} salon={s.salon} />}
          </>
        )}
        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 11, color: 'var(--ccbd5e1)' }}>Powered by Lumio Booking</div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 14 }}>
      <span style={{ color: 'var(--c64748b)' }}>{label}</span>
      <span style={{ color: 'var(--c0f172a)', fontWeight: 600, textAlign: 'right' }}>{value}</span>
    </div>
  );
}

function Banner({ emoji, title, text }: { emoji: string; title: string; text: string }) {
  return (
    <div style={{ textAlign: 'center', margin: '14px 0' }}>
      <div style={{ fontSize: 44 }}>{emoji}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--c0f172a)', marginTop: 4 }}>{title}</div>
      <div style={{ color: 'var(--c64748b)', fontSize: 14, marginTop: 2 }}>{text}</div>
    </div>
  );
}

/**
 * "Refer friends" card shown on the appointment page when the salon's referral
 * program is on. Gives the customer their OWN share link with one-tap Share
 * (native share sheet), Text (SMS), Email and Copy — so passing it to friends
 * is effortless. The link carries ?ref=<code> so new bookings are attributed
 * and both sides get rewarded on the friend's first completed visit.
 */
function ReferCard({ r, salon }: { r: NonNullable<Summary['referral']>; salon: string }) {
  const [copied, setCopied] = useState(false);
  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> })
    : null;
  const canShare = !!nav?.share;
  const text = `${r.message} Book with ${salon}: ${r.link}`;

  async function share() { try { await nav?.share?.({ title: salon, text: r.message, url: r.link }); } catch { /* cancelled */ } }
  async function copy() {
    try { await navigator.clipboard.writeText(r.link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  }

  const reward = [
    r.referrerPoints > 0 ? `you earn ${r.referrerPoints} points` : '',
    r.refereePoints > 0 ? `your friend gets ${r.refereePoints} to start` : '',
  ].filter(Boolean).join(' and ');

  return (
    <div style={referCard}>
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--c0f172a)' }}>🎁 Refer friends, get rewarded</div>
      <p style={{ color: 'var(--c475569)', fontSize: 13, lineHeight: 1.5, margin: '6px 0 12px' }}>
        {r.message}{reward && <> When they book their first visit, <strong>{reward}</strong>.</>}
      </p>
      <input readOnly value={r.link} onFocus={(e) => e.currentTarget.select()} style={referInput} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        {canShare && <button onClick={share} style={{ ...shareBtn, background: '#4f46e5', color: '#fff', flex: '1 1 100%' }}>Share with a friend</button>}
        <a href={`sms:?&body=${encodeURIComponent(text)}`} style={{ ...shareBtn, ...shareGhost }}>Text</a>
        <a href={`mailto:?subject=${encodeURIComponent(`A little treat from ${salon}`)}&body=${encodeURIComponent(text)}`} style={{ ...shareBtn, ...shareGhost }}>Email</a>
        <button onClick={copy} style={{ ...shareBtn, ...shareGhost, cursor: 'pointer' }}>{copied ? '✓ Copied' : 'Copy link'}</button>
      </div>
    </div>
  );
}

const wrap: React.CSSProperties = { minHeight: '100dvh', background: 'linear-gradient(160deg,#eef2ff,var(--cf8fafc) 55%)', display: 'grid', placeItems: 'center', padding: 16, fontFamily: 'var(--font-app), system-ui, -apple-system, Segoe UI, Roboto, sans-serif' };
const card: React.CSSProperties = { width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: '26px 22px', boxShadow: '0 12px 40px rgba(15,23,42,0.12)' };
const btn: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '13px', borderRadius: 12, border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', marginBottom: 10 };
const referCard: React.CSSProperties = { background: '#eef2ff', border: '1px solid var(--cc7d2fe)', borderRadius: 14, padding: 16, marginTop: 16 };
const referInput: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid var(--cc7d2fe)', background: '#fff', color: 'var(--c334155)', fontSize: 13 };
const shareBtn: React.CSSProperties = { flex: 1, minWidth: 84, boxSizing: 'border-box', textAlign: 'center', padding: '10px', borderRadius: 9, fontSize: 14, fontWeight: 600, textDecoration: 'none', border: 'none' };
const shareGhost: React.CSSProperties = { background: '#fff', color: '#4338ca', border: '1px solid var(--cc7d2fe)' };
