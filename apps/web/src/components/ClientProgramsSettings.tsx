'use client';
/**
 * rt562: the team's editor for the "Chương trình kéo khách" table on the
 * client plan link. Lives inside "Gửi link cho khách xem", under the ads
 * proposal switch. OFF by default: the team edits the trade's suggested rows
 * first, then ticks the switch so the owner sees it. Lumio team only — the
 * server refuses everyone else (api content/client-programs.service).
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Row { id: string; name: string; offer: string; why: string; on: boolean }
interface Cfg { enabled: boolean; title: string; intro: string; rows: Row[]; trade: string; updatedAt: string | null; updatedBy: string | null }

const TRADE_VI: Record<string, string> = {
  NAIL: 'Nail', LASH: 'Mi / Chân mày', HAIR: 'Tóc', SPA: 'Spa', MASSAGE: 'Massage', DENTAL: 'Nha khoa',
  RESTAURANT: 'Nhà hàng', FAST_FOOD: 'Quán ăn', CAFE: 'Cà phê', REAL_ESTATE: 'Bất động sản', SERVICE: 'Dịch vụ khác',
};

const field: React.CSSProperties = { font: 'inherit', fontSize: 13, minHeight: 34, borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '6px 8px', width: '100%', boxSizing: 'border-box' };
const lab: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--c94a3b8)', minWidth: 0 };
const linkBtn: React.CSSProperties = { fontFamily: 'inherit', background: 'none', border: 'none', padding: 0, minHeight: 28, color: 'var(--ink-link)', fontSize: 12, fontWeight: 700, cursor: 'pointer' };

export function ClientProgramsSettings({ token, vi }: { token: string | null; vi: boolean }) {
  const T = (v: string, e: string) => (vi ? v : e);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [trade, setTrade] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ config: Cfg; trade: string; canEdit: boolean }>('/content/client-programs', { token, quiet: true })
      .then((r) => { setCfg(r.config); setTrade(r.trade); setCanEdit(r.canEdit); })
      .catch(() => setCanEdit(false));
  }, [token]);

  if (!canEdit || !cfg) return null;
  const set = (p: Partial<Cfg>) => { setCfg({ ...cfg, ...p }); setDirty(true); setMsg(null); };
  const setRow = (i: number, p: Partial<Row>) => set({ rows: cfg.rows.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= cfg.rows.length) return;
    const rows = [...cfg.rows]; [rows[i], rows[j]] = [rows[j], rows[i]]; set({ rows });
  };

  async function save(patch: Partial<Cfg> & { reset?: boolean } = {}) {
    if (!token || !cfg) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch<{ config: Cfg; trade: string }>('/content/client-programs', { method: 'PATCH', token, body: { ...cfg, ...patch } });
      setCfg(r.config); setTrade(r.trade); setDirty(false);
      setMsg({ ok: true, t: r.config.enabled ? T('Đã lưu. Khách mở link là thấy mục Chương trình kéo khách.', 'Saved. The client sees the programs on the link.') : T('Đã lưu. Mục này đang tắt, khách chưa thấy.', 'Saved. Still off — the client does not see it yet.') });
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : 'error' }); }
    finally { setBusy(false); }
  }

  const shown = cfg.rows.filter((r) => r.on).length;

  return (
    <div style={{ borderTop: '1px solid var(--c1f2937)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 36 }}>
        <input type="checkbox" checked={cfg.enabled} disabled={busy} onChange={(e) => void save({ enabled: e.target.checked })} style={{ width: 18, height: 18 }} />
        {T('Hiện mục Chương trình kéo khách trong link', 'Show the client programs on the link')}
      </label>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
        {T(`Mẫu theo ngành: ${TRADE_VI[trade] ?? trade}. ${cfg.enabled ? `Khách đang thấy ${shown} chương trình.` : 'Đang tắt — sửa xong rồi bật cho khách xem.'}`,
          `Trade set: ${trade}. ${cfg.enabled ? `The client sees ${shown} programs.` : 'Off — edit first, then switch it on.'}`)}
        {' '}
        <button type="button" style={linkBtn} onClick={() => setOpen((o) => !o)}>{open ? T('Thu gọn', 'Collapse') : T('Sửa nội dung', 'Edit')}</button>
      </div>

      {open && (
        <>
          <label style={lab}>{T('Tiêu đề', 'Title')}<input style={field} value={cfg.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
          <label style={lab}>{T('Lời dẫn', 'Intro')}<textarea style={{ ...field, minHeight: 56, resize: 'vertical' }} value={cfg.intro} maxLength={400} onChange={(e) => set({ intro: e.target.value })} /></label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {cfg.rows.map((r, i) => (
              <div key={r.id} style={{ border: '1px solid var(--c243044)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, opacity: r.on ? 1 : 0.55, background: 'var(--c111827)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={r.on} onChange={(e) => setRow(i, { on: e.target.checked })} aria-label={T('Hiện cho khách', 'Show to the client')} style={{ width: 16, height: 16, flexShrink: 0 }} />
                  <input style={{ ...field, fontWeight: 700 }} value={r.name} maxLength={80} placeholder={T('Tên chương trình', 'Program name')} onChange={(e) => setRow(i, { name: e.target.value })} />
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={T('Lên', 'Up')} style={{ ...linkBtn, fontSize: 14 }}>↑</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === cfg.rows.length - 1} aria-label={T('Xuống', 'Down')} style={{ ...linkBtn, fontSize: 14 }}>↓</button>
                  <button type="button" onClick={() => set({ rows: cfg.rows.filter((_, k) => k !== i) })} aria-label={T('Xoá', 'Delete')} style={{ ...linkBtn, color: 'var(--ink-bad, #f87171)', fontSize: 14 }}>✕</button>
                </div>
                <label style={lab}>{T('Ví dụ ưu đãi', 'Example offer')}<textarea style={{ ...field, minHeight: 44, resize: 'vertical' }} value={r.offer} maxLength={300} onChange={(e) => setRow(i, { offer: e.target.value })} /></label>
                <label style={lab}>{T('Vì sao có ích', 'Why it helps')}<input style={field} value={r.why} maxLength={200} onChange={(e) => setRow(i, { why: e.target.value })} /></label>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" style={linkBtn} disabled={cfg.rows.length >= 30} onClick={() => set({ rows: [...cfg.rows, { id: `n${Date.now()}`, name: '', offer: '', why: '', on: true }] })}>+ {T('Thêm chương trình', 'Add program')}</button>
            <button type="button" style={linkBtn} disabled={busy} onClick={() => { if (window.confirm(T('Thay toàn bộ bảng bằng mẫu theo ngành của tiệm?', "Replace the table with the trade's default set?"))) void save({ reset: true }); }}>{T('Khôi phục mẫu theo ngành', 'Reset to trade set')}</button>
            <span style={{ flex: 1 }} />
            <button type="button" disabled={busy || !dirty} onClick={() => void save()}
              style={{ fontFamily: 'inherit', minHeight: 36, padding: '0 16px', borderRadius: 8, border: 0, background: dirty ? '#4f46e5' : 'var(--c334155)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: dirty ? 'pointer' : 'default' }}>
              {busy ? T('Đang lưu…', 'Saving…') : T('Lưu', 'Save')}
            </button>
          </div>
        </>
      )}
      {msg && <div style={{ fontSize: 12, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad, #f87171)' }}>{msg.t}</div>}
    </div>
  );
}
