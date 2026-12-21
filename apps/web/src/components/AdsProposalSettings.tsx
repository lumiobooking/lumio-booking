'use client';
/**
 * rt377: the team's switch for the ads proposal on the client plan link
 * (components/AdsProposal.tsx). Lives inside "Gửi link cho khách xem", for
 * the salon this tab is in. Lumio team only — the server refuses everyone else
 * (api content/ads-proposal.service saveForUser).
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { adsMoney, type AdsCurrency } from '../lib/ads-estimate';

interface Cfg {
  enabled: boolean; title: string; greetName: string; staffName: string; staffPhone: string;
  budget: number; min: number; max: number; ticket: number | null; payer: 'lumio' | 'salon';
  /** rt388: the trial the link offers, and the team's call on readiness */
  trialDays: number; trialDaily: number; stopCost: number; readiness: 'auto' | 'ready' | 'not_ready';
  /** rt389: what the team has done for the ads; only ticked items show on the link */
  prep: Partial<Record<PrepKey, boolean>>; radius: number | null; offerText: string;
  decision: { choice: 'approve' | 'callback'; budget: number; by: string; at: string; plan?: 'ongoing' | 'trial' | 'foundation' } | null;
  economics: Partial<Record<EconKey, number>> | null;
}
type PrepKey = 'tracking' | 'search' | 'targeting' | 'offer' | 'creatives' | 'bookingLink' | 'account' | 'answer';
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

  // rt548: a Vietnamese shop's money is in 1.000đ — written "150.000đ", typed "150"
  const cur = (cfg as Cfg & { currency?: AdsCurrency }).currency;
  const vnd = cur === 'VND';
  const m = (n: number) => adsMoney(n, cur);
  const unit = vnd ? T('nghìn đồng', '×1,000₫') : '$';
  const steps: number[] = [];
  for (let b = cfg.min; b <= cfg.max; b += vnd ? 50 : 5) steps.push(b);
  if (!steps.includes(cfg.trialDaily)) steps.push(cfg.trialDaily), steps.sort((a, b) => a - b);
  const d = cfg.decision;

  return (
    <div style={{ borderTop: '1px solid var(--c1f2937)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)', cursor: 'pointer', minHeight: 36 }}>
        <input type="checkbox" checked={cfg.enabled} disabled={busy} onChange={(e) => void save({ enabled: e.target.checked })} style={{ width: 18, height: 18 }} />
        {T('Hiện mục Đề xuất quảng cáo trong link', 'Show the ads proposal on the link')}
      </label>
      {d && (
        <div style={{ fontSize: 12, color: 'var(--ink-good)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{d.choice === 'approve' ? (d.plan === 'foundation' ? T('Khách đồng ý làm phần nền trước', 'Agreed to groundwork first') : T(`Khách đồng ý chạy đều ${m(d.budget)}/ngày`, `Agreed at ${m(d.budget)}/day`)) : T('Khách nhờ gọi lại', 'Asked for a call back')} · {d.by} · {new Date(d.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}</span>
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
            <label style={lab}>{T('Đề nghị chạy mỗi ngày', 'Suggested per day')}
              <select style={field} value={cfg.trialDaily} onChange={(e) => set({ trialDaily: Number(e.target.value) })}>
                {steps.map((b) => <option key={b} value={b}>{m(b)}/{T('ngày', 'day')} · ~{m(b * 30)}/{T('tháng', 'mo')}</option>)}
              </select>
            </label>
            <label style={lab}>{T(`Chỉnh lại khi 1 khách mới quá (${unit})`, `Adjust when a new customer costs over (${unit})`)}
              <input style={field} type="number" min={5} max={vnd ? 2000 : 500} step={5} value={cfg.stopCost} onChange={(e) => set({ stopCost: Number(e.target.value) || 40 })} />
            </label>
            <label style={lab}>{T('Tiệm sẵn sàng chạy?', 'Ready for ads?')}
              <select style={field} value={cfg.readiness} onChange={(e) => set({ readiness: e.target.value === 'ready' || e.target.value === 'not_ready' ? e.target.value : 'auto' })}>
                <option value="auto">{T('Máy tự xét theo số thật', 'Judged from real numbers')}</option>
                <option value="ready">{T('Đội Lumio: đã sẵn sàng', 'Team: ready')}</option>
                <option value="not_ready">{T('Đội Lumio: làm nền trước', 'Team: groundwork first')}</option>
              </select>
            </label>
            <label style={lab}>{T('Tiền quảng cáo do', 'Ad spend paid by')}
              <select style={field} value={cfg.payer} onChange={(e) => set({ payer: e.target.value === 'salon' ? 'salon' : 'lumio' })}>
                <option value="lumio">{T('Lumio chạy, tiệm trả Lumio', 'Lumio runs it')}</option>
                <option value="salon">{T('Tài khoản đứng tên tiệm', "Salon's own account")}</option>
              </select>
            </label>
            <label style={{ ...lab, gridColumn: '1 / -1' }}>{T(`Tiền một khách trả trung bình (${unit})`, `Average ticket (${unit})`)}
              <input style={field} type="number" min={5} max={vnd ? 5000 : 1000} step={5} value={cfg.ticket ?? ''} placeholder={own ? T(`Để trống = ${m(own)} theo sổ hẹn`, `Blank = ${m(own)} from bookings`) : T(`Để trống = ${m(55)}`, `Blank = ${m(55)}`)}
                onChange={(e) => set({ ticket: e.target.value === '' ? null : Number(e.target.value) })} />
            </label>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ccbd5e1)', marginTop: 4 }}>{T('Đã chuẩn bị cho quảng cáo (chỉ tick việc đã làm xong — khách thấy đúng những dòng được tick)', 'Done for the ads (tick only what is really done — the client sees exactly these)')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 6 }}>
            {([
              ['tracking', T('Đo lường cuộc gọi / đặt hẹn / chỉ đường', 'Tracking calls / bookings / directions')],
              ['search', T('Từ khoá Google đã chọn', 'Google keywords chosen')],
              ['targeting', T('Khu vực / bán kính đã đặt', 'Area / radius set')],
              ['offer', T('Ưu đãi khách mới', 'New-customer offer')],
              ['creatives', T('Hình, video quảng cáo xong', 'Ad photos / videos done')],
              ['bookingLink', T('Quảng cáo dẫn vào trang đặt hẹn', 'Ads link to booking page')],
              ['account', T('Tài khoản quảng cáo sẵn sàng', 'Ad accounts ready')],
              ['answer', T('Có người nghe máy, trả lời tin', 'Someone answers calls/messages')],
            ] as [PrepKey, string][]).map(([k, label]) => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ce2e8f0)', minHeight: 32, cursor: 'pointer' }}>
                <input type="checkbox" checked={cfg.prep?.[k] === true} onChange={(e) => set({ prep: { ...(cfg.prep ?? {}), [k]: e.target.checked } })} style={{ width: 16, height: 16 }} />
                {label}
              </label>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label style={lab}>{T('Bán kính (dặm ở US, km ở CA/AU)', 'Radius (miles US, km CA/AU)')}
              <input style={field} type="number" min={1} max={50} value={cfg.radius ?? ''} placeholder={T('Trống = lái xe dưới 15 phút', 'Blank = 15-min drive')} onChange={(e) => set({ radius: e.target.value === '' ? null : Number(e.target.value) })} />
            </label>
            <label style={lab}>{T('Ưu đãi khách mới', 'New-customer offer')}
              <input style={field} value={cfg.offerText ?? ''} maxLength={60} placeholder={vnd ? T('Tặng 1 bánh lần đầu ghé quán', 'A free cake on the first visit') : T('Giảm $5 lần đầu', '$5 off the first visit')} onChange={(e) => set({ offerText: e.target.value })} />
            </label>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ccbd5e1)', marginTop: 4 }}>{T('Chi phí thật của tiệm (để trống = mức thường gặp)', "The business's real costs (blank = typical)")}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
            {([
              ['laborPct', T('Trả thợ / NV %', 'Staff %'), vnd ? '20' : '50'],
              ['suppliesPct', T('Đồ dùng / NL %', 'Supplies %'), vnd ? '30' : '8'],
              ['cardPct', T('Phí thẻ %', 'Card %'), vnd ? '0' : '3'],
              ['offer', T(`Ưu đãi lần đầu (${unit})`, `First-visit offer (${unit})`), vnd ? '10' : '5'],
              ['returnPct', T('Quay lại lần 2 %', '2nd visit %'), '45'],
              ['everyWeeks', T('Mấy tuần ghé 1 lần', 'Every N weeks'), vnd ? '2' : '4'],
              ['feeMonthly', T(`Phí quản lý/tháng (${unit})`, `Mgmt fee/mo (${unit})`), '0'],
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
