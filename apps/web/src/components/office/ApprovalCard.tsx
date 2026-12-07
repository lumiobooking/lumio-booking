'use client';

/**
 * One thing waiting for the owner, drawn as in the mockup's right rail: who
 * left it, what it is, the thing itself (the post with its picture, the
 * review with the client's words, the budget with its total), and the one
 * button that settles it. Posts are approved through the post screen's own
 * rule; reviews open their own screen to send.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/money';
import { Agent, ApprovalItem, AgentBadge, timeAgo, useVi } from './OfficeKit';

const SOURCE_TEXT: Record<string, [string, string]> = {
  post: ['Bài đăng', 'Post'], postDraft: ['Bản nháp bài đăng', 'Post draft'], review: ['Trả lời đánh giá Google', 'Google review reply'], callback: ['Cần gọi lại', 'Call back'],
  ad_budget: ['Ngân sách quảng cáo', 'Ad budget'], message: ['Tin nhắn cho khách', 'Message to clients'], ads_alert: ['Báo về quảng cáo', 'Ad alert'], media: ['Ảnh / video', 'Picture / video'], note: ['Ghi chú', 'Note'], assignment: ['Việc được giao', 'Assigned job'],
};
const SEGMENT: Record<string, [string, string]> = {
  new: ['Khách mới', 'New clients'], regular: ['Khách quen', 'Regulars'], at_risk: ['Khách sắp mất (45–90 ngày)', 'Slipping (45–90 days)'],
  lost: ['Khách lâu không quay lại (>90 ngày)', 'Lapsed (>90 days)'], all: ['Tất cả khách', 'All clients'],
};
const CHANNEL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };

export function ApprovalCard({ item, agent, onDone, compact }: { item: ApprovalItem; agent?: Agent; onDone: (ref: string) => void; compact?: boolean }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [busy, setBusy] = useState(false);
  const kindKey = item.source === 'task' ? (item.kind === 'post' ? 'postDraft' : item.kind ?? 'note') : item.source;
  const kind = SOURCE_TEXT[kindKey]?.[vi ? 0 : 1] ?? '';
  const fresh = Date.now() - new Date(item.at).getTime() < 3 * 3600_000;

  const act = async (decision: 'approve' | 'reject' | 'done') => {
    setBusy(true);
    try {
      if (item.source === 'post') await apiFetch(`/content/review/${encodeURIComponent(item.ref.slice(5))}/approve`, { method: 'POST', token });
      else await apiFetch('/ai-office/approvals/decide', { method: 'POST', token, body: { ref: item.ref, decision } });
      onDone(item.ref);
    } catch { /* the toast says why */ } finally { setBusy(false); }
  };

  const primary = { flex: 1, minHeight: 44, borderRadius: 10, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 14px' } as const;
  const ghost = { minHeight: 44, borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 15, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 14px' } as const;

  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 14, background: 'var(--c111827)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {agent && <AgentBadge agent={agent} size={28} />}
        <div style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <strong>{agent?.name ?? ''}</strong> <span style={{ color: 'var(--c94a3b8)' }}>· {kind}</span>
        </div>
        {fresh
          ? <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 6, background: 'var(--c451a03)', color: 'var(--cfde68a)' }}>{L('Mới', 'New')}</span>
          : <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{timeAgo(item.at, vi)}</span>}
      </div>

      {item.source === 'post' && (
        <>
          {item.image
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={item.image} alt="" style={{ display: 'block', width: '100%', maxHeight: compact ? 160 : 240, objectFit: 'cover', borderRadius: 10, marginTop: 10 }} />
            : null}
          <div style={{ marginTop: 10, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: compact ? 96 : 'none', overflow: 'hidden' }}>{item.body || item.title}</div>
          {item.channels && item.channels.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {item.channels.map((c) => <span key={c} style={{ fontSize: 12, padding: '1px 8px', borderRadius: 6, background: 'var(--c1e293b)', color: 'var(--ccbd5e1)' }}>{CHANNEL[c] ?? c}</span>)}
            </div>
          )}
        </>
      )}

      {item.source === 'review' && (
        <>
          {item.quote && <div style={{ marginTop: 10, paddingLeft: 10, borderLeft: '3px solid var(--line)', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Khách', 'Client')}: “{item.quote}”</div>}
          <div style={{ marginTop: 8, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.55 }}>{item.detail}</div>
        </>
      )}

      {item.source === 'callback' && (
        <>
          <div style={{ marginTop: 10, color: 'var(--ce2e8f0)', fontSize: 15, fontWeight: 600 }}>{item.title}</div>
          {item.detail && <div style={{ marginTop: 4, color: 'var(--ccbd5e1)', fontSize: 14 }}>{item.detail}</div>}
        </>
      )}

      {item.source === 'task' && (
        <>
          <div style={{ marginTop: 10, color: 'var(--ce2e8f0)', fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{item.title}</div>
          {item.kind === 'ad_budget' && <Budget payload={item.payload ?? {}} />}
          {(item.kind === 'post' || item.kind === 'message') && typeof item.payload?.draft === 'string' && (
            <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {item.kind === 'message' && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>{L('Gửi cho', 'To')}: {SEGMENT[String(item.payload?.segment ?? 'all')]?.[vi ? 0 : 1] ?? ''}</div>}
              {String(item.payload.draft)}
              <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 6 }}>
                {item.kind === 'post'
                  ? L('Duyệt xong, bài vào bảng của đội dưới dạng bản nháp — chưa đăng ngay.', 'Approved, it goes on the team board as a draft — not published yet.')
                  : L('Duyệt xong, đội Lumio gửi qua công cụ chiến dịch của tiệm.', 'Approved, the Lumio team sends it through your campaign tools.')}
              </div>
            </div>
          )}
          {item.kind === 'assignment' && typeof item.payload?.words === 'string' && (
            <div style={{ marginTop: 6, fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Việc anh/chị giao — đội Lumio sẽ xử lý.', 'Your job — the Lumio team will handle it.')}</div>
          )}
          {item.kind === 'media' && Array.isArray(item.payload?.media) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {(item.payload!.media as string[]).map((u) => /\.(mp4|mov|webm)(\?|$)/i.test(u)
                ? <video key={u} src={u} controls preload="metadata" style={{ width: 160, borderRadius: 8, background: '#000' }} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img key={u} src={u} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }} />)}
            </div>
          )}
          {item.detail && item.detail !== item.title && <div style={{ marginTop: 6, color: 'var(--ccbd5e1)', fontSize: 14, overflowWrap: 'anywhere' }}>{item.detail}</div>}
        </>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        {item.source === 'post' && <>
          <button type="button" disabled={busy} onClick={() => act('approve')} style={primary}>{L('Duyệt và đăng', 'Approve & post')}</button>
          {item.link && <Link href={item.link} style={ghost}>{L('Sửa', 'Edit')}</Link>}
        </>}
        {item.source === 'review' && item.link && <Link href={item.link} style={primary}>{L('Xem và gửi', 'Review & send')}</Link>}
        {item.source === 'callback' && <>
          <button type="button" disabled={busy} onClick={() => act('done')} style={primary}>{L('Đã gọi xong', 'Called')}</button>
          {item.link && <Link href={item.link} style={ghost}>{L('Mở lịch', 'Calendar')}</Link>}
        </>}
        {item.source === 'task' && item.kind === 'ads_alert' && <>
          <button type="button" disabled={busy} onClick={() => act('approve')} style={primary}>{L('Đã xem', 'Seen')}</button>
          {item.link && <Link href={item.link} style={ghost}>{L('Xem quảng cáo', 'View ads')}</Link>}
        </>}
        {item.source === 'task' && item.kind !== 'ads_alert' && <>
          <button type="button" disabled={busy} onClick={() => act('approve')} style={primary}>{L('Duyệt', 'Approve')}</button>
          <button type="button" disabled={busy} onClick={() => act('reject')} style={ghost}>{L('Trả lại', 'Send back')}</button>
        </>}
      </div>
    </div>
  );
}

function Budget({ payload }: { payload: Record<string, unknown> }) {
  const { L } = useVi();
  const cur = String(payload.currency || 'USD');
  const daily = Number(payload.dailyCents) || 0;
  const days = Number(payload.days) || 0;
  return (
    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--c151f38)', color: 'var(--ce2e8f0)', fontSize: 14 }}>
      {formatPrice(daily, cur)} {L('mỗi ngày', 'a day')} × {days} {L('ngày', 'days')} = <strong>{formatPrice(daily * days, cur)}</strong>
      {payload.channel ? <span style={{ color: 'var(--c94a3b8)' }}> · {String(payload.channel)}</span> : null}
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{L('Phần mềm không tự chi tiền. Duyệt là đồng ý để đội Lumio chạy đúng mức này.', 'The software never spends. Approving tells the Lumio team to run exactly this.')}</div>
    </div>
  );
}
