'use client';

/**
 * Văn phòng AI › Đội ngũ (rt332: built to the mockup's "Hồ sơ nhân viên AI").
 *
 * The team on the left, one assistant's card on the right (on a phone, the
 * card under the list): how much it may do alone (everyone starts at "Luôn
 * hỏi"; spending never goes past "Tự làm việc nhỏ"; only the owner changes
 * it), this week's numbers, what it did today, and the owner's own rules it
 * follows. Every change goes to the activity log.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { useIsMobile } from '../../../../lib/responsive';
import {
  Agent, AgentBadge, AgentKey, AUTONOMY_LABEL, roleLabel, Autonomy, describeAction, ROOM_LABEL, useTeam, useVi,
} from '../../../../components/office/OfficeKit';

const LEVELS: Autonomy[] = ['ask', 'small', 'auto'];

interface Profile { key: AgentKey; week: { key: string; n: number }[]; today: { id: string; action: string; at: string }[]; rules: { id: string; kind: string; text: string }[] }

const WEEK_TEXT: Record<string, [string, string]> = {
  posted: ['Bài đã đăng', 'Posts published'], returned: ['Bài bị trả lại', 'Posts sent back'], views: ['Lượt xem', 'Views'], toApprove: ['Bài chờ duyệt', 'Waiting approval'],
  calls: ['Cuộc gọi', 'Calls'], booked: ['Đặt được lịch', 'Booked'], callbacks: ['Cần gọi lại', 'To call back'],
  chats: ['Cuộc chat', 'Chats'], bookedFromChat: ['Lịch từ chat', 'Booked from chat'], reviewsDrafted: ['Trả lời chờ gửi', 'Replies drafted'], reviewsReplied: ['Đã trả lời đánh giá', 'Reviews answered'],
  arrived: ['Khách đã đón', 'Clients checked in'], payments: ['Lần thu tiền', 'Payments'], newClients: ['Khách mới', 'New clients'],
  bookings: ['Lịch hẹn', 'Bookings'], noShows: ['Khách không tới', 'No-shows'], low: ['Món sắp hết', 'Running low'], items: ['Món trong kho', 'Items in stock'],
  waiting: ['Việc chờ duyệt', 'Waiting for you'], decided: ['Việc đã quyết', 'Decided'], proposals: ['Đề xuất', 'Proposals'], approved: ['Được duyệt', 'Approved'],
};
const BAR = ['#D9467A', '#3B82F6', '#10A37F', '#7A5AF8'];

export default function OfficeTeamPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { vi, L } = useVi();
  const { team, error, reload } = useTeam();
  const phone = useIsMobile();
  const [pick, setPick] = useState<AgentKey>('may');
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (h) setPick(h as AgentKey);
  }, []);
  const choose = (k: AgentKey) => { setPick(k); try { window.history.replaceState(null, '', `#${k}`); } catch { /* ignore */ } };
  const agent = team?.agents.find((a) => a.key === pick) ?? team?.agents[0];

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Đội ngũ', 'Team')}</h1>
      <p style={{ margin: '0 0 14px', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Mười nhân viên AI, mỗi người một việc. Anh/chị quyết định ai được tự làm đến đâu.', 'Ten AI staff, one job each. You decide how much each may do alone.')}</p>
      {error && <div style={{ color: 'var(--cfecaca)' }}>{error}</div>}
      {!team && !error && <div style={{ color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</div>}
      {team && agent && (
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'minmax(240px, 300px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
          <div style={{ display: phone ? 'flex' : 'grid', gap: 6, overflowX: phone ? 'auto' : undefined, paddingBottom: phone ? 4 : 0 }}>
            {team.agents.map((a) => (
              <button key={a.key} type="button" onClick={() => choose(a.key)} aria-pressed={a.key === agent.key} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 12, cursor: 'pointer', textAlign: 'left', flex: phone ? '0 0 auto' : undefined,
                border: `1px solid ${a.key === agent.key ? a.color : 'var(--line)'}`, background: a.key === agent.key ? 'var(--c151f38)' : 'var(--c111827)', color: 'var(--ce2e8f0)',
              }}>
                <AgentBadge agent={a} size={30} dim={!a.on || a.status !== 'live'} />
                <span style={{ minWidth: 0, whiteSpace: 'nowrap' }}>
                  <strong style={{ fontSize: 14 }}>{a.name}</strong>
                  {!phone && <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)' }}>{roleLabel(a, vi)}</span>}
                </span>
              </button>
            ))}
          </div>
          <ProfileCard key={agent.key} agent={agent} industry={team.industry} canChange={team.canChange} onChanged={reload} />
        </div>
      )}
    </div>
  );
}

const card = { border: '1px solid var(--line)', borderRadius: 16, padding: 16, background: 'var(--c111827)' } as const;

