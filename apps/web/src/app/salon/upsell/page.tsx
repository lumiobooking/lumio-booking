'use client';
/**
 * rt436 — Bán thêm khi đặt lịch. The owner sees what the booking page will
 * suggest after each service: pairs found in the salon's own bookings
 * (on/off one by one) and pairs set by hand, plus one switch for all of it.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { useLang } from '../../../lib/i18n';
import { ui } from '../../../lib/ui';

type Svc = { id: string; name: string; priceCents: number; durationMinutes: number };
type Rules = { enabled: boolean; manual: { from: string; to: string }[]; hidden: string[] };
type View = { rules: Rules; auto: { from: string; to: string; n: number; share: number; kind?: 'upgrade' | 'extra' }[]; services: Svc[] };

export default function UpsellPage() {
  return <SalonShell><Upsell /></SalonShell>;
}

function Upsell() {
  const { token } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const L = (v: string, e: string) => (vi ? v : e);
  const [view, setView] = useState<View | null>(null);
  const [rules, setRules] = useState<Rules>({ enabled: true, manual: [], hidden: [] });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try { const v = await apiFetch<View>('/upsell', { token }); setView(v); setRules(v.rules); setDirty(false); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : L('Không tải được', 'Could not load') }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const name = useMemo(() => new Map((view?.services ?? []).map((s) => [s.id, s.name])), [view]);
  const edit = (r: Rules) => { setRules(r); setDirty(true); setMsg(null); };

  async function save() {
    if (!token) return;
    setBusy(true); setMsg(null);
    try { const v = await apiFetch<View>('/upsell', { method: 'PATCH', token, body: rules }); setView(v); setRules(v.rules); setDirty(false); setMsg({ ok: true, text: L('Đã lưu. Trang đặt lịch dùng ngay.', 'Saved. The booking page uses it now.') }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : L('Không lưu được', 'Could not save') }); }
    finally { setBusy(false); }
  }

  const sel: CSSProperties = { minHeight: 40, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '0 8px', fontFamily: 'inherit', fontSize: 14, minWidth: 0, flex: '1 1 200px' };
  const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: '1px solid var(--c1f2937)', flexWrap: 'wrap' };
  const manualFrom = new Set(rules.manual.map((m) => m.from));

  return (
    <section style={{ maxWidth: 860, display: 'grid', gap: 14 }}>
      <div>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>{L('Bán thêm khi đặt lịch', 'Upsell at booking')}</h1>
        <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: 0 }}>
          {L('Khi khách chọn một dịch vụ, ngay bên dưới hiện một gợi ý cho chính dịch vụ đó: nâng cấp lên bản tốt hơn (VD: Manicure → Gel Manicure, massage 60 → 90 phút), hoặc món thêm làm trên dịch vụ đó (vẽ móng, paraffin, đá nóng, mặt nạ). Không bao giờ gợi ý sang một dịch vụ khác. Mỗi lần đặt chỉ gợi ý một lần.',
            'When a client picks a service, one suggestion for that same service shows right under it: the better version of it (e.g. Manicure → Gel Manicure, 60 → 90 min massage), or an extra done on it (nail art, paraffin, hot stones, a mask). Never a different service. Once per booking.')}
        </p>
      </div>

      {!view && !msg && <p style={{ color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</p>}
      {view && (
        <>
          <div style={{ ...ui.card, display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{L('Gợi ý bán thêm', 'Upsell suggestions')}</div>
              <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{rules.enabled ? L('Đang bật trên trang đặt lịch', 'On for the booking page') : L('Đang tắt: trang đặt lịch không gợi ý gì', 'Off: the booking page suggests nothing')}</div>
            </div>
            <button type="button" role="switch" aria-checked={rules.enabled} onClick={() => edit({ ...rules, enabled: !rules.enabled })}
              style={{ ...ui.primaryBtn, background: rules.enabled ? 'var(--ink-good, #16a34a)' : 'var(--c334155)', color: '#fff' }}>
              {rules.enabled ? L('Đang bật', 'On') : L('Đang tắt', 'Off')}
            </button>
          </div>

          <div style={{ ...ui.card }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{L('Gợi ý tự chọn', 'Your own suggestions')}</div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginBottom: 8 }}>{L('Chọn dịch vụ khách đặt, và dịch vụ muốn gợi ý thêm. Gợi ý tự chọn được ưu tiên hơn gợi ý máy tìm.', 'Pick the service booked and the one to suggest. Yours come before the ones found in bookings.')}</div>
            {rules.manual.map((m, i) => (
              <div key={m.from} style={row}>
                <span style={{ flex: '1 1 260px', fontSize: 14 }}>{L('Khách đặt', 'Books')} <b>{name.get(m.from) ?? '—'}</b> → {L('gợi ý', 'suggest')} <b>{name.get(m.to) ?? '—'}</b></span>
                <button type="button" onClick={() => edit({ ...rules, manual: rules.manual.filter((_, k) => k !== i) })} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--c334155)', color: 'var(--ce2e8f0)' }}>{L('Xoá', 'Remove')}</button>
              </div>
            ))}
            <div style={{ ...row, borderTop: rules.manual.length ? row.borderTop : 0 }}>
              <select value={from} onChange={(e) => setFrom(e.target.value)} style={sel} aria-label={L('Dịch vụ khách đặt', 'Service booked')}>
                <option value="">{L('Khách đặt dịch vụ…', 'When a client books…')}</option>
                {view.services.filter((s) => !manualFrom.has(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={to} onChange={(e) => setTo(e.target.value)} style={sel} aria-label={L('Dịch vụ gợi ý', 'Suggest')}>
                <option value="">{L('…thì gợi ý thêm', '…suggest')}</option>
                {view.services.filter((s) => s.id !== from).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button type="button" disabled={!from || !to} onClick={() => { edit({ ...rules, manual: [...rules.manual, { from, to }] }); setFrom(''); setTo(''); }}
                style={{ ...ui.primaryBtn, opacity: !from || !to ? 0.5 : 1 }}>{L('Thêm gợi ý', 'Add')}</button>
            </div>
          </div>

          <div style={{ ...ui.card }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{L('Máy tự ghép từ menu của tiệm', 'Matched from your menu')}</div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginBottom: 8 }}>
              {L('Nâng cấp: cùng loại dịch vụ, giá cao hơn kế tiếp. Món thêm: các món làm trên dịch vụ đó; món khách hay lấy cùng nhất (đặt online và tính tiền tại quầy, 6 tháng) đứng trước. Tự cập nhật, tắt được từng dịch vụ.', 'Upgrade: the same kind of service, the next price up. Extras: the ones done on that service; the ones clients take most (online and at the till, 6 months) first. Updates by itself; turn any service off.')}
            </div>
            {view.auto.length === 0 ? (
              <div style={{ fontSize: 14, color: 'var(--c94a3b8)', padding: '8px 0' }}>{L('Menu chưa có bản nâng cấp hay món thêm nào ghép được (VD: Gel Manicure cạnh Manicure, Nail Art, Paraffin). Thêm vào menu, hoặc dùng "Gợi ý tự chọn" ở trên.', 'Your menu has no upgrade or extra to match yet (e.g. Gel Manicure next to Manicure, Nail Art, Paraffin). Add them, or use "Your own suggestions" above.')}</div>
            ) : view.auto.map((a) => {
              const off = rules.hidden.includes(a.from);
              const overridden = manualFrom.has(a.from);
              return (
                <div key={`${a.kind ?? 'extra'}-${a.from}`} style={{ ...row, opacity: off || overridden ? 0.55 : 1 }}>
                  <span style={{ flex: '1 1 260px', fontSize: 14 }}>
                    <b>{name.get(a.from)}</b> → {a.kind === 'upgrade' ? L('nâng cấp lên', 'upgrade to') : L('thêm', 'add')} <b>{name.get(a.to)}</b>
                    <span style={{ color: 'var(--c94a3b8)' }}> · {a.n > 0 ? `${a.n} ${L('lần', 'times')}, ${Math.round(a.share * 100)}%` : a.kind === 'upgrade' ? L('cùng loại, giá kế tiếp', 'same kind, next price') : L('theo menu', 'from the menu')}</span>
                    {overridden && <span style={{ color: 'var(--c94a3b8)' }}> · {L('đang dùng gợi ý tự chọn', 'your own suggestion is used')}</span>}
                  </span>
                  <button type="button" role="switch" aria-checked={!off} onClick={() => edit({ ...rules, hidden: off ? rules.hidden.filter((h) => h !== a.from) : [...rules.hidden, a.from] })}
                    style={{ ...ui.primaryBtn, background: off ? 'var(--c334155)' : 'var(--ink-good, #16a34a)', color: '#fff' }}>{off ? L('Đang tắt', 'Off') : L('Đang bật', 'On')}</button>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" onClick={() => void save()} disabled={busy || !dirty} style={{ ...ui.primaryBtn, opacity: busy || !dirty ? 0.6 : 1 }}>{busy ? L('Đang lưu…', 'Saving…') : L('Lưu', 'Save')}</button>
            {dirty && <span style={{ fontSize: 13, color: 'var(--ink-warn)' }}>{L('Chưa lưu', 'Not saved yet')}</span>}
          </div>
        </>
      )}
      {msg && <div style={{ fontSize: 14, color: msg.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{msg.text}</div>}
    </section>
  );
}
