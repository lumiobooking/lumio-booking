'use client';

/**
 * rt710 — on the agency's first page: posts of my team's salons that are due soon and nobody has approved, or whose
 * hour went by. Nothing to say → nothing shown. "Mở duyệt" steps into the salon with that post open.
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { leftText } from '../lib/approval';

export interface AlertItem { id: string; tenantId: string; salon: string; tz: string; scheduledAt: string; text: string; state: 'ready' | 'designing' | 'nopic' | 'missed' }
const WHY: Record<AlertItem['state'], string> = { ready: 'chờ duyệt', designing: 'máy đang dựng', nopic: 'chưa có hình', missed: 'lỡ giờ, chưa đăng' };

export function ApprovalAlertView({ items, now, onOpen, all, setAll }: { items: AlertItem[]; now: number; onOpen: (i: AlertItem) => void; all: boolean; setAll: (v: boolean) => void }) {
  if (!items.length) return null;
  const ahead = items.filter((i) => i.state !== 'missed'); const missed = items.filter((i) => i.state === 'missed');
  const soon = ahead.some((i) => new Date(i.scheduledAt).getTime() - now <= 24 * 3_600_000) || missed.length > 0;
  const rows = [...ahead, ...missed]; const shown = all ? rows : rows.slice(0, 4); const ink = soon ? 'var(--ink-bad)' : 'var(--ink-warn)';
  const when = (i: AlertItem) => new Date(i.scheduledAt).toLocaleString('vi-VN', { timeZone: i.tz, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return (
    <section aria-label="Bài cần duyệt" style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${ink}`, background: 'var(--c111827)', display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 15, color: ink }}>
          {[ahead.length ? `${ahead.length} bài chưa duyệt, sắp tới giờ đăng` : '', missed.length ? `${missed.length} bài lỡ giờ` : ''].filter(Boolean).join(' · ')}
        </strong>
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>Không duyệt thì bài không đăng.</span>
      </div>
      {shown.map((i) => (
        <div key={i.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--c334155)' }}>
          <span style={{ flex: '1 1 260px', minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)' }}>
            <b>{i.salon}</b> · {when(i)} giờ tiệm
            <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.text || 'Bài chưa có chữ'}</span>
          </span>
          <span style={{ fontSize: 13, fontWeight: 700, color: i.state === 'missed' ? 'var(--ink-bad)' : 'var(--ink-warn)' }}>{i.state === 'missed' ? WHY.missed : `${leftText(i.scheduledAt, true, now)} · ${WHY[i.state]}`}</span>
          <button type="button" onClick={() => onOpen(i)} style={{ fontFamily: 'inherit', minHeight: 40, padding: '0 14px', borderRadius: 9, border: '1px solid #4f46e5', background: '#4f46e5', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{i.state === 'missed' ? 'Mở bài' : 'Mở duyệt'}</button>
        </div>
      ))}
      {rows.length > 4 && <button type="button" onClick={() => setAll(!all)} style={{ fontFamily: 'inherit', justifySelf: 'start', minHeight: 36, padding: 0, border: 'none', background: 'none', color: 'var(--ink-link)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{all ? 'Thu gọn' : `Xem cả ${rows.length} bài`}</button>}
    </section>
  );
}

export function ApprovalAlert({ token, onOpen }: { token: string | null; onOpen: (i: AlertItem) => void }) {
  const [items, setItems] = useState<AlertItem[]>([]); const [now, setNow] = useState(() => Date.now()); const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    if (!token || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    try { const r = await apiFetch<{ items: AlertItem[] }>('/support/my-day/approvals', { token, quiet: true }); setItems(r.items ?? []); setNow(Date.now()); } catch { /* the page works without it */ }
  }, [token]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 5 * 60_000); return () => clearInterval(t); }, [load]);
  return <ApprovalAlertView items={items} now={now} onOpen={onOpen} all={all} setAll={setAll} />;
}
