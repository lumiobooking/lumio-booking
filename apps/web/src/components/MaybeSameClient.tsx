'use client';

/**
 * rt486 — "Có thể là cùng một khách". A client booked at the desk with one
 * number and signs in online with an email that sits on an older profile: two
 * profiles, nothing shared but the name. The account page and the wallet can
 * only join profiles through a shared phone or email (joining by name alone
 * could show one client another's bookings), so the desk decides here. After
 * the merge the old phone and email stay with the kept profile, and the client
 * sees everything whichever one they sign in with.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useCan } from '../lib/auth';

interface Item { id: string; name: string; phone: string | null; email: string | null; points: number; bookings: number; since: string }

export function MaybeSameClient({ token, id, vi, onMerged }: { token: string | null; id: string; vi: boolean; onMerged: () => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const canMerge = useCan()('customers.delete');
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !id) return;
    let alive = true;
    apiFetch<{ items: Item[] }>(`/customers/${id}/maybe-same`, { token })
      .then((r) => { if (alive) setItems(r?.items ?? []); })
      .catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [token, id, done]);

  async function merge(x: Item) {
    if (!token) return;
    if (!window.confirm(L(
      `Gộp hồ sơ "${x.name}" (${[x.phone, x.email].filter(Boolean).join(' · ') || 'không có liên hệ'}) vào hồ sơ này?\n\nLịch hẹn, bill, điểm của hồ sơ kia chuyển sang đây. Số điện thoại và email của hồ sơ kia vẫn được giữ: khách đăng nhập bằng số hay email nào cũng thấy đủ lịch hẹn, điểm và thẻ quà. Hồ sơ kia bị xoá.`,
      `Merge "${x.name}" (${[x.phone, x.email].filter(Boolean).join(' · ') || 'no contact'}) into this profile?\n\nIts bookings, bills and points move here. Its phone and email are kept, so the client sees everything whichever one they sign in with. That profile is removed.`,
    ))) return;
    setBusy(x.id); setErr(null);
    try {
      await apiFetch(`/customers/${id}/merge`, { method: 'POST', token, body: { fromId: x.id } });
      setDone(x.name);
      onMerged();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  if (!items.length && !done) return null;
  return (
    <div role="status" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--wash-amber)', color: 'var(--ink-warn)', marginBottom: 12, display: 'grid', gap: 8, fontSize: 14 }}>
      {items.length > 0 && (
        <>
          <div>
            <b>{L('Có thể là cùng một khách', 'Possibly the same client')}</b>
            {' — '}{L('cùng tên nhưng khác số điện thoại và email. Khách đăng nhập bằng số hoặc email của hồ sơ kia sẽ không thấy lịch hẹn, điểm và thẻ quà ở đây cho tới khi gộp.',
              'same name, different phone and email. Signing in with the other profile\'s phone or email, the client will not see these bookings, points and gift cards until the two are merged.')}
          </div>
          {items.map((x) => (
            <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', color: 'var(--ce2e8f0)' }}>
              <span style={{ fontWeight: 600 }}>{x.name}</span>
              <span style={{ color: 'var(--c94a3b8)', overflowWrap: 'anywhere' }}>
                {[x.phone, x.email].filter(Boolean).join(' · ') || L('không có liên hệ', 'no contact')}
                {' · '}{x.bookings} {L('lịch hẹn', x.bookings === 1 ? 'booking' : 'bookings')} · {x.points} {L('điểm', 'points')}
              </span>
              <span style={{ flex: 1 }} />
              <Link href={`/salon/customers/${x.id}`} style={{ color: 'var(--ink-link)', fontWeight: 600 }}>{L('Mở', 'Open')}</Link>
              {canMerge && (
                <button type="button" disabled={!!busy} onClick={() => void merge(x)}
                  style={{ minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                  {busy === x.id ? L('Đang gộp…', 'Merging…') : L('Gộp vào hồ sơ này', 'Merge into this one')}
                </button>
              )}
            </div>
          ))}
          {!canMerge && <div style={{ fontSize: 13 }}>{L('Cần quyền xoá khách để gộp hồ sơ. Báo chủ tiệm gộp giúp.', 'Merging needs the delete-client permission. Ask the owner.')}</div>}
        </>
      )}
      {done && <div style={{ color: 'var(--ink-good)' }}>✓ {L(`Đã gộp "${done}" vào hồ sơ này.`, `"${done}" merged into this profile.`)}</div>}
      {err && <div style={{ color: 'var(--ink-bad)' }}>{err}</div>}
    </div>
  );
}
