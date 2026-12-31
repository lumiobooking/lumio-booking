'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { uiLocale } from '../lib/datetime';
import type { MadeView } from '../lib/desk-contact';

/** rt750: how a booking came to be, asked once per booking (this salon's only; the API scopes). */
export function useMade(token: string | null, id: string): MadeView | null {
  const [m, setM] = useState<{ id: string; v: MadeView } | null>(null);
  useEffect(() => {
    if (!token) return; let live = true;
    apiFetch<MadeView>(`/bookings/${encodeURIComponent(id)}/made`, { token, quiet: true }).then((v) => { if (live && v?.at) setM({ id, v }); }).catch(() => undefined);
    return () => { live = false; };
  }, [token, id]);
  return m?.id === id ? m.v : null;
}

/** Under the client's name when there is no number and no email: said, with the way to fix it. */
export function NoContactLine({ vi, onAdd }: { vi: boolean; onAdd: () => void }) {
  return (
    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--wash-amber)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span style={{ flex: 1, minWidth: 160, fontSize: 13, lineHeight: 1.45, color: 'var(--ink-warn)' }}>
        <b style={{ fontWeight: 600 }}>{vi ? 'Chưa có số điện thoại' : 'No phone number'}</b><br />
        {vi ? 'Khách không nhận được tin nhắc lịch.' : 'This client gets no reminder.'}
      </span>
      <button type="button" onClick={onAdd} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: 0, background: '#6366f1', color: '#ffffff', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{vi ? 'Thêm số' : 'Add number'}</button>
    </div>
  );
}

export function madeText(m: MadeView, tz: string | undefined, vi: boolean): string {
  const at = new Date(m.at).toLocaleString(vi ? 'vi-VN' : uiLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
  return m.by ? `${m.by} · ${at}` : at;
}

interface Row { id: string; name: string; startTime: string; service: string | null }
/** On the calendar: the coming bookings nobody can call. Nothing to say, nothing shown. */
export function NoContactStrip({ token, vi, tz, stamp, onOpen }: { token: string | null; vi: boolean; tz?: string; stamp: unknown; onOpen: (id: string) => void }) {
  const owner = useAuth().user?.role !== 'STAFF'; const [rows, setRows] = useState<Row[]>([]); const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!token) return; let live = true;
    apiFetch<Row[]>('/bookings/no-contact', { token, quiet: true }).then((r) => { if (live) setRows(Array.isArray(r) ? r : []); }).catch(() => undefined);
    return () => { live = false; };
  }, [token, stamp]);
  if (!rows.length) return null;
  const when = (iso: string) => new Date(iso).toLocaleString(vi ? 'vi-VN' : uiLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
  return (
    <div style={{ border: '1px solid var(--c334155)', borderRadius: 12, background: 'var(--c0f172a)', margin: '10px 0', overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} style={{ width: '100%', minHeight: 44, padding: '8px 14px', border: 0, background: 'transparent', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)' }}><b style={{ fontWeight: 600, color: 'var(--ink-warn)' }}>{vi ? `${rows.length} lịch sắp tới chưa có số điện thoại` : `${rows.length} coming booking${rows.length > 1 ? 's' : ''} with no phone number`}</b></span>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-link)' }}>{open ? (vi ? 'Thu lại' : 'Hide') : (vi ? 'Xem' : 'Show')}</span>
      </button>
      {open && rows.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} style={{ width: '100%', minHeight: 44, padding: '8px 14px', border: 0, borderTop: '1px solid var(--c1f2937)', background: 'transparent', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer', textAlign: 'left', fontSize: 14 }}>
          <span style={{ minWidth: 0, color: 'var(--ce2e8f0)' }}>{r.name}{r.service ? <span style={{ color: 'var(--c94a3b8)' }}> · {r.service}</span> : null}</span>
          <span style={{ flexShrink: 0, fontSize: 13, color: 'var(--c94a3b8)' }}>{when(r.startTime)}</span>
        </button>
      ))}
      {open && owner && (
        <a href="/salon/settings?tab=rules" style={{ display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 14px', borderTop: '1px solid var(--c1f2937)', fontSize: 13, fontWeight: 600, color: 'var(--ink-link)', textDecoration: 'none' }}>{vi ? 'Tắt hoặc đổi cách nhắc' : 'Turn this off or change it'}</a>
      )}
    </div>
  );
}
