'use client';

/**
 * rt494 — the PIN screen in front of the client's plan link.
 * Four boxes for the default 0000 (the field takes up to 8 digits when the
 * team has set a longer one). Same paper look as the document behind it.
 */
import { useState } from 'react';
import { D, serif } from './office/doc-style';

export function PlanPinGate({ vi, onUnlock, langToggle }: {
  vi: boolean;
  onUnlock: (pin: string) => Promise<void>;
  langToggle?: React.ReactNode;
}) {
  const T = (v: string, e: string) => (vi ? v : e);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (pin.length < 4 || busy) return;
    setBusy(true); setErr(null);
    try { await onUnlock(pin); }
    catch (x) { setErr(x instanceof Error ? x.message : T('Mật khẩu chưa đúng.', 'Wrong password.')); setPin(''); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: D.soft, color: D.ink, display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px max(16px, env(safe-area-inset-left, 0px))', borderBottom: `2px solid ${D.ink}`, background: D.panel }}>
        <img src="/logo/lumio-mark.png" alt="" width={20} height={20} style={{ borderRadius: 3 }} />
        <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.02em' }}>Lumio Agency</span>
        <span style={{ marginLeft: 'auto', border: `1px solid ${D.line}`, borderRadius: 3 }}>{langToggle}</span>
      </header>
      <main style={{ flex: 1, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '12vh 16px 40px' }}>
        <form onSubmit={go} style={{ width: 'min(380px, 100%)', background: D.panel, border: `1px solid ${D.line}`, borderRadius: 3, padding: '28px 24px 24px' }}>
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: D.faint }}>
            {T('Đánh giá · Kế hoạch · Báo cáo', 'Assessment · Plan · Report')}
          </div>
          <h1 style={{ fontFamily: serif, fontSize: 26, fontWeight: 600, lineHeight: 1.25, margin: '8px 0 6px' }}>
            {T('Nhập mật khẩu để xem', 'Enter the password')}
          </h1>
          <p style={{ fontSize: 14, color: D.mute, lineHeight: 1.6, margin: '0 0 18px' }}>
            {T('Tài liệu này chỉ dành cho anh/chị chủ tiệm. Mật khẩu do đội Lumio gửi cùng đường link.', 'This document is for the salon owner. The Lumio team sends the password with the link.')}
          </p>
          <input
            value={pin}
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setErr(null); }}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            aria-label={T('Mật khẩu', 'Password')}
            placeholder="••••"
            type="password"
            style={{ width: '100%', boxSizing: 'border-box', fontFamily: serif, fontSize: 28, letterSpacing: '.5em', textAlign: 'center', minHeight: 56, border: `1px solid ${err ? D.bad : D.grey}`, borderRadius: 3, background: D.panel, color: D.ink, outline: 'none' }}
          />
          {err && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: D.bad }}>{err}</div>}
          <button type="submit" disabled={busy || pin.length < 4}
            style={{ marginTop: 16, width: '100%', minHeight: 46, border: 0, borderRadius: 3, background: D.ink, color: '#fff', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: pin.length < 4 ? 'default' : 'pointer', opacity: busy || pin.length < 4 ? 0.45 : 1 }}>
            {busy ? T('Đang mở…', 'Opening…') : T('Mở tài liệu', 'Open')}
          </button>
          <p style={{ fontSize: 12, color: D.faint, margin: '14px 0 0', lineHeight: 1.6 }}>
            {T('Quên mật khẩu? Nhắn đội Lumio phụ trách tiệm để được gửi lại.', 'Forgot it? Message your Lumio team to get it again.')}
          </p>
        </form>
      </main>
    </div>
  );
}