function ProfileCard({ agent, industry, canChange, onChanged }: { agent: Agent; industry: 'salon' | 'restaurant'; canChange: boolean; onChanged: () => void }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState<Profile | null>(null);
  useEffect(() => {
    if (!token) return;
    apiFetch<Profile>(`/ai-office/agents/${agent.key}/profile`, { token, quiet: true }).then(setP).catch(() => setP(null));
  }, [token, agent.key]);
  const max = LEVELS.indexOf(agent.maxAutonomy);
  const save = async (body: { autonomy?: Autonomy; on?: boolean }) => {
    setBusy(true);
    try { await apiFetch(`/ai-office/agents/${agent.key}`, { method: 'PATCH', token, body }); onChanged(); }
    catch { /* toast */ } finally { setBusy(false); }
  };
  const live = agent.status === 'live';
  const statusText = !live ? L('Sắp có', 'Coming soon') : !agent.on ? L('Tạm nghỉ', 'Paused') : (agent.today?.n ?? 0) > 0 ? L('Đang làm', 'Working') : L('Đang chờ việc', 'Idle');
  const statusColor = !live || !agent.on ? 'var(--c94a3b8)' : 'var(--c86efac)';

  return (
    <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ padding: 3, borderRadius: '50%', border: `3px solid ${agent.color}`, display: 'inline-flex' }}><AgentBadge agent={agent} size={52} dim={!live || !agent.on} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{agent.name}</div>
            <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{roleLabel(agent, vi)} · {ROOM_LABEL[industry][agent.room][vi ? 'vi' : 'en']}</div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: statusColor }}>● {statusText}</span>
        </div>

        {agent.controls ? (
          <>
            <div style={{ marginTop: 14, fontSize: 13, color: 'var(--c94a3b8)', fontWeight: 600 }}>{L('Mức tự làm', 'Works alone')} · <span style={{ fontWeight: 400 }}>{vi ? agent.controls.vi : agent.controls.en}</span></div>
            <div role="radiogroup" aria-label={L('Mức tự làm', 'Works alone')} style={{ display: 'flex', padding: 4, borderRadius: 12, background: 'var(--c1e293b)', marginTop: 6 }}>
          {LEVELS.map((lv, i) => {
            const locked = i > max;
            const on = agent.autonomy === lv;
            return (
              <button key={lv} type="button" role="radio" aria-checked={on} disabled={!canChange || busy || locked || !live} onClick={() => save({ autonomy: lv })} style={{
                flex: 1, padding: '9px 6px', borderRadius: 9, border: 0, fontSize: 14, fontWeight: 600,
                cursor: canChange && !locked && live ? 'pointer' : 'default', opacity: locked ? 0.45 : 1,
                background: on ? 'var(--c111827)' : 'transparent', color: on ? 'var(--ce2e8f0)' : 'var(--c94a3b8)',
                boxShadow: on ? '0 1px 2px rgba(16,24,40,.12)' : 'none',
              }}>{vi ? AUTONOMY_LABEL[lv].vi : AUTONOMY_LABEL[lv].en}</button>
            );
          })}
        </div>
        <div style={{ marginTop: 6, fontSize: 13, color: 'var(--c94a3b8)' }}>
          {vi ? AUTONOMY_LABEL[agent.autonomy].viDesc : AUTONOMY_LABEL[agent.autonomy].enDesc}
          {max < 2 && ` ${L('Việc tiêu tiền luôn cần anh/chị duyệt.', 'Spending always needs your approval.')}`}
          {!canChange && ` ${L('Chỉ chủ tiệm đổi được mức này.', 'Only the owner can change this.')}`}
        </div>
          </>
        ) : (
          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 12, background: 'var(--c1e293b)', fontSize: 14, color: 'var(--ccbd5e1)' }}>
            {L('Làm việc trực tiếp với khách (nghe gọi, trả lời chat, đón khách, xếp lịch, kho) — không có gì phải giữ lại chờ duyệt.', 'Works live with clients (calls, chats, desk, schedule, stock) — nothing to hold back for approval.')}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          {live && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--ccbd5e1)', cursor: canChange ? 'pointer' : 'default' }}>
              <input type="checkbox" checked={agent.on} disabled={!canChange || busy} onChange={(e) => save({ on: e.target.checked })} />
              {L('Đang làm việc', 'At work')}
            </label>
          )}
          <span style={{ flex: 1 }} />
          {live && <Link href={agent.href} style={{ fontSize: 14, color: 'var(--ca5b4fc)', fontWeight: 600 }}>{L('Xem việc thật', 'See the real work')} ›</Link>}
        </div>
      </div>

      <div style={card}>
        <h2 style={{ margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Tuần này', 'This week')}</h2>
        {!p && <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Đang tải…', 'Loading…')}</div>}
        {p && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {p.week.map((w, i) => (
              <div key={w.key} style={{ borderRadius: 12, padding: '10px 12px', background: 'var(--c1e293b)' }}>
                <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{WEEK_TEXT[w.key]?.[vi ? 0 : 1] ?? w.key}</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{w.n.toLocaleString(vi ? 'vi-VN' : 'en-US')}</div>
                <div style={{ height: 4, borderRadius: 2, background: 'var(--line)', marginTop: 4 }}><div style={{ height: 4, borderRadius: 2, width: w.n > 0 ? '60%' : 0, background: BAR[i % BAR.length] }} /></div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={card}>
        <h2 style={{ margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Việc hôm nay', 'Today')}</h2>
        {p && p.today.length === 0 && <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{agent.does.map((d) => `• ${d}`).join('   ')}</div>}
        <div style={{ display: 'grid', gap: 8 }}>
          {(p?.today ?? []).map((t) => (
            <div key={t.id} style={{ display: 'flex', gap: 10, fontSize: 14, color: 'var(--ce2e8f0)' }}>
              <span style={{ color: 'var(--c86efac)' }}>✓</span>
              <span style={{ flex: 1 }}>{describeAction(t.action, vi)}</span>
              <span style={{ color: 'var(--c94a3b8)' }}>{new Date(t.at).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          ))}
        </div>
      </div>

      {p && p.rules.length > 0 && (
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Quy tắc chủ tiệm đã dạy', 'Rules you taught')}</h2>
            <Link href="/salon/ai" style={{ fontSize: 14, color: 'var(--ca5b4fc)', fontWeight: 600 }}>+ {L('Dạy thêm', 'Teach more')}</Link>
          </div>
          <div style={{ display: 'grid' }}>
            {p.rules.map((r, i) => (
              <div key={r.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 'none', fontSize: 14, color: 'var(--ce2e8f0)' }}>{r.text}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
