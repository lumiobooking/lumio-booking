'use client';
/**
 * rt407 — "khách nhấn vào là ra booking luôn", and never the wrong link.
 *
 * Two things on one card:
 *   1. WHICH booking link may go out for this salon: its Lumio page, its own
 *      link (another booking system), or none — many marketing clients do not
 *      book through Lumio. Everything that prints or points at a booking link
 *      reads this one choice.
 *   2. Whether the Facebook Page button and the Instagram profile link lead
 *      there, with the steps to set them (Meta gives no API to set them, and
 *      none to put a link sticker on a Story).
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Card, btn, useVi } from './OfficeKit';

type State = 'ok' | 'other' | 'none' | 'unknown';
interface Check { state: State; found: string | null; note: string }
interface Steps { title: string; steps: string[] }
interface Link { mode: 'auto' | 'lumio' | 'own' | 'off'; source: 'lumio' | 'own' | 'off'; url: string | null; lumioUrl: string | null; canBookOnLumio: boolean }
interface View {
  link: Link; bookingUrl: string | null; verdict: { ok: boolean; text: string };
  rows: { pageName: string; instagram: string | null; page: Check; instagramLink: Check }[];
  howTo: { facebook: Steps; instagramLink: Steps; instagramButton: Steps } | null;
}
const MARK: Record<State, [string, string]> = { ok: ['✓', 'var(--ink-good)'], other: ['!', 'var(--ink-warn)'], none: ['✗', 'var(--ink-bad)'], unknown: ['?', 'var(--c94a3b8)'] };
const inp = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14 } as const;

export function BookButtonsCard({ token }: { token: string | null }) {
  const { L } = useVi();
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Link['mode']>('auto');
  const [own, setOwn] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const r = await apiFetch<View>('/autopilot/book-buttons', { token, quiet: true } as never);
      setV(r); setErr(null); setMode(r.link.mode); if (r.link.source === 'own' && r.link.url) setOwn(r.link.url);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const save = async (next: Link['mode']) => {
    if (!token) return;
    setBusy(true); setErr(null);
    try { await apiFetch('/autopilot/booking-link', { token, method: 'PATCH', body: { mode: next, url: next === 'own' ? own : '' } }); setMode(next); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); setBusy(false); }
  };
  const copy = async () => {
    if (!v?.bookingUrl) return;
    try { await navigator.clipboard.writeText(v.bookingUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the link is selectable below */ }
  };

  const choice = (m: Link['mode'], vi: string, en: string, sub: string) => (
    <label key={m} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, border: `1px solid ${mode === m ? 'var(--ink-link)' : 'var(--line)'}`, cursor: 'pointer' }}>
      <input type="radio" name="booking-link-mode" checked={mode === m} disabled={busy} onChange={() => { if (m === 'own') setMode('own'); else void save(m); }} style={{ marginTop: 3 }} />
      <span style={{ minWidth: 0 }}><span style={{ color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600 }}>{L(vi, en)}</span><br /><span style={{ fontSize: 13, color: 'var(--c94a3b8)', wordBreak: 'break-word' }}>{sub}</span></span>
    </label>
  );
  const row = (label: string, c: Check) => {
    const [mark, color] = MARK[c.state];
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr)', gap: 8, alignItems: 'start', fontSize: 14 }}>
        <span aria-hidden style={{ color, fontWeight: 700 }}>{mark}</span>
        <span style={{ color: 'var(--ce2e8f0)', minWidth: 0, wordBreak: 'break-word' }}><b>{label}:</b> {c.note}</span>
      </div>
    );
  };
  const steps = (s: Steps) => (
    <details key={s.title}>
      <summary style={{ cursor: 'pointer', fontSize: 14, color: 'var(--ink-link)' }}>{s.title}</summary>
      <ol style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 13, color: 'var(--ce2e8f0)', display: 'grid', gap: 3, wordBreak: 'break-word' }}>{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>
    </details>
  );

  return (
    <Card>
      <h2 style={{ margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Link đặt lịch của tiệm', 'The salon’s booking link')}</h2>
      {!v && !err && <p style={{ margin: 0, fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Đang kiểm tra…', 'Checking…')}</p>}
      {err && <p role="alert" style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-bad)' }}>{err}</p>}
      {v && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Lumio gắn link nào khi làm bài đăng, nút Google và quảng cáo cho tiệm này?', 'Which link does Lumio use for this salon’s posts, Google buttons and ads?')}</div>
            {choice('auto', 'Tự động', 'Automatic', v.link.canBookOnLumio
              ? L(`Tiệm đang nhận đặt lịch trên Lumio, nên dùng ${v.link.lumioUrl ?? ''}`, `The salon takes bookings on Lumio, so ${v.link.lumioUrl ?? ''} is used`)
              : L('Tiệm chưa có dịch vụ nào đặt được trên Lumio, nên KHÔNG gắn link đặt lịch.', 'Nothing can be booked on Lumio yet, so NO booking link is used.'))}
            {choice('lumio', 'Trang đặt lịch Lumio', 'Lumio booking page', v.link.lumioUrl ?? '')}
            {choice('own', 'Link đặt lịch riêng của tiệm', 'The salon’s own booking link', L('Tiệm dùng hệ thống đặt lịch khác: dán link của tiệm.', 'The salon uses another booking system: paste its link.'))}
            {mode === 'own' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input style={{ ...inp, flex: '1 1 240px' }} value={own} onChange={(e) => setOwn(e.target.value)} placeholder="https://…" inputMode="url" aria-label={L('Link đặt lịch riêng', 'Own booking link')} />
                <button type="button" style={btn('primary')} disabled={busy || !own.trim()} onClick={() => void save('own')}>{L('Lưu link này', 'Save this link')}</button>
              </div>
            )}
            {choice('off', 'Không gắn link đặt lịch', 'No booking link', L('Tiệm chỉ làm marketing với Lumio, không đặt lịch online. Lumio không gắn link đặt lịch ở đâu cả.', 'Marketing only, no online booking. Lumio attaches no booking link anywhere.'))}
          </div>

          <p role="status" style={{ margin: 0, fontSize: 14, color: v.verdict.ok ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{v.verdict.text}</p>

          {v.bookingUrl && (
            <>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ fontSize: 13, color: 'var(--ce2e8f0)', wordBreak: 'break-all', userSelect: 'all' }}>{v.bookingUrl}</code>
                <button type="button" style={btn()} onClick={() => void copy()}>{copied ? L('Đã chép', 'Copied') : L('Chép link', 'Copy link')}</button>
              </div>
              {v.rows.map((r) => (
                <div key={r.pageName + (r.instagram ?? '')} style={{ display: 'grid', gap: 6, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                  <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{r.pageName}{r.instagram ? ` · ${r.instagram}` : ''}</div>
                  {row(L('Nút trên Trang Facebook', 'Facebook Page button'), r.page)}
                  {row(L('Link hồ sơ Instagram', 'Instagram profile link'), r.instagramLink)}
                </div>
              ))}
              {v.howTo && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Cách gắn (làm một lần, trên điện thoại hoặc máy tính):', 'How to set them (once):')}</div>
                  {steps(v.howTo.facebook)}{steps(v.howTo.instagramLink)}{steps(v.howTo.instagramButton)}
                </div>
              )}
              <div><button type="button" style={btn()} disabled={busy} onClick={() => void load()}>{busy ? L('Đang kiểm tra…', 'Checking…') : L('Kiểm tra lại', 'Check again')}</button></div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--c94a3b8)' }}>{L('Nhãn link trên Story không đăng được qua hệ thống tự động (Meta không cho). Nút trên Trang và link hồ sơ là chỗ khách luôn bấm được.', 'A link sticker on a Story cannot be published automatically (Meta does not allow it). The Page button and the profile link are always tappable.')}</p>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
