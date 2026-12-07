'use client';

/**
 * Văn phòng AI › Nhật ký (rt329, unannounced).
 *
 * What the team and the owner did, newest first, from the salon's own audit
 * log — so "Tự làm hết" never means "did something nobody can see".
 */

import { useEffect, useState } from 'react';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { AgentBadge, AgentKey, Card, PageTitle, PreviewNote, timeAgo, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface Entry { id: string; action: string; agent: AgentKey; who: string | null; at: string }

const ACTION_TEXT: Record<string, [string, string]> = {
  'ai_office.agent_updated': ['Đổi quyền tự làm', 'Changed what it may do alone'],
  'ai_office.assigned': ['Nhận việc mới từ chủ', 'Got a new job from the owner'],
  'ai_task.approved': ['Việc được duyệt', 'Task approved'],
  'ai_task.rejected': ['Việc không được duyệt', 'Task declined'],
  'ai_callback.done': ['Đã gọi lại khách', 'Called the client back'],
  'ai_callback.reopened': ['Mở lại việc gọi lại', 'Call-back reopened'],
  'ai_instruction.created': ['Thêm hướng dẫn cho AI', 'New instruction for the AI'],
  'ai_instruction.updated': ['Sửa hướng dẫn cho AI', 'Instruction edited'],
  'ai_instruction.enabled': ['Bật hướng dẫn', 'Instruction on'],
  'ai_instruction.disabled': ['Tắt hướng dẫn', 'Instruction off'],
  'ai_instruction.deleted': ['Xoá hướng dẫn', 'Instruction removed'],
};

function describe(action: string, vi: boolean): string {
  const t = ACTION_TEXT[action];
  if (t) return vi ? t[0] : t[1];
  if (action.startsWith('google_review.')) return vi ? 'Việc với đánh giá Google' : 'Google review work';
  if (action.startsWith('post.') || action.startsWith('content.')) return vi ? 'Việc với bài đăng' : 'Post work';
  return action;
}

export default function OfficeActivityPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [items, setItems] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ items: Entry[] }>('/ai-office/activity?limit=80', { token, quiet: true })
      .then((r) => setItems(r.items)).catch((e) => setError(e instanceof Error ? e.message : 'Failed'));
  }, [token]);

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Nhật ký', 'Activity log')} sub={L('Mọi việc đội AI và anh/chị đã làm, mới nhất ở trên.', 'Everything the team and you did, newest first.')} />
      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!items && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</Card>}
      {items && items.length === 0 && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Chưa có gì trong nhật ký.', 'Nothing logged yet.')}</Card>}
      {items && items.length > 0 && (
        <Card style={{ padding: 0 }}>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.map((e, i) => {
              const a = team?.agents.find((x) => x.key === e.agent);
              return (
                <li key={e.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                  {a && <AgentBadge agent={a} size={28} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: 'var(--ce2e8f0)', fontSize: 14 }}>{a ? <strong>{a.name}</strong> : null} {describe(e.action, vi)}</div>
                    <div style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>{e.who ? `${e.who} · ` : ''}{timeAgo(e.at, vi)}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}
    </div>
  );
}
