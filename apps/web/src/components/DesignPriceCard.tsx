'use client';

/**
 * rt469 — "ẢNH MẪU & PHÍ VẼ". The owner sets, once, what a design costs at each
 * level; the client sees the range before sending a photo, and the tech
 * charges inside it without asking again. API: /appointment-designs/settings.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/i18n';
import { ui } from '../lib/ui';

interface Level { key: string; name: string; example: string; minCents: number; maxCents: number; minutes: number }
interface S { enabled: boolean; showPrices: boolean; levels: Level[]; currency: string; /** rt471: only nail, lash and hair salons */ allowed?: boolean }
interface Draft { key: string; name: string; example: string; min: string; max: string; minutes: string }

const toDraft = (l: Level): Draft => ({ key: l.key, name: l.name, example: l.example, min: String(l.minCents / 100), max: String(l.maxCents / 100), minutes: String(l.minutes || '') });
const cents = (v: string) => Math.max(0, Math.round((parseFloat(v.replace(',', '.')) || 0) * 100));

export function DesignPriceCard() {
  const { token } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const [s, setS] = useState<S | null>(null);
  const [rows, setRows] = useState<Draft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiFetch<S>('/appointment-designs/settings', { token })
      .then((r) => { setS(r); setRows(r.levels.map(toDraft)); })
      .catch(() => setS(null));
  }, [token]);

  // rt471: massage, spa, restaurants… have no design to send — the card is not shown at all.
  if (!s || s.allowed === false) return null;
  const sym = (() => { try { return (0).toLocaleString(s.currency === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: s.currency || 'USD', maximumFractionDigits: 0 }).replace(/[\d\s.,]/g, '') || '$'; } catch { return '$'; } })();
  const fmt = (c: number) => { try { return new Intl.NumberFormat(s.currency === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: s.currency || 'USD', maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100); } catch { return `$${c / 100}`; } };
  const valid = rows.filter((r) => r.name.trim());
  const lo = valid.length ? Math.min(...valid.map((r) => cents(r.min))) : 0;
  const hi = valid.length ? Math.max(...valid.map((r) => Math.max(cents(r.min), cents(r.max)))) : 0;
  const set = (i: number, k: keyof Draft, v: string) => setRows((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  async function save() {
    if (!s || busy) return;
    setBusy(true); setMsg(null);
    try {
      const body = {
        enabled: s.enabled, showPrices: s.showPrices,
        levels: rows.filter((r) => r.name.trim()).map((r) => ({ key: r.key, name: r.name, example: r.example, minCents: cents(r.min), maxCents: cents(r.max), minutes: parseInt(r.minutes, 10) || 0 })),
      };
      const r = await apiFetch<S>('/appointment-designs/settings', { method: 'PATCH', token, body });
      setS(r); setRows(r.levels.map(toDraft)); setMsg(vi ? 'Đã lưu' : 'Saved');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Failed'); }
    finally { setBusy(false); }
  }

  const small: React.CSSProperties = { ...ui.input, padding: '8px 10px' };
  const ghost: React.CSSProperties = { border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--cf1f5f9)', borderRadius: 10, padding: '0 14px', minHeight: 40, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <div style={{ ...ui.card, marginTop: 16 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>{vi ? 'Ảnh mẫu & phí vẽ' : 'Design photos & design fee'}</h3>
      <p style={{ margin: '0 0 12px', color: 'var(--c94a3b8)', fontSize: 13, lineHeight: 1.55 }}>
        {vi ? 'Đặt lịch xong, khách có thể gửi ảnh mẫu (không bắt buộc). Khách thấy trước khoảng phí của từng mức, nên thợ tính trong khoảng đó là xong, không cần nhắn xác nhận lại.'
          : 'After booking, clients can send a design photo (optional). They see each level’s fee range first, so the tech charges inside it without confirming again.'}
      </p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer', marginBottom: 8 }}>
        <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
        {vi ? 'Cho khách gửi ảnh mẫu sau khi đặt' : 'Let clients send a design photo after booking'}
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer', marginBottom: 12, opacity: s.enabled ? 1 : 0.5 }}>
        <input type="checkbox" checked={s.showPrices} disabled={!s.enabled} onChange={(e) => setS({ ...s, showPrices: e.target.checked })} />
        {vi ? 'Cho khách thấy bảng phí vẽ theo mức' : 'Show clients the fee for each level'}
      </label>

      {s.enabled && s.showPrices && (
        <>
          <div style={{ display: 'grid', gap: 8 }}>
            {rows.map((r, i) => (
              <div key={r.key || i} style={{ border: '1px solid var(--c334155)', borderRadius: 12, padding: 10, display: 'grid', gap: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 8, alignItems: 'end' }}>
                  <label><span style={ui.label}>{vi ? 'Tên mức (khách thấy)' : 'Level (clients see it)'}</span>
                    <input style={small} value={r.name} maxLength={40} onChange={(e) => set(i, 'name', e.target.value)} placeholder="Simple" /></label>
                  <label><span style={ui.label}>{vi ? 'Ví dụ' : 'Example'}</span>
                    <input style={small} value={r.example} maxLength={80} onChange={(e) => set(i, 'example', e.target.value)} placeholder="French, ombre…" /></label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) 40px', gap: 8, alignItems: 'end' }}>
                  <label><span style={ui.label}>{vi ? `Từ (${sym})` : `From (${sym})`}</span>
                    <input style={small} inputMode="decimal" value={r.min} onChange={(e) => set(i, 'min', e.target.value)} /></label>
                  <label><span style={ui.label}>{vi ? `Đến (${sym})` : `To (${sym})`}</span>
                    <input style={small} inputMode="decimal" value={r.max} onChange={(e) => set(i, 'max', e.target.value)} /></label>
                  <label><span style={ui.label}>{vi ? '+ phút' : '+ min'}</span>
                    <input style={small} inputMode="numeric" value={r.minutes} onChange={(e) => set(i, 'minutes', e.target.value.replace(/\D/g, ''))} /></label>
                  <button type="button" aria-label={vi ? 'Xoá mức này' : 'Remove this level'} title={vi ? 'Xoá mức này' : 'Remove this level'} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}
                    style={{ ...ghost, padding: 0, minHeight: 38, color: 'var(--ink-bad)', fontSize: 18 }}>×</button>
                </div>
              </div>
            ))}
          </div>
          {rows.length < 5 && (
            <button type="button" onClick={() => setRows((x) => [...x, { key: '', name: '', example: '', min: '0', max: '0', minutes: '' }])}
              style={{ ...ghost, marginTop: 8 }}>{vi ? '+ Thêm mức' : '+ Add level'}</button>
          )}
          {valid.length > 0 && (
            <p style={{ fontSize: 13, color: 'var(--c94a3b8)', margin: '12px 0 0', lineHeight: 1.55 }}>
              {vi ? 'Khách sẽ thấy: ' : 'Clients see: '}<b style={{ color: 'var(--cf1f5f9)' }}>“💅 Design: +{lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`} by level”</b>
              {vi ? ' và một mức "Không chắc" để thợ tự chọn theo ảnh.' : ' plus a "Not sure" choice that lets the tech pick from the photo.'}
            </p>
          )}
        </>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}>
        <button style={ui.primaryBtn} onClick={save} disabled={busy}>{vi ? 'Lưu' : 'Save'}</button>
        {msg && <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{msg}</span>}
      </div>
    </div>
  );
}
