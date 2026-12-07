'use client';

/**
 * Văn phòng AI › Duyệt việc (rt332: built to the mockup's "Duyệt việc").
 *
 * One tray for everything the team left the owner, each as a full card with
 * the thing itself and one button to settle it: a post (with its picture and
 * channels), a drafted Google reply (under the client's words), an ad budget
 * (with its total), a client to call back. Posts approve through the post
 * screen's own rule; replies open their own screen to send.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { ApprovalCard } from '../../../../components/office/ApprovalCard';
import { AgentKey, ApprovalItem, useTeam, useVi } from '../../../../components/office/OfficeKit';

type Filter = 'all' | ApprovalItem['source'];

export default function OfficeApprovalsPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { L } = useVi();
  const { team } = useTeam();
  const [items, setItems] = useState<ApprovalItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    if (!token) return;
    try { const r = await apiFetch<{ items: ApprovalItem[] }>('/ai-office/approvals', { token, quiet: true }); setItems(r.items); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const agentOf = useCallback((k: AgentKey) => team?.agents.find((a) => a.key === k), [team]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items?.length ?? 0 };
    for (const i of items ?? []) c[i.source] = (c[i.source] ?? 0) + 1;
    return c;
  }, [items]);
  const shown = (items ?? []).filter((i) => filter === 'all' || i.source === filter);
  const FILTERS: [Filter, string][] = [
    ['all', L('Tất cả', 'All')], ['post', L('Bài đăng', 'Posts')], ['review', L('Đánh giá', 'Reviews')],
    ['task', L('Đề xuất', 'Proposals')], ['callback', L('Gọi lại', 'Call back')],
  ];

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Duyệt việc', 'To approve')}</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--c94a3b8)', fontSize: 14 }}>
            {items ? L(`${items.length} việc đang chờ anh/chị quyết`, `${items.length} waiting for you`) : ''}
          </p>
        </div>
        <div role="tablist" aria-label={L('Lọc', 'Filter')} style={{ display: 'inline-flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--c1e293b)', flexWrap: 'wrap' }}>
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} style={{
              padding: '7px 12px', borderRadius: 9, border: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600,
              background: filter === k ? 'var(--c111827)' : 'transparent', color: filter === k ? 'var(--ce2e8f0)' : 'var(--c94a3b8)',
            }}>{label}{counts[k] ? ` · ${counts[k]}` : ''}</button>
          ))}
        </div>
      </div>

      {error && <div style={{ color: 'var(--cfecaca)' }}>{error}</div>}
      {!items && !error && <div style={{ color: 'var(--c94a3b8)' }}>{L('Đang gom việc…', 'Gathering…')}</div>}
      {items && shown.length === 0 && (
        <div style={{ border: '1px dashed var(--line)', borderRadius: 16, padding: 36, textAlign: 'center', color: 'var(--c94a3b8)' }}>
          <div style={{ fontSize: 18, color: 'var(--ce2e8f0)', fontWeight: 600 }}>{L('Không còn việc nào chờ duyệt', 'Nothing waiting')}</div>
          <div style={{ marginTop: 4 }}>{L('Đội AI sẽ báo khi có việc mới.', 'The team will tell you when something comes in.')}</div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: 14, alignItems: 'start' }}>
        {shown.map((it) => (
          <ApprovalCard key={it.ref} item={it} agent={agentOf(it.agent)} onDone={(ref) => setItems((xs) => (xs ?? []).filter((x) => x.ref !== ref))} />
        ))}
      </div>
    </div>
  );
}
