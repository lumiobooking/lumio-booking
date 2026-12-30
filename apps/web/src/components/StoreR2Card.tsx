'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { sizeText } from './StoreSweepCard';

/** rt744 — Super Admin: the media store on Cloudflare R2, in the order a person does it: set up, switch, move the old files, point the old address over. */
interface Job { running: boolean; step: string; total: number; done: number; bytes: number; bytesDone: number; failed: number; left: number; error: string | null }
interface View { account: string; hasKeys: boolean; bucket: string; domain: string; ready: boolean; on: boolean; move: 'off' | 'on' | 'done'; oldMoved: boolean; oldName: string; job: Job; weight: { bytes: number; files: number; at: number } | null; usd: number | null; budget: number; over: boolean }
type Said = { ok: boolean; text: string } | null;
const usdText = (n: number) => `${n.toFixed(2).replace('.', ',')} USD`;

export function StoreR2Card({ token }: { token: string | null }) {
  const [v, setV] = useState<View | null>(null); const [busy, setBusy] = useState(false); const [said, setSaid] = useState<Said>(null); const [open, setOpen] = useState(false); const [cap, setCap] = useState('');
  const [f, setF] = useState({ account: '', accessKey: '', secret: '', bucket: '', domain: '' });
  const load = useCallback(async () => { if (token) setV(await apiFetch<View>('/uploads/storage/r2', { token }).catch(() => null)); }, [token]);
  useEffect(() => { void load(); }, [load]);
  const moving = !!v?.job.running || v?.move === 'on';
  useEffect(() => { if (!moving) return undefined; const t = setInterval(() => void load(), 4000); return () => clearInterval(t); }, [moving, load]);
  async function go<T extends { view?: View; ok?: boolean; message?: string } | View>(path: string, body?: unknown): Promise<T | null> {
    setBusy(true); setSaid(null);
    try {
      const r = await apiFetch<T>(`/uploads/storage/r2/${path}`, { method: 'POST', token, body }); const w = r as { view?: View; ok?: boolean; message?: string };
      setV(w.view ?? (r as View)); if (w.message) setSaid({ ok: !!w.ok, text: w.message }); return r;
    } catch (e) { setSaid({ ok: false, text: e instanceof Error ? e.message : 'Chưa làm được, thử lại.' }); return null; } finally { setBusy(false); }
  }
  async function setup() { const r = await go<{ ok: boolean; message: string; view: View }>('setup', f); if (r?.ok) { setF({ account: '', accessKey: '', secret: '', bucket: '', domain: '' }); setOpen(false); } }
  if (!v) return null;
  const form = !v.on || open; const j = v.job; const pct = j.bytes ? Math.round((j.bytesDone / j.bytes) * 100) : 0;
  const box = (k: keyof typeof f, label: string, hint: string, secret = false, locked = false) => (
    <label key={k} style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{label}
      <input style={inp} type={secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} disabled={locked} value={f[k]} placeholder={hint} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  return (
    <section id="store-r2" style={card}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <h2 style={{ fontSize: 18, margin: 0 }}>Kho ảnh và video (Cloudflare R2)</h2>
        <span style={{ fontSize: 13, color: v.on ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{v.on ? 'Đang chạy' : 'Chưa bật'}</span>
      </div>
      {!v.on && <p style={note}>Thay Hostinger làm nơi chứa ảnh và video của mọi tiệm. Trả theo dung lượng dùng, 10 GB đầu miễn phí.</p>}

      {form && (
        <>
          {!v.on && (
            <ol style={{ margin: '0 0 14px', paddingLeft: 20, fontSize: 14, lineHeight: 1.8 }}>
              <li>Mở <a href="https://dash.cloudflare.com/?to=/:account/r2/overview" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ca5b4fc)' }}>Cloudflare, mục R2</a>, đúng tài khoản đang giữ tên miền. Bật R2, tạo kho (bucket) tên <b>lumio-media</b>.</li>
              <li>Vào kho đó, Settings, Custom Domains, Add: <b>files.lumiobooking.com</b>. Đợi hiện Active.</li>
              <li>Về trang R2, Account Details, Manage API Tokens, tạo khoá quyền <b>Object Read &amp; Write</b>, chỉ cho kho lumio-media.</li>
              <li>Dán các thông tin vào đây, bấm nút bật.</li>
              <li>Cho trang dựng video đọc file: chọn tên miền trong Cloudflare, Rules, tạo Response Header Transform Rule. Điều kiện Hostname bằng <b>files.lumiobooking.com</b>{v.oldName ? <> hoặc <b>{v.oldName}</b></> : null}, đặt header <b>Access-Control-Allow-Origin</b> bằng <b>*</b>.</li>
            </ol>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
            {box('account', 'Account ID', v.account || 'dán Account ID hoặc địa chỉ S3 API', false, v.on)}
            {box('bucket', 'Tên kho (bucket)', v.bucket || 'lumio-media', false, v.on)}
            {box('domain', 'Tên miền của kho', v.domain || 'files.lumiobooking.com', false, v.on)}
            {box('accessKey', 'Access Key ID', v.hasKeys ? 'đã lưu, để trống là giữ nguyên' : '', true)}
            {box('secret', 'Secret Access Key', v.hasKeys ? 'đã lưu, để trống là giữ nguyên' : '', true)}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <button onClick={() => void setup()} disabled={busy} style={primary}>{busy ? 'Đang thử…' : v.on ? 'Lưu khoá mới' : 'Thử và bật kho mới'}</button>
            {v.on && <button onClick={() => setOpen(false)} style={ghost}>Đóng</button>}
          </div>
        </>
      )}
      {said && <div role="status" style={{ ...say, background: said.ok ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)', color: said.ok ? 'var(--c4ade80)' : 'var(--cfca5a5)' }}>{said.text}</div>}

      {v.on && (
        <>
          <p style={{ fontSize: 14, margin: '8px 0 0' }}>{v.weight && v.usd !== null ? <>Đang chứa <b>{sizeText(v.weight.bytes)}</b>, khoảng <b>{usdText(v.usd)}</b> một tháng.</> : 'Dung lượng và chi phí sẽ hiện trong khoảng 10 phút.'}</p>
          {v.over && <div style={{ ...say, background: 'rgba(239,68,68,0.12)', color: 'var(--cfca5a5)' }}>Đã vượt mức {usdText(v.budget)} một tháng anh đặt. Dọn file không dùng nữa hoặc nâng mức này.</div>}

          <div style={row}>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <b style={{ fontWeight: 600 }}>Chuyển file cũ từ Hostinger</b>
              <div style={small}>{v.move === 'done' ? 'Đã chuyển đủ file đang dùng.' : moving ? (j.total ? `${j.done}/${j.total} file, ${sizeText(j.bytesDone)}/${sizeText(j.bytes)} (${pct}%)${j.failed ? `, ${j.failed} file sẽ thử lại` : ''}` : j.step || 'Đang chờ lượt tiếp theo, tối đa 10 phút.') : 'Chỉ chép sang, không xoá gì ở Hostinger. Tắt máy vẫn chạy tiếp.'}</div>
              {j.error && moving && <div style={{ ...small, color: 'var(--cfca5a5)' }}>{j.error}</div>}
            </div>
            {v.move !== 'done' && <button onClick={() => void go('move', { on: v.move !== 'on' })} disabled={busy} style={v.move === 'on' ? ghost : primary}>{v.move === 'on' ? 'Tạm dừng' : 'Bắt đầu chuyển'}</button>}
          </div>
          {v.move === 'done' && (
            <div style={row}>
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <b style={{ fontWeight: 600 }}>Trỏ địa chỉ cũ sang kho mới</b>
                <div style={small}>{v.oldMoved ? `${v.oldName} đã chạy trên kho mới.` : <>Trong Cloudflare: DNS, xoá bản ghi của <b>{v.oldName}</b>. Rồi vào kho lumio-media, Settings, Custom Domains, Add <b>{v.oldName}</b>. Đợi Active, bấm kiểm tra. Trong vài phút này ảnh cũ có thể chưa mở được, nên làm lúc vắng bài đăng.</>}</div>
              </div>
              {!v.oldMoved && <button onClick={() => void go('confirm-old')} disabled={busy} style={primary}>Kiểm tra địa chỉ cũ</button>}
            </div>
          )}
          <div style={row}>
            <label style={{ flex: '1 1 200px', fontSize: 14 }}>Báo khi vượt (USD một tháng)<input style={{ ...inp, maxWidth: 140 }} inputMode="decimal" value={cap} placeholder={String(v.budget)} onChange={(e) => setCap(e.target.value)} /></label>
            <button onClick={() => { void go('budget', { usd: Number(cap.replace(',', '.')) }).then((r) => { if (r) setCap(''); }); }} disabled={busy || !cap} style={ghost}>Lưu mức này</button>
            {!open && <button onClick={() => setOpen(true)} style={ghost}>Thay khoá</button>}
          </div>
        </>
      )}
    </section>
  );
}

/** One line on the Super Admin home when the store needs a person: it refuses files, or costs more than was set. */
export function StoreAlert({ token }: { token: string | null }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!token) return;
    void Promise.all([apiFetch<{ storage?: { ok: boolean; fault: string | null } }>('/health', { token }).catch(() => null), apiFetch<View>('/uploads/storage/r2', { token }).catch(() => null)]).then(([h, r]) => {
      setText(h?.storage && !h.storage.ok ? (h.storage.fault === 'FULL' ? 'Kho ảnh và video đã hết chỗ. Các tiệm chưa tải file lên được.' : 'Kho ảnh và video đang không nhận file.') : r?.over ? `Kho ảnh và video vượt mức chi ${usdText(r.budget)} một tháng.` : '');
    });
  }, [token]);
  if (!text) return null;
  return <a href="/super-admin/billing#store-r2" role="alert" style={{ ...say, display: 'block', margin: '0 0 16px', background: 'rgba(239,68,68,0.12)', color: 'var(--cfca5a5)', textDecoration: 'none' }}>{text} <span style={{ textDecoration: 'underline' }}>Mở để xử lý</span></a>;
}

const card: React.CSSProperties = { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 14, padding: 20, marginBottom: 18 };
const inp: React.CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, padding: '9px 11px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14, minHeight: 44 };
const primary: React.CSSProperties = { padding: '9px 16px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer', minHeight: 44 };
const ghost: React.CSSProperties = { padding: '7px 12px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer', minHeight: 44 };
const note: React.CSSProperties = { fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.6, margin: '0 0 12px' };
const small: React.CSSProperties = { fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.6, marginTop: 2 };
const say: React.CSSProperties = { marginTop: 12, padding: '10px 12px', borderRadius: 8, fontSize: 14, lineHeight: 1.6 };
const row: React.CSSProperties = { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '14px 0 0', marginTop: 14, borderTop: '1px solid var(--c334155)' };
