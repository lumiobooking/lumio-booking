'use client';

/**
 * Văn phòng AI › Duyệt việc (rt329, unannounced).
 *
 * One tray for everything the team left the owner: an assistant's task
 * (approve / not), a post waiting on the salon, a drafted Google reply, a
 * customer to call back. Posts and replies keep their own screens and rules —
 * the tray links there rather than approving behind their back.
 */

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { formatPrice } from '../../../../lib/money';
import {
  AgentBadge, AgentKey, ApprovalItem, Card, PageTitle, PreviewNote, btn, timeAgo, useTeam, useVi,
} from '../../../../components/office/OfficeKit';

export default function OfficeApprovalsPage() {
  return <SalonShell><Inner /></SalonShell>;
}

type Filter = 'all' | ApprovalItem['source'];

function Inner() {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [items, setItems] = useState<ApprovalItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    if (!token) return;
    try { const r = await apiFetch<{ items: ApprovalItem[] }>('/ai-office/approvals', { token, quiet: true }); setItems(r.items); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const agentOf = useCallback((k: AgentKey) => team?.agents.find((a) => a.key === k), [team]);

  const decide = async (it: ApprovalItem, decision: 'approve' | 'reject' | 'done') => {
    setBusy(it.ref);
    try {
      // A post is approved through its own screen's rule (the same call the
      // approve-posts page makes), never behind it.
      if (it.source === 'post') await apiFetch(`/content/review/${encodeURIComponent(it.ref.slice(5))}/approve`, { method: 'POST', token });
      else await apiFetch('/ai-office/approvals/decide', { method: 'POST', token, body: { ref: it.ref, decision } });
      setItems((xs) => (xs ?? []).filter((x) => x.ref !== it.ref));
    } catch { /* the toast already said why */ }
    finally { setBusy(null); }
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items?.length ?? 0 };
    for (const i of items ?? []) c[i.source] = (c[i.source] ?? 0) + 1;
    return c;
  }, [items]);
  const shown = (items ?? []).filter((i) => filter === 'all' || i.source === filter);
  const FILTERS: [Filter, string][] = [
    ['all', L('Tất cả', 'All')], ['task', L('Việc AI', 'AI tasks')], ['post', L('Bài đăng', 'Posts')],
    ['review', L('Đánh giá', 'Reviews')], ['callback', L('Gọi lại', 'Call back')],
  ];

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Duyệt việc', 'To approve')} sub={L('Mọi việc đội AI đang chờ anh/chị quyết, gom về một chỗ.', 'Everything your AI team is waiting on, in one place.')} />

      <Assign onDone={load} />

      <div role="tablist" aria-label={L('Lọc', 'Filter')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '14px 0 10px' }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            style={{ ...btn(filter === k ? 'primary' : 'ghost'), padding: '6px 12px', minHeight: 32, fontSize: 13 }}>
            {label}{counts[k] ? ` · ${counts[k]}` : ''}
          </button>
        ))}
      </div>

      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!items && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang gom việc…', 'Gathering…')}</Card>}
      {items && shown.length === 0 && (
        <Card style={{ textAlign: 'center', color: 'var(--c94a3b8)', padding: 28 }}>
          <div style={{ fontSize: 16, color: 'var(--ce2e8f0)', fontWeight: 600 }}>{L('Không còn việc nào chờ duyệt', 'Nothing waiting')}</div>
          <div style={{ marginTop: 4 }}>{L('Đội AI sẽ báo khi có việc mới.', 'The team will tell you when something comes in.')}</div>
        </Card>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        {shown.map((it) => {
          const a = agentOf(it.agent);
          return (
            <Card key={it.ref} style={{ padding: 12, display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {a && <AgentBadge agent={a} />}
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{a ? `${a.name} · ${a.role}` : ''} · {timeAgo(it.at, vi)}</div>
                <div style={{ color: 'var(--ce2e8f0)', fontWeight: 600, marginTop: 2, overflowWrap: 'anywhere' }}>{it.title}</div>
                {it.kind === 'ad_budget' && <BudgetLine payload={it.payload ?? {}} />}
                {it.kind === 'media' && Array.isArray(it.payload?.media) && (it.payload!.media as string[]).length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                    {(it.payload!.media as string[]).map((u) => /\.(mp4|mov|webm)(\?|$)/i.test(u)
                      ? <video key={u} src={u} controls preload="metadata" style={{ width: 140, borderRadius: 8, background: '#000' }} />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img key={u} src={u} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }} />)}
                  </div>
                )}
                {it.detail && <div style={{ color: 'var(--ccbd5e1)', fontSize: 14, marginTop: 4, overflowWrap: 'anywhere' }}>{it.source === 'post' ? whenText(it.detail, vi) : it.detail}</div>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {it.actions.includes('approve') && <button type="button" disabled={busy === it.ref} onClick={() => decide(it, 'approve')} style={btn('primary')}>{L('Duyệt', 'Approve')}</button>}
                {it.actions.includes('reject') && <button type="button" disabled={busy === it.ref} onClick={() => decide(it, 'reject')} style={btn()}>{L('Không duyệt', 'Decline')}</button>}
                {it.actions.includes('done') && <button type="button" disabled={busy === it.ref} onClick={() => decide(it, 'done')} style={btn('primary')}>{L('Đã gọi xong', 'Called')}</button>}
                {it.link && <Link href={it.link} style={{ ...btn(), textDecoration: 'none' }}>{L('Mở', 'Open')}</Link>}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function BudgetLine({ payload }: { payload: Record<string, unknown> }) {
  const { L } = useVi();
  const cur = String(payload.currency || 'USD');
  const daily = Number(payload.dailyCents) || 0;
  const days = Number(payload.days) || 0;
  return (
    <div style={{ marginTop: 6, padding: '8px 10px', borderRadius: 10, background: 'var(--c151f38)', color: 'var(--ce2e8f0)', fontSize: 14 }}>
      {formatPrice(daily, cur)} {L('mỗi ngày', 'a day')} × {days} {L('ngày', 'days')} = <strong>{formatPrice(daily * days, cur)}</strong>
      {payload.channel ? <span style={{ color: 'var(--c94a3b8)' }}> · {String(payload.channel)}</span> : null}
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{L('Phần mềm không tự chi tiền. Duyệt là đồng ý để đội Lumio chạy đúng mức này.', 'The software never spends. Approving tells the Lumio team to run exactly this.')}</div>
    </div>
  );
}

function whenText(detail: string, vi: boolean): string {
  const iso = detail.replace(/^Lên lịch\s+/, '');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return detail;
  const s = d.toLocaleString(vi ? 'vi-VN' : 'en-US', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  return vi ? `Lên lịch ${s}` : `Scheduled ${s}`;
}

/** "Giao việc cho Thư": the owner writes a job in plain words; it lands in the activity log. */
function Assign({ onDone }: { onDone: () => void }) {
  const { token } = useAuth();
  const { L } = useVi();
  const { team } = useTeam();
  const [agent, setAgent] = useState<AgentKey>('thu');
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await apiFetch('/ai-office/assign', { method: 'POST', token, body: { agent, text } });
      const name = team?.agents.find((a) => a.key === agent)?.name ?? '';
      setSent(L(`Đã giao cho ${name}.`, `Handed to ${name}.`)); setText(''); onDone();
    } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <Card style={{ padding: 12 }}>
      <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 14 }} htmlFor="office-assign">{L('Giao việc cho', 'Hand a job to')}</label>
        <select value={agent} onChange={(e) => setAgent(e.target.value as AgentKey)} aria-label={L('Người nhận', 'Assistant')}
          style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' }}>
          {(team?.agents ?? []).filter((a) => a.status === 'live').map((a) => <option key={a.key} value={a.key}>{a.name} · {a.role}</option>)}
        </select>
        <input id="office-assign" value={text} onChange={(e) => { setText(e.target.value); setSent(null); }} maxLength={1000}
          placeholder={L('Ví dụ: Lên 3 bài cho tuần sau, nhấn mạnh combo chân tay', 'e.g. Plan 3 posts for next week')}
          style={{ flex: '1 1 240px', minWidth: 0, padding: '8px 10px', borderRadius: 10, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)' }} />
        <button type="submit" disabled={busy || !text.trim()} style={btn('primary')}>{L('Giao việc', 'Hand over')}</button>
      </form>
      {sent && <div role="status" style={{ marginTop: 8, fontSize: 13, color: 'var(--c86efac)' }}>{sent}</div>}
    </Card>
  );
}
