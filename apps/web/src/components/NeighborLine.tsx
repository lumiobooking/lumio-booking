'use client';

/**
 * rt754 — "Khách khu vực" where the desk works: on the booking and at the till. Says whether this client is one and lets the
 * desk add or remove them. Shown only at a salon that runs it; the server reads this salon's rows alone.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface View { member: boolean; double: boolean; fixDays: number }
export function NeighborLine({ token, customerId, vi, onChanged, view: given }: { token: string | null; customerId: string | null | undefined; vi: boolean; onChanged?: () => void; view?: View }) {
  const L = (a: string, b: string) => (vi ? a : b);
  const [v, setV] = useState<{ id: string; x: View | null } | null>(given && customerId ? { id: customerId, x: given } : null); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    setSure(false); setErr(''); if (!token || !customerId || given) return; let live = true;
    apiFetch<{ neighbor: View | null }>(`/customers/${encodeURIComponent(customerId)}/neighbor`, { token, quiet: true }).then((r) => { if (live) setV({ id: customerId, x: r?.neighbor ?? null }); }).catch(() => undefined);
    return () => { live = false; };
  }, [token, customerId, given]);
  const x = v && v.id === customerId ? v.x : null; if (!x || !customerId) return null;
  const set = async (member: boolean) => {
    setBusy(true); setErr('');
    try { const r = await apiFetch<{ neighbor: View | null }>(`/customers/${encodeURIComponent(customerId)}/neighbor`, { method: 'POST', token, body: { member } }); setV({ id: customerId, x: r?.neighbor ?? null }); setSure(false); onChanged?.(); }
    catch (e) { setErr(e instanceof Error ? e.message : L('Chưa lưu được.', 'Could not save.')); } finally { setBusy(false); }
  };
  const link = { font: 'inherit', fontSize: 13, fontWeight: 600, minHeight: 44, padding: '0 2px', border: 0, background: 'none', color: 'var(--ink-link)', cursor: 'pointer', whiteSpace: 'nowrap' } as const;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0 12px', flexWrap: 'wrap', fontSize: 13, lineHeight: 1.45, color: 'var(--ccbd5e1)' }}>
      <span style={{ flex: '1 1 150px', minWidth: 0 }}>{x.member
        ? <><b style={{ fontWeight: 600, color: 'var(--ink-good)' }}>{L('Khách khu vực', 'Neighbor')}</b>{x.double ? L(', điểm gấp đôi', ', double points') : ''}</>
        : L('Khách sống hoặc làm gần tiệm?', 'Lives or works nearby?')}</span>
      {!x.member ? <button type="button" disabled={busy} style={link} onClick={() => void set(true)}>{busy ? L('Đang lưu…', 'Saving…') : L('Thêm vào khách khu vực', 'Add as a neighbor')}</button>
        : sure ? <><button type="button" disabled={busy} style={{ ...link, color: 'var(--ink-bad)' }} onClick={() => void set(false)}>{busy ? L('Đang lưu…', 'Saving…') : L('Bỏ khỏi danh sách', 'Remove')}</button><button type="button" style={link} onClick={() => setSure(false)}>{L('Hủy', 'Cancel')}</button></>
          : <button type="button" style={{ ...link, color: 'var(--c94a3b8)' }} onClick={() => setSure(true)}>{L('Bỏ', 'Remove')}</button>}
      {err && <span role="alert" style={{ flexBasis: '100%', color: 'var(--ink-bad)' }}>{err}</span>}
    </div>
  );
}
