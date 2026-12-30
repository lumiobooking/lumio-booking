'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

/** rt744 — Super Admin: what fills the media host, and clearing what no salon uses. Look first, then delete. */
interface Sum { files: number; bytes: number }
interface Count { total: Sum; unused: Sum; video: Sum; image: Sum; other: Sum; waiting: Sum; shops: ({ name: string; tenantId: string; unused: Sum } & Sum)[]; stop: string | null }
interface View { state: 'idle' | 'counting' | 'cleaning' | 'done' | 'error'; step: string; count: Count | null; countedAt: number | null; cleaned: { files: number; bytes: number; failed: number } | null; error: string | null; auto: boolean }

export const sizeText = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`);
const num = (n: number) => n.toLocaleString('vi-VN');

export function StoreSweepCard({ token }: { token: string | null }) {
  const [v, setV] = useState<View | null>(null); const [err, setErr] = useState<string | null>(null); const [ask, setAsk] = useState(false); const [all, setAll] = useState(false);
  const running = v?.state === 'counting' || v?.state === 'cleaning';
  const load = useCallback(async () => { if (token) setV(await apiFetch<View>('/uploads/storage/sweep', { token }).catch(() => null)); }, [token]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!running) return undefined; const t = setInterval(() => void load(), 2500); return () => clearInterval(t); }, [running, load]);
  async function go(path: string, body?: unknown) {
    setErr(null); setAsk(false);
    try { setV(await apiFetch<View>(`/uploads/storage/sweep/${path}`, { method: 'POST', token, body })); } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa làm được, thử lại.'); }
  }
  const c = v?.count ?? null; const shops = c ? (all ? c.shops : c.shops.slice(0, 5)) : [];
  return (
    <section id="store-sweep" style={card}>
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>Dung lượng kho file</h2>
      <p style={{ fontSize: 13, color: 'var(--c94a3b8)', lineHeight: 1.6, margin: '0 0 12px' }}>
        Tìm file không còn bài viết, thư viện hay cài đặt nào dùng tới: phương án thiết kế không chọn, bản vẽ cũ, file gửi lên rồi bỏ. File mới dưới 7 ngày luôn được giữ.
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => void go('count')} disabled={!v || running} style={primary}>{v?.state === 'counting' ? 'Đang kiểm tra…' : 'Kiểm tra kho'}</button>
        {running && <span role="status" style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{v?.step}</span>}
      </div>
      {(err || v?.error) && <div style={{ ...box, background: 'rgba(239,68,68,0.12)', color: 'var(--cfca5a5)' }}>{err ?? v?.error}</div>}
      {v?.cleaned && !running && <div style={{ ...box, background: 'rgba(34,197,94,0.12)', color: 'var(--c4ade80)' }}>Đã dọn {num(v.cleaned.files)} file, trống thêm {sizeText(v.cleaned.bytes)}.{v.cleaned.failed ? ` Còn ${num(v.cleaned.failed)} file chưa xoá được, kiểm tra rồi dọn lại.` : ''}</div>}
      {c && !running && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {([['Đang chứa', c.total], ['Video', c.video], ['Ảnh', c.image], ['Không dùng nữa', c.unused]] as const).map(([k, s]) => (
              <div key={k} style={tile}><div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{k}</div><div style={{ fontSize: 20, fontWeight: 600, margin: '2px 0' }}>{sizeText(s.bytes)}</div><div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{num(s.files)} file</div></div>
            ))}
          </div>
          {c.stop ? <div style={{ ...box, background: 'rgba(239,68,68,0.12)', color: 'var(--cfca5a5)' }}>{c.stop}</div>
            : !c.unused.files ? <p style={{ fontSize: 14, margin: '12px 0 0' }}>Không có file thừa. Muốn thêm chỗ thì nâng dung lượng Hostinger.</p>
              : !ask ? <button onClick={() => setAsk(true)} style={{ ...primary, marginTop: 12 }}>Dọn {sizeText(c.unused.bytes)} không dùng nữa</button>
                : (
                  <div style={{ ...box, background: 'var(--c0f172a)', border: '1px solid var(--c475569)' }}>
                    <div style={{ marginBottom: 10 }}>Xoá hẳn {num(c.unused.files)} file ({sizeText(c.unused.bytes)}). Không lấy lại được từ kho.</div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button onClick={() => void go('clean')} style={{ ...primary, background: '#dc2626' }}>Xoá hẳn</button><button onClick={() => setAsk(false)} style={ghost}>Để lại</button></div>
                  </div>
                )}
          <div style={{ marginTop: 16 }}>
            {shops.map((s) => <div key={s.tenantId} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderTop: '1px solid var(--c334155)', fontSize: 14 }}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span><span style={{ whiteSpace: 'nowrap' }}>{sizeText(s.bytes)}{s.unused.bytes ? ` · thừa ${sizeText(s.unused.bytes)}` : ''}</span></div>)}
            {c.shops.length > 5 && <button onClick={() => setAll(!all)} style={{ ...ghost, marginTop: 8 }}>{all ? 'Thu gọn' : `Xem cả ${c.shops.length} tiệm`}</button>}
          </div>
        </div>
      )}
      {v && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 16, fontSize: 14, minHeight: 44, cursor: 'pointer' }}>
          <input type="checkbox" checked={v.auto} disabled={running} onChange={(e) => void go('auto', { on: e.target.checked })} style={{ width: 18, height: 18 }} />
          Tự dọn file không dùng nữa mỗi ngày
        </label>
      )}
    </section>
  );
}
const card: React.CSSProperties = { background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 14, padding: 20, marginBottom: 18 };
const primary: React.CSSProperties = { padding: '9px 16px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer', minHeight: 44 };
const ghost: React.CSSProperties = { padding: '7px 12px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer', minHeight: 44 };
const box: React.CSSProperties = { marginTop: 12, padding: '10px 12px', borderRadius: 8, fontSize: 14, lineHeight: 1.6 };
const tile: React.CSSProperties = { flex: '1 1 130px', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)' };
