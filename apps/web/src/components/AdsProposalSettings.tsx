'use client';
/**
 * rt377: the team's switch for the ads proposal on the client plan link
 * (components/AdsProposal.tsx). Lives inside "Gửi link cho khách xem", for
 * the salon this tab is in. Lumio team only — the server refuses everyone else
 * (api content/ads-proposal.service saveForUser).
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Cfg {
  enabled: boolean; title: string; greetName: string; staffName: string; staffPhone: string;
  budget: number; min: number; max: number; ticket: number | null; payer: 'lumio' | 'salon';
  decision: { choice: 'approve' | 'callback'; budget: number; by: string; at: string } | null;
  economics: Partial<Record<EconKey, number>> | null;
}
type EconKey = 'laborPct' | 'suppliesPct' | 'cardPct' | 'offer' | 'returnPct' | 'everyWeeks' | 'feeMonthly';

const field: React.CSSProperties = { font: 'inherit', fontSize: 13, minHeight: 36, borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '0 8px', width: '100%', boxSizing: 'border-box' };
const lab: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--c94a3b8)', minWidth: 0 };

export function AdsProposalSettings({ token, vi }: { token: string | null; vi: boolean }) {
  const T = (v: string, e: string) => (vi ? v : e);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [own, setOwn] = useState<number | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ config: Cfg; ownTicket: number | null; canEdit: boolean }>('/content/ads-proposal', { token, quiet: true })
      .then((r) => { setCfg(r.config); setOwn(r.ownTicket); setCanEdit(r.canEdit); })
      .catch(() => setCanEdit(false));
  }, [token]);

  if (!canEdit || !cfg) return null;
  const set = (p: Partial<Cfg>) => { setCfg({ ...cfg, ...p }); setMsg(null); };

  async function save(patch: Partial<Cfg> & { clearDecision?: boolean } = {}) {
    if (!token || !cfg) return;
    setBusy(true); setMsg(null);
    const body = { ...cfg, ...patch };
    try {
      const r = await apiFetch<{ config: Cfg }>('/content/ads-proposal', { method: 'PATCH', token, body });
      setCfg(r.config);
      setMsg({ ok: true, t: r.config.enabled ? T('Đã lưu. Khách mở link là thấy mục quảng cáo.', 'Saved. The client sees the ads section on the link.') : T('Đã lưu. Mục quảng cáo đang tắt trên link.', 'Saved. The ads section is off on the link.') });
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : 'error' }); }
    finally { setBusy(false); }
  }

  const steps: number[] = [];
  for (let b = cfg.min; b <= cfg.max; b += 5) steps.push(b);
  const d = cfg.decision;

  return (
    <div style={{ borderTop: '1px solid var(--c1f2937)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 36 }}>
        <input type="checkbox" checked={cfg.enabled} disabled={busy} onChange={(e) => void save({ enabled: e.target.checked })} style={{ width: 18, height: 18 }} />
        {T('Hiện mục Đề xuất quảng cáo trong link', 'Show the ads proposal on the link')}
      </label>
      {d && (
        <div style={{ fontSize: 12, color: 'var(--ink-good)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{d.choice === 'approve' ? T(`Khách đã duyệt $${d.budget}/ngày`, `Approved $${d.budget}/day`) : T('Khách nhờ gọi lại', 'Asked for a call back')} · {d.by} · {new Date(d.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}</span>
          <button type="button" disabled={busy} onClick={() => void save({ clearDecision: true })} style={{ fontFamily: 'inherit', background: 'none', border: 'none', padding: 0, minHeight: 28, color: 'var(--ink-link)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{T('Hỏi lại khách', 'Ask again')}</button>
        </div>
      )}
      {cfg.enabled && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label style={lab}>{T('Tiêu đề', 'Title')}<input style={field} value={cfg.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
            <label style={lab}>{T('Gọi khách là', 'Greet as')}<input style={field} value={cfg.greetName} maxLength={40} placeholder={T('chị Hạnh', 'Ms. Hanh')} onChange={(e) => set({ greetName: e.target.value })} /></label>
            <label style={lab}>{T('Chuyên viên', 'Specialist')}<input style={field} value={cfg.staffName} maxLength={60} onChange={(e) => set({ staffName: e.target.value })} /></label>
            <label style={lab}>{T('Số điện thoại', 'Phone')}<input style={field} value={cfg.staffPhone} maxLength={30} onChange={(e) => set({ staffPhone: e.target.value })} /></label>
            <label style={lab}>{T('Mức đề nghị', 'Suggested')}
              <select style={field} value={cfg.budget} onChange={(e) => set({ budget: Number(e.target.value) })}>
                {steps.map((b) => <option key={b} value={b}>${b}/{T('ngày', 'day')}</option>)}
              </select>
            </label>
            <label style={lab}>{T('Tiền quảng cáo do', 'Ad spend paid by')}
              <select style={field} value={cfg.payer} onChange={(e) => set({ payer: e.target.value === 'salon' ? 'salon' : 'lumio' })}>
                <option value="lumio">{T('Lumio chạy, tiệm trả Lumio', 'Lumio runs it')}</option>
                <option value="salon">{T('Tài khoản đứng tên tiệm', "Salon's own account")}</option>
              </select>
            </label>
            <label style={{ ...lab, gridColumn: '1 / -1' }}>{T('Tiền một khách trả trung bình ($)', 'Average ticket ($)')}
              <input style={field} type="number" min={5} max={1000} step={5} value={cfg.ticket ?? ''} placeholder={own ? T(`Để trống = $${own} theo sổ hẹn`, `Blank = $${own} from bookings`) : T('Để trống = $55', 'Blank = $55')}
                onChange={(e) => set({ ticket: e.target.value === '' ? null : Number(e.target.value) })} />
            </label>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ccbd5e1)', marginTop: 4 }}>{T('Chi phí thật của tiệm (để trống = mức thường gặp)', "The business's real costs (blank = typical)")}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
            {([
              ['laborPct', T('Trả thợ / NV %', 'Staff %'), '50'],
              ['suppliesPct', T('Đồ dùng / NL %', 'Supplies %'), '8'],
              ['cardPct', T('Phí thẻ %', 'Card %'), '3'],
              ['offer', T('Ưu đãi lần đầu $', 'First-visit offer $'), '5'],
              ['returnPct', T('Quay lại lần 2 %', '2nd visit %'), '45'],
              ['everyWeeks', T('Mấy tuần ghé 1 lần', 'Every N weeks'), '4'],
              ['feeMonthly', T('Phí quản lý $/tháng', 'Mgmt fee $/mo'), '0'],
            ] as [EconKey, string, string][]).map(([k, label, ph]) => (
              <label key={k} style={lab}>{label}
                <input style={field} type="number" min={0} step={k === 'cardPct' ? 0.5 : 1} placeholder={ph} value={cfg.economics?.[k] ?? ''}
                  onChange={(e) => { const v = e.target.value; const next = { ...(cfg.economics ?? {}) }; if (v === '') delete next[k]; else next[k] = Number(v); set({ economics: Object.keys(next).length ? next : null }); }} />
              </label>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={() => void save()} style={{ fontFamily: 'inherit', minHeight: 40, borderRadius: 10, border: 'none', background: '#4f46e5', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            {busy ? T('Đang lưu…', 'Saving…') : T('Lưu mục quảng cáo', 'Save the ads section')}
          </button>
        </>
      )}
      {msg && <div role="status" style={{ fontSize: 12, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.t}</div>}
    </div>
  );
}
