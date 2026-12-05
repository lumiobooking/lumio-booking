'use client';

/**
 * rt305 — "Trừ kho" for one dish: pick the supplies one serving uses. When the
 * bill is paid the Kho vật tư goes down by itself (voided bill → back), and the
 * owner is told when a supply reaches its warning level.
 */
import { useState } from 'react';
import Link from 'next/link';
import { ui } from '../lib/ui';
import { cleanLinks, type StockLink, type SupplyLite } from '../lib/stock-links';

export function MenuStockLinks({ vi, dishName, initial, supplies, onClose, onSave }: {
  vi: boolean; dishName: string; initial: unknown; supplies: SupplyLite[];
  onClose: () => void; onSave: (links: StockLink[]) => Promise<void>;
}) {
  const [rows, setRows] = useState<{ supplyItemId: string; qty: string }[]>(() => {
    const c = cleanLinks(initial).filter((l) => supplies.some((s) => s.id === l.supplyItemId));
    return c.length ? c.map((l) => ({ supplyItemId: l.supplyItemId, qty: String(l.qty) })) : [{ supplyItemId: '', qty: '1' }];
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const L = (v: string, e: string) => (vi ? v : e);
  const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ccbd5e1)', cursor: 'pointer', fontFamily: 'inherit' };
  async function save() {
    setBusy(true); setErr(null);
    try { await onSave(cleanLinks(rows.map((r) => ({ supplyItemId: r.supplyItemId, qty: Number(r.qty) })))); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label={L('Trừ kho khi bán', 'Use stock when sold')} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(2,6,23,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...ui.card, width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <b style={{ fontSize: 16 }}>{L('Trừ kho khi bán', 'Use stock when sold')} · {dishName}</b>
          <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Mỗi phần bán ra lấy bao nhiêu vật tư trong kho. Thanh toán bill là kho tự trừ; huỷ bill thì trả lại.', 'What one serving takes from the stockroom. Paying the bill takes it; a voided bill puts it back.')}</span>
        </div>
        {supplies.length === 0 ? (
          <div style={{ fontSize: 13.5, color: 'var(--ink-warn)' }}>
            {L('Kho vật tư chưa có gì. Tạo vật tư trước ở ', 'No supplies yet. Add them first in ')}
            <Link href="/salon/inventory" style={{ color: 'var(--ink-link)', fontWeight: 700 }}>{L('Sản phẩm & kho › Kho vật tư', 'Products & stock › Supplies')}</Link>.
          </div>
        ) : (
          <>
            {rows.map((r, i) => {
              const s = supplies.find((x) => x.id === r.supplyItemId);
              return (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select value={r.supplyItemId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, supplyItemId: e.target.value } : x)))}
                    aria-label={L('Vật tư', 'Supply')} style={{ ...ui.input, flex: '1 1 220px', marginBottom: 0 }}>
                    <option value="">{L('— Chọn vật tư —', '— Pick a supply —')}</option>
                    {supplies.map((x) => (
                      <option key={x.id} value={x.id} disabled={x.id !== r.supplyItemId && rows.some((y) => y.supplyItemId === x.id)}>
                        {x.name} ({L('còn', 'left')} {x.stockQty} {x.unit})
                      </option>
                    ))}
                  </select>
                  <input type="number" min={1} max={1000} value={r.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                    aria-label={L('Số lượng mỗi phần', 'Per serving')} style={{ ...ui.input, width: 80, marginBottom: 0 }} />
                  <span style={{ fontSize: 13, color: 'var(--c94a3b8)', minWidth: 60 }}>{s?.unit ?? ''} / {L('phần', 'serving')}</span>
                  <button type="button" aria-label={L('Bỏ', 'Remove')} onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ supplyItemId: '', qty: '1' }])}
                    style={{ background: 'none', border: 'none', color: 'var(--ink-bad)', fontSize: 18, cursor: 'pointer' }}>×</button>
                </div>
              );
            })}
            {rows.length < 6 && (
              <button type="button" onClick={() => setRows([...rows, { supplyItemId: '', qty: '1' }])} style={{ ...btn, alignSelf: 'flex-start', padding: '6px 12px', fontSize: 13 }}>+ {L('Thêm vật tư', 'Add a supply')}</button>
            )}
          </>
        )}
        {err && <div style={{ fontSize: 13, color: 'var(--ink-bad)' }}>{err}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={btn}>{L('Đóng', 'Close')}</button>
          {supplies.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void save()}
              style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#4f46e5', color: '#fff', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{L('Lưu', 'Save')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
